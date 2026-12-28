// Cut a rectangle out of one of the client's PNGs and write it as a new PNG (RGBA, 8-bit), with an optional
// horizontal mirror: the plain pieces of the original's frame, which the phone's bars repeat
// (docs/ASSETS.md, "Phone chrome"). Usage: npx tsx tools/originalAssets/crop.ts <in> <out> <x> <y> <w> <h> [mirror]
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { decodePng, type Image } from "./png.ts";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(data: Buffer): number {
    let c = 0xffffffff;
    for (const byte of data) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
}

export function encodePng({ width, height, data }: Image): Buffer {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 6, 0, 0, 0], 8);
    const rows = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) data.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(rows, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

export function crop(image: Image, x: number, y: number, width: number, height: number): Image {
    const data = Buffer.alloc(width * height * 4);
    for (let row = 0; row < height; row++) {
        image.data.copy(
            data,
            row * width * 4,
            ((y + row) * image.width + x) * 4,
            ((y + row) * image.width + x + width) * 4,
        );
    }
    return { width, height, data };
}

/** @returns the image followed by its mirror image, so that its two ends meet where it repeats */
export function mirrored({ width, height, data }: Image): Image {
    const out = Buffer.alloc(width * 2 * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (y * width + x) * 4;
            data.copy(out, (y * width * 2 + x) * 4, from, from + 4);
            data.copy(out, (y * width * 2 + (width * 2 - 1 - x)) * 4, from, from + 4);
        }
    }
    return { width: width * 2, height, data: out };
}

const [input, output, x, y, w, h, mirror] = process.argv.slice(2);
if (input && output && x && y && w && h) {
    const piece = crop(decodePng(input), Number(x), Number(y), Number(w), Number(h));
    writeFileSync(output, encodePng(mirror === "mirror" ? mirrored(piece) : piece));
}
