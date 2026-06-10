import "server-only";
import { generateImage as evolinkGenerateImage } from "@/lib/evolink";

/**
 * Thin adapter that preserves the original geminiImage interface while
 * delegating to EvoLink for actual image generation.
 * The `references` param (face-uniqueness images) is accepted but ignored —
 * EvoLink image generation is text-to-image only.
 */
export async function generateImage({ prompt, size = "16:9", seed, references = [] }) {
  return evolinkGenerateImage({ prompt, size, seed });
}
