import { AccountStore } from "../../db/accountStore.ts";
import { AdminStore } from "../../db/adminStore.ts";
import type { Db } from "../../db/db.ts";

export const ADMIN_USAGE = `Usage: npm run admin -- <command>
  grant <account>   give the admin role to the account (its id, or its display name)
  revoke <account>  take the admin role away
  list              the accounts that have the role (ADMIN_ACCOUNTS names more, without it)
`;

/**
 * Run a command of `npm run admin` on the database: give the admin role to an account or take it away, written to
 * the admin log as done by no admin, or list the accounts that have it
 * @returns what to print, and whether it went through
 */
export async function runAdminCommand(db: Db, args: readonly string[]): Promise<{ ok: boolean; output: string }> {
    const accounts = new AccountStore(db);
    const [command, ...rest] = args;
    if (command === "list" && rest.length === 0) {
        const rows = await db.query<{ id: number; display_name: string }>(
            "SELECT id, display_name FROM accounts WHERE is_admin ORDER BY id",
        );
        const lines = rows.map((r) => `${r.id.toString()}\t${r.display_name}\n`);
        return { ok: true, output: lines.join("") || "no account has the admin role\n" };
    }
    if ((command !== "grant" && command !== "revoke") || rest.length === 0) return { ok: false, output: ADMIN_USAGE };
    const name = rest.join(" ");
    const account = /^\d+$/.test(name)
        ? ((await accounts.byId(Number(name))) ?? (await accounts.byName(name)))
        : await accounts.byName(name);
    if (!account) return { ok: false, output: `no account has the id or the name "${name}"\n` };
    const isAdmin = command === "grant";
    await db.transaction(async (tx) => {
        await accounts.setAdmin(account.id, isAdmin, tx);
        await new AdminStore(db).record(
            null,
            isAdmin ? "grantAdmin" : "revokeAdmin",
            { kind: "account", id: account.id },
            {},
            tx,
        );
    });
    const done = isAdmin ? "now has the admin role" : "no longer has the admin role";
    return { ok: true, output: `${account.displayName} (account ${account.id.toString()}) ${done}\n` };
}
