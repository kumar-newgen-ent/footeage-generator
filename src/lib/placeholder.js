import "server-only";
import zlib from "zlib";
import { SIZE_TO_IMAGE_DIMS } from "./constants";

/**
 * Generates a valid placeholder PNG locally (no API call), so testing can skip
 * real image generation and still feed the video step — which reads the source
 * image off disk via `downloadBuffer(gcsPath)` and needs a real raster file.
 *
 * The image is a navy field with muted teal diagonal stripes so it reads
 * unmistakably as a stand-in rather than a real generation.
 */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * @param {{ size?: string }} opts aspect ratio id (e.g. "16:9")
 * @returns {Buffer} a complete PNG
 */
export function placeholderPng({ size = "16:9" } = {}) {
  const { width, height } =
    SIZE_TO_IMAGE_DIMS[size] || SIZE_TO_IMAGE_DIMS["16:9"];

  const base = [15, 23, 42]; // slate-900 navy
  const stripe = [30, 64, 72]; // muted teal

  // Raw RGB scanlines, each prefixed with a filter byte (0 = none).
  const bytesPerRow = width * 3 + 1;
  const raw = Buffer.alloc(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * bytesPerRow;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const c = (x + y) % 80 < 40 ? stripe : base;
      const p = rowStart + 1 + x * 3;
      raw[p] = c[0];
      raw[p + 1] = c[1];
      raw[p + 2] = c[2];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
