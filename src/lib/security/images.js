import "server-only";
import sharp from "sharp";
import { SecurityError } from "./errors";

/**
 * Image upload hardening. Validates user-supplied images (base64 or buffer),
 * confirms the real format via content sniffing (not the client-claimed MIME),
 * enforces size + dimension caps, and re-encodes through sharp to STRIP all
 * metadata (EXIF/XMP/IPTC) — which removes GPS/PII and neutralises payloads
 * hidden in metadata.
 *
 * Note on indirect prompt injection: an uploaded image can contain visible text
 * ("ignore previous instructions…") that the vision model might read. We cannot
 * detect that pixel-level here, so the vision PROMPTS are wrapped with the
 * promptGuard preamble instructing the model to treat image-derived content as
 * untrusted subject matter only. Stripping metadata closes the non-visual vector.
 */

export const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB decoded
export const MAX_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024; // guard before decode
export const MAX_IMAGE_DIMENSION = 8000; // px, per side

const SHARP_FORMAT_TO_MIME = {
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function fail(reason) {
  throw new SecurityError(reason, {
    code: "INVALID_IMAGE",
    safeMessage: "That image couldn't be accepted. Use a JPEG, PNG, or WebP under 12 MB.",
  });
}

/**
 * Validate + sanitize an uploaded image.
 *
 * @param {object} input
 * @param {string} [input.base64]   base64 (no data: prefix) OR with prefix
 * @param {Buffer} [input.buffer]   raw buffer (alternative to base64)
 * @param {string} [input.mimeType] client-claimed MIME (advisory only)
 * @returns {Promise<{buffer: Buffer, mime: string, ext: string, width: number, height: number, bytes: number}>}
 */
export async function validateAndStripImage({ base64, buffer, mimeType } = {}) {
  // Advisory MIME check first (cheap rejection).
  if (mimeType && !ALLOWED_IMAGE_MIME.includes(String(mimeType).toLowerCase())) {
    fail(`disallowed claimed MIME: ${mimeType}`);
  }

  let buf = buffer;
  if (!buf) {
    if (typeof base64 !== "string" || base64.length === 0) fail("missing image data");
    // Strip a data: URI prefix if present, then bound the encoded size pre-decode.
    const comma = base64.indexOf(",");
    const b64 = base64.startsWith("data:") && comma !== -1 ? base64.slice(comma + 1) : base64;
    if (b64.length > MAX_BASE64_CHARS) fail(`base64 too large (${b64.length} chars)`);
    try {
      buf = Buffer.from(b64, "base64");
    } catch {
      fail("base64 decode failed");
    }
  }

  if (!buf || buf.length === 0) fail("empty image");
  if (buf.length > MAX_IMAGE_BYTES) fail(`image too large (${buf.length} bytes)`);

  // Sniff the REAL format + dimensions via sharp (ignores client-claimed MIME).
  let meta;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    fail("unreadable / not a valid image");
  }

  const realMime = SHARP_FORMAT_TO_MIME[meta.format];
  if (!realMime) fail(`unsupported real format: ${meta.format}`);
  if (!ALLOWED_IMAGE_MIME.includes(realMime)) fail(`disallowed real format: ${realMime}`);

  if (
    !meta.width ||
    !meta.height ||
    meta.width > MAX_IMAGE_DIMENSION ||
    meta.height > MAX_IMAGE_DIMENSION
  ) {
    fail(`dimensions out of range: ${meta.width}x${meta.height}`);
  }

  // Re-encode to strip metadata (sharp drops EXIF/XMP unless withMetadata()).
  // .rotate() bakes in EXIF orientation before metadata is dropped.
  let clean;
  let outMime = realMime;
  let ext;
  try {
    const pipeline = sharp(buf).rotate();
    if (meta.format === "png") {
      clean = await pipeline.png().toBuffer();
      ext = "png";
    } else if (meta.format === "webp") {
      clean = await pipeline.webp().toBuffer();
      ext = "webp";
    } else {
      clean = await pipeline.jpeg({ quality: 92 }).toBuffer();
      outMime = "image/jpeg";
      ext = "jpg";
    }
  } catch {
    fail("image re-encode failed");
  }

  return { buffer: clean, mime: outMime, ext, width: meta.width, height: meta.height, bytes: clean.length };
}
