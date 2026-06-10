import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * Local filesystem storage (replaces Google Cloud Storage).
 * Files live under /public/generated/<storagePath> and are served by Next at
 * /generated/<storagePath>. The relative <storagePath> is what we persist as
 * the "gcsPath" field so the rest of the app is unchanged.
 */

const ROOT = path.join(process.cwd(), "public", "generated");

function absFor(storagePath) {
  // Normalize and guard against path traversal.
  const safe = storagePath.replace(/^[/\\]+/, "");
  const abs = path.join(ROOT, safe);
  if (!abs.startsWith(ROOT)) throw new Error("Invalid storage path");
  return abs;
}

function urlFor(storagePath) {
  return `/generated/${storagePath.replace(/^[/\\]+/, "").split(path.sep).join("/")}`;
}

// Object path builders (kept identical to the previous GCS layout).
export const paths = {
  characterImage: (projectId, characterId, n) =>
    `projects/${projectId}/characters/${characterId}/v${n}.png`,
  clipImage: (projectId, clipId, n) =>
    `projects/${projectId}/clips/${clipId}/images/v${n}.png`,
  clipVideo: (projectId, clipId, n) =>
    `projects/${projectId}/clips/${clipId}/videos/v${n}.mp4`,
  poolImage: (presetId) => `pool/${presetId}.png`,
};

/**
 * Write a buffer to local storage and return its served URL.
 * @returns {Promise<{ gcsPath: string, url: string }>}
 */
export async function uploadBuffer(storagePath, buffer /*, contentType */) {
  const abs = absFor(storagePath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buffer);
  return { gcsPath: storagePath, url: urlFor(storagePath) };
}

/** Read a stored object as a Buffer (used for export zipping & video source). */
export async function downloadBuffer(storagePath) {
  return fs.readFile(absFor(storagePath));
}

/** Whether a stored object exists. */
export async function exists(storagePath) {
  try {
    await fs.access(absFor(storagePath));
    return true;
  } catch {
    return false;
  }
}

export function publicUrl(storagePath) {
  return urlFor(storagePath);
}

/** Fetch a remote URL into a Buffer (Fal / Runway return URLs). */
export async function fetchToBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch asset: ${res.status}`);
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

/** Detect image mime from magic bytes. */
export function detectImageMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return "image/jpeg";
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)
    return "image/png";
  if (buffer.length >= 12 && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50)
    return "image/webp";
  return "image/png";
}
