import { ok, fail, handler, readJson } from "@/lib/http";
import { startVideoGeneration } from "@/lib/evolinkVideo";
import { downloadBuffer, fetchToBuffer, detectImageMime } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/generate/video — start a Runway image-to-video generation.
// body: { version, prompt, imageGcsPath?, imageUrl?, size, durationSeconds }
export const POST = handler(async (req) => {
  const {
    version = 1,
    prompt,
    imageGcsPath,
    imageUrl,
    size = "16:9",
    durationSeconds = 5,
  } = await readJson(req);

  // Runway needs a reachable image. Our media is stored locally, so send the
  // source image as a base64 data URI built from the stored file.
  let promptImage;
  try {
    let buf;
    if (imageGcsPath) buf = await downloadBuffer(imageGcsPath);
    else if (imageUrl && /^https?:\/\//.test(imageUrl)) {
      // Only an absolute remote URL could be fetched by Runway directly.
      promptImage = imageUrl;
    }
    if (buf) {
      const mime = detectImageMime(buf);
      promptImage = `data:${mime};base64,${buf.toString("base64")}`;
    }
  } catch (err) {
    return fail(`Could not load source image: ${err.message}`, 400);
  }
  if (!promptImage) return fail("No source image available for video", 400);

  const operationName = await startVideoGeneration({
    promptImage,
    promptText: prompt,
    size,
    durationSeconds,
  });

  return ok({ operationName, version });
});
