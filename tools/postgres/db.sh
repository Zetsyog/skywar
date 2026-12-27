#!/usr/bin/env bash
# A local PostgreSQL for development, in .postgres/ at the root of the repository (git-ignored), from the Nix
# devshell's postgresql. It listens on localhost only, port 5433 (next to a system PostgreSQL on 5432), and trusts
# local connections: for development only.
#
# Usage: tools/postgres/db.sh [start|stop|status|reset]
#   start   create the cluster and the skywar database if needed, then start it
#   stop    stop it
#   status  say whether it runs
#   reset   stop it and delete it, with every game in it
#
# Then set in server/.env:  DATABASE_URL=postgres://skywar@localhost:5433/skywar
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)
data=$repo/.postgres
port=5433

if ! command -v pg_ctl >/dev/null; then
    echo "pg_ctl not found: run this in the Nix devshell (nix develop), which provides PostgreSQL" >&2
    exit 1
fi

running() { pg_ctl -D "$data" status >/dev/null 2>&1; }

case ${1:-start} in
start)
    if [[ ! -d $data ]]; then
        initdb -D "$data" --username=skywar --auth=trust --encoding=UTF8 --no-locale >/dev/null
        echo "created the cluster in $data"
    fi
    if running; then
        echo "PostgreSQL already runs on port $port"
    else
        # The socket goes in the data directory too, so nothing is written outside it
        pg_ctl -D "$data" -l "$data/server.log" -o "-p $port -k $data -c listen_addresses=localhost" -w start >/dev/null
        echo "PostgreSQL runs on port $port (log: $data/server.log)"
    fi
    if ! psql -h localhost -p "$port" -U skywar -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'skywar'" | grep -q 1; then
        createdb -h localhost -p "$port" -U skywar skywar
        echo "created the skywar database"
    fi
    echo "DATABASE_URL=postgres://skywar@localhost:$port/skywar"
    ;;
stop)
    if running; then pg_ctl -D "$data" -w stop >/dev/null && echo "PostgreSQL stopped"; else echo "PostgreSQL does not run"; fi
    ;;
status)
    if running; then echo "PostgreSQL runs on port $port"; else echo "PostgreSQL does not run"; exit 3; fi
    ;;
reset)
    if running; then pg_ctl -D "$data" -w stop >/dev/null; fi
    rm -rf "$data"
    echo "deleted $data"
    ;;
*)
    sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
