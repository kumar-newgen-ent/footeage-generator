/**
 * Report data source for the Cost Aggregation dashboard (/reports).
 *
 * ⚠️ MOCK DATA — illustrative only. The app does not yet persist cost events
 * with dates/metadata, so this module fabricates a realistic dataset so the
 * dashboard UI is fully populated for the summit.
 *
 * ── How to make this REAL (single, isolated swap for Shreya) ──────────────────
 * Replace `getVideos()` with a function that reads persisted generation records
 * (e.g. from the JSON store under data/projects, or a future cost_events table).
 * Each record must match the `VideoRecord` shape below. Everything downstream
 * (`getReportData`) is pure aggregation and needs NO changes.
 *
 * VideoRecord = {
 *   assetId: string,      // project / clip name
 *   date: "YYYY-MM-DD",
 *   level: "L1"|"L2"|"L3",
 *   languages: string[],  // e.g. ["EN"] or ["EN","ES","FR"]
 *   durationSec: number,
 *   model: string,        // pricing-matrix model id
 *   provider: string,
 *   costUsd: number,      // price IN EFFECT when generated (see costMatrix.priceInEffect)
 * }
 */

// Stable seed used for the FIRST (server + hydration) render so server and
// client markup match. Components swap in the live date on mount via todayISO().
export const REFERENCE_DATE = "2026-06-16";

// The real "today" in local time (YYYY-MM-DD). Call this client-side only.
export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const MOCK_VIDEOS = [
  // ── May 2026 ────────────────────────────────────────────────────────────
  { assetId: "onboarding-welcome", date: "2026-05-02", level: "L1", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "onboarding-welcome", date: "2026-05-02", level: "L1", languages: ["EN", "ES"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "claims-intro", date: "2026-05-04", level: "L2", languages: ["EN"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "claims-intro", date: "2026-05-05", level: "L2", languages: ["EN", "FR"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "agent-pitch", date: "2026-05-07", level: "L3", languages: ["EN", "ES", "FR"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "agent-pitch", date: "2026-05-09", level: "L3", languages: ["EN"], durationSec: 8, model: "kling-v3", provider: "kling", costUsd: 0.84 },
  { assetId: "policy-renewal", date: "2026-05-11", level: "L1", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "policy-renewal", date: "2026-05-12", level: "L1", languages: ["EN", "DE"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "deal-closed", date: "2026-05-14", level: "L2", languages: ["EN"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "deal-closed", date: "2026-05-15", level: "L2", languages: ["EN", "ES"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "compliance-101", date: "2026-05-18", level: "L1", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "compliance-101", date: "2026-05-19", level: "L1", languages: ["EN", "FR", "DE"], durationSec: 8, model: "kling-v3", provider: "kling", costUsd: 0.84 },
  { assetId: "retention-call", date: "2026-05-21", level: "L3", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "retention-call", date: "2026-05-23", level: "L3", languages: ["EN", "ES"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "upsell-demo", date: "2026-05-26", level: "L2", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "upsell-demo", date: "2026-05-28", level: "L2", languages: ["EN", "ES", "FR"], durationSec: 8, model: "kling-v3", provider: "kling", costUsd: 0.84 },
  { assetId: "wrap-up-summary", date: "2026-05-30", level: "L1", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  // ── June 2026 (this month) ───────────────────────────────────────────────
  { assetId: "q3-kickoff", date: "2026-06-02", level: "L2", languages: ["EN"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
  { assetId: "q3-kickoff", date: "2026-06-04", level: "L2", languages: ["EN", "ES"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "new-product-tour", date: "2026-06-08", level: "L3", languages: ["EN", "FR"], durationSec: 8, model: "kling-v3", provider: "kling", costUsd: 0.84 },
  { assetId: "new-product-tour", date: "2026-06-11", level: "L3", languages: ["EN"], durationSec: 8, model: "seedance-1.5-pro", provider: "evolink", costUsd: 0.312 },
  { assetId: "field-training", date: "2026-06-14", level: "L1", languages: ["EN", "DE"], durationSec: 8, model: "runway-gen4-turbo", provider: "runway", costUsd: 0.40 },
];

/** Swap this for a real persisted-records reader. */
function getVideos() {
  return MOCK_VIDEOS;
}

// ── Date helpers (string-based, no timezone surprises) ───────────────────────
function ym(dateStr) {
  return dateStr.slice(0, 7); // "YYYY-MM"
}
function monthLabel(yyyyMm) {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}
function daysInMonth(yyyyMm) {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}
function shiftMonth(yyyyMm, delta) {
  const [y, m] = yyyyMm.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const TIMEFRAMES = [
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "all_time", label: "All time" },
  { id: "custom", label: "Custom" },
];

/**
 * Aggregate report data for a timeframe.
 * @param {string} timeframe  one of TIMEFRAMES ids
 * @param {{from?:string,to?:string}} [custom]  ISO dates for custom range
 */
export function getReportData(timeframe = "this_month", custom = {}, today = REFERENCE_DATE) {
  const all = getVideos();
  const nowMonth = ym(today);

  let videos = all;
  let periodLabel = "All time";
  let activeMonth = null;

  if (timeframe === "this_month") {
    activeMonth = nowMonth;
    videos = all.filter((v) => ym(v.date) === nowMonth);
    periodLabel = monthLabel(nowMonth);
  } else if (timeframe === "last_month") {
    activeMonth = shiftMonth(nowMonth, -1);
    videos = all.filter((v) => ym(v.date) === activeMonth);
    periodLabel = monthLabel(activeMonth);
  } else if (timeframe === "custom") {
    const from = custom.from || "0000-01-01";
    const to = custom.to || "9999-12-31";
    videos = all.filter((v) => v.date >= from && v.date <= to);
    periodLabel = `${from} → ${to}`;
  }

  const totalCost = videos.reduce((s, v) => s + v.costUsd, 0);
  const videoCount = videos.length;
  const avgPerVideo = videoCount ? totalCost / videoCount : 0;
  const localizedCount = videos.filter((v) => v.languages.length > 1).length;
  const localizedShare = videoCount ? localizedCount / videoCount : 0;

  // Cost per day (only meaningful for a single month).
  let perDay = [];
  if (activeMonth) {
    const n = daysInMonth(activeMonth);
    const byDay = new Map();
    for (const v of videos) {
      const day = Number(v.date.slice(8, 10));
      byDay.set(day, (byDay.get(day) || 0) + v.costUsd);
    }
    perDay = Array.from({ length: n }, (_, i) => ({
      day: i + 1,
      cost: byDay.get(i + 1) || 0,
    }));
  } else {
    // All-time / custom → group by month.
    const byMonth = new Map();
    for (const v of videos) {
      const k = ym(v.date);
      byMonth.set(k, (byMonth.get(k) || 0) + v.costUsd);
    }
    perDay = Array.from(byMonth.entries())
      .sort()
      .map(([k, cost]) => ({ day: monthLabel(k).split(" ")[0].slice(0, 3), cost }));
  }

  const byLanguage = sumBy(videos, (v) => v.languages, (v) => v.costUsd);
  const byModel = sumBy(videos, (v) => [v.model], (v) => v.costUsd);

  return {
    periodLabel,
    videos: [...videos].sort((a, b) => (a.date < b.date ? 1 : -1)),
    totalCost,
    videoCount,
    avgPerVideo,
    localizedShare,
    perDay,
    byLanguage,
    byModel,
  };
}

// Sum cost across a multi-valued key (e.g. languages), returning sorted desc.
function sumBy(videos, keysOf, costOf) {
  const map = new Map();
  for (const v of videos) {
    for (const k of keysOf(v)) {
      map.set(k, (map.get(k) || 0) + costOf(v));
    }
  }
  return Array.from(map.entries())
    .map(([name, cost]) => ({ name, cost }))
    .sort((a, b) => b.cost - a.cost);
}
