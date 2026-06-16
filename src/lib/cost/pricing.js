/**
 * SINGLE SOURCE OF TRUTH for generation pricing (USD).
 *
 * This is plain, framework-agnostic data so an admin can swap/update rates
 * without touching component or engine code. Verified production pricing sheet
 * (June 2026). Rates in the sheet are RANGES; for a real-time ticker we need one
 * number per event, so each model exposes a `typical` value (the recommended /
 * medium-quality default from the sheet's notes). The full range is kept in
 * comments + `range` fields for reference.
 *
 * Units:
 *   - image models  → USD per image (`typical`, or `byRes[tier]` when known)
 *   - video models  → USD per second (`perSecond`)
 *   - llm           → flat USD per call (token counts aren't returned client-side)
 */

export const PRICING = {
  image: {
    // EvoLink GPT-Image-2 (primary). $0.006–$0.211 @1024². Medium quality ≈ $0.053.
    "gpt-image-2": {
      provider: "evolink",
      typical: 0.053,
      range: [0.006, 0.211],
      unit: "image",
    },
    // Gemini 3.1 Flash Image (fallback). By resolution. Default 1K.
    "gemini-3.1-flash-image": {
      provider: "gemini",
      typical: 0.067,
      byRes: { "1K": 0.067, "2K": 0.101, "4K": 0.151 },
      unit: "image",
    },
    // Gemini 3 Pro Image (secondary fallback). Higher quality / cost.
    "gemini-3-pro-image": {
      provider: "gemini",
      typical: 0.134,
      byRes: { "1K": 0.134, "2K": 0.134, "4K": 0.24 },
      unit: "image",
    },
  },

  video: {
    // EvoLink Seedance 1.5 Pro (primary). Per second. 720p mid ≈ $0.039.
    "seedance-1.5-pro": {
      provider: "evolink",
      perSecond: 0.039,
      range720p: [0.026, 0.052],
      unit: "second",
    },
    // Kling v3 (alternative). 720p standard ≈ $0.105 w/ audio mid.
    "kling-v3": {
      provider: "kling",
      perSecond: 0.105,
      range720p: [0.084, 0.126],
      unit: "second",
    },
    // Runway gen4_turbo — used by the consistent_series flow (src/lib/runway.js).
    // NOT in the supplied sheet; rate below is a PLACEHOLDER — confirm & update.
    "runway-gen4-turbo": {
      provider: "runway",
      perSecond: 0.05,
      PLACEHOLDER: true,
      unit: "second",
    },
  },

  // Gemini 2.5 / 1.5 Flash prompt + vision calls. Token counts aren't surfaced
  // to the client, so we charge a small configurable flat estimate per call.
  llm: {
    flatPerCall: 0.004,
    note: "Flat estimate for Gemini Flash prompt/style/vision calls.",
  },

  // Fallbacks used when a payload is missing/partial or names an unknown model.
  defaults: {
    imageTypical: 0.06,
    videoPerSecond: 0.04,
    videoDurationSeconds: 8,
    llmFlat: 0.004,
  },
};

/**
 * Resolve which model a generation used from the loose info available at the
 * client trigger site (provider string + kind). Mirrors the route defaults:
 *   - image: provider "evolink" → gpt-image-2; otherwise Gemini Flash Image
 *   - video: provider "runway"/consistent_series → runway; otherwise Seedance
 */
export function resolveModel(kind, { provider } = {}) {
  if (kind === "image") {
    return provider === "evolink" ? "gpt-image-2" : "gemini-3.1-flash-image";
  }
  if (kind === "video") {
    if (provider === "runway") return "runway-gen4-turbo";
    if (provider === "kling") return "kling-v3";
    return "seedance-1.5-pro";
  }
  return null;
}

// Map an aspect-ratio size string to a Gemini resolution tier. All current
// clips are 16:9 (1280×720) / 1:1 (1024²) → ~1K.
export function resolutionTier(size) {
  switch (size) {
    case "4K":
    case "3840:2160":
      return "4K";
    case "2K":
    case "2560:1440":
      return "2K";
    default:
      return "1K";
  }
}
