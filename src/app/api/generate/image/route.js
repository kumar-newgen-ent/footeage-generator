import { ok, fail, handler, readJson } from "@/lib/http";
import { generateImage } from "@/lib/evolinkImage";
import { uploadBuffer, paths } from "@/lib/storage";
import { withTimeout } from "@/lib/withTimeout";
import { GENERATION_TIMEOUT_MS } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/generate/image
// body: { projectId, target: { type: "character"|"clip", id }, version, prompt, size, seed }
export const POST = handler(async (req) => {
  const { projectId, target, version = 1, prompt, size = "16:9", seed } =
    await readJson(req);

  if (!projectId || !target?.id || !target?.type) {
    return fail("projectId and target {type,id} are required", 400);
  }
  if (!prompt || prompt.trim().length < 10) {
    return fail("A prompt is required to generate an image", 400);
  }

  const image = await withTimeout(
    generateImage({ prompt, size, seed }),
    GENERATION_TIMEOUT_MS,
    "image generation"
  );

  const storagePath =
    target.type === "character"
      ? paths.characterImage(projectId, target.id, version)
      : paths.clipImage(projectId, target.id, version);

  const { url, gcsPath } = await uploadBuffer(
    storagePath,
    image.buffer,
    image.mime
  );

  return ok({
    version,
    url,
    gcsPath,
    prompt,
    seed: image.seed,
    createdAt: new Date().toISOString(),
  });
});
