import { ok, handler, readJson } from "@/lib/http";
import { constructPrompt } from "@/lib/gemini";

export const dynamic = "force-dynamic";

// POST /api/generate/prompt — build the live prompt preview with Gemini Flash.
// body: { characters, scenario, location, customLocation, clipLength, size, styleData }
export const POST = handler(async (req) => {
  const body = await readJson(req);
  const promptText = await constructPrompt(body); // user text gated inside constructPrompt
  return ok({ promptText });
}, { rateLimit: "generate" });
