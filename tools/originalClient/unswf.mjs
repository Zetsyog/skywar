// Decompresses a CWS (zlib) SWF into an uncompressed FWS SWF: Haxe 2.10 rejects the compressed libraries.
// Usage: node unswf.mjs <in.swf> <out.swf>
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { inflateSync } from "node:zlib";

const [input, output] = process.argv.slice(2);
const data = readFileSync(input);
const signature = data.subarray(0, 3).toString("latin1");
if (signature === "FWS") {
    writeFileSync(output, data);
} else if (signature === "CWS") {
    const body = inflateSync(data.subarray(8));
    writeFileSync(output, Buffer.concat([Buffer.from("FWS", "latin1"), data.subarray(3, 8), body]));
} else {
    throw new Error(`${input}: not a SWF file (signature ${signature})`);
}
