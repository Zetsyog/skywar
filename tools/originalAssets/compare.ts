// Prints where each file of client/public/assets comes from: a file of archive/ (same bytes), or a bitmap,
// shape or sprite frame exported from the original SWFs (same pixels), and whether the client uses it.
// Usage: node compare.ts <cache directory of extract.sh>
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { decodePng, difference, type Image } from "./png.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cache = process.argv[2] ?? "";
if (!existsSync(join(cache, "png"))) {
    console.error("usage: node compare.ts <cache>  (run tools/originalAssets/extract.sh first)");
    process.exit(1);
}
const assets = join(repo, "client/public/assets");
/** Below this mean difference, two images are the same picture re-encoded */
const SAME = 0.001;

function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path) : [path];
    });
}

function md5(path: string): string {
    return createHash("md5").update(readFileSync(path)).digest("hex");
}

function tryDecode(path: string): Image | null {
    try {
        return decodePng(path);
    } catch {
        return null;
    }
}

const exported = [...files(join(cache, "svg")), ...files(join(cache, "png"))];

// Originals by content, then by size for the pixel comparison
const byHash = new Map<string, string>();
for (const path of [...files(join(repo, "archive")), ...exported]) {
    if (!/\.(png|jpe?g|gif|svg|ttf)$/i.test(path)) continue;
    const hash = md5(path);
    if (!byHash.has(hash)) byHash.set(hash, path);
}
const bySize = new Map<string, { path: string; image: Image }[]>();
for (const path of exported) {
    if (extname(path) !== ".png") continue;
    const image = tryDecode(path);
    if (!image) continue;
    const key = `${image.width.toString()}x${image.height.toString()}`;
    bySize.set(key, [...(bySize.get(key) ?? []), { path, image }]);
}

// What the client refers to: literal paths, and the folders it builds paths in with `${...}`
const sources = [...files(join(repo, "client/src")), join(repo, "client/public/style/main.css")]
    .map((path) => readFileSync(path, "utf8"))
    .join("\n");
function used(rel: string): "yes" | "template" | "no" {
    if (sources.includes(rel)) return "yes";
    const dir = rel.slice(0, rel.lastIndexOf("/") + 1).replaceAll(/[/.]/g, "\\$&");
    return new RegExp(`${dir}[^"'\`]*\\$\\{`).test(sources) ? "template" : "no";
}

/** Files put together from several frames or shapes of the SWFs, which no single export matches */
const MADE_FROM: Readonly<Record<string, string>> = {
    "fight/explosion.png": "gfx/sprites/DefineSprite_103 (mcExplosion), frames 1 to 19 side by side",
    "island/selection.png": "base/sprites/DefineSprite_177 (mcDalleSelection), frames 1 to 41 side by side",
    "ui/chat/frags.png": "gfx/sprites/DefineSprite_162 (mcAvatarInterface frag), frames 1 to 27 side by side",
    "ui/chat/talk.png": "gfx/sprites/DefineSprite_159 (mcAvatarInterface talk), frames 1 and 2 side by side",
    "ui/settings/close.svg": "gfx button 198 (mcParamPanel cross), up state: shape 195",
    "ui/settings/close_over.svg": "gfx button 198 (mcParamPanel cross), over state: shapes 196 and 197",
};

function originOf(path: string): string {
    const name = (p: string) =>
        p.startsWith(repo) ? relative(repo, p) : relative(cache, p).replace(/^(svg|png)\//, "");
    const original = byHash.get(md5(path));
    if (original) return `${name(original)} (same bytes)`;
    if (extname(path) === ".woff2") return "a font of the SWFs, converted by fonts.py";
    const made = MADE_FROM[relative(assets, path)];
    if (made) return made;
    const image = extname(path) === ".png" ? tryDecode(path) : null;
    if (!image) return "NOT FOUND in the originals";
    let best: { d: number; path: string } | null = null;
    for (const c of bySize.get(`${image.width.toString()}x${image.height.toString()}`) ?? []) {
        const d = difference(image, c.image);
        if (!best || d < best.d) best = { d, path: c.path };
    }
    if (!best) return "NOT FOUND in the originals";
    return `${name(best.path)} (${best.d < SAME ? "same pixels" : `${(best.d * 100).toFixed(1)}% different`})`;
}

const rows = files(assets).map((path) => {
    const rel = relative(assets, path);
    return { rel, used: used(rel), origin: originOf(path) };
});
const width = Math.max(...rows.map((r) => r.rel.length));
for (const r of rows) console.log(`${r.rel.padEnd(width)}  ${r.used.padEnd(8)}  ${r.origin}`);
const missing = rows.filter((r) => r.origin.startsWith("NOT FOUND")).length;
const unused = rows.filter((r) => r.used === "no").length;
console.log(`\n${rows.length} files, ${missing} not found in the originals, ${unused} not referenced`);
