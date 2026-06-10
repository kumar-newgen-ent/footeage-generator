import { ok, fail, handler, readJson } from "@/lib/http";
import { PRESET_POOL, GENERATION_TIMEOUT_MS } from "@/lib/constants";
import { generateImage } from "@/lib/geminiImage";
import { uploadBuffer, exists, publicUrl, paths } from "@/lib/storage";
import { withTimeout } from "@/lib/withTimeout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/pool/image  body: { presetId }
// Generates (once) and caches a stable headshot for a preset character.
export const POST = handler(async (req) => {
  const { presetId } = await readJson(req);
  const preset = PRESET_POOL.find((p) => p.id === presetId);
  if (!preset) return fail("Unknown preset", 404);

  const storagePath = paths.poolImage(preset.id);

  // Return cached image if it already exists.
  if (await exists(storagePath)) {
    return ok({ presetId, url: publicUrl(storagePath), cached: true });
  }

  const prompt =
    `Professional corporate headshot portrait of a ${preset.role.toLowerCase()}: ${preset.appearance}. ` +
    `Neutral office background, soft studio lighting, photorealistic, looking at camera, friendly professional expression. No text, no watermark.`;

  const image = await withTimeout(
    generateImage({ prompt, size: "1:1", seed: preset.seed }),
    GENERATION_TIMEOUT_MS,
    "preset image generation"
  );

  const { url } = await uploadBuffer(storagePath, image.buffer, image.mime);

  return ok({ presetId, url, cached: false });
});
