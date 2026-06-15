import "server-only";

/**
 * Runway ML video generation (replaces Veo 2).
 * Uses the Runway REST API: POST /v1/image_to_video to start a task, then
 * GET /v1/tasks/{id} to poll. Auth via RUNWAY_API_KEY.
 */

const BASE = "https://api.dev.runwayml.com/v1";
const RUNWAY_VERSION = "2024-11-06";
const MODEL = "gen4_turbo";

function headers() {
  if (!process.env.RUNWAY_API_KEY) {
    throw new Error("RUNWAY_API_KEY is not configured");
  }
  return {
    Authorization: `Bearer ${process.env.RUNWAY_API_KEY}`,
    "X-Runway-Version": RUNWAY_VERSION,
    "Content-Type": "application/json",
  };
}

// Runway gen4_turbo supported ratios.
function mapRatio(size) {
  if (size === "9:16") return "720:1280";
  if (size === "1:1") return "960:960";
  return "1280:720";
}
// gen4_turbo supports 5s and 10s.
function mapDuration(seconds) {
  return Number(seconds) >= 10 ? 10 : 5;
}

/**
 * Start an image-to-video generation.
 * @param {{ promptImage:string, promptText?:string, size?:string, durationSeconds?:number }} opts
 *   promptImage may be an https URL or a data URI (data:image/png;base64,...).
 * @returns {Promise<string>} task id to poll.
 */
export async function startVideoGeneration({
  promptImage,
  promptText,
  size = "16:9",
  durationSeconds = 5,
}) {
  if (!promptImage) throw new Error("A source image is required for Runway");

  const body = {
    model: MODEL,
    promptImage,
    promptText: (promptText || "Subtle, natural, cinematic motion.").slice(0, 1000),
    ratio: mapRatio(size),
    duration: mapDuration(durationSeconds),
  };

  const res = await fetch(`${BASE}/image_to_video`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Runway start failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  if (!data.id) throw new Error("Runway did not return a task id");
  return data.id;
}

/**
 * Poll a Runway task once.
 * @returns {Promise<{done:boolean, video?:{url:string}}>}
 */
export async function pollVideoOperation(taskId) {
  const res = await fetch(`${BASE}/tasks/${taskId}`, {
    method: "GET",
    headers: headers(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Runway poll failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  const status = data.status;

  if (status === "SUCCEEDED") {
    const url = Array.isArray(data.output) ? data.output[0] : data.output;
    if (!url) throw new Error("Runway succeeded but returned no output URL");
    return { done: true, video: { url } };
  }
  if (status === "FAILED" || status === "CANCELLED") {
    throw new Error(
      `Runway generation ${status.toLowerCase()}: ${data.failure || data.failureCode || "unknown"}`
    );
  }
  // PENDING | THROTTLED | RUNNING
  return { done: false };
}
