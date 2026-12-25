// A minimal PNG decoder (8-bit grey, RGB, palette, grey+alpha, RGBA; palette also 1, 2 and 4-bit; no
// interlacing), enough to compare the client's assets with the ones exported from the original SWFs.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const CHANNELS: Record<number, number | undefined> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export interface Image {
    width: number;
    height: number;
    /** RGBA, 4 bytes a pixel */
    data: Buffer;
}

function paeth(a: number, b: number, c: number): number {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(path: string): Image {
    const file = readFileSync(path);
    if (file.readUInt32BE(0) !== 0x89504e47) throw new Error(`${path}: not a PNG file`);
    let pos = 8;
    let width = 0;
    let height = 0;
    let depth = 0;
    let colorType = 0;
    let palette = Buffer.alloc(0);
    let transparency = Buffer.alloc(0);
    const idat: Buffer[] = [];
    while (pos < file.length) {
        const length = file.readUInt32BE(pos);
        const type = file.subarray(pos + 4, pos + 8).toString("latin1");
        const body = file.subarray(pos + 8, pos + 8 + length);
        pos += 12 + length;
        if (type === "IHDR") {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            depth = body.readUInt8(8);
            colorType = body.readUInt8(9);
            if (body.readUInt8(12)) throw new Error(`${path}: interlaced PNG not supported`);
        } else if (type === "PLTE") palette = body;
        else if (type === "tRNS") transparency = body;
        else if (type === "IDAT") idat.push(body);
        else if (type === "IEND") break;
    }
    const channels = CHANNELS[colorType];
    if (channels === undefined) throw new Error(`${path}: colour type ${colorType.toString()} not supported`);
    if (depth !== 8 && !(colorType === 3 && depth < 8)) {
        throw new Error(`${path}: bit depth ${depth.toString()} not supported`);
    }

    // Undo the filter of each line
    const raw = inflateSync(Buffer.concat(idat));
    const stride = Math.ceil((width * channels * depth) / 8);
    const bpp = Math.max(1, (channels * depth) / 8);
    const lines = Buffer.alloc(stride * height);
    let prev = Buffer.alloc(stride);
    for (let y = 0; y < height; y++) {
        const filter = raw.readUInt8(y * (stride + 1));
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        const out = lines.subarray(y * stride, (y + 1) * stride);
        for (let i = 0; i < stride; i++) {
            const a = i >= bpp ? out.readUInt8(i - bpp) : 0;
            const b = prev.readUInt8(i);
            const c = i >= bpp ? prev.readUInt8(i - bpp) : 0;
            const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter] ?? 0;
            out.writeUInt8((line.readUInt8(i) + predictor) & 255, i);
        }
        prev = out;
    }

    const data = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const o = (y * width + x) * 4;
            const l = y * stride;
            if (colorType === 3) {
                const perByte = 8 / depth;
                const byte = lines.readUInt8(l + Math.floor(x / perByte));
                const index = (byte >> ((perByte - 1 - (x % perByte)) * depth)) & ((1 << depth) - 1);
                palette.copy(data, o, index * 3, index * 3 + 3);
                data.writeUInt8(index < transparency.length ? transparency.readUInt8(index) : 255, o + 3);
            } else {
                const p = l + x * channels;
                const grey = colorType === 0 || colorType === 4;
                data.writeUInt8(lines.readUInt8(p), o);
                data.writeUInt8(lines.readUInt8(grey ? p : p + 1), o + 1);
                data.writeUInt8(lines.readUInt8(grey ? p : p + 2), o + 2);
                const alpha = colorType === 4 ? lines.readUInt8(p + 1) : colorType === 6 ? lines.readUInt8(p + 3) : 255;
                data.writeUInt8(alpha, o + 3);
            }
        }
    }
    return { width, height, data };
}

/**
 * @returns the mean difference of two images of the same size, from 0 (same) to 1, on colours
 * premultiplied by alpha so that fully transparent pixels compare equal whatever their colour
 */
export function difference(a: Image, b: Image): number {
    let total = 0;
    for (let i = 0; i < a.data.length; i += 4) {
        const aa = a.data.readUInt8(i + 3) / 255;
        const ba = b.data.readUInt8(i + 3) / 255;
        for (let c = 0; c < 3; c++) total += Math.abs(a.data.readUInt8(i + c) * aa - b.data.readUInt8(i + c) * ba);
        total += Math.abs(a.data.readUInt8(i + 3) - b.data.readUInt8(i + 3));
    }
    return total / (a.data.length * 255);
}
