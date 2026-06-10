import { promises as fs } from "fs";
import path from "path";
import { ok, fail, handler, readJson } from "@/lib/http";
import { uploadBuffer, paths } from "@/lib/storage";

export const dynamic = "force-dynamic";

// A small bundled CC0 clip, copied in as a stand-in so testing can skip the
// real Runway call (and its credits). Lives outside /public/generated so it
// isn't treated as user media.
const PLACEHOLDER_ASSET = path.join(
  process.cwd(),
  "src",
  "lib",
  "assets",
  "placeholder.mp4"
);

// POST /api/generate/video/placeholder
// body: { projectId, clipId, version }
// Writes the placeholder video to the clip's video path in the same shape as a
// real generation, so it can be approved and exported like any other clip.
export const POST = handler(async (req) => {
  const { projectId, clipId, version = 1 } = await readJson(req);

  if (!projectId || !clipId) {
    return fail("projectId and clipId are required", 400);
  }

  let buffer;
  try {
    buffer = await fs.readFile(PLACEHOLDER_ASSET);
  } catch (err) {
    return fail(`Placeholder video asset missing: ${err.message}`, 500);
  }

  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { url, gcsPath } = await uploadBuffer(storagePath, buffer, "video/mp4");

  return ok({
    version,
    url,
    gcsPath,
    done: true,
    placeholder: true,
    createdAt: new Date().toISOString(),
  });
});
