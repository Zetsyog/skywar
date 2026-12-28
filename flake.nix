{
  description = "OpenSkyWar: the server, its NixOS module and the development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      ...
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
        nodejs = pkgs.nodejs_24;
      in
      {
        # nix build: the server with the website and the game client (nix/package.nix)
        packages = rec {
          openskywar = pkgs.callPackage ./nix/package.nix { };
          default = openskywar;
        };

        # nix flake check: the NixOS module in a VM (nix/test.nix)
        checks = pkgs.lib.optionalAttrs pkgs.stdenv.isLinux {
          nixos = import ./nix/test.nix { inherit pkgs self; };
        };

        devShells.default = pkgs.mkShell {
          packages = [
            nodejs
            pkgs.typescript-language-server
            pkgs.git
            # npm run db:start (tools/postgres/db.sh)
            pkgs.postgresql_17
          ];

          # Browsers for the end-to-end tests. @playwright/test in package.json must stay at the same
          # version as playwright-driver here (nix eval --inputs-from . nixpkgs#playwright-driver.version).
          PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers;
          PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";

          shellHook = ''
            export PATH="$PWD/node_modules/.bin:$PATH"
            if [[ $- == *i* ]]; then
              echo "OpenSkyWar devshell - node $(node --version)"
              echo "  npm install      install all workspaces"
              echo "  npm run dev      start server (:3000) and client (:5173)"
              echo "  npm test         run unit tests"
              echo "  npm run test:e2e run browser tests"
              echo "  npm run check    typecheck + lint + test"
              echo "  npm run db:start local PostgreSQL for the games (then DATABASE_URL in server/.env)"
            fi
          '';
        };

        formatter = pkgs.nixfmt-rfc-style;
      }
    )
    // {
      # services.openskywar (nix/module.nix; docs/HOSTING.md)
      nixosModules = rec {
        openskywar = import ./nix/module.nix self;
        default = openskywar;
      };
    };
}
