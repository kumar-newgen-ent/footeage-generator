import { ok, handler, readJson } from "@/lib/http";
import { extractStyle, extractImageStyle } from "@/lib/gemini";
import { downloadBuffer, detectImageMime } from "@/lib/storage";

export const dynamic = "force-dynamic";

// POST /api/generate/style
// action "image_style": { imagePath } → { imageStyleLock }
// default:             { promptText, scenario } → { styleData }
export const POST = handler(async (req) => {
  const body = await readJson(req);

  if (body.action === "image_style") {
    const { imagePath } = body;
    if (!imagePath) return ok({ imageStyleLock: null });
    try {
      const buffer = await downloadBuffer(imagePath);
      const mimeType = detectImageMime(buffer);
      const base64 = buffer.toString("base64");
      const imageStyleLock = await extractImageStyle(base64, mimeType);
      return ok({ imageStyleLock });
    } catch (err) {
      console.error("[style] extractImageStyle failed:", err.message);
      return ok({ imageStyleLock: null });
    }
  }

  const styleData = await extractStyle(body); // promptText/scenario gated inside extractStyle
  return ok({ styleData });
}, { rateLimit: "generate" });
