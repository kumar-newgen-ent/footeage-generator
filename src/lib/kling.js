import "server-only";

const API_BASE = "https://api.klingai.com";
const MODEL = "kling-v3";

function apiKey() {
  const key = process.env.KLING_API_KEY;
  if (!key) throw new Error("KLING_API_KEY is not configured");
  return key;
}

function headers() {
  return {
    Authorization: `Bearer ${apiKey()}`,
    "Content-Type": "application/json",
  };
}

function duration(seconds) {
  return Number(seconds) <= 5 ? "5" : "10";
}

function aspectRatio(size) {
  if (size === "9:16") return "9:16";
  if (size === "1:1") return "1:1";
  return "16:9";
}

/**
 * Start a Kling v3 image-to-video generation.
 * The `image` field accepts a base64 data URI — no URL hosting needed.
 * @returns {Promise<string>} task_id to poll
 */
export async function startVideoGeneration({
  promptImage,
  promptText,
  size = "16:9",
  durationSeconds = 5,
}) {
  if (!promptImage) throw new Error("A source image is required");

  const res = await fetch(`${API_BASE}/v1/videos/image2video`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model_name: MODEL,
      image: promptImage,
      prompt: (promptText || "Subtle, natural, cinematic motion.").slice(0, 2500),
      mode: "std",
      duration: duration(durationSeconds),
      aspect_ratio: aspectRatio(size),
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Kling video start failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  const taskId = data?.data?.task_id;
  if (!taskId) throw new Error(`Kling did not return a task_id: ${JSON.stringify(data)}`);
  return taskId;
}

/**
 * Poll a Kling task once (non-blocking).
 * @returns {Promise<{done:boolean, video?:{url:string}}>}
 */
export async function pollVideoOperation(taskId) {
  const res = await fetch(`${API_BASE}/v1/videos/image2video/${taskId}`, {
    headers: headers(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Kling poll failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  const status = data?.data?.task_status;

  if (status === "succeed") {
    const url = data?.data?.task_result?.videos?.[0]?.url;
    if (!url) throw new Error("Kling succeeded but returned no video URL");
    return { done: true, video: { url } };
  }
  if (status === "failed") {
    const msg = data?.data?.task_status_msg || "unknown error";
    throw new Error(`Kling video generation failed: ${msg}`);
  }

  return { done: false };
}
