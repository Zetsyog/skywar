// A small reader for the parts of a Flash 8 SWF that the asset tools need: exported symbols, the
// sprites' children and where they are placed, embedded fonts, and text fields.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const TAG = {
    END: 0,
    SHOW_FRAME: 1,
    PLACE_OBJECT2: 26,
    REMOVE_OBJECT2: 28,
    DEFINE_EDIT_TEXT: 37,
    DEFINE_SPRITE: 39,
    DEFINE_FONT2: 48,
    EXPORT_ASSETS: 56,
    PLACE_OBJECT3: 70,
    DEFINE_FONT3: 75,
} as const;
const ALIGNS = ["left", "right", "center", "justify"] as const;

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Matrix {
    a: number;
    b: number;
    c: number;
    d: number;
    tx: number;
    ty: number;
}

/** A character placed on a frame of a sprite */
export interface Placement {
    depth: number;
    id?: number;
    matrix?: Matrix;
    /** Instance name, as the code reaches it (`mc.bg`, `mc.smc`) */
    name?: string;
    /** A colour transform: each channel becomes channel × mult + add (mult 1 and add 0 when unchanged) */
    color?: ColorTransform;
    /** For a mask: the last depth it clips */
    clipDepth?: number;
}

export interface ColorTransform {
    /** Red, green, blue, alpha */
    mult: [number, number, number, number];
    add: [number, number, number, number];
}

export interface Font {
    name: string;
    bold: boolean;
    italic: boolean;
    glyphs: number;
    /** The characters that have a glyph */
    chars: string;
}

export interface TextField {
    bounds: Rect;
    html: boolean;
    /** Drawn with the font embedded in the SWF, rather than the player's system font */
    embed: boolean;
    multiline: boolean;
    wordWrap: boolean;
    font?: number;
    size?: number;
    color?: string;
    align?: (typeof ALIGNS)[number];
    leading?: number;
    variable: string;
    text?: string;
}

export interface Swf {
    stage: Rect;
    /** Linkage names, by character id */
    exports: Map<number, string>;
    fonts: Map<number, Font>;
    texts: Map<number, TextField>;
    /** The display list of each frame, by sprite id */
    sprites: Map<number, Placement[][]>;
}

/** Reads bit fields, most significant bit first, as SWF records store them */
class Bits {
    private readonly data: Buffer;
    private pos: number;
    private bit = 0;

    constructor(data: Buffer, pos: number) {
        this.data = data;
        this.pos = pos;
    }

    ubits(n: number): number {
        let value = 0;
        for (let i = 0; i < n; i++) {
            value = value * 2 + ((this.data.readUInt8(this.pos) >> (7 - this.bit)) & 1);
            if (++this.bit === 8) {
                this.bit = 0;
                this.pos++;
            }
        }
        return value;
    }

    sbits(n: number): number {
        if (n === 0) return 0;
        const value = this.ubits(n);
        return value >= 2 ** (n - 1) ? value - 2 ** n : value;
    }

    /** @returns the position of the next whole byte */
    end(): number {
        return this.bit === 0 ? this.pos : this.pos + 1;
    }
}

function readRect(data: Buffer, pos: number): { rect: Rect; end: number } {
    const bits = new Bits(data, pos);
    const n = bits.ubits(5);
    const xMin = bits.sbits(n);
    const xMax = bits.sbits(n);
    const yMin = bits.sbits(n);
    const yMax = bits.sbits(n);
    return {
        rect: { x: xMin / 20, y: yMin / 20, width: (xMax - xMin) / 20, height: (yMax - yMin) / 20 },
        end: bits.end(),
    };
}

function readMatrix(data: Buffer, pos: number): { matrix: Matrix; end: number } {
    const bits = new Bits(data, pos);
    const matrix: Matrix = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
    if (bits.ubits(1)) {
        const n = bits.ubits(5);
        matrix.a = bits.sbits(n) / 65536;
        matrix.d = bits.sbits(n) / 65536;
    }
    if (bits.ubits(1)) {
        const n = bits.ubits(5);
        matrix.b = bits.sbits(n) / 65536;
        matrix.c = bits.sbits(n) / 65536;
    }
    const n = bits.ubits(5);
    matrix.tx = bits.sbits(n) / 20;
    matrix.ty = bits.sbits(n) / 20;
    return { matrix, end: bits.end() };
}

/** A CXFORMWITHALPHA record */
function readColorTransform(data: Buffer, pos: number): { color: ColorTransform; end: number } {
    const bits = new Bits(data, pos);
    const hasAdd = bits.ubits(1);
    const hasMult = bits.ubits(1);
    const n = bits.ubits(4);
    const color: ColorTransform = { mult: [1, 1, 1, 1], add: [0, 0, 0, 0] };
    if (hasMult) for (let i = 0; i < 4; i++) color.mult[i] = bits.sbits(n) / 256;
    if (hasAdd) for (let i = 0; i < 4; i++) color.add[i] = bits.sbits(n);
    return { color, end: bits.end() };
}

function cstring(data: Buffer, pos: number): { text: string; end: number } {
    const end = data.indexOf(0, pos);
    return { text: data.subarray(pos, end).toString("latin1"), end: end + 1 };
}

/** @returns the uncompressed bytes of a SWF file */
export function readSwf(path: string): Buffer {
    const data = readFileSync(path);
    const signature = data.subarray(0, 3).toString("latin1");
    if (signature === "FWS") return data;
    if (signature === "CWS") return Buffer.concat([data.subarray(0, 8), inflateSync(data.subarray(8))]);
    throw new Error(`${path}: not a SWF file (signature ${signature})`);
}

function readFont(data: Buffer, start: number): Font {
    const flags = data.readUInt8(start + 2);
    const nameLength = data.readUInt8(start + 4);
    const name = data
        .subarray(start + 5, start + 5 + nameLength)
        .toString("latin1")
        .replaceAll("\0", "");
    const glyphs = data.readUInt16LE(start + 5 + nameLength);
    let chars = "";
    if (glyphs > 0) {
        const wideOffsets = flags & 8;
        const table = start + 7 + nameLength;
        const codeTable =
            table + (wideOffsets ? data.readUInt32LE(table + glyphs * 4) : data.readUInt16LE(table + glyphs * 2));
        for (let i = 0; i < glyphs; i++) {
            chars += String.fromCharCode(
                flags & 4 ? data.readUInt16LE(codeTable + i * 2) : data.readUInt8(codeTable + i),
            );
        }
    }
    return { name, bold: Boolean(flags & 1), italic: Boolean(flags & 2), glyphs, chars };
}

function readEditText(data: Buffer, start: number): TextField {
    const bounds = readRect(data, start + 2);
    let p = bounds.end;
    const f1 = data.readUInt8(p);
    const f2 = data.readUInt8(p + 1);
    p += 2;
    const field: TextField = {
        bounds: bounds.rect,
        html: Boolean(f2 & 2),
        embed: Boolean(f2 & 1),
        multiline: Boolean(f1 & 32),
        wordWrap: Boolean(f1 & 64),
        variable: "",
    };
    if (f1 & 1) {
        field.font = data.readUInt16LE(p);
        field.size = data.readUInt16LE(p + 2) / 20;
        p += 4;
    }
    if (f1 & 4) {
        field.color = `#${data.subarray(p, p + 3).toString("hex")}`;
        p += 4;
    }
    if (f1 & 2) p += 2;
    if (f2 & 32) {
        field.align = ALIGNS[data.readUInt8(p)];
        field.leading = data.readInt16LE(p + 7) / 20;
        p += 9;
    }
    const variable = cstring(data, p);
    field.variable = variable.text;
    if (f1 & 128) field.text = cstring(data, variable.end).text;
    return field;
}

/** @returns the symbols of a SWF, and the display list of every frame of its sprites */
export function parseSwf(path: string): Swf {
    const data = readSwf(path);
    const header = readRect(data, 8);
    const swf: Swf = { stage: header.rect, exports: new Map(), fonts: new Map(), texts: new Map(), sprites: new Map() };

    function walk(pos: number, end: number): Placement[][] {
        const frames: Placement[][] = [];
        const depths = new Map<number, Placement>();
        while (pos < end) {
            const head = data.readUInt16LE(pos);
            pos += 2;
            const code = head >> 6;
            let length = head & 63;
            if (length === 63) {
                length = data.readUInt32LE(pos);
                pos += 4;
            }
            const start = pos;
            pos += length;
            switch (code) {
                case TAG.END:
                    return frames;
                case TAG.SHOW_FRAME:
                    frames.push([...depths.values()].map((p) => ({ ...p })));
                    break;
                case TAG.PLACE_OBJECT2:
                case TAG.PLACE_OBJECT3: {
                    const flags = data.readUInt8(start);
                    let p = start + (code === TAG.PLACE_OBJECT3 ? 2 : 1);
                    const depth = data.readUInt16LE(p);
                    p += 2;
                    if (code === TAG.PLACE_OBJECT3 && data.readUInt8(start + 1) & 8) p = cstring(data, p).end;
                    // A move keeps what it does not change
                    const placed: Placement = flags & 1 ? { ...depths.get(depth), depth } : { depth };
                    if (flags & 2) {
                        placed.id = data.readUInt16LE(p);
                        p += 2;
                    }
                    if (flags & 4) {
                        const m = readMatrix(data, p);
                        placed.matrix = m.matrix;
                        p = m.end;
                    }
                    if (flags & 8) {
                        const c = readColorTransform(data, p);
                        placed.color = c.color;
                        p = c.end;
                    }
                    if (flags & 16) p += 2;
                    if (flags & 32) {
                        const n = cstring(data, p);
                        placed.name = n.text;
                        p = n.end;
                    }
                    if (flags & 64) placed.clipDepth = data.readUInt16LE(p);
                    depths.set(depth, placed);
                    break;
                }
                case TAG.REMOVE_OBJECT2:
                    depths.delete(data.readUInt16LE(start));
                    break;
                case TAG.DEFINE_SPRITE:
                    swf.sprites.set(data.readUInt16LE(start), walk(start + 4, start + length));
                    break;
                case TAG.DEFINE_FONT2:
                case TAG.DEFINE_FONT3:
                    swf.fonts.set(data.readUInt16LE(start), readFont(data, start));
                    break;
                case TAG.DEFINE_EDIT_TEXT:
                    swf.texts.set(data.readUInt16LE(start), readEditText(data, start));
                    break;
                case TAG.EXPORT_ASSETS: {
                    let p = start + 2;
                    for (let i = 0; i < data.readUInt16LE(start); i++) {
                        const id = data.readUInt16LE(p);
                        const name = cstring(data, p + 2);
                        swf.exports.set(id, name.text);
                        p = name.end;
                    }
                    break;
                }
            }
        }
        return frames;
    }
    walk(header.end + 4, data.length);
    return swf;
}

export interface PlacedTextField extends TextField {
    id: number;
    /** Instance names (or `#id`) from the symbol down to the field */
    path: string[];
    /** Top-left corner in the symbol's coordinates */
    x: number;
    y: number;
}

/**
 * @returns every text field under a symbol, with its position in the symbol's coordinates (only the
 * translation of each placement is applied, which is all these interfaces use)
 */
export function textFieldsUnder(swf: Swf, id: number): PlacedTextField[] {
    const out: PlacedTextField[] = [];
    const seen = new Set<string>();
    function visit(char: number, ox: number, oy: number, path: string[]) {
        const key = `${char.toString()}@${ox.toString()},${oy.toString()}`;
        if (seen.has(key)) return;
        seen.add(key);
        const text = swf.texts.get(char);
        if (text) out.push({ ...text, id: char, path, x: ox + text.bounds.x, y: oy + text.bounds.y });
        // Every child that shows on some frame, at its first position
        const placed = new Map<string, Placement>();
        for (const frame of swf.sprites.get(char) ?? []) {
            for (const p of frame) {
                const childKey = `${String(p.id)}:${p.depth.toString()}`;
                if (p.id !== undefined && !placed.has(childKey)) placed.set(childKey, p);
            }
        }
        for (const p of placed.values()) {
            if (p.id === undefined) continue;
            visit(p.id, ox + (p.matrix?.tx ?? 0), oy + (p.matrix?.ty ?? 0), [...path, p.name ?? `#${p.id.toString()}`]);
        }
    }
    visit(id, 0, 0, []);
    return out;
}
