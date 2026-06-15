import "server-only";
import { fal } from "@fal-ai/client";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  if (!process.env.FAL_API_KEY) {
    throw new Error("FAL_API_KEY is not configured");
  }
  fal.config({ credentials: process.env.FAL_API_KEY });
  configured = true;
}

// Map our aspect ratios to Fal's image_size presets.
const SIZE_MAP = {
  "16:9": "landscape_16_9",
  "9:16": "portrait_16_9",
  "1:1": "square_hd",
};

const IMAGE_MODEL = "fal-ai/flux/dev";

/**
 * Generate a photorealistic image from a prompt.
 * @returns {Promise<{url: string, width:number, height:number, seed:number}>}
 */
export async function generateImage({ prompt, size = "16:9", seed }) {
  ensureConfigured();

  const input = {
    prompt,
    image_size: SIZE_MAP[size] || "landscape_16_9",
    num_images: 1,
    num_inference_steps: 28,
    guidance_scale: 3.5,
    enable_safety_checker: true,
  };
  if (typeof seed === "number") input.seed = seed;

  const result = await fal.subscribe(IMAGE_MODEL, { input, logs: false });
  const image = result?.data?.images?.[0];
  if (!image?.url) {
    throw new Error("Image generation returned no image");
  }
  return {
    url: image.url,
    width: image.width,
    height: image.height,
    seed: result?.data?.seed ?? seed,
  };
}
