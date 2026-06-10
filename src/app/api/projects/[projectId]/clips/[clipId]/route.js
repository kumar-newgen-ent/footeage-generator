import { getClip, updateClip, deleteClip } from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const ALLOWED = [
  "sceneLabel",
  "status",
  "charactersUsed",
  "scenario",
  "location",
  "customLocation",
  "clipLength",
  "clipSize",
  "promptText",
  "imageVersions",
  "videoVersions",
  "approvedImageUrl",
  "approvedImageGcsPath",
  "approvedVideoUrl",
  "approvedVideoGcsPath",
  "order",
];

// GET single clip
export const GET = handler(async (_req, { params }) => {
  const clip = await getClip(params.projectId, params.clipId);
  if (!clip) return fail("Clip not found", 404);
  return ok(clip);
});

// PATCH — update clip fields. Locks characters when the clip is approved
// (handled inside the store's updateClip).
export const PATCH = handler(async (req, { params }) => {
  const body = await readJson(req);
  const update = {};
  for (const key of ALLOWED) if (key in body) update[key] = body[key];
  if (!Object.keys(update).length) return fail("No valid fields to update", 400);

  const clip = await updateClip(params.projectId, params.clipId, update);
  if (!clip) return fail("Clip not found", 404);
  return ok(clip);
});

// DELETE clip
export const DELETE = handler(async (_req, { params }) => {
  const removed = await deleteClip(params.projectId, params.clipId);
  if (!removed) return fail("Clip not found", 404);
  return ok({ deleted: true });
});
