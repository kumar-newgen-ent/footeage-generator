import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { ok, fail, handler, readJson } from "@/lib/http";
import { uploadBuffer, downloadBuffer, fetchToBuffer, detectImageMime, paths } from "@/lib/storage";
import { createClip, getClip, updateClip } from "@/lib/store";
import { startVideoGeneration, pollVideoOperation } from "@/lib/evolinkVideo";
import { INTEGRITY_RULES, buildVideoPrompt } from "@/lib/videoPromptBuilder";
import { validateAndStripImage } from "@/lib/security/images";
import { assertCleanUserText, TEXT_LIMITS } from "@/lib/security/promptGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PLACEHOLDER_ASSET = path.join(
  process.cwd(),
  "src",
  "lib",
  "assets",
  "placeholder.mp4"
);

// ─── helpers ─────────────────────────────────────────────────────────────────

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
}, { rateLimit: "generate" });

// ─── save ─────────────────────────────────────────────────────────────────────

async function handleSave({ projectId, imageBase64, mimeType, sceneLabel }) {
  if (!projectId) return fail("projectId is required", 400);
  if (!imageBase64) return fail("imageBase64 is required", 400);
  if (!mimeType) return fail("mimeType is required", 400);

  // Security: validate the upload (real format/size/dimensions, not the claimed
  // MIME) and strip metadata (EXIF/XMP) by re-encoding via sharp.
  const { buffer, mime: cleanMime, ext } = await validateAndStripImage({
    base64: imageBase64,
    mimeType,
  });

  const clip = await createClip(projectId, {
    sceneLabel: sceneLabel || undefined,
  });
  if (!clip) return fail("Project not found", 404);

  const storagePath = `projects/${projectId}/clips/${clip.id}/source.${ext}`;
  const { gcsPath, url } = await uploadBuffer(storagePath, buffer);

  const updated = await updateClip(projectId, clip.id, {
    clipType: "upload_footage",
    sourceImageGcsPath: gcsPath,
    sourceImageUrl: url,
    sourceImageMime: cleanMime,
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
  const mimeType = clip.sourceImageMime || detectImageMime(imageBuffer);

  const visiblePrompt = await buildVideoPrompt(imageBase64, mimeType, mode, userDescription, regenerating, previousFeedback);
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
  // Security gate: visiblePrompt may be posted directly; it precedes INTEGRITY_RULES.
  const cleanVisible = assertCleanUserText(visiblePrompt, { field: "visiblePrompt", maxLen: TEXT_LIMITS.scenario });

  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);
  if (!clip.sourceImageGcsPath) return fail("No source image found for this clip", 400);

  const imageBuffer = await downloadBuffer(clip.sourceImageGcsPath);
  const imageBase64 = imageBuffer.toString("base64");
  const mimeType = clip.sourceImageMime || detectImageMime(imageBuffer);

  // Full prompt = visible prompt + integrity rules (never shown to user)
  const fullPrompt = `${cleanVisible} ${INTEGRITY_RULES}`;

  await updateClip(projectId, clipId, {
    visiblePrompt: cleanVisible,
    fullPrompt,
    status: "In Progress",
  });

  const dataUri = `data:${mimeType};base64,${imageBase64}`;
  const taskId = await startVideoGeneration({
    promptImage: dataUri,
    promptText: fullPrompt,
    size: "16:9",
    durationSeconds: 8,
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

  const clip = await getClip(projectId, clipId);
  const existingVersions = clip?.videoVersions || [];

  // Idempotency by taskId: same task already saved.
  const byTask = existingVersions.find((v) => v.taskId === taskId);
  if (byTask) {
    return ok({ done: true, videoUrl: byTask.url, version: byTask.version, updatedClip: clip });
  }

  // URL dedup: same source video URL from EvoLink already saved.
  const sourceVideoUrl = result.video.url;
  const byUrl = existingVersions.find((v) => v.sourceVideoUrl === sourceVideoUrl);
  if (byUrl) {
    return ok({ done: true, videoUrl: byUrl.url, version: byUrl.version, updatedClip: clip });
  }

  // Download generated video from EvoLink and upload to CDN.
  const videoBuffer = await fetchToBuffer(sourceVideoUrl);

  const version = existingVersions.length + 1;

  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { gcsPath, url } = await uploadBuffer(storagePath, videoBuffer);

  const newVersions = [
    ...existingVersions,
    { version, gcsPath, url, taskId, sourceVideoUrl, createdAt: new Date().toISOString() },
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

  // Upload placeholder to CDN, then check if this exact CDN URL already exists.
  const version = existingVersions.length + 1;
  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { gcsPath, url } = await uploadBuffer(storagePath, buffer);

  const byUrl = existingVersions.find((v) => v.url === url);
  if (byUrl) {
    return ok({ videoUrl: byUrl.url, version: byUrl.version, updatedClip: clip });
  }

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
