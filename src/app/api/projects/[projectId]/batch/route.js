import {
  listClips,
  updateClip,
  updateProject,
  updateCharacter,
} from "@/lib/store";
import { ok, handler, readJson } from "@/lib/http";
import { CLIP_STATUS } from "@/lib/constants";

export const dynamic = "force-dynamic";

// POST /api/projects/:projectId/batch
// body: {
//   type: "location" | "style" | "appearance",
//   clipIds: [..] | "all",
//   value: { location, customLocation } | { styleData } | { characterId, appearanceDescription }
// }
// Applies the change, clears approved media and resets affected clips to Draft
// so they can be regenerated with the new settings.
export const POST = handler(async (req, { params }) => {
  const { projectId } = params;
  const { type, clipIds, value } = await readJson(req);

  const allClips = await listClips(projectId);
  let targets = allClips;
  if (Array.isArray(clipIds)) {
    const set = new Set(clipIds);
    targets = allClips.filter((c) => set.has(c.id));
  }

  // For appearance changes, restrict to clips that actually use the character.
  if (type === "appearance" && value?.characterId) {
    targets = targets.filter((c) =>
      (c.charactersUsed || []).includes(value.characterId)
    );
  }

  if (type === "style" && value?.styleData) {
    await updateProject(projectId, {
      styleData: value.styleData,
      styleLocked: true,
    });
  }
  if (type === "appearance" && value?.characterId) {
    await updateCharacter(projectId, value.characterId, {
      appearanceDescription: value.appearanceDescription || "",
    });
  }

  const resetMedia = {
    status: CLIP_STATUS.DRAFT,
    approvedImageUrl: null,
    approvedImageGcsPath: null,
    approvedVideoUrl: null,
    approvedVideoGcsPath: null,
  };

  for (const clip of targets) {
    const update = { ...resetMedia };
    if (type === "location" && value) {
      update.location = value.location ?? null;
      update.customLocation = value.customLocation ?? null;
    }
    await updateClip(projectId, clip.id, update);
  }

  return ok({ affected: targets.map((c) => c.id) });
});
