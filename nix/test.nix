# nix flake check: a VM with services.openskywar, its PostgreSQL and nginx, answering the website, the game and
# the API, and the error page while the server is stopped
{ pkgs, self }:

pkgs.testers.runNixOSTest {
  name = "openskywar";

  nodes.machine = {
    imports = [ self.nixosModules.default ];
    services.openskywar = {
      enable = true;
      domain = "localhost";
      publicUrl = "http://localhost";
      nginx.https = false;
    };
    virtualisation.memorySize = 2048;
  };

  testScript = ''
    machine.wait_for_unit("openskywar.service")
    machine.wait_for_unit("nginx.service")
    machine.wait_until_succeeds("curl -sf http://localhost/api/health | grep -q ok")

    with subtest("the website, the game and the API"):
        machine.succeed("curl -sf http://localhost/ | grep -q 'src=\"/assets/index-'")
        machine.succeed("curl -sf http://localhost/players | grep -q 'src=\"/assets/index-'")
        machine.succeed("curl -sf http://localhost/play/1 | grep -q 'src=\"/play/assets/index-'")
        script = machine.succeed("curl -sf http://localhost/play/1 | grep -o '/play/assets/index-[^\"]*\\.js'").strip()
        machine.succeed(f"curl -sfI http://localhost{script} | grep -qi 'cache-control: public, max-age=31536000, immutable'")
        machine.succeed("curl -sf http://localhost/api/auth/providers")
        assert machine.succeed("curl -s -o /dev/null -w '%{http_code}' http://localhost/api/me") == "401"
        assert machine.succeed("curl -s -o /dev/null -w '%{http_code}' http://localhost/assets/gone.png") == "404"

    with subtest("the admin command, as the service's user"):
        machine.succeed("openskywar-admin list | grep -q 'no account has the admin role'")

    with subtest("the error page while the server is down"):
        machine.systemctl("stop openskywar.service")
        machine.succeed("curl -s http://localhost/api/health | grep -q 'No answer'")
        machine.succeed("curl -sf http://localhost/assets/error_top.png -o /dev/null")
        machine.systemctl("start openskywar.service")
        machine.wait_until_succeeds("curl -sf http://localhost/api/health | grep -q ok")
        machine.succeed("journalctl -u openskywar.service | grep -q 'game(s) restored from the database'")
  '';
}
