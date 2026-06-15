import "server-only";
import { promises as fs } from "fs";
import path from "path";

const PUBLIC_DIR = path.join(process.cwd(), "public", "generated");

export const paths = {
  characterImage: (projectId, characterId, n) =>
    `projects/${projectId}/characters/${characterId}/v${n}.png`,
  clipImage: (projectId, clipId, n) =>
    `projects/${projectId}/clips/${clipId}/images/v${n}.png`,
  clipVideo: (projectId, clipId, n) =>
    `projects/${projectId}/clips/${clipId}/videos/v${n}.mp4`,
  poolImage: (presetId) => `pool/${presetId}.png`,
};

export async function uploadBuffer(storagePath, buffer) {
  const abs = path.join(PUBLIC_DIR, storagePath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buffer);
  const url = `/generated/${storagePath.split(path.sep).join("/")}`;
  console.log(`[storage] saved ${storagePath}`);
  return { gcsPath: storagePath, url };
}

export async function downloadBuffer(pathOrUrl) {
  if (/^https?:\/\//.test(pathOrUrl)) {
    const res = await fetch(pathOrUrl);
    if (!res.ok) throw new Error(`Failed to fetch asset (${res.status}): ${pathOrUrl}`);
    return Buffer.from(await res.arrayBuffer());
  }
  // Strip /generated/ prefix if present — imageUrl includes it but PUBLIC_DIR already points there
  const safe = pathOrUrl.replace(/^\/generated\//, "").replace(/^[/\\]+/, "");
  const abs = path.join(PUBLIC_DIR, safe);
  return fs.readFile(abs);
}

export async function exists(pathOrUrl) {
  if (/^https?:\/\//.test(pathOrUrl)) return true;
  try {
    const safe = pathOrUrl.replace(/^[/\\]+/, "");
    const abs = path.join(PUBLIC_DIR, safe);
    await fs.access(abs);
    return true;
  } catch {
    return false;
  }
}

export function publicUrl(pathOrUrl) {
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;
  return `/generated/${pathOrUrl.replace(/^[/\\]+/, "").split(path.sep).join("/")}`;
}

export async function fetchToBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch asset: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export function detectImageMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return "image/jpeg";
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)
    return "image/png";
  if (
    buffer.length >= 12 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  )
    return "image/webp";
  return "image/png";
}

// Pool images are cached by their presence on disk — no separate JSON needed.
export async function getPoolUrl(presetId) {
  const storagePath = paths.poolImage(presetId);
  const abs = path.join(PUBLIC_DIR, storagePath);
  try {
    await fs.access(abs);
    return `/generated/${storagePath}`;
  } catch {
    return null;
  }
}

export async function setPoolUrl() {
  // no-op: uploadBuffer already wrote the file; getPoolUrl reads from disk
}
