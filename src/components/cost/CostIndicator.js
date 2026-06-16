"use client";

import { useEffect, useRef, useState } from "react";
import { useCost } from "@/lib/cost/useCost";
import { reset } from "@/lib/cost/costEngine";

const KIND_META = {
  image: { label: "Images", dot: "bg-sky-400" },
  video: { label: "Video", dot: "bg-teal-400" },
  llm: { label: "Prompts", dot: "bg-violet-400" },
};

function usd(n) {
  return `$${(Number(n) || 0).toFixed(3)}`;
}

/**
 * Smoothly animate a number toward `target` (rolling-ticker feel).
 */
function useRollingNumber(target) {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);
  const rafRef = useRef(null);

  useEffect(() => {
    const from = fromRef.current;
    const to = target;
    if (from === to) return;
    const start = performance.now();
    const duration = 450;

    cancelAnimationFrame(rafRef.current);
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      const value = from + (to - from) * eased;
      setDisplay(value);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = to;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target]);

  return display;
}

/**
 * CostIndicator — compact floating "rolling ticker" showing the running USD
 * cost of everything generated this session. Plug-and-play: mounted once in the
 * root layout; reads the decoupled costEngine via useCost(). Matches the app's
 * navy + teal Toast aesthetic.
 */
export default function CostIndicator() {
  const { total, count, byKind } = useCost();
  const [open, setOpen] = useState(false);
  const rolling = useRollingNumber(total);

  // Stay hidden until the first generation of the session.
  if (count === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-5 z-[90] flex flex-col items-start gap-2">
      {open && (
        <div className="pointer-events-auto w-60 animate-fade-in rounded-2xl border border-navy-700/70 bg-navy-900/90 p-3 shadow-card backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Session breakdown
            </span>
            <button
              onClick={() => reset()}
              className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-navy-800 hover:text-slate-200"
            >
              Reset
            </button>
          </div>
          <ul className="space-y-1.5">
            {Object.entries(KIND_META).map(([kind, meta]) => (
              <li
                key={kind}
                className="flex items-center justify-between text-sm text-slate-300"
              >
                <span className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                  {meta.label}
                </span>
                <span className="tabular-nums text-slate-200">
                  {usd(byKind[kind])}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 border-t border-navy-700/70 pt-2 text-[11px] text-slate-500">
            {count} generation{count === 1 ? "" : "s"} · estimated
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        title="Estimated session generation cost"
        className="pointer-events-auto flex animate-fade-in items-center gap-2 rounded-2xl border border-teal-500/30 bg-navy-900/80 px-3.5 py-2 shadow-card backdrop-blur transition hover:border-teal-500/50 hover:shadow-glow"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-400" />
        </span>
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Session cost
        </span>
        <span className="tabular-nums text-sm font-semibold text-teal-300">
          {usd(rolling)}
        </span>
      </button>
    </div>
  );
}
