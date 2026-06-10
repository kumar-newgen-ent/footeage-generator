import { updateCharacter, deleteCharacter } from "@/lib/store";
import { ok, fail, handler, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const ALLOWED = [
  "name",
  "appearanceDescription",
  "imageUrl",
  "gcsPath",
  "lockedAfterUse",
  "versions",
];

// PATCH /api/projects/:projectId/characters/:characterId
export const PATCH = handler(async (req, { params }) => {
  const { projectId, characterId } = params;
  const body = await readJson(req);
  const update = {};
  for (const key of ALLOWED) if (key in body) update[key] = body[key];
  if (!Object.keys(update).length) return fail("No valid fields to update", 400);

  const character = await updateCharacter(projectId, characterId, update);
  if (!character) return fail("Character not found", 404);
  return ok(character);
});

// DELETE /api/projects/:projectId/characters/:characterId
export const DELETE = handler(async (_req, { params }) => {
  const { projectId, characterId } = params;
  const removed = await deleteCharacter(projectId, characterId);
  if (!removed) return fail("Character not found", 404);
  return ok({ deleted: true });
});
