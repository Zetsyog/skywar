// Removes from an uncompressed SWF the symbol exports that a second SWF also has, so that the second one's win.
// base.swf repeats six symbols of gfx.swf (slotShip, mcMapShip, ...), some as development placeholders: linked
// side by side, the player could pick either copy, and the fleet panel showed blue boxes instead of the ships.
// Usage: node dropexports.mjs <in.swf> <reference.swf> <out.swf>
import { Buffer } from "node:buffer";
import console from "node:console";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const EXPORT_ASSETS = 56;

/**
 * Splits an uncompressed SWF into its header (up to the first tag) and its tags.
 * @param {string} path
 * @returns {{ header: Buffer, tags: { code: number, body: Buffer, raw: Buffer }[] }}
 */
function readSwf(path) {
    const data = readFileSync(path);
    if (data.subarray(0, 3).toString("latin1") !== "FWS") throw new Error(`${path}: not an uncompressed SWF`);
    const rectBits = 5 + 4 * (data[8] >> 3);
    let pos = 8 + Math.ceil(rectBits / 8) + 4; // frame size, frame rate, frame count
    const header = data.subarray(0, pos);
    const tags = [];
    while (pos < data.length) {
        const start = pos;
        const codeAndLength = data.readUInt16LE(pos);
        pos += 2;
        let length = codeAndLength & 0x3f;
        if (length === 0x3f) {
            length = data.readUInt32LE(pos);
            pos += 4;
        }
        const body = data.subarray(pos, pos + length);
        pos += length;
        tags.push({ code: codeAndLength >> 6, body, raw: data.subarray(start, pos) });
    }
    return { header, tags };
}

/**
 * The [character id, name] pairs of an ExportAssets tag.
 * @param {Buffer} body
 * @returns {[number, string][]}
 */
function readExports(body) {
    /** @type {[number, string][]} */
    const exports = [];
    let pos = 2;
    for (let i = 0; i < body.readUInt16LE(0); i++) {
        const id = body.readUInt16LE(pos);
        const end = body.indexOf(0, pos + 2);
        exports.push([id, body.subarray(pos + 2, end).toString("latin1")]);
        pos = end + 1;
    }
    return exports;
}

/**
 * @param {[number, string][]} exports
 * @returns {Buffer}
 */
function writeExports(exports) {
    const parts = [Buffer.alloc(2)];
    parts[0].writeUInt16LE(exports.length);
    for (const [id, name] of exports) {
        const idBytes = Buffer.alloc(2);
        idBytes.writeUInt16LE(id);
        parts.push(idBytes, Buffer.from(`${name}\0`, "latin1"));
    }
    const body = Buffer.concat(parts);
    const head = Buffer.alloc(6);
    head.writeUInt16LE((EXPORT_ASSETS << 6) | 0x3f);
    head.writeUInt32LE(body.length, 2);
    return Buffer.concat([head, body]);
}

const [input, reference, output] = process.argv.slice(2);
const taken = new Set(
    readSwf(reference)
        .tags.filter((tag) => tag.code === EXPORT_ASSETS)
        .flatMap((tag) => readExports(tag.body).map(([, name]) => name)),
);
const { header, tags } = readSwf(input);
/** @type {string[]} */
const dropped = [];
const parts = [header];
for (const tag of tags) {
    if (tag.code !== EXPORT_ASSETS) {
        parts.push(tag.raw);
        continue;
    }
    const exports = readExports(tag.body);
    const kept = exports.filter(([, name]) => !taken.has(name));
    dropped.push(...exports.filter(([, name]) => taken.has(name)).map(([, name]) => name));
    if (kept.length === exports.length) parts.push(tag.raw);
    else if (kept.length > 0) parts.push(writeExports(kept));
}
const out = Buffer.concat(parts);
out.writeUInt32LE(out.length, 4);
writeFileSync(output, out);
if (dropped.length > 0) console.error(`dropexports: removed ${dropped.join(", ")} from ${input}`);
