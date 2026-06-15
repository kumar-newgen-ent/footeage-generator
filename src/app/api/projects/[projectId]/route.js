import {
  getBundle,
  getProject,
  updateProject,
  deleteProject,
} from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

// GET /api/projects/:projectId — full project with cast and clips.
export const GET = handler(async (_req, { params }) => {
  const bundle = await getBundle(params.projectId);
  if (!bundle) return fail("Project not found", 404);
  return ok(bundle);
});

const ALLOWED = ["name", "status", "clipSize", "styleLocked", "styleData", "imageStyleLock"];

// PATCH /api/projects/:projectId — update project-level settings.
export const PATCH = handler(async (req, { params }) => {
  const body = await readJson(req);
  const update = {};
  for (const key of ALLOWED) if (key in body) update[key] = body[key];
  if (!Object.keys(update).length) return fail("No valid fields to update", 400);

  const project = await updateProject(params.projectId, update);
  if (!project) return fail("Project not found", 404);
  return ok(project);
});

// DELETE /api/projects/:projectId — delete project and all its data.
export const DELETE = handler(async (_req, { params }) => {
  const existing = await getProject(params.projectId);
  if (!existing) return fail("Project not found", 404);
  await deleteProject(params.projectId);
  return ok({ deleted: true });
});
