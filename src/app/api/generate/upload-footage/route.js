import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { ok, fail, handler, readJson } from "@/lib/http";
import { uploadBuffer, downloadBuffer, fetchToBuffer, paths } from "@/lib/storage";
import { createClip, getClip, updateClip } from "@/lib/store";
import { startVideoGeneration, pollVideoOperation } from "@/lib/evolinkVideo";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const INTEGRITY_RULES =
  "STRICT REQUIREMENTS: Maintain exact visual fidelity to the source image throughout the entire video. Do not change the appearance, clothing, hair, or position of any person. Do not alter the background, location, furniture, walls, or any objects in the scene. Do not add or remove any people or objects. Preserve the exact lighting conditions from the source image. All motion must consist of natural human movements only — no exaggerated gestures, no physically impossible actions, no sudden jumps, teleportation, or scene cuts. Camera movement must be minimal and stable. The output video must look like a natural, seamless animation of the still image.";

const PLACEHOLDER_ASSET = path.join(
  process.cwd(),
  "src",
  "lib",
  "assets",
  "placeholder.mp4"
);

function extForMime(mime) {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  return "png";
}

function mimeForExt(ext) {
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  return "image/png";
}

function getGemini() {
  if (!process.env.GEMINI_API_KEY) return null;
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
}

async function analyzeImage(imageBase64, mimeType) {
  const fallback = "A professional scene with people in an indoor setting.";
  try {
    const client = getGemini();
    if (!client) return fallback;
    const model = client.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { data: imageBase64, mimeType } },
            {
              text: `Analyse this image carefully and provide a concise factual description covering:
1. Number of people and their appearance (clothing, approximate age, gender)
2. The setting and location (indoor/outdoor, room type, furniture, background)
3. Lighting conditions (bright, dim, natural, artificial)
4. The mood and atmosphere
5. Any prominent objects or props
Keep the description factual and visual. Maximum 80 words.`,
            },
          ],
        },
      ],
    });
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 10 ? text : fallback;
  } catch (err) {
    console.error("[upload-footage] image analysis failed:", err.message);
    return fallback;
  }
}

async function sanitizeMotionDesc(userDescription) {
  try {
    const client = getGemini();
    if (!client) return userDescription;
    const model = client.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(
      `The user wants this motion in their video: "${userDescription}". Rewrite as a clear, physically realistic motion instruction. Remove any requests to change location, add new people, change clothing, or perform physically impossible actions. Keep the core intent. Maximum 50 words.`
    );
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 5 ? text : userDescription;
  } catch (err) {
    console.error("[upload-footage] sanitize failed:", err.message);
    return userDescription;
  }
}

export const POST = handler(async (req) => {
  const body = await readJson(req);
  const { action } = body;
  if (action === "save") return handleSave(body);
  if (action === "build_prompt") return handleBuildPrompt(body);
  if (action === "generate_video") return handleGenerateVideo(body);
  if (action === "poll_video") return handlePollVideo(body);
  if (action === "approve_clip") return handleApproveClip(body);
  if (action === "placeholder_video") return handlePlaceholderVideo(body);
  return fail("Unknown action", 400);
});

// ─── save ─────────────────────────────────────────────────────────────────────

async function handleSave({ projectId, imageBase64, mimeType, sceneLabel }) {
  if (!projectId) return fail("projectId is required", 400);
  if (!imageBase64) return fail("imageBase64 is required", 400);
  if (!mimeType) return fail("mimeType is required", 400);

  const clip = await createClip(projectId, {
    sceneLabel: sceneLabel || undefined,
  });
  if (!clip) return fail("Project not found", 404);

  const ext = extForMime(mimeType);
  const storagePath = `projects/${projectId}/clips/${clip.id}/source.${ext}`;
  const buffer = Buffer.from(imageBase64, "base64");
  const { gcsPath, url } = await uploadBuffer(storagePath, buffer);

  const updated = await updateClip(projectId, clip.id, {
    clipType: "upload_footage",
    sourceImageGcsPath: gcsPath,
    sourceImageUrl: url,
  });

  return ok({ clip: updated });
}

// ─── build_prompt ─────────────────────────────────────────────────────────────

async function handleBuildPrompt({
  projectId,
  clipId,
  mode,
  userDescription = "",
  regenerating = false,
  previousFeedback = "",
}) {
  if (!projectId) return fail("projectId is required", 400);
  if (!clipId) return fail("clipId is required", 400);
  if (!["auto", "describe"].includes(mode)) return fail("mode must be auto or describe", 400);

  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);
  if (!clip.sourceImageGcsPath) return fail("No source image found for this clip", 400);

  const imageBuffer = await downloadBuffer(clip.sourceImageGcsPath);
  const imageBase64 = imageBuffer.toString("base64");
  const ext = clip.sourceImageGcsPath.split(".").pop().toLowerCase();
  const mimeType = mimeForExt(ext);

  const imageAnalysis = await analyzeImage(imageBase64, mimeType);

  let visiblePrompt;
  if (mode === "auto") {
    visiblePrompt = `${imageAnalysis} Animate this scene with subtle, natural motion. Apply gentle ambient movement appropriate to the setting — natural breathing, slight environmental motion, minimal camera sway. Keep all motion minimal and realistic.`;
  } else {
    const sanitized = userDescription.trim()
      ? await sanitizeMotionDesc(userDescription)
      : "Animate with subtle, natural ambient motion.";
    visiblePrompt = `${imageAnalysis} ${sanitized}`;
  }

  if (regenerating) {
    visiblePrompt +=
      " Previous generation was unsatisfactory. Focus on improving motion naturalness and fluidity while maintaining all visual elements exactly as shown in the source image.";
  }
  if (previousFeedback?.trim()) {
    visiblePrompt += ` Additional feedback: ${previousFeedback.trim()}.`;
  }

  const fullPrompt = `${visiblePrompt} ${INTEGRITY_RULES}`;

  const updatedClip = await updateClip(projectId, clipId, {
    visiblePrompt,
    fullPrompt,
  });

  return ok({ visiblePrompt, updatedClip });
}

// ─── generate_video ───────────────────────────────────────────────────────────

async function handleGenerateVideo({ projectId, clipId, visiblePrompt }) {
  if (!projectId || !clipId) return fail("projectId and clipId are required", 400);
  if (!visiblePrompt) return fail("visiblePrompt is required", 400);

  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);
  if (!clip.sourceImageGcsPath) return fail("No source image found for this clip", 400);

  const imageBuffer = await downloadBuffer(clip.sourceImageGcsPath);
  const imageBase64 = imageBuffer.toString("base64");
  const ext = clip.sourceImageGcsPath.split(".").pop().toLowerCase();
  const mimeType = mimeForExt(ext);

  // Full prompt = visible prompt + integrity rules (never shown to user)
  const fullPrompt = `${visiblePrompt.trim()} ${INTEGRITY_RULES}`;

  await updateClip(projectId, clipId, {
    visiblePrompt: visiblePrompt.trim(),
    fullPrompt,
    status: "In Progress",
  });

  const dataUri = `data:${mimeType};base64,${imageBase64}`;
  const taskId = await startVideoGeneration({
    promptImage: dataUri,
    promptText: fullPrompt,
    size: "16:9",
    durationSeconds: 10,
  });

  return ok({ taskId });
}

// ─── poll_video ───────────────────────────────────────────────────────────────

async function handlePollVideo({ projectId, clipId, taskId }) {
  if (!projectId || !clipId || !taskId) {
    return fail("projectId, clipId, and taskId are required", 400);
  }

  const result = await pollVideoOperation(taskId);
  if (!result.done) return ok({ done: false });

  // Download generated video from Kling
  const videoBuffer = await fetchToBuffer(result.video.url);

  const clip = await getClip(projectId, clipId);
  const existingVersions = clip?.videoVersions || [];
  const version = existingVersions.length + 1;

  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { gcsPath, url } = await uploadBuffer(storagePath, videoBuffer);

  const newVersions = [
    ...existingVersions,
    { version, gcsPath, url, createdAt: new Date().toISOString() },
  ];

  const updatedClip = await updateClip(projectId, clipId, {
    videoVersions: newVersions,
    approvedVideoGcsPath: gcsPath,
    approvedVideoUrl: url,
  });

  return ok({ done: true, videoUrl: url, version, updatedClip });
}

// ─── approve_clip ─────────────────────────────────────────────────────────────

async function handleApproveClip({ projectId, clipId, videoUrl }) {
  if (!projectId || !clipId) return fail("projectId and clipId are required", 400);
  if (!videoUrl) return fail("videoUrl is required", 400);

  // Find the gcsPath for the selected video URL so the export route can read it from disk.
  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);
  const matchingVersion = (clip.videoVersions || []).find((v) => v.url === videoUrl);

  const updatedClip = await updateClip(projectId, clipId, {
    status: "Approved",
    approvedVideoUrl: videoUrl,
    ...(matchingVersion?.gcsPath && { approvedVideoGcsPath: matchingVersion.gcsPath }),
  });

  return ok({ updatedClip });
}

// ─── placeholder_video ────────────────────────────────────────────────────────

async function handlePlaceholderVideo({ projectId, clipId }) {
  if (!projectId || !clipId) return fail("projectId and clipId are required", 400);

  let buffer;
  try {
    buffer = await fs.readFile(PLACEHOLDER_ASSET);
  } catch (err) {
    return fail(`Placeholder video asset missing: ${err.message}`, 500);
  }

  const clip = await getClip(projectId, clipId);
  const existingVersions = clip?.videoVersions || [];
  const version = existingVersions.length + 1;

  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { gcsPath, url } = await uploadBuffer(storagePath, buffer);

  const newVersions = [
    ...existingVersions,
    { version, gcsPath, url, placeholder: true, createdAt: new Date().toISOString() },
  ];

  const updatedClip = await updateClip(projectId, clipId, {
    videoVersions: newVersions,
    approvedVideoUrl: url,
    approvedVideoGcsPath: gcsPath,
    status: "In Progress",
  });

  return ok({ videoUrl: url, version, updatedClip });
}
