import { ok, handler } from "@/lib/http";
import { listModels } from "@/lib/geminiImage";

export const dynamic = "force-dynamic";

// TEMPORARY DEBUG ROUTE — GET /api/debug/models
// Lists every model the current GEMINI_API_KEY can access, so we can see
// exactly which models (and supported generation methods) the key has.
// Remove this route once the 404 issue is resolved.
export const GET = handler(async () => {
  const models = await listModels();
  return ok({
    count: models.length,
    models: models.map((m) => ({
      name: m.name,
      displayName: m.displayName,
      supportedGenerationMethods: m.supportedGenerationMethods || [],
    })),
  });
});
