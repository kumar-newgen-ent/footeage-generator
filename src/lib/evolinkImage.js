import "server-only";

const API_BASE = "https://api.evolink.ai";
const IMAGE_MODEL = "gpt-image-2";
const POLL_INTERVAL_MS = 4000;
const POLL_TIMEOUT_MS = 90000;

function apiKey() {
  if (!process.env.EVOLINK_API_KEY) throw new Error("EVOLINK_API_KEY is not configured");
  return process.env.EVOLINK_API_KEY;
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

async function pollTask(taskId) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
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
    // pending/processing — keep polling
  }
  throw new Error("EvoLink image generation timed out");
}

/**
 * Generate a photorealistic image via EvoLink GPT Image 2.
 * @param {{ prompt: string, size?: string, seed?: number, referenceUrls?: string[] }} opts
 * @returns {Promise<{ buffer: Buffer, mime: string, seed?: number }>}
 */
export async function generateImage({ prompt, size = "16:9", seed, referenceUrls = [] }) {
  const body = {
    model: IMAGE_MODEL,
    prompt,
    size: sizeParam(size),
    quality: "medium",
    n: 1,
  };
  if (referenceUrls.length > 0) {
    body.image_urls = referenceUrls;
  }
  const res = await fetch(`${API_BASE}/v1/images/generations`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EvoLink image generation start failed (${res.status}): ${text}`);
  }
  const task = await res.json();
  const taskId = task?.id;
  if (!taskId) throw new Error("EvoLink did not return a task id for image generation");

  const result = await pollTask(taskId);
  const imageUrl = result?.results?.[0];
  if (!imageUrl) throw new Error("EvoLink image task completed but returned no URL");

  // Fetch the hosted image and return as a buffer so the rest of the pipeline
  // (uploadBuffer → local storage) is unchanged.
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Failed to fetch EvoLink image (${imgRes.status})`);
  const arrayBuffer = await imgRes.arrayBuffer();
  const contentType = (imgRes.headers.get("content-type") || "image/png").split(";")[0].trim();

  return { buffer: Buffer.from(arrayBuffer), mime: contentType, seed };
}
