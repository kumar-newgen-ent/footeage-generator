import { ok, fail, handler, readJson } from "@/lib/http";
import { pollVideoOperation } from "@/lib/evolinkVideo";
import { uploadBuffer, fetchToBuffer, paths } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/generate/video/poll
// body: { projectId, clipId, version, operationName }
// Returns { done:false } while running, or the saved video when complete.
export const POST = handler(async (req) => {
  const { projectId, clipId, version = 1, operationName } = await readJson(req);
  if (!operationName) return fail("operationName is required", 400);

  const result = await pollVideoOperation(operationName);
  if (!result.done) return ok({ done: false });

  // Kling returns a hosted URL — fetch it and store it locally.
  const buffer = await fetchToBuffer(result.video.url);
  const storagePath = paths.clipVideo(projectId, clipId, version);
  const { url, gcsPath } = await uploadBuffer(storagePath, buffer, "video/mp4");

  return ok({
    done: true,
    version,
    url,
    gcsPath,
    createdAt: new Date().toISOString(),
  });
});
