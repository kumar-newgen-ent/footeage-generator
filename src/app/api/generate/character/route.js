import { ok, fail, handler, readJson } from "@/lib/http";
import { generateImage } from "@/lib/evolinkImage";
import {
  uploadBuffer,
  downloadBuffer,
  fetchToBuffer,
  detectImageMime,
  paths,
} from "@/lib/storage";
import { listCharacters } from "@/lib/store";
import { buildGenerationRules, UNIQUENESS_INSTRUCTION } from "@/lib/characterRules";
import { withTimeout } from "@/lib/withTimeout";
import { GENERATION_TIMEOUT_MS } from "@/lib/constants";
import { assertCleanUserText, TEXT_LIMITS } from "@/lib/security/promptGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_REFS = 6;

// Read a character's stored image into a Buffer regardless of where it lives.
async function readCharacterImage(c) {
  if (c.gcsPath) return downloadBuffer(c.gcsPath);
  if (c.imageUrl && /^https?:\/\//.test(c.imageUrl)) return fetchToBuffer(c.imageUrl);
  if (c.imageUrl && c.imageUrl.startsWith("/generated/")) {
    return downloadBuffer(c.imageUrl.replace(/^\/generated\//, ""));
  }
  return null;
}

// POST /api/generate/character
// body: { projectId, characterId, version, prompt, role, size }
// `prompt` is the user-visible prompt. Fixed generation rules and the
// face-uniqueness instruction are appended here (server-side only) and never
// returned to the client.
export const POST = handler(async (req) => {
  const {
    projectId,
    characterId,
    version = 1,
    prompt,
    role = "Agent",
    size = "1:1",
  } = await readJson(req);

  if (!projectId || !characterId) {
    return fail("projectId and characterId are required", 400);
  }
  if (!prompt || prompt.trim().length < 5) {
    return fail("A prompt is required to generate a character", 400);
  }
  // Security gate: user prompt is concatenated before the hidden framing /
  // uniqueness rules — block injection attempts to override them.
  const cleanPrompt = assertCleanUserText(prompt, { field: "prompt", maxLen: TEXT_LIMITS.description });

  // Silently gather existing approved character images as Gemini Vision refs.
  const references = [];
  try {
    const existing = await listCharacters(projectId);
    for (const c of existing) {
      if (references.length >= MAX_REFS) break;
      if (c.id === characterId || !c.imageUrl) continue;
      let buf = null;
      try {
        buf = await readCharacterImage(c);
      } catch {
        /* skip unreadable reference */
      }
      if (buf) references.push({ data: buf.toString("base64"), mime: detectImageMime(buf) });
    }
  } catch {
    /* no references available */
  }

  // The visible prompt carries role base + role appearance rules + user input.
  // The framing rules are ALWAYS appended here, server-side only, AFTER whatever
  // the user submitted — so even if the user clears or rewrites the prompt box,
  // composition consistency is still enforced. The silent face-uniqueness
  // instruction is appended last, when reference images exist.
  let finalPrompt = `${cleanPrompt}\n\n${buildGenerationRules(role)}`;
  if (references.length) finalPrompt += `\n\n${UNIQUENESS_INSTRUCTION}`;

  const image = await withTimeout(
    generateImage({ prompt: finalPrompt, size, references }),
    GENERATION_TIMEOUT_MS,
    "character image generation"
  );

  const storagePath = paths.characterImage(projectId, characterId, version);
  const { url, gcsPath } = await uploadBuffer(storagePath, image.buffer, image.mime);

  // Return only the user-visible prompt — never the appended rules.
  return ok({
    version,
    url,
    gcsPath,
    prompt: cleanPrompt,
    createdAt: new Date().toISOString(),
  });
}, { rateLimit: "generate" });
