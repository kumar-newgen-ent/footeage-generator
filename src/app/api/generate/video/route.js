import { ok, fail, handler, readJson } from "@/lib/http";
import { startVideoGeneration } from "@/lib/evolinkVideo";
import { downloadBuffer, fetchToBuffer, detectImageMime } from "@/lib/storage";
import { INTEGRITY_RULES, buildVideoPrompt } from "@/lib/videoPromptBuilder";
import { assertCleanUserText, TEXT_LIMITS } from "@/lib/security/promptGuard";

let sharp;
try { sharp = (await import("sharp")).default; } catch { /* sharp unavailable — skip resize */ }

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/generate/video
// action: "build_prompt"   → Gemini builds visible prompt, returns { visiblePrompt }
// action: "generate_video" → starts video generation from pre-built visiblePrompt, returns { operationName, version }
// no action (legacy)       → build + generate in one shot (backward compat)
export const POST = handler(async (req) => {
  const body = await readJson(req);
  const { action } = body;
  if (action === "build_prompt") return handleBuildPrompt(body);
  if (action === "generate_video") return handleGenerateVideo(body);
  return handleLegacyGenerate(body);
}, { rateLimit: "video" });

async function loadImage({ imageGcsPath, imageUrl, resizeForAnalysis = false }) {
  let buf;
  if (imageGcsPath) {
    buf = await downloadBuffer(imageGcsPath);
  } else if (imageUrl && /^https?:\/\//.test(imageUrl)) {
    buf = await fetchToBuffer(imageUrl);
  }
  if (!buf) throw new Error("No source image available for video");

  // For prompt analysis we only need a small image — downscale to max 768px wide
  // so the base64 payload sent to Gemini is small and the API responds faster.
  // Falls back to the original buffer if sharp is unavailable (e.g. binary not compiled for this platform).
  let analysisBuf = buf;
  if (resizeForAnalysis && sharp) {
    try {
      analysisBuf = await sharp(buf).resize({ width: 768, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    } catch (err) {
      console.warn("[video] sharp resize failed, using original buffer:", err.message);
    }
  }

  const mimeType = (resizeForAnalysis && analysisBuf !== buf) ? "image/jpeg" : detectImageMime(buf);
  const imageBase64 = analysisBuf.toString("base64");
  const promptImage = `data:${detectImageMime(buf)};base64,${buf.toString("base64")}`;
  return { mimeType, imageBase64, promptImage };
}

async function handleBuildPrompt({ imageGcsPath, imageUrl, mode = "auto", userDescription = "", regenerating = false, previousFeedback = "" }) {
  let imageBase64, mimeType;
  try {
    ({ imageBase64, mimeType } = await loadImage({ imageGcsPath, imageUrl, resizeForAnalysis: true }));
  } catch (err) {
    return fail(`Could not load source image: ${err.message}`, 400);
  }
  const visiblePrompt = await buildVideoPrompt(imageBase64, mimeType, mode, userDescription, regenerating, previousFeedback);
  return ok({ visiblePrompt });
}

async function handleGenerateVideo({ visiblePrompt, imageGcsPath, imageUrl, size = "16:9", durationSeconds = 8, version = 1 }) {
  if (!visiblePrompt) return fail("visiblePrompt is required", 400);
  // Security gate: visiblePrompt can be posted directly (bypassing build_prompt),
  // and it is sent to the video model ahead of INTEGRITY_RULES.
  const cleanVisible = assertCleanUserText(visiblePrompt, { field: "visiblePrompt", maxLen: TEXT_LIMITS.scenario });
  let promptImage;
  try {
    ({ promptImage } = await loadImage({ imageGcsPath, imageUrl }));
  } catch (err) {
    return fail(`Could not load source image: ${err.message}`, 400);
  }
  const promptText = `${cleanVisible} ${INTEGRITY_RULES}`;
  const operationName = await startVideoGeneration({ promptImage, promptText, size, durationSeconds });
  return ok({ operationName, version });
}

// Legacy path: no action supplied — build Gemini prompt + generate in one shot.
async function handleLegacyGenerate({ version = 1, prompt, imageGcsPath, imageUrl, size = "16:9", durationSeconds = 8, mode = "auto", regenerating = false }) {
  let promptImage, imageBase64, imageMime;
  try {
    const loaded = await loadImage({ imageGcsPath, imageUrl, resizeForAnalysis: true });
    promptImage = loaded.promptImage;
    imageBase64 = loaded.imageBase64;
    imageMime = loaded.mimeType;
  } catch (err) {
    return fail(`Could not load source image: ${err.message}`, 400);
  }

  const userDesc = mode === "auto" ? "" : (prompt?.trim() || "natural professional interaction with subtle gestures and expressions");
  const visiblePrompt = await buildVideoPrompt(imageBase64, imageMime, mode, userDesc, regenerating, "");
  const promptText = `${visiblePrompt} ${INTEGRITY_RULES}`;

  const operationName = await startVideoGeneration({ promptImage, promptText, size, durationSeconds });
  return ok({ operationName, version });
}
