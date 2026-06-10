import { listProjects, createProject } from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

// GET /api/projects — list all projects, most recently edited first.
export const GET = handler(async () => {
  return ok(await listProjects());
});

// POST /api/projects — create a new project.
export const POST = handler(async (req) => {
  const body = await readJson(req);
  const name = (body.name || "").trim();
  if (!name) return fail("Project name is required", 400);
  const type = body.type || "consistent_series";
  const project = await createProject(name, type);
  return ok(project, { status: 201 });
});
