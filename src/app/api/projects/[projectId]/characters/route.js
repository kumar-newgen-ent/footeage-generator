import {
  listCharacters,
  findCharacterByName,
  createCharacter,
  getProject,
} from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";
import { ROLES } from "@/lib/constants";

export const dynamic = "force-dynamic";

// GET /api/projects/:projectId/characters
export const GET = handler(async (_req, { params }) => {
  return ok(await listCharacters(params.projectId));
});

// POST /api/projects/:projectId/characters — add a character to the cast.
export const POST = handler(async (req, { params }) => {
  const { projectId } = params;
  const body = await readJson(req);

  const name = (body.name || "").trim();
  const role = body.role;
  if (!name) return fail("Character name is required", 400);
  if (!ROLES.includes(role)) return fail("Invalid role", 400);

  if (!(await getProject(projectId))) return fail("Project not found", 404);

  // Rule: the same character (by name) cannot appear twice / in two roles.
  const dup = await findCharacterByName(projectId, name);
  if (dup) {
    if (dup.role !== role) {
      return fail(
        `"${name}" already exists in this project as a ${dup.role}. The same character cannot appear in two different roles.`,
        409
      );
    }
    return fail(`"${name}" is already in this project's cast.`, 409);
  }

  const character = await createCharacter(
    projectId,
    { ...body, name, role },
    body.characterId
  );
  return ok(character, { status: 201 });
});
