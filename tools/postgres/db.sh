#!/usr/bin/env bash
# A local PostgreSQL for development, in .postgres/ at the root of the repository (git-ignored), from the Nix
# devshell's postgresql. It listens on localhost only, port 5433 (next to a system PostgreSQL on 5432), and trusts
# local connections: for development only.
#
# Usage: tools/postgres/db.sh [start|stop|status|reset|run]
#   start   create the cluster and the skywar database if needed, then start it
#   stop    stop it
#   status  say whether it runs
#   reset   stop it and delete it, with every game and account in it
#   run     create it if needed and run it in the foreground until killed (the end-to-end tests)
#
# Then set in server/.env:  DATABASE_URL=postgres://skywar@localhost:5433/skywar
# SKYWAR_PG_DIR and SKYWAR_PG_PORT put another cluster elsewhere, as the end-to-end tests do.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)
data=$(realpath -m "${SKYWAR_PG_DIR:-$repo/.postgres}")
port=${SKYWAR_PG_PORT:-5433}

if ! command -v pg_ctl >/dev/null; then
    echo "pg_ctl not found: run this in the Nix devshell (nix develop), which provides PostgreSQL" >&2
    exit 1
fi

running() { pg_ctl -D "$data" status >/dev/null 2>&1; }

create_cluster() {
    if [[ ! -d $data ]]; then
        mkdir -p "$(dirname "$data")"
        initdb -D "$data" --username=skywar --auth=trust --encoding=UTF8 --no-locale >/dev/null
        echo "created the cluster in $data"
    fi
}

create_database() {
    if ! psql -h localhost -p "$port" -U skywar -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'skywar'" | grep -q 1; then
        createdb -h localhost -p "$port" -U skywar skywar
        echo "created the skywar database"
    fi
}

case ${1:-start} in
start)
    create_cluster
    if running; then
        echo "PostgreSQL already runs on port $port"
    else
        # The socket goes in the data directory too, so nothing is written outside it
        pg_ctl -D "$data" -l "$data/server.log" -o "-p $port -k $data -c listen_addresses=localhost" -w start >/dev/null
        echo "PostgreSQL runs on port $port (log: $data/server.log)"
    fi
    create_database
    echo "DATABASE_URL=postgres://skywar@localhost:$port/skywar"
    ;;
run)
    create_cluster
    postgres -D "$data" -p "$port" -k "$data" -c listen_addresses=localhost &
    pid=$!
    trap 'kill -INT $pid 2>/dev/null; wait $pid' INT TERM EXIT
    until pg_isready -q -h localhost -p "$port"; do sleep 0.2; done
    create_database
    echo "PostgreSQL runs on port $port until killed"
    wait $pid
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
    sed -n '2,14p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
