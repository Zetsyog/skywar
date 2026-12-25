"""Converts the fonts exported from the original SWFs to WOFF2 for the client.

FFDec computes the TTF's hhea and win metrics from the glyph outlines, so a font that only has digits gets a
tiny ascent and descent. The font's own layout metrics (DefineFont3 ascent and descent, the same as the real
font's) are in OS/2 typo: copy them to hhea and win, so that a line box is as tall as in Flash.

Usage: python3 fonts.py <cache directory of extract.sh> <output directory>
"""

import sys
from pathlib import Path

from fontTools.ttLib import TTFont

# (exported file, output name): the copies with the most glyphs of each font
FONTS = [
    ("svg/gfx/fonts/1045_Verdana.ttf", "verdana"),
    ("svg/gfx/fonts/144_Verdana.ttf", "verdana-bold"),
    ("svg/gfx/fonts/523_Georgia.ttf", "georgia-bold"),
    ("svg/gfx/fonts/440_Trebuchet MS.ttf", "trebuchet-bold"),
    ("svg/gfx/fonts/412_Arial Black.ttf", "arial-black"),
    ("svg/gfx/fonts/9_Lithograph.ttf", "lithograph-bold"),
    ("svg/gfx/fonts/14_Sinking Ship.ttf", "sinking-ship-bold"),
    ("svg/gfx/fonts/128_Arcade Classic.ttf", "arcade-classic"),
    ("svg/base/fonts/29_ChopinScript.ttf", "chopin-script"),
    ("svg/base/fonts/189_Prestige Elite Std.ttf", "prestige-elite-bold"),
]
USE_TYPO_METRICS = 1 << 7


def convert(source: Path, target: Path) -> None:
    font = TTFont(source)
    os2 = font["OS/2"]
    hhea = font["hhea"]
    hhea.ascent = os2.sTypoAscender
    hhea.descent = os2.sTypoDescender
    hhea.lineGap = 0
    os2.sTypoLineGap = 0
    os2.usWinAscent = os2.sTypoAscender
    os2.usWinDescent = -os2.sTypoDescender
    # USE_TYPO_METRICS needs OS/2 version 4, which has the same fields as the version 2 FFDec writes
    os2.version = max(os2.version, 4)
    os2.fsSelection |= USE_TYPO_METRICS
    font.flavor = "woff2"
    font.save(target)


def main() -> None:
    cache, output = Path(sys.argv[1]), Path(sys.argv[2])
    output.mkdir(parents=True, exist_ok=True)
    for source, name in FONTS:
        convert(cache / source, output / f"{name}.woff2")
        print(f"{source} -> {name}.woff2")


if __name__ == "__main__":
    main()
