// Copies the fight replay's pictures out of an export into client/public/assets/fight: the island's icons (the
// frames of mcIconesBatiments, as Fight.buildIsle and Isle.displayBld draw them), the explosion and the spell.
// Usage: node fight.ts [cache directory of extract.sh]
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng, sideBySide } from "./png.ts";
import { parseSwf, type Swf } from "./swf.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cache = process.argv[2] ?? "";
const out = join(repo, "client/public/assets/fight");

/** @returns the character placed under an instance name on the first frame of a sprite */
function child(swf: Swf, sprite: number, name: string): number {
    const id = swf.sprites.get(sprite)?.[0]?.find((p) => p.name === name)?.id;
    if (id === undefined) throw new Error(`no ${name} in sprite ${sprite.toString()}`);
    return id;
}

/** @returns the one shape drawn on a frame of a sprite */
function shapeOn(swf: Swf, sprite: number, frame: number): number {
    const id = swf.sprites.get(sprite)?.[frame - 1]?.[0]?.id;
    if (id === undefined) throw new Error(`nothing on frame ${frame.toString()} of sprite ${sprite.toString()}`);
    return id;
}

/** Copies a shape: its bitmap as it is when the shape is only that bitmap, otherwise ffdec's render */
function copyShape(shape: number, to: string) {
    const svg = readFileSync(join(cache, `svg/gfx/shapes/${shape.toString()}.svg`), "utf8");
    const paths = svg.match(/<path /g)?.length ?? 0;
    const bitmap = /ffdec:fill-bitmapId="(\d+)"/.exec(svg)?.[1];
    const from =
        paths === 1 && bitmap !== undefined
            ? join(cache, `svg/gfx/images/${bitmap}.png`)
            : join(cache, `png/gfx/shapes/${shape.toString()}.png`);
    copyFileSync(from, join(out, to));
}

const swf = parseSwf(join(cache, "gfx.swf"));
const icons = [...swf.exports].find(([, name]) => name === "mcIconesBatiments")?.[0];
if (icons === undefined) throw new Error("mcIconesBatiments is not exported");
const smc = child(swf, icons, "smc");
const construction = child(swf, smc, "smc");

// The buildings, in the order of the _Bld enum: frame enumIndex + 2 of smc
const datas = readFileSync(join(repo, "archive/com/Datas.hx"), "utf8");
const body = /enum _Bld \{([^}]*)\}/.exec(datas)?.[1] ?? "";
const types = [...body.matchAll(/^\s*([A-Z_0-9]+);/gm)].map((m) => (m[1] ?? "").toLowerCase());
mkdirSync(join(out, "building"), { recursive: true });
types.forEach((type, i) => {
    copyShape(shapeOn(swf, smc, i + 2), `building/${type}.png`);
});
// Under construction (smc frame 1, smc.smc frames 1 and 2), and bare land (frame 3)
copyShape(shapeOn(swf, construction, 1), "construction.png");
copyShape(shapeOn(swf, construction, 2), "construction_big.png");
copyShape(shapeOn(swf, construction, 3), "land.png");
// mcExplosion's frames side by side; on the 20th, blank, the clip removes itself
const explosion = Array.from({ length: 19 }, (_, i) =>
    decodePng(join(cache, `png/gfx/sprites/DefineSprite_103_mcExplosion/${(i + 1).toString()}.png`)),
);
writeFileSync(join(out, "explosion.png"), encodePng(sideBySide(explosion)));
// fxSpell's first frame: the others only scale and fade it
copyFileSync(join(cache, "png/base/sprites/DefineSprite_79_fxSpell/1.png"), join(out, "spell.png"));
console.log(`${types.length.toString()} buildings, construction, land, explosion and spell in ${out}`);
