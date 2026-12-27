import { getLogger } from "../logger.ts";
import type { Db } from "./db.ts";

const logger = getLogger("db");

/**
 * The schema, one migration after another. A migration is never changed once released: add the next one. They are
 * SQL in TypeScript so the build carries them.
 */
export const MIGRATIONS: readonly { name: string; sql: string }[] = [
    {
        name: "0001_games",
        sql: `
            -- One row per game; state is the plain-JSON Game, written as a snapshot
            CREATE TABLE games (
                id integer PRIMARY KEY,
                seed text NOT NULL,
                status smallint NOT NULL,
                dev_game boolean NOT NULL DEFAULT false,
                -- The engine's STATE_VERSION the state was written with: a server only restores its own
                state_version integer NOT NULL,
                tick integer NOT NULL,
                state jsonb NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                saved_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX games_status ON games (status);

            -- The chat of the games, append-only (GameHistory)
            CREATE TABLE chat_messages (
                -- No foreign key: a message may be written before its game's first snapshot
                game_id integer NOT NULL,
                id integer NOT NULL,
                from_player integer NOT NULL,
                channel integer NOT NULL,
                text text NOT NULL,
                -- ms since the epoch, as the engine counts
                sent_at bigint NOT NULL,
                PRIMARY KEY (game_id, id)
            );

            -- The fight histories of the games, append-only (GameHistory)
            CREATE TABLE fights (
                game_id integer NOT NULL,
                id integer NOT NULL,
                tick integer NOT NULL,
                record jsonb NOT NULL,
                PRIMARY KEY (game_id, id)
            );
        `,
    },
    {
        name: "0002_accounts",
        sql: `
            -- One row per player of the instance
            CREATE TABLE accounts (
                id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                display_name text NOT NULL,
                -- Only as a provider verified it
                email text,
                created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX accounts_display_name ON accounts (lower(display_name));

            -- The provider accounts an account logs in with (OAuth, OpenID Connect, the dev login)
            CREATE TABLE identities (
                provider text NOT NULL,
                -- The provider's id of the user: never their name or email, which can change
                subject text NOT NULL,
                account_id integer NOT NULL REFERENCES accounts ON DELETE CASCADE,
                -- The user's name and email at the provider, when they last logged in with it
                name text NOT NULL,
                email text,
                created_at timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY (provider, subject)
            );
            CREATE INDEX identities_account ON identities (account_id);

            -- The browsers logged in: the cookie carries a token, the table its SHA-256 only
            CREATE TABLE sessions (
                id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                token_hash text NOT NULL UNIQUE,
                account_id integer NOT NULL REFERENCES accounts ON DELETE CASCADE,
                created_at timestamptz NOT NULL DEFAULT now(),
                last_seen_at timestamptz NOT NULL DEFAULT now(),
                expires_at timestamptz NOT NULL,
                user_agent text
            );
            CREATE INDEX sessions_account ON sessions (account_id);
            CREATE INDEX sessions_expires ON sessions (expires_at);

            -- An OAuth login of an identity with no account yet, waiting for the display name of its new account
            CREATE TABLE signups (
                token_hash text PRIMARY KEY,
                provider text NOT NULL,
                subject text NOT NULL,
                name text NOT NULL,
                email text,
                expires_at timestamptz NOT NULL
            );
        `,
    },
    {
        name: "0003_site",
        sql: `
            -- The accounts in the games: one row per player of a game, its result written when the game ends
            CREATE TABLE game_players (
                -- No foreign key: a player may join before the game's first snapshot
                game_id integer NOT NULL,
                account_id integer NOT NULL REFERENCES accounts ON DELETE CASCADE,
                -- The player's id in the game
                player_id integer NOT NULL,
                race text NOT NULL,
                joined_at timestamptz NOT NULL DEFAULT now(),
                -- From 1, the result (won, lost, gaveUp), and frags, power and islands: null while the game goes on
                rank integer,
                result text,
                stats jsonb,
                ended_at timestamptz,
                PRIMARY KEY (game_id, account_id),
                UNIQUE (game_id, player_id)
            );
            CREATE INDEX game_players_account ON game_players (account_id, joined_at DESC);
            -- One game at a time: an account has at most one game not ended
            CREATE UNIQUE INDEX game_players_current ON game_players (account_id) WHERE result IS NULL;

            -- The messages of the instance to an account: a kind and its parameters, translated when shown
            CREATE TABLE mail (
                id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                account_id integer NOT NULL REFERENCES accounts ON DELETE CASCADE,
                kind text NOT NULL,
                params jsonb NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                read_at timestamptz
            );
            CREATE INDEX mail_account ON mail (account_id, created_at DESC);

            -- The player search: the start of a display name, case ignored
            CREATE INDEX accounts_display_name_prefix ON accounts (lower(display_name) text_pattern_ops);
        `,
    },
    {
        name: "0004_credits",
        sql: `
            -- The credits of the accounts, append-only: the balance is the sum of an account's rows
            CREATE TABLE credit_ledger (
                id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                account_id integer NOT NULL REFERENCES accounts ON DELETE CASCADE,
                -- Earned when positive, spent when negative
                amount integer NOT NULL,
                reason text NOT NULL,
                -- The game the credits came from or went to, if any
                game_id integer,
                created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX credit_ledger_account ON credit_ledger (account_id, created_at DESC);
        `,
    },
    {
        name: "0005_preferences",
        sql: `
            -- The game client's settings and research profiles of an account; no row until it stores any
            CREATE TABLE account_preferences (
                account_id integer PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
                -- The settings flags, each missing one at its default (ClientSettingsSchema)
                settings jsonb NOT NULL,
                -- The research profiles per race, oldest first (ResearchProfilesSchema)
                research_profiles jsonb NOT NULL,
                updated_at timestamptz NOT NULL DEFAULT now()
            );
        `,
    },
];

/**
 * Bring the database's schema up to date: run, in order and each in its own transaction, the migrations it has not
 * had yet
 * @returns the names of the migrations it ran
 */
export async function migrate(db: Db): Promise<string[]> {
    await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
    const ran: string[] = [];
    for (const migration of MIGRATIONS) {
        if (done.has(migration.name)) continue;
        await db.transaction(async (tx) => {
            for (const statement of statements(migration.sql)) await tx.query(statement);
            await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [migration.name]);
        });
        logger.info("migration %s applied", migration.name);
        ran.push(migration.name);
    }
    return ran;
}

/** @returns the statements of a migration: split on the semicolons that end a line, comments dropped */
function statements(sql: string): string[] {
    return sql
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter((s) => s !== "");
}
