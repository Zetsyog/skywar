# services.openskywar: the server as a systemd service, its PostgreSQL database, and an nginx virtual host that
# serves the website and the game client and passes /api to the server. docs/HOSTING.md has an example.
self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.services.openskywar;
  inherit (lib)
    mkEnableOption
    mkIf
    mkMerge
    mkOption
    mkPackageOption
    optionalAttrs
    types
    ;

  environment = {
    NODE_ENV = "production";
    PORT = toString cfg.port;
    PUBLIC_URL = cfg.publicUrl;
    # nginx is in front: the login rate limit reads X-Forwarded-For
    TRUST_PROXY = "1";
    # The journal keeps stdout
    LOG_FILE = "0";
  }
  // optionalAttrs cfg.database.createLocally {
    # The Unix socket, with peer authentication as the service's user
    DATABASE_URL = "postgresql://${cfg.user}@/${cfg.database.name}?host=/run/postgresql";
  }
  // cfg.settings;

  # openskywar-admin with the service's settings, run as its user: sudo openskywar-admin list
  admin = pkgs.writeShellScriptBin "openskywar-admin" ''
    set -a
    ${lib.toShellVars environment}
    ${lib.optionalString (cfg.environmentFile != null) ''
      if [ -r ${lib.escapeShellArg cfg.environmentFile} ]; then . ${lib.escapeShellArg cfg.environmentFile}; fi
    ''}
    set +a
    if [ "$(id -un)" != ${lib.escapeShellArg cfg.user} ]; then
      exec ${lib.getExe' pkgs.util-linux "runuser"} -u ${lib.escapeShellArg cfg.user} --preserve-environment -- \
        ${cfg.package}/bin/openskywar-admin "$@"
    fi
    exec ${cfg.package}/bin/openskywar-admin "$@"
  '';

  share = "${cfg.package}/share/openskywar";
  # /play/ needs a root whose play/ is the client: alias and try_files do not go together in nginx
  playRoot = pkgs.linkFarm "openskywar-play" [
    {
      name = "play";
      path = "${share}/client";
    }
  ];
in
{
  options.services.openskywar = {
    enable = mkEnableOption "OpenSkyWar, the strategy game server and its website";

    package = mkOption {
      type = types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.openskywar;
      defaultText = lib.literalExpression "openskywar.packages.\${system}.openskywar";
      description = "The OpenSkyWar package.";
    };

    domain = mkOption {
      type = types.str;
      example = "skywar.example.org";
      description = "The domain of the instance: the nginx virtual host, and the public URL by default.";
    };

    publicUrl = mkOption {
      type = types.str;
      default = "https://${cfg.domain}";
      defaultText = lib.literalExpression ''"https://''${config.services.openskywar.domain}"'';
      description = "The address players open: the OAuth redirects, the cookies, the CSRF check (PUBLIC_URL).";
    };

    port = mkOption {
      type = types.port;
      default = 3000;
      description = "The port the server listens on, on every address: keep it closed in the firewall.";
    };

    user = mkOption {
      type = types.str;
      default = "openskywar";
      description = "The user the server runs as, and its PostgreSQL role with a local database.";
    };

    settings = mkOption {
      type = types.attrsOf types.str;
      default = { };
      example = {
        ADMIN_ACCOUNTS = "github:123456";
        GAME_POOL = "50";
        SETTLE_TIMEOUT = "60";
      };
      description = ''
        Environment variables of the server (server/.env.example lists them). Not for secrets: they end up in the
        Nix store. Put the OAuth secrets in environmentFile.
      '';
    };

    environmentFile = mkOption {
      type = types.nullOr types.path;
      default = null;
      example = "/run/secrets/openskywar.env";
      description = ''
        A file of VARIABLE=value lines read by the service, for the secrets: the OAuth client ids and secrets, and a
        DATABASE_URL with a password if the database is elsewhere.
      '';
    };

    database = {
      createLocally = mkOption {
        type = types.bool;
        default = true;
        description = ''
          Run PostgreSQL on this host with a database and a role for the server, reached through the Unix socket.
          Otherwise set DATABASE_URL in environmentFile.
        '';
      };
      name = mkOption {
        type = types.str;
        default = "openskywar";
        description = "The database's name, with a local database.";
      };
    };

    nginx = {
      enable = mkOption {
        type = types.bool;
        default = true;
        description = ''
          An nginx virtual host for the domain: the website at /, the game at /play/, the server at /api. Turn it
          off to bring another proxy (docs/HOSTING.md says what it must do).
        '';
      };
      https = mkOption {
        type = types.bool;
        default = true;
        description = "Get a Let's Encrypt certificate (security.acme must be set up) and redirect to HTTPS.";
      };
    };
  };

  config = mkIf cfg.enable (mkMerge [
    {
      users.users.${cfg.user} = {
        isSystemUser = true;
        group = cfg.user;
      };
      users.groups.${cfg.user} = { };

      environment.systemPackages = [ admin ];

      systemd.services.openskywar = {
        description = "OpenSkyWar server";
        wantedBy = [ "multi-user.target" ];
        after = [ "network.target" ] ++ lib.optional cfg.database.createLocally "postgresql.service";
        requires = lib.optional cfg.database.createLocally "postgresql.service";
        inherit environment;
        serviceConfig = {
          ExecStart = lib.getExe cfg.package;
          User = cfg.user;
          Group = cfg.user;
          EnvironmentFile = lib.optional (cfg.environmentFile != null) cfg.environmentFile;
          WorkingDirectory = "/var/lib/openskywar";
          StateDirectory = "openskywar";
          Restart = "on-failure";
          RestartSec = 5;
          # The running games are saved on SIGTERM: give them the time
          TimeoutStopSec = 30;

          NoNewPrivileges = true;
          PrivateTmp = true;
          PrivateDevices = true;
          ProtectSystem = "strict";
          ProtectHome = true;
          ProtectKernelTunables = true;
          ProtectKernelModules = true;
          ProtectControlGroups = true;
          RestrictAddressFamilies = [
            "AF_INET"
            "AF_INET6"
            "AF_UNIX"
          ];
          RestrictNamespaces = true;
          LockPersonality = true;
          SystemCallArchitectures = "native";
        };
      };
    }

    (mkIf cfg.database.createLocally {
      services.postgresql = {
        enable = true;
        ensureDatabases = [ cfg.database.name ];
        ensureUsers = [
          {
            name = cfg.user;
            ensureDBOwnership = cfg.database.name == cfg.user;
          }
        ];
      };
      assertions = [
        {
          assertion = cfg.database.name == cfg.user;
          message = "services.openskywar: with database.createLocally, database.name must be the same as user";
        }
      ];
    })

    (mkIf cfg.nginx.enable {
      services.nginx = {
        enable = true;
        recommendedProxySettings = true;
        recommendedGzipSettings = true;
        virtualHosts.${cfg.domain} = {
          enableACME = cfg.nginx.https;
          forceSSL = cfg.nginx.https;
          root = "${share}/web";
          extraConfig = ''
            error_page 502 503 504 /error.html;
          '';
          locations = {
            # A page of the website: it routes in the browser
            "/" = {
              tryFiles = "$uri /index.html";
              extraConfig = ''
                add_header Cache-Control "no-cache";
              '';
            };
            "/assets/".tryFiles = "$uri =404";
            "/play/" = {
              root = playRoot;
              tryFiles = "$uri /play/index.html";
              extraConfig = ''
                add_header Cache-Control "no-cache";
              '';
            };
            "/play/assets/" = {
              root = playRoot;
              tryFiles = "$uri =404";
            };
            # What Vite names a built chunk, index-<hash>.js: kept by the browser. Quoted for the braces.
            "~ \"^/assets/.+-[A-Za-z0-9_-]{8,}\\.(js|css)$\"".extraConfig = ''
              add_header Cache-Control "public, max-age=31536000, immutable";
            '';
            "~ \"^/play/assets/.+-[A-Za-z0-9_-]{8,}\\.(js|css)$\"" = {
              root = playRoot;
              extraConfig = ''
                add_header Cache-Control "public, max-age=31536000, immutable";
              '';
            };
            "= /error.html".extraConfig = "internal;";
            # The trailing slash strips /api: the server's routes are at /
            "/api/" = {
              proxyPass = "http://127.0.0.1:${toString cfg.port}/";
              extraConfig = ''
                # The game's event streams pass as they come
                proxy_buffering off;
                proxy_read_timeout 1h;
              '';
            };
          };
        };
      };
    })
  ]);
}
