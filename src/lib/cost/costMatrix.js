/**
 * cost_matrix — versioned pricing model for the Admin panel (/admin/pricing).
 *
 * Lets non-programmers manage model prices WITHOUT touching code. Each model
 * keeps a history of dated price versions; the price "in effect" for any date
 * is the latest version whose effectiveDate is on/before that date. So a video
 * generated in the past can always be costed at the price that was live then.
 *
 * Persistence: changes are saved to localStorage (this browser). "Export
 * cost_matrix.json" downloads the file so it can be committed to GitHub and
 * become the real source of truth in the pipeline.
 *
 * Integration note for Shreya: `priceInEffect(model, date)` is the single hook
 * the generation pipeline / costEngine should call to price an event. Defaults
 * below mirror src/lib/cost/pricing.js so nothing diverges on first merge.
 *
 * Billing types:
 *   "tokens"  → version: { effectiveDate, input, output }  (USD per 1M tokens)
 *   "image"   → version: { effectiveDate, price }          (USD per image)
 *   "seconds" → version: { effectiveDate, perSecond }       (USD per second)
 */

export const STORAGE_KEY = "oneframe_cost_matrix_v1";

export const DEFAULT_MATRIX = {
  schema: 1,
  models: [
    {
      id: "gemini-2.5-flash",
      name: "Gemini 2.5 Flash",
      type: "tokens",
      provider: "google",
      versions: [
        { effectiveDate: "2025-01-01", input: 0.35, output: 2.8 },
        { effectiveDate: "2026-06-01", input: 0.3, output: 2.5 },
      ],
    },
    {
      id: "gpt-image-2",
      name: "GPT-Image-2",
      type: "image",
      provider: "evolink",
      versions: [
        { effectiveDate: "2025-06-01", price: 0.06 },
        { effectiveDate: "2026-05-01", price: 0.053 },
      ],
    },
    {
      id: "gemini-3.1-flash-image",
      name: "Gemini 3.1 Flash Image",
      type: "image",
      provider: "google",
      versions: [{ effectiveDate: "2026-03-01", price: 0.067 }],
    },
    {
      id: "gemini-3-pro-image",
      name: "Gemini 3 Pro Image",
      type: "image",
      provider: "google",
      versions: [{ effectiveDate: "2026-03-01", price: 0.134 }],
    },
    {
      id: "seedance-1.5-pro",
      name: "Seedance 1.5 Pro",
      type: "seconds",
      provider: "evolink",
      versions: [
        { effectiveDate: "2025-11-01", perSecond: 0.045 },
        { effectiveDate: "2026-05-01", perSecond: 0.039 },
      ],
    },
    {
      id: "kling-v3",
      name: "Kling v3",
      type: "seconds",
      provider: "kling",
      versions: [{ effectiveDate: "2026-02-01", perSecond: 0.105 }],
    },
    {
      id: "runway-gen4-turbo",
      name: "Runway gen4_turbo",
      type: "seconds",
      provider: "runway",
      // PLACEHOLDER rate — not on the official sheet. Confirm & update.
      versions: [{ effectiveDate: "2026-01-01", perSecond: 0.05 }],
    },
  ],
};

// Field that each billing type exposes on a version, for generic rendering.
export const TYPE_FIELDS = {
  tokens: [
    { key: "input", label: "Input / 1M" },
    { key: "output", label: "Output / 1M" },
  ],
  image: [{ key: "price", label: "Per image" }],
  seconds: [{ key: "perSecond", label: "Per second" }],
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function loadMatrix() {
  if (typeof window === "undefined") return clone(DEFAULT_MATRIX);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(DEFAULT_MATRIX);
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.models)) return clone(DEFAULT_MATRIX);
    return parsed;
  } catch {
    return clone(DEFAULT_MATRIX);
  }
}

export function saveMatrix(matrix) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(matrix));
  } catch {
    /* storage full / blocked — non-fatal */
  }
}

export function resetMatrix() {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  return clone(DEFAULT_MATRIX);
}

/** Versions sorted newest-first. */
export function sortedVersions(model) {
  return [...(model.versions || [])].sort((a, b) =>
    a.effectiveDate < b.effectiveDate ? 1 : -1
  );
}

/** The version live as of `asOf` (default: today). */
export function currentVersion(model, asOf) {
  const ref = asOf || new Date().toISOString().slice(0, 10);
  const eligible = (model.versions || [])
    .filter((v) => v.effectiveDate <= ref)
    .sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1));
  // If none are effective yet, fall back to the earliest known version.
  return eligible[0] || sortedVersions(model).slice(-1)[0] || null;
}

/**
 * The numeric price(s) in effect for a model on a date. Returns the raw version
 * object — callers read the field(s) for the model's billing type.
 */
export function priceInEffect(matrix, modelId, asOf) {
  const model = matrix.models.find((m) => m.id === modelId);
  if (!model) return null;
  return currentVersion(model, asOf);
}

/** Pretty one-line price string for a version. */
export function formatVersionPrice(type, v) {
  if (!v) return "—";
  if (type === "tokens") return `in $${v.input} · out $${v.output}`;
  if (type === "image") return `$${v.price}`;
  if (type === "seconds") return `$${v.perSecond}/s`;
  return "—";
}

export function exportMatrixJson(matrix) {
  if (typeof window === "undefined") return;
  const blob = new Blob([JSON.stringify(matrix, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "cost_matrix.json";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
