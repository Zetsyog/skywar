// Prints the fonts of the original SWFs, and the text fields of every exported symbol: font, size, colour,
// alignment and bounds within the symbol, to match the client's CSS against.
// Usage: node styles.ts [cache directory of extract.sh]
import { existsSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseSwf, textFieldsUnder } from "./swf.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cache = process.argv[2] ?? "";
const round = (n: number) => (Math.round(n * 100) / 100).toString();

for (const name of ["gfx", "base"]) {
    // The decompressed copy in the cache reads the same as the archive's compressed SWF
    const cached = join(cache, `${name}.swf`);
    const swf = parseSwf(existsSync(cached) ? cached : join(repo, `archive/client/jeu/swf/${name}.swf`));
    console.log(`\n## ${name}.swf\n\nFonts:`);
    for (const [id, font] of swf.fonts) {
        const chars = font.chars.length > 40 ? `${font.chars.slice(0, 40)}…` : font.chars;
        console.log(`  ${id}: ${font.name}${font.bold ? " bold" : ""}, ${font.glyphs} glyphs ${JSON.stringify(chars)}`);
    }
    for (const [id, exported] of swf.exports) {
        const fields = textFieldsUnder(swf, id);
        if (fields.length === 0) continue;
        console.log(`\n${exported} (${id})`);
        for (const f of fields) {
            const font = f.font === undefined ? undefined : swf.fonts.get(f.font);
            const style = `${font?.name ?? "?"}${font?.bold ? " bold" : ""} ${String(f.size)}px ${f.color ?? ""}`;
            const box = `at ${round(f.x)},${round(f.y)} ${round(f.bounds.width)}x${round(f.bounds.height)}`;
            const options = [
                f.align,
                f.embed ? "embedded" : "device font",
                f.html && "html",
                f.multiline && "multiline",
            ]
                .filter(Boolean)
                .join(", ");
            const sample = f.text ? ` "${f.text.replaceAll(/<[^>]+>/g, "").slice(0, 30)}"` : "";
            console.log(`  ${style}, ${options}, ${box}${f.variable ? ` var=${f.variable}` : ""}${sample}`);
        }
    }
}
