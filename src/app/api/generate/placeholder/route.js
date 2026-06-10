import { ok, fail, handler, readJson } from "@/lib/http";
import { uploadBuffer, paths } from "@/lib/storage";
import { placeholderPng } from "@/lib/placeholder";

export const dynamic = "force-dynamic";

// POST /api/generate/placeholder
// body: { projectId, target: { type: "character"|"clip", id }, version, size }
// Testing aid: writes a locally-generated placeholder image (no API call) in
// the same shape as /api/generate/image, so the clip can advance to video.
export const POST = handler(async (req) => {
  const { projectId, target, version = 1, size = "16:9" } = await readJson(req);

  if (!projectId || !target?.id || !target?.type) {
    return fail("projectId and target {type,id} are required", 400);
  }

  const buffer = placeholderPng({ size });
  const storagePath =
    target.type === "character"
      ? paths.characterImage(projectId, target.id, version)
      : paths.clipImage(projectId, target.id, version);

  const { url, gcsPath } = await uploadBuffer(storagePath, buffer, "image/png");

  return ok({
    version,
    url,
    gcsPath,
    prompt: "[placeholder image — generated locally for testing]",
    placeholder: true,
    createdAt: new Date().toISOString(),
  });
});
