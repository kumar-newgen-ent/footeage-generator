import { ok, fail, handler, readJson } from "@/lib/http";
import { generateImage as evolinkGenerateImage } from "@/lib/evolinkImage";
import { generateImage as geminiGenerateImage } from "@/lib/geminiImage";
import { uploadBuffer, downloadBuffer, paths } from "@/lib/storage";
import { uploadBufferToPublicUrl } from "@/lib/evolink";
import { getClip, listCharacters } from "@/lib/store";
import { withTimeout } from "@/lib/withTimeout";
import { GENERATION_TIMEOUT_MS } from "@/lib/constants";
import { assertCleanUserText, TEXT_LIMITS } from "@/lib/security/promptGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/generate/image
// body: { projectId, target: { type: "character"|"clip", id }, version, prompt, size, seed, provider?: "gemini"|"evolink" }
//
// Consistent series flow:
//   1. Add Character → AddCharacterModal saves imageUrl+gcsPath to character record
//   2. Create Clip → user selects characters (clip.charactersUsed[])
//   3. BuildStep builds prompt via constructPrompt (gemini.js) → sent here as `prompt`
//   4. POST here (any provider):
//      a. Fetch clip.charactersUsed → usedChars[]
//      b. Prepend STRICT REQUIREMENT headcount + per-character appearance block to prompt
//   5. POST here (provider=evolink, AI-generated character images only):
//      a. Download each char's gcsPath or imageUrl
//      b. uploadBufferToPublicUrl → ImgBB → public URL
//      c. referenceUrls[] passed to evolinkImage.generateImage → body.image_urls
//      NOTE: EvoLink blocks real person photos — character images must be AI-generated
//   6. On first image approval → ImageReview.approve() calls /api/generate/style
//      → extractImageStyle() → project.imageStyleLock applied to all future prompts
//   7. Video → generate/video/route.js appends INTEGRITY_RULES
export const POST = handler(async (req) => {
  const {
    projectId,
    target,
    version = 1,
    prompt,
    size = "16:9",
    seed,
    provider = "gemini",
  } = await readJson(req);

  if (!projectId || !target?.id || !target?.type) {
    return fail("projectId and target {type,id} are required", 400);
  }
  // Guard against the prompt being accidentally passed as a non-string (e.g. the
  // { promptText } object returned by Generate.prompt() — callers must destructure it).
  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 10) {
    return fail("A valid string prompt is required to generate an image", 400);
  }
  // Security gate: this prompt is concatenated before the hard headcount /
  // appearance / outfit constraints — block injection that tries to override them.
  const cleanPrompt = assertCleanUserText(prompt, { field: "prompt", maxLen: TEXT_LIMITS.description });

  const generateFn = provider === "evolink" ? evolinkGenerateImage : geminiGenerateImage;
  console.log(`[generate/image] provider: ${provider}`);

  // ── Step 1: load character data for all clip targets ──────────────────────
  let usedChars = [];
  let referenceUrls = [];

  if (target.type === "clip") {
    try {
      const clip = await getClip(projectId, target.id);
      if (clip?.charactersUsed?.length > 0) {
        const allChars = await listCharacters(projectId);
        usedChars = allChars.filter((c) => clip.charactersUsed.includes(c.id));
        console.log(
          `[generate/image] ${usedChars.length} character(s) selected: ${usedChars.map((c) => c.name).join(", ")}`
        );
      }
    } catch (err) {
      console.warn("[generate/image] could not load character data:", err.message);
    }

    // ── Step 2 (EvoLink only): upload AI-generated character images as reference ──
    // Note: EvoLink blocks real person photos — character images must be AI-generated.
    if (provider === "evolink" && usedChars.length > 0) {
      const refResults = await Promise.allSettled(
        usedChars.map(async (char) => {
          const pathOrUrl = char.gcsPath || char.imageUrl;
          if (!pathOrUrl) {
            console.warn(`[generate/image] ${char.name} has no base image — skipping reference`);
            return null;
          }
          const buffer = await downloadBuffer(pathOrUrl);
          return uploadBufferToPublicUrl(buffer);
        })
      );
      referenceUrls = refResults
        .filter((r) => r.status === "fulfilled" && r.value)
        .map((r) => r.value);
      console.log(`[generate/image] reference images: ${referenceUrls.length}`);
    }
  }

  // ── Step 3: build final prompt with hard constraints ──────────────────────
  // The hard constraint + appearance block are injected HERE at the route level
  // so they apply regardless of whether Gemini or the local fallback built the
  // scene description, and regardless of which image provider is used.
  let finalPrompt = cleanPrompt;

  if (usedChars.length > 0) {
    const count = usedChars.length;
    const nameList = usedChars.map((c) => `${c.name} (${c.role})`).join(", ");

    const hardConstraint =
      `STRICT REQUIREMENT: This image must contain ONLY these exact people and no one else: ${nameList}. ` +
      `Do not add any other people, background figures, or additional characters under any circumstances. ` +
      `Exactly ${count} ${count === 1 ? "person" : "people"} in this scene.`;

    const appearanceLines = usedChars
      .map(
        (c) =>
          `${c.name} (${c.role}) appearance: ${c.appearanceDescription || "professional corporate appearance"}.`
      )
      .join(" ");

    // Scene prompt first, then headcount + appearance — outfit lock appended last for highest weight
    finalPrompt = `${cleanPrompt}\n\n${hardConstraint}\n\n${appearanceLines}`;
    console.log(`[generate/image] hard constraint + appearance block appended for ${count} character(s)`);
  }

  if (referenceUrls.length > 0) {
    // Build per-character outfit lines from their stored appearance descriptions
    const outfitLines = usedChars
      .filter((c) => c.appearanceDescription)
      .map((c) => {
        const outfitMatch = c.appearanceDescription.match(/(?:wears?|wearing|dressed in|outfit:|clothing:)[^.]+\./i);
        return outfitMatch
          ? `${c.name}: ${outfitMatch[0]}`
          : `${c.name}: same outfit as shown in reference photo.`;
      })
      .join(" ");

    finalPrompt +=
      `\n\nREFERENCE IMAGES PROVIDED. ABSOLUTE OUTFIT RULE — HIGHEST PRIORITY: ` +
      `The character(s) must wear the EXACT same clothing as shown in the reference photo. ` +
      `Do NOT change, update, stylise, or substitute any garment under any circumstances. ` +
      (outfitLines ? `Required outfit(s): ${outfitLines} ` : "") +
      `Same colours, same style, same fit — outfit is locked and must be identical to the reference image regardless of scene or setting.`;
    console.log(`[generate/image] ${referenceUrls.length} reference image(s) attached`);
  }

  const image = await withTimeout(
    generateFn({ prompt: finalPrompt, size, seed, referenceUrls }),
    GENERATION_TIMEOUT_MS,
    "image generation"
  );

  const storagePath =
    target.type === "character"
      ? paths.characterImage(projectId, target.id, version)
      : paths.clipImage(projectId, target.id, version);

  const { url, gcsPath } = await uploadBuffer(storagePath, image.buffer, image.mime);

  return ok({
    version,
    url,
    gcsPath,
    prompt: cleanPrompt,
    seed: image.seed,
    createdAt: new Date().toISOString(),
  });
}, { rateLimit: "generate" });
