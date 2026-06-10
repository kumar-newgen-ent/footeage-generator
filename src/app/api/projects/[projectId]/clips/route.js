import { listClips, createClip, getProject } from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

// GET /api/projects/:projectId/clips
export const GET = handler(async (_req, { params }) => {
  return ok(await listClips(params.projectId));
});

// POST /api/projects/:projectId/clips — create a new (or duplicated) clip.
export const POST = handler(async (req, { params }) => {
  const { projectId } = params;
  if (!(await getProject(projectId))) return fail("Project not found", 404);
  const body = await readJson(req);
  const clip = await createClip(projectId, body);
  return ok(clip, { status: 201 });
});
