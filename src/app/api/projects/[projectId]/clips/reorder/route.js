import { reorderClips } from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

// POST /api/projects/:projectId/clips/reorder  body: { order: [clipId, ...] }
export const POST = handler(async (req, { params }) => {
  const { order } = await readJson(req);
  if (!Array.isArray(order)) return fail("order must be an array of clip ids", 400);
  const okResult = await reorderClips(params.projectId, order);
  if (!okResult) return fail("Project not found", 404);
  return ok({ reordered: true });
});
