import { ok, handler, readJson } from "@/lib/http";
import { extractStyle } from "@/lib/gemini";

export const dynamic = "force-dynamic";

// POST /api/generate/style — extract a reusable style descriptor from an
// approved clip so future clips match automatically (style auto-lock).
// body: { promptText, scenario }
export const POST = handler(async (req) => {
  const body = await readJson(req);
  const styleData = await extractStyle(body);
  return ok({ styleData });
});
