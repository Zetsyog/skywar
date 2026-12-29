# Hosting an instance

An OpenSkyWar instance is one server process and a PostgreSQL database. The server runs the games and serves the
website, the game client and the API, all from one domain. This guide covers two setups:

- [Docker](#docker): `docker compose` with the server, PostgreSQL and Caddy, which gets the HTTPS certificate;
- [NixOS](#nixos): a module with the server as a systemd service, PostgreSQL and nginx.

Both need:

- a domain whose DNS points at the host, with ports 80 and 443 open;
- at least one [login provider](#login-providers): Discord, GitHub, Google or any OpenID Connect server. There are
  no passwords yet, so without a provider nobody can log in;
- a small machine: one process holds about 2,500 players ([PLATFORM.md](PLATFORM.md#cheap-fixes)), and 1 GB of
  memory is plenty for a few hundred.

Every setting is an environment variable. [`server/.env.example`](../server/.env.example) lists them all, with their
defaults. A wrong value stops the server on start, with a message that names the variable.

## Docker

```sh
git clone https://github.com/Zetsyog/skywar.git openskywar
cd openskywar/deploy/docker
cp .env.example .env
```

Fill in `.env`:

- `DOMAIN`: the domain, e.g. `skywar.example.org`;
- `POSTGRES_PASSWORD`: letters and digits only, since it goes into a URL (`openssl rand -hex 24`);
- the variables of your [login providers](#login-providers);
- `ADMIN_ACCOUNTS`, to choose [the first admin](#the-first-admin).

Then build and start it:

```sh
docker compose up -d --build
docker compose logs -f server
```

The server's log says which logins are on (`login with: github, discord`). Open `https://<DOMAIN>`.

[`compose.yaml`](../deploy/docker/compose.yaml) runs three containers:

- `server`: the image of the [`Dockerfile`](../Dockerfile). It serves the website at `/`, the game at `/play/` and
  the API at `/api/` (`STATIC_DIR`), and logs to stdout. It is not published on the host: Caddy reaches it.
- `postgres`: PostgreSQL 17, its data in the `postgres` volume.
- `caddy`: HTTPS for `DOMAIN` (Let's Encrypt), in front of the server. While the server is down (an update, a
  restart), Caddy shows the site's error panel (`web/public/error.html`) instead of a bare 502.

Any other variable of `server/.env.example` (`GAME_POOL`, `LOG_LEVEL`, ...) goes in `.env` too. For
example, `SETTLE_TIMEOUT` is how many minutes a player has to choose an island before they lose their seat (30, or 0
for no limit). To use another proxy
instead of Caddy, see [Your own proxy](#your-own-proxy).

## NixOS

The flake has the package (`packages.<system>.openskywar`) and the module (`nixosModules.default`). In your system
flake:

```nix
{
  inputs.openskywar.url = "github:Zetsyog/skywar";

  outputs =
    { nixpkgs, openskywar, ... }:
    {
      nixosConfigurations.myhost = nixpkgs.lib.nixosSystem {
        modules = [
          openskywar.nixosModules.default
          ./configuration.nix
        ];
      };
    };
}
```

And in `configuration.nix`:

```nix
{
  services.openskywar = {
    enable = true;
    domain = "skywar.example.org";
    settings.ADMIN_ACCOUNTS = "github:123456";
    # The login providers' ids and secrets, as VARIABLE=value lines, readable by root only
    environmentFile = "/run/secrets/openskywar.env";
  };

  security.acme = {
    acceptTerms = true;
    defaults.email = "you@example.org";
  };
  networking.firewall.allowedTCPPorts = [ 80 443 ];
}
```

The module sets up:

- the `openskywar` systemd service, running as the `openskywar` user. It logs to the journal
  (`journalctl -u openskywar`).
- a local PostgreSQL with an `openskywar` database, reached through its socket (`database.createLocally`, on by
  default). For a database elsewhere, turn it off and put `DATABASE_URL` in `environmentFile`.
- an nginx virtual host with a Let's Encrypt certificate (`nginx.enable` and `nginx.https`, both on by default).
  nginx serves the website and the game itself and passes `/api/` to the server. It shows the error panel while the
  server is down.
- the `openskywar-admin` command, with the service's settings (`sudo openskywar-admin list`).

`settings` ends up in the Nix store, which anyone on the host can read. Keep secrets in `environmentFile` (with
sops-nix, agenix or a file you copy by hand). The server listens on port 3000 on every address (`port`); the NixOS
firewall keeps that port closed unless you open it.

## Login providers

Each provider is on when all of its variables are set. If only some of them are set, the server refuses to start.
Register an app at each provider you want, with this redirect URI:

```
https://<DOMAIN>/api/auth/callback/<discord|github|google|oidc>
```

- **Discord**: in the [Developer Portal](https://discord.com/developers/applications), create a New Application.
  Under OAuth2, add the redirect, then copy the Client ID and reset the Client Secret into `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET`. The server asks for the `identify` and `email` scopes.
- **GitHub**: under Settings, Developer settings, create a new **OAuth App** (not a GitHub App). Set the Homepage URL
  to `https://<DOMAIN>` and the Authorization callback URL to the redirect. Copy the Client ID and a newly generated
  client secret into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.
- **Google**: in the [Google Cloud console](https://console.cloud.google.com/apis/credentials), set up the OAuth
  consent screen (External), then create credentials: an OAuth client ID of type Web application, with the redirect
  among its Authorized redirect URIs. Copy the id and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **OpenID Connect** (Keycloak, Authentik, Authelia, ...): create a confidential client with the redirect, allowed to
  use the `openid`, `profile` and `email` scopes.
    - `OIDC_ISSUER` is its issuer URL: the one under which `/.well-known/openid-configuration` answers (for Keycloak,
      `https://id.example.org/realms/<realm>`).
    - `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` are its credentials.
    - `OIDC_NAME` is the text of the login button.

A player who logs in for the first time chooses a display name. Their account can then link the other providers in
its settings.

## The first admin

Admins have the `/admin` page: accounts and bans, games, chat reports and the log. There are two ways to name the
first one:

- **`ADMIN_ACCOUNTS`** lists admins, separated by commas. Each entry is an email that a provider verified, or a
  provider and the account's id there, as `provider:subject`. On GitHub, the subject is the numeric user id:
  `https://api.github.com/users/<login>` gives it. Whoever logs in with such an identity is an admin for as long as
  the variable names them.
- **The admin command** gives the role to an account that already exists, by its name or id, and keeps it in the
  database. Log in once, then run:
    - Docker: `docker compose exec server skywar-admin grant <name>`;
    - NixOS: `sudo openskywar-admin grant <name>`.

    `list` shows who has the role, and `revoke <name>` takes it away. Each of these actions is written to the admin
    log.

## Backups

Everything is in the database: accounts, games, chat, fights, results and mail. While it runs, the server saves
each game that changed at most every `SAVE_INTERVAL` seconds (60), and it saves them all when it stops. A dump of
the database is therefore a full backup.

Docker:

```sh
docker compose exec -T postgres pg_dump -U skywar -Fc skywar > skywar-$(date +%F).dump
# Restore, the server stopped:
docker compose stop server
docker compose exec -T postgres pg_restore -U skywar -d skywar --clean --if-exists < skywar-2026-12-28.dump
docker compose start server
```

NixOS: `services.postgresqlBackup = { enable = true; databases = [ "openskywar" ]; };` writes a dump every night
to `/var/backup/postgresql`. To restore one:

```sh
sudo systemctl stop openskywar
zcat /var/backup/postgresql/openskywar.sql.gz | sudo -u postgres psql -d openskywar
sudo systemctl start openskywar
```

Drop and recreate the database first if it is not empty. Copy the dumps off the host as well.

## Updates

- Docker: `git pull`, then `docker compose up -d --build`.
- NixOS: `nix flake update openskywar`, then `nixos-rebuild switch`.

The server saves every game when it stops, brings the database up to date when it starts (migrations), and then
picks the games up again where they were. Players see the error panel for the few seconds it takes.

Updates normally keep running games. One exception: if a release changes the format of the saved games (the
engine's `STATE_VERSION`), the games saved in the old format are no longer restored after the update. They stay in
the database, but they stop. The server logs each game it skips, and the release notes say when this happens. Do
such an update when no game is running.

## Logs and health

- Docker: `docker compose logs server`. NixOS: `journalctl -u openskywar`. `LOG_LEVEL` sets how much the server
  logs (`info` in production; `debug` for more).
- `GET /api/health` answers `{"status":"ok"}` while the server runs. The Docker image uses it for its healthcheck.

## Your own proxy

With the Docker image, or with `STATIC_DIR` set, the server serves everything itself. Point the proxy at port 3000,
pass every path as it is, and make sure that:

- the proxy does not buffer responses, so that the `text/event-stream` answers under `/api/game/<id>/events` reach
  the players as they come. Allow those connections to stay open for a long time;
- the proxy sends `X-Forwarded-For`, and `TRUST_PROXY` is the number of proxies the requests pass through (the image
  sets 1). The login rate limit counts by that address. A Cloudflare tunnel that points straight at port 3000 is one
  proxy. With a tunnel in front of Caddy or nginx, set 2, and have that proxy add to the `X-Forwarded-For` it receives
  instead of replacing it (Caddy: `trusted_proxies`);
- `PUBLIC_URL` is the `https://` address players open. The OAuth redirects, the `Secure` cookie flag and the CSRF
  check depend on it.

Without `STATIC_DIR`, as the NixOS module runs it, the server answers only the API, at `/`. The proxy then has to:

- serve the package's `share/openskywar/web` at `/`, answering every page that is not a file with its `index.html`;
- serve `share/openskywar/client` at `/play/`, in the same way with its own `index.html`;
- pass `/api/` to the server with the `/api` prefix removed.

[`nix/module.nix`](../nix/module.nix) has the nginx version of this, error page included.

## Modified versions

The code is under the [GNU AGPL](../LICENSE). If you run an instance of an unmodified release, you have nothing
more to do. If you change the code and players use your instance, the AGPL (section 13) requires you to offer them
the source of your version: publish it, for example as a public fork, and link to it from the site.

The original game's pictures, fonts and texts are not under the AGPL, and OpenSkyWar gives you no license to them
([LICENSE-ASSETS.md](../LICENSE-ASSETS.md)).
