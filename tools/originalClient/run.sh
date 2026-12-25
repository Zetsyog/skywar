#!/usr/bin/env bash
# Builds the archived Flash game client (archive/client/jeu) in its offline mode and opens it in Ruffle.
# See docs/ORIGINAL_CLIENT.md.
#
# Usage: tools/originalClient/run.sh [play|build|clean] [-- <extra ruffle arguments>]
#   play   (default) build if needed, then open the client
#   build  rebuild the client from scratch
#   clean  delete the cache (toolchain, libraries and build)
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)
archive=$repo/archive
cache=${OPENSKYWAR_ORIGINAL_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/openskywar/original-client}

haxe_url=https://github.com/HaxeFoundation/haxe/releases/download/v2-10/haxe-2.10-linux.tar.gz
haxe_sha256=0b128a3f1fb51a7f2f64a75fa58d67521e31e90fbae7457c094bf68707933d31
# Last commit of Eternaltwin's AlphaBounce libs before the port to Pixi: the original Flash 8 mt libraries.
mtlib_repo=https://gitlab.com/eternaltwin/alphabounce/libs-haxe.git
mtlib_commit=11df69dc4d29f55d75a35afb5000b945a0ec3812

log() { printf '\033[1;34m[original-client]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[original-client]\033[0m %s\n' "$*" >&2; exit 1; }

command=${1:-play}
[[ $# -gt 0 ]] && shift
[[ ${1:-} == -- ]] && shift

if [[ $command == clean ]]; then
    rm -rf "$cache"
    log "removed $cache"
    exit 0
fi
[[ $command == play || $command == build ]] || die "unknown command '$command' (play, build or clean)"
[[ "$(uname -sm)" == "Linux x86_64" ]] || die "only x86_64 Linux is supported (Haxe 2.10 ships a 32-bit Linux binary)"
[[ -d $archive/client/jeu/src ]] || die "archive/client/jeu not found"
for tool in curl git node patch sha256sum tar; do
    command -v "$tool" >/dev/null || die "missing tool: $tool"
done

# --- Tools: 32-bit libc and zlib for Haxe, and Ruffle. From Nix when available, otherwise from the system. ---
haxe_dir=$cache/haxe-2.10-linux
haxe_loader=()
ruffle=${RUFFLE:-}
if command -v nix >/dev/null; then
    nix_out() { nix --option warn-dirty false build --no-link --print-out-paths --inputs-from "$repo" "nixpkgs#$1" | tail -n 1; }
    log "resolving 32-bit glibc, zlib and Ruffle with Nix (first run downloads them)"
    glibc=$(nix_out pkgsi686Linux.glibc.out)
    zlib=$(nix_out pkgsi686Linux.zlib.out)
    haxe_loader=("$glibc/lib/ld-linux.so.2" --library-path "$glibc/lib:$zlib/lib")
    [[ -n $ruffle ]] || ruffle="$(nix_out ruffle)/bin/ruffle"
else
    [[ -e /lib/ld-linux.so.2 ]] || die "no 32-bit libc: install Nix, or 32-bit glibc and zlib (Debian: libc6:i386 zlib1g:i386)"
    [[ -n $ruffle ]] || ruffle=$(command -v ruffle) || die "Ruffle not found: put it on PATH or set RUFFLE=/path/to/ruffle"
fi
haxe() { HAXE_LIBRARY_PATH="$haxe_dir/std:." "${haxe_loader[@]}" "$haxe_dir/haxe" "$@"; }

# --- Downloads, cached. ---
mkdir -p "$cache"
if [[ ! -x $haxe_dir/haxe ]]; then
    log "downloading Haxe 2.10"
    curl -fsSL -o "$cache/haxe.tar.gz" "$haxe_url"
    echo "$haxe_sha256  $cache/haxe.tar.gz" | sha256sum -c --quiet - || die "Haxe archive checksum mismatch"
    tar -xzf "$cache/haxe.tar.gz" -C "$cache"
    rm "$cache/haxe.tar.gz"
fi
mtlib=$cache/mt-libs
if [[ "$(git -C "$mtlib" rev-parse HEAD 2>/dev/null)" != "$mtlib_commit" ]]; then
    log "fetching the original mt libraries"
    rm -rf "$mtlib"
    git init -q "$mtlib"
    git -C "$mtlib" fetch -q --depth 1 "$mtlib_repo" "$mtlib_commit"
    git -C "$mtlib" checkout -q FETCH_HEAD
fi

# --- Build: copy the sources, patch the copy, compile. archive/ itself is never modified. ---
build=$cache/build
run=$cache/run
if [[ $command == build || ! -f $run/swf/client.swf ]]; then
    log "building the client"
    rm -rf "$build"
    mkdir -p "$build/src"
    cp -r "$archive/client/jeu/src" "$build/src/jeu"
    cp -r "$archive/com" "$build/src/com"
    patch -s -p1 -d "$build/src/jeu" <"$here/api-dev-mode.patch"
    # swfmake (Motion Twin's unreleased tool) merged base.swf into the output: link it as a second library instead.
    node "$here/unswf.mjs" "$archive/client/jeu/swf/gfx.swf" "$build/gfx.swf"
    node "$here/unswf.mjs" "$archive/client/jeu/swf/base.swf" "$build/base-full.swf"
    # base.swf repeats some gfx.swf symbols, a few as placeholders: keep only the gfx.swf ones.
    node "$here/dropexports.mjs" "$build/base-full.swf" "$build/gfx.swf" "$build/base.swf"
    # Haxe 2 looks swf libraries up through the class paths, so they are given relative to the build directory.
    cat >"$build/client.hxml" <<EOF
-swf-version 8
-swf client.swf
-swf-lib gfx.swf
-swf-lib base.swf
-main Manager
-cp src/jeu
-cp src/com
-cp $here/overlay
-cp $mtlib
--flash-strict
--no-traces
EOF
    (cd "$build" && haxe client.hxml)
    rm -rf "$run"
    mkdir -p "$run/swf"
    cp "$build/client.swf" "$run/swf/"
    # The building panel loads ../img/img<id>.jpg relative to the movie.
    cp -r "$archive/web/www/gfx/buildings" "$run/img"
    log "built $run/swf/client.swf"
fi

[[ $command == play ]] || exit 0
log "opening the client in Ruffle"
cd "$run/swf"
exec "$ruffle" --filesystem-access-mode allow --base "file://$run/swf/" \
    -PraceId=0 -Pgame=0 -Pversion=1 -Pk=local "$@" "$run/swf/client.swf"
