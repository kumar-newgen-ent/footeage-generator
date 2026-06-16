/**
 * costEngine — decoupled, framework-agnostic session cost tracker.
 *
 * A singleton pub/sub + accumulator. Generation sites call `trackCost(event)`;
 * the engine maps the event → USD using the SSOT in `pricing.js`, adds it to the
 * running session total, and notifies subscribers (the CostIndicator UI).
 *
 * Design goals (per integration mandate): plug-and-play, non-destructive, and
 * resilient to missing / incomplete payloads — `estimate()` NEVER throws and
 * always returns a finite number, so it can never break a generation flow.
 *
 * Scope: in-memory, per browser session. Resets on full page reload or via
 * `reset()`. Events flagged `placeholder: true` are still costed at the real
 * estimated price (so local testing with placeholder assets reflects what the
 * live API call would actually cost) — the flag is kept only for a UI tag.
 */

import { PRICING, resolveModel, resolutionTier } from "./pricing";

const listeners = new Set();

let state = {
  total: 0, // running USD total this session
  count: 0, // number of billable (non-zero attempted) events
  byKind: { image: 0, video: 0, llm: 0 },
  events: [], // recent events, newest last (capped)
};

const MAX_EVENTS = 200;

function emit() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch {
      /* a broken subscriber must never break tracking */
    }
  }
}

/**
 * Estimate the USD cost of a single generation event. Pure + total — any
 * missing field falls back to a sane default from PRICING.defaults.
 *
 * @param {object} event
 * @param {"image"|"video"|"llm"} event.kind
 * @param {string} [event.provider]  "gemini" | "evolink" | "runway" | "kling"
 * @param {string} [event.model]     explicit model id (overrides resolveModel)
 * @param {string} [event.size]      aspect-ratio / resolution hint
 * @param {number} [event.durationSeconds]
 * @param {number} [event.count]     number of images (default 1)
 * @param {boolean} [event.placeholder]  marks a local test stand-in; still
 *        costed at the real estimated price (flag is for display only)
 * @returns {number} USD, always finite & >= 0
 */
export function estimate(event = {}) {
  try {
    const { kind } = event;
    const d = PRICING.defaults;

    if (kind === "image") {
      const modelId = event.model || resolveModel("image", event);
      const model = PRICING.image[modelId];
      const count = Number(event.count) > 0 ? Number(event.count) : 1;
      if (!model) return safe(d.imageTypical * count);
      const perImage =
        (model.byRes && model.byRes[resolutionTier(event.size)]) ||
        model.typical ||
        d.imageTypical;
      return safe(perImage * count);
    }

    if (kind === "video") {
      const modelId = event.model || resolveModel("video", event);
      const model = PRICING.video[modelId];
      const seconds =
        Number(event.durationSeconds) > 0
          ? Number(event.durationSeconds)
          : d.videoDurationSeconds;
      const perSecond = (model && model.perSecond) || d.videoPerSecond;
      return safe(perSecond * seconds);
    }

    if (kind === "llm") {
      return safe(PRICING.llm.flatPerCall ?? d.llmFlat);
    }

    return 0;
  } catch {
    return 0;
  }
}

function safe(n) {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Record a generation event into the running session total and notify the UI.
 * Returns the USD amount charged (0 for placeholders / unknowns).
 */
export function trackCost(event = {}) {
  const usd = estimate(event);
  const kind = event.kind === "video" || event.kind === "llm" ? event.kind : "image";

  const entry = {
    kind,
    model: event.model || resolveModel(event.kind, event) || null,
    provider: event.provider || null,
    label: event.label || null,
    usd,
    placeholder: !!event.placeholder,
  };

  const events = [...state.events, entry];
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);

  state = {
    total: state.total + usd,
    count: state.count + 1,
    byKind: { ...state.byKind, [kind]: (state.byKind[kind] || 0) + usd },
    events,
  };
  emit();
  return usd;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState() {
  return state;
}

export function reset() {
  state = {
    total: 0,
    count: 0,
    byKind: { image: 0, video: 0, llm: 0 },
    events: [],
  };
  emit();
}

const costEngine = { trackCost, estimate, subscribe, getState, reset };
export default costEngine;
