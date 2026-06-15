import "server-only";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

function sizeToAspectRatio(size) {
  if (size === "9:16") return "9:16";
  if (size === "1:1") return "1:1";
  return "16:9";
}

async function generateWithGeminiModel(model, prompt, size, apiKey) {
  const res = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: sizeToAspectRatio(size) },
      },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini ${model} failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
  if (!imagePart) {
    const preview = JSON.stringify(data).slice(0, 300);
    throw new Error(`Gemini ${model} returned no image data: ${preview}`);
  }
  const imgData = imagePart.inlineData || imagePart.inline_data;
  return {
    buffer: Buffer.from(imgData.data, "base64"),
    mime: imgData.mimeType || imgData.mime_type || "image/png",
  };
}

export async function listModels() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return [];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  return data.models || [];
}

/**
 * Generate an image using Gemini image models.
 * Tries primary model first, falls back to secondary on failure.
 */
export async function generateImage({ prompt, size = "16:9", seed, references = [] }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");

  const primary = process.env.GEMINI_IMAGE_MODEL_PRIMARY || "gemini-3.1-flash-image";
  const fallback = process.env.GEMINI_IMAGE_MODEL_FALLBACK || "gemini-3-pro-image";

  let primaryErr;
  try {
    console.log(`[gemini-image] generating with ${primary}`);
    const result = await generateWithGeminiModel(primary, prompt, size, apiKey);
    console.log(`[gemini-image] success with ${primary}, mime: ${result.mime}`);
    return { ...result, seed };
  } catch (err) {
    primaryErr = err;
    console.warn(`[gemini-image] ${primary} failed: ${err.message}`);
  }

  try {
    console.log(`[gemini-image] falling back to ${fallback}`);
    const result = await generateWithGeminiModel(fallback, prompt, size, apiKey);
    console.log(`[gemini-image] success with ${fallback}`);
    return { ...result, seed };
  } catch (err) {
    throw new Error(
      `Gemini image generation failed on both models. ${primary}: ${primaryErr.message}. ${fallback}: ${err.message}`
    );
  }
}
