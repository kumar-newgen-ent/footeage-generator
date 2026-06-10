import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/upload
// body: { gcsPath?, url?, name? }
// Returns the local URL for the stored file. Images are served directly from
// public/generated/ so no external upload service is needed.
export const POST = handler(async (req) => {
  const { gcsPath, url } = await readJson(req);
  if (!gcsPath && !url) return fail("gcsPath or url is required", 400);

  // Prefer the gcsPath → derive the local serving URL from it.
  // If only a url is provided it is already a usable URL, return it as-is.
  const localUrl = gcsPath
    ? `/generated/${gcsPath.replace(/^[/\\]+/, "").replace(/\\/g, "/")}`
    : url;

  return ok({ url: localUrl });
});
