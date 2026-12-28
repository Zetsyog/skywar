# The OpenSkyWar server, with the built website and game client next to it:
#   bin/openskywar-server    the server (NODE_ENV=production by default)
#   bin/openskywar-admin     npm run admin: grant, revoke, list
#   bin/openskywar-migrate   npm run db:migrate
#   share/openskywar/web     web/dist, served at /
#   share/openskywar/client  client/dist, served at /play/
#
# npmDepsHash follows package-lock.json: after a change of the lock, set it to lib.fakeHash, run
# nix build .#openskywar, and copy the hash it prints (docs/DEVELOPMENT.md).
{
  lib,
  buildNpmPackage,
  nodejs_24,
  makeWrapper,
}:

buildNpmPackage {
  pname = "openskywar";
  version = (lib.importJSON ../server/package.json).version;

  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.json
      ../package-lock.json
      ../tsconfig.base.json
      ../tsconfig.json
      ../common
      ../engine
      ../server
      ../client
      ../web
    ];
  };

  nodejs = nodejs_24;
  npmDepsHash = "sha256-QowjS+EUvUYtV0qMoNpw6puQ0hUKtlyPY1dD6BChJlU=";

  env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
  nativeBuildInputs = [ makeWrapper ];

  # npm run build: common, engine, server, client, web
  installPhase = ''
    runHook preInstall

    lib=$out/lib/openskywar
    mkdir -p $lib $out/share/openskywar $out/bin
    cp -r web/dist $out/share/openskywar/web
    cp -r client/dist $out/share/openskywar/client

    # The server's production dependencies only, from the npm cache the build used
    rm -rf node_modules */node_modules
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
      --workspace=server --workspace=engine --workspace=common
    cp -r package.json node_modules $lib/
    for ws in common engine server; do
      mkdir -p $lib/$ws
      cp -r $ws/package.json $ws/dist $lib/$ws/
      if [ -d $ws/node_modules ]; then cp -r $ws/node_modules $lib/$ws/; fi
    done

    for cmd in server:index admin:bin/admin migrate:bin/migrate; do
      makeWrapper ${lib.getExe nodejs_24} $out/bin/openskywar-''${cmd%%:*} \
        --add-flags $lib/server/dist/''${cmd#*:}.js \
        --set-default NODE_ENV production
    done

    runHook postInstall
  '';

  meta = {
    description = "OpenSkyWar: the server of the strategy game, with its website and game client";
    homepage = "https://github.com/Zetsyog/skywar";
    # CC BY-NC-SA 4.0 (LICENSE.md): not set here, since nixpkgs counts it unfree and would refuse to build it
    # without allowUnfree
    mainProgram = "openskywar-server";
    platforms = lib.platforms.linux ++ lib.platforms.darwin;
  };
}
