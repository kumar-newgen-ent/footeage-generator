import "server-only";
import sharp from "sharp";

const API_BASE = "https://api.evolink.ai";
const IMAGE_MODEL = "gpt-image-2";
const VIDEO_MODEL = "wan2.7-image-to-video";
const IMAGE_POLL_INTERVAL_MS = 4000;
const IMAGE_POLL_TIMEOUT_MS = 90000;

function apiKey(forVideo = false) {
  // Use the second key for video generation if available — different account permissions.
  if (forVideo && process.env.KLING_API_KEY) return process.env.KLING_API_KEY;
  if (!process.env.EVOLINK_API_KEY) throw new Error("EVOLINK_API_KEY is not configured");
  return process.env.EVOLINK_API_KEY;
}

function videoHeaders() {
  return {
    Authorization: `Bearer ${apiKey(true)}`,
    "Content-Type": "application/json",
  };
}

function jsonHeaders() {
  return {
    Authorization: `Bearer ${apiKey()}`,
    "Content-Type": "application/json",
  };
}

function sizeParam(size) {
  if (size === "9:16") return "9:16";
  if (size === "1:1") return "1:1";
  return "16:9";
}

function mapDuration(seconds) {
  const n = Number(seconds);
  if (n <= 4) return 4;
  if (n >= 12) return 12;
  return Math.round(n);
}

// Blocking poll loop used by generateImage (must return the final result in one call).
async function pollTaskUntilDone(taskId) {
  const deadline = Date.now() + IMAGE_POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, IMAGE_POLL_INTERVAL_MS));
    const res = await fetch(`${API_BASE}/v1/tasks/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey()}` },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`EvoLink task poll failed (${res.status}): ${text}`);
    }
    const data = await res.json();
    const status = data?.status;
    if (status === "completed") return data;
    if (status === "failed") {
      const errDetail = typeof data?.error === "object" ? JSON.stringify(data.error) : (data?.error || "unknown");
      throw new Error(`EvoLink image task failed: ${errDetail}`);
    }
  }
  throw new Error("EvoLink image generation timed out");
}

/**
 * Generate a photorealistic image via EvoLink.
 * @param {{ prompt: string, size?: string, seed?: number }} opts
 * @returns {Promise<{ buffer: Buffer, mime: string, seed?: number }>}
 */
export async function generateImage({ prompt, size = "16:9", seed }) {
  const res = await fetch(`${API_BASE}/v1/images/generations`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({
      model: IMAGE_MODEL,
      prompt,
      size: sizeParam(size),
      quality: "medium",
      n: 1,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EvoLink image generation start failed (${res.status}): ${text}`);
  }
  const task = await res.json();
  const taskId = task?.id;
  if (!taskId) throw new Error("EvoLink did not return a task id for image generation");

  const result = await pollTaskUntilDone(taskId);
  const imageUrl = result?.results?.[0];
  if (!imageUrl) throw new Error("EvoLink image task completed but returned no URL");

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Failed to fetch EvoLink image (${imgRes.status})`);
  const arrayBuffer = await imgRes.arrayBuffer();
  const contentType = (imgRes.headers.get("content-type") || "image/png").split(";")[0].trim();

  return { buffer: Buffer.from(arrayBuffer), mime: contentType, seed };
}

/**
 * Upload a JPEG buffer to EvoLink's files CDN and return a hosted URL.
 * Using EvoLink's own CDN guarantees their video processors can reach it.
 */
async function uploadToEvoLinkFiles(jpegBuffer) {
  const base64 = jpegBuffer.toString("base64");
  const res = await fetch("https://files-api.evolink.ai/api/v1/files/upload/base64", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey(true)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ base64_data: base64 }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`EvoLink file upload failed (${res.status}): ${text}`);
  const data = JSON.parse(text);
  const url = data?.data?.file_url;
  if (!url) throw new Error(`EvoLink file upload returned no URL: ${text}`);
  console.log("[evolink] file upload OK, url:", url);
  return url;
}

/**
 * Start a Kling v3 image-to-video generation.
 *
 * EvoLink's Kling model requires a publicly accessible HTTPS URL.
 * We upload to ImgBB first to get that URL.
 *
 * @param {{ promptImage:string, promptText?:string, size?:string, durationSeconds?:number }} opts
 * @returns {Promise<string>} task id to poll.
 */
export async function startVideoGeneration({
  promptImage,
  promptText,
  size = "16:9",
  durationSeconds = 5,
}) {
  if (!promptImage) throw new Error("A source image is required");

  // Convert to JPEG buffer first, then upload to ImgBB for a public URL.
  let imageUrl;
  try {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(promptImage);
    const srcBuffer = match
      ? Buffer.from(match[2], "base64")
      : Buffer.from(promptImage, "base64");
    const jpegBuffer = await sharp(srcBuffer).jpeg({ quality: 90 }).toBuffer();
    console.log("[evolink] converted image to JPEG, size:", jpegBuffer.length);
    imageUrl = await uploadToEvoLinkFiles(jpegBuffer);
  } catch (err) {
    console.warn("[evolink] image hosting failed:", err.message);
    // Last-resort: send data URI directly (will likely fail but worth trying)
    imageUrl = promptImage;
  }

  const res = await fetch(`${API_BASE}/v1/videos/generations`, {
    method: "POST",
    headers: videoHeaders(),
    body: JSON.stringify({
      model: VIDEO_MODEL,
      prompt: (promptText || "Subtle, natural, cinematic motion.").slice(0, 2000),
      image_urls: [imageUrl],
      duration: mapDuration(durationSeconds),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EvoLink video generation start failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  const taskId = data?.id;
  if (!taskId) throw new Error("EvoLink did not return a task id for video generation");
  return taskId;
}

/**
 * Poll a video task once (non-blocking — caller loops client-side).
 * @returns {Promise<{done:boolean, video?:{url:string}}>}
 */
export async function pollVideoOperation(taskId) {
  const res = await fetch(`${API_BASE}/v1/tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${apiKey(true)}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EvoLink video poll failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  const status = data?.status;

  if (status === "completed") {
    const url = data?.results?.[0];
    if (!url) throw new Error("EvoLink video completed but returned no URL");
    return { done: true, video: { url } };
  }
  if (status === "failed") {
    const errDetail = typeof data?.error === "object" ? JSON.stringify(data.error) : (data?.error || "unknown");
    throw new Error(`EvoLink video generation failed: ${errDetail}`);
  }
  return { done: false };
}
