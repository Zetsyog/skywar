#!/usr/bin/env bash
# Exports the fonts, bitmaps, shapes and sprites of the original game client's SWFs (archive/client/jeu/swf)
# with JPEXS FFDec, then compares them with client/public/assets. See docs/ASSETS.md.
#
# Usage: tools/originalAssets/extract.sh [export|compare|styles|fonts|fight|clean]
#   export   (default) export the SWFs if needed, then run compare
#   compare  print where each file of client/public/assets comes from (needs a previous export)
#   styles   print the text fields of every exported symbol: font, size, colour, bounds
#   fonts    convert the embedded fonts to WOFF2 in client/public/assets/font/original (needs an export)
#   fight    copy the fight replay's island icons (mcIconesBatiments) to client/public/assets/fight (needs an export)
#   clean    delete the cache
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)
cache=${OPENSKYWAR_ASSETS_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/openskywar/original-assets}

ffdec_version=26.6.0
ffdec_url=https://github.com/jindrapetrik/jpexs-decompiler/releases/download/version$ffdec_version/ffdec_$ffdec_version.zip
ffdec_sha256=91ca988d223ba111e0c73b70b2c4929e1d042083cae9c5be13bf605c5f5c2615
swfs=(gfx base)

log() { printf '\033[1;34m[original-assets]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[original-assets]\033[0m %s\n' "$*" >&2; exit 1; }

command=${1:-export}
case $command in
    clean)
        rm -rf "$cache"
        log "removed $cache"
        exit 0
        ;;
    compare) exec node "$here/compare.ts" "$cache" ;;
    styles) exec node "$here/styles.ts" "$cache" ;;
    fight)
        [[ -f $cache/svg/gfx/.done && -f $cache/png/gfx/.done ]] || die "run the export first"
        exec node "$here/fight.ts" "$cache"
        ;;
    fonts)
        [[ -f $cache/svg/gfx/.done ]] || die "run the export first"
        command -v nix >/dev/null || die "fonts needs Nix (for Python with fontTools and brotli)"
        nix_out() { nix --option warn-dirty false build --no-link --print-out-paths --inputs-from "$repo" "nixpkgs#$1" | tail -n 1; }
        python=$(nix_out python3)
        site=$(echo "$python"/lib/python3.*/site-packages)
        site=${site#"$python"}
        PYTHONPATH="$(nix_out python3Packages.fonttools)$site:$(nix_out python3Packages.brotli)$site" \
            exec "$python/bin/python3" "$here/fonts.py" "$cache" "$repo/client/public/assets/font/original"
        ;;
    export) ;;
    *) die "unknown command '$command' (export, compare, styles, fonts, fight or clean)" ;;
esac

for tool in curl node sha256sum unzip; do
    command -v "$tool" >/dev/null || die "missing tool: $tool"
done

# --- Java for FFDec: from Nix when available, otherwise from the system. ---
java=${JAVA:-}
if [[ -z $java ]]; then
    if command -v nix >/dev/null; then
        log "resolving a Java runtime with Nix (first run downloads it)"
        java="$(nix --option warn-dirty false build --no-link --print-out-paths --inputs-from "$repo" nixpkgs#jre | tail -n 1)/bin/java"
    else
        java=$(command -v java) || die "Java not found: install Nix, put java on PATH or set JAVA=/path/to/java"
    fi
fi

# --- FFDec, cached. ---
mkdir -p "$cache"
ffdec=$cache/ffdec-$ffdec_version/ffdec-cli.jar
if [[ ! -f $ffdec ]]; then
    log "downloading JPEXS FFDec $ffdec_version"
    curl -fsSL -o "$cache/ffdec.zip" "$ffdec_url"
    echo "$ffdec_sha256  $cache/ffdec.zip" | sha256sum -c --quiet - || die "FFDec archive checksum mismatch"
    unzip -q -o "$cache/ffdec.zip" -d "$cache/ffdec-$ffdec_version"
    rm "$cache/ffdec.zip"
fi
run_ffdec() { "$java" -Xmx4g -jar "$ffdec" "$@" >>"$cache/ffdec.log" 2>&1 || die "ffdec failed, see $cache/ffdec.log"; }

# --- Export. archive/ itself is never modified. ---
for swf in "${swfs[@]}"; do
    [[ -f $cache/svg/$swf/.done && -f $cache/png/$swf/.done ]] && continue
    log "exporting $swf.swf"
    rm -rf "$cache/svg/$swf" "$cache/png/$swf"
    node "$repo/tools/originalClient/unswf.mjs" "$repo/archive/client/jeu/swf/$swf.swf" "$cache/$swf.swf"
    # Fonts (TTF), bitmaps as stored, and the vector art as SVG
    run_ffdec -format font:ttf,image:png_gif_jpeg,shape:svg,sprite:svg -export font,image,shape,sprite \
        "$cache/svg/$swf" "$cache/$swf.swf"
    touch "$cache/svg/$swf/.done"
    # The same shapes and sprite frames rendered to PNG, to compare pixels
    run_ffdec -format shape:png,sprite:png -export shape,sprite "$cache/png/$swf" "$cache/$swf.swf"
    touch "$cache/png/$swf/.done"
done
log "exported to $cache/{svg,png}"
exec node "$here/compare.ts" "$cache"
