import { ok, fail, handler, readJson } from "@/lib/http";
import { PRESET_POOL, GENERATION_TIMEOUT_MS } from "@/lib/constants";
import { generateImage } from "@/lib/geminiImage";
import { uploadBuffer, getPoolUrl, setPoolUrl, paths } from "@/lib/storage";
import { withTimeout } from "@/lib/withTimeout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/pool/image  body: { presetId }
// Generates (once) and caches a stable headshot for a preset character.
export const POST = handler(async (req) => {
  const { presetId } = await readJson(req);
  const preset = PRESET_POOL.find((p) => p.id === presetId);
  if (!preset) return fail("Unknown preset", 404);

  // Return cached CDN URL if already generated.
  const cached = await getPoolUrl(preset.id);
  if (cached) return ok({ presetId, url: cached, cached: true });

  const prompt =
    `Professional corporate headshot portrait of a ${preset.role.toLowerCase()}: ${preset.appearance}. ` +
    `Neutral office background, soft studio lighting, photorealistic, looking at camera, friendly professional expression. No text, no watermark.`;

  const image = await withTimeout(
    generateImage({ prompt, size: "1:1", seed: preset.seed }),
    GENERATION_TIMEOUT_MS,
    "preset image generation"
  );

  const { url } = await uploadBuffer(paths.poolImage(preset.id), image.buffer);
  await setPoolUrl(preset.id, url);

  return ok({ presetId, url, cached: false });
});
