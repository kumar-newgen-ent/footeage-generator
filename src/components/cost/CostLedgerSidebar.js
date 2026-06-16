"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useCost } from "@/lib/cost/useCost";
import { reset } from "@/lib/cost/costEngine";

// No auth in this app — the "session owner" is configurable here. Swap for a
// real user/session value when auth is wired in.
const SESSION_USER = "kumar.satyam@newgen-ent.com";

const ACCENT = "#00b194";

function usd(n) {
  return `$${(Number(n) || 0).toFixed(3)}`;
}

const KIND_LABEL = { image: "Image", video: "Video", llm: "Prompt" };

/**
 * CostLedgerSidebar — the "OneFrame 2.0 Live Session Ledger".
 *
 * A fixed right-hand panel (≈360px) that subscribes to the decoupled costEngine
 * singleton. Every trackCost() event appends an itemized receipt row; the
 * prominent total ticker flashes on each change. Fully isolated — mounted once
 * in the root layout, reads no app state, mutates nothing.
 */
export default function CostLedgerSidebar() {
  const { total, count, byKind, events } = useCost();

  // Session metadata is generated client-side to avoid hydration mismatch.
  const [session, setSession] = useState({ id: "—", date: "" });
  useEffect(() => {
    const id = Math.random().toString(36).slice(2, 7).toUpperCase();
    const date = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    setSession({ id, date });
  }, []);

  // Flash the ticker whenever the total changes.
  const [pulse, setPulse] = useState(false);
  const prevTotal = useRef(total);
  useEffect(() => {
    if (total !== prevTotal.current) {
      prevTotal.current = total;
      setPulse(false);
      // re-trigger the one-shot animation on next frame
      const raf = requestAnimationFrame(() => setPulse(true));
      const t = setTimeout(() => setPulse(false), 650);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t);
      };
    }
  }, [total]);

  const rows = [...events].reverse(); // newest first

  return (
    <aside className="sticky top-0 hidden h-screen w-[360px] shrink-0 flex-col border-l border-navy-700/70 bg-navy-900/95 backdrop-blur lg:flex">
      {/* Header */}
      <div className="border-b border-navy-700/70 px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
              style={{ backgroundColor: ACCENT }}
            />
            <span
              className="relative inline-flex h-2 w-2 rounded-full"
              style={{ backgroundColor: ACCENT }}
            />
          </span>
          <h2 className="text-sm font-semibold tracking-tight text-slate-100">
            Live Session Ledger
          </h2>
        </div>
        <p className="mt-1 font-mono text-[11px] text-slate-500">
          Session {session.id}
          {session.date ? ` · ${session.date}` : ""}
        </p>
        <p className="truncate font-mono text-[11px] text-slate-500">
          {SESSION_USER}
        </p>
      </div>

      {/* Itemized receipt table */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="grid grid-cols-[1fr_auto] gap-2 border-b border-navy-700/70 px-5 py-2 text-[10px] font-medium uppercase tracking-wide text-slate-500">
          <span>Phase · Model</span>
          <span className="text-right">Cost</span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {rows.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-xs text-slate-500">
              No generations yet this session. Costs will appear here in
              real time as you generate.
            </div>
          ) : (
            <ul>
              {rows.map((e, i) => (
                <li
                  key={rows.length - i}
                  className="grid animate-fade-in grid-cols-[1fr_auto] items-center gap-2 border-b border-navy-800/60 px-5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-200">
                      {e.label || KIND_LABEL[e.kind] || e.kind}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-500">
                      {e.model || e.provider || KIND_LABEL[e.kind]}
                      {e.placeholder ? " · placeholder" : ""}
                    </div>
                  </div>
                  <span
                    className="text-right font-mono text-xs tabular-nums"
                    style={{ color: e.usd > 0 ? ACCENT : "#64748b" }}
                  >
                    {usd(e.usd)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Per-kind mini-summary */}
      <div className="grid grid-cols-3 border-t border-navy-700/70 text-center">
        {["image", "video", "llm"].map((k) => (
          <div key={k} className="border-r border-navy-800/60 px-2 py-2 last:border-r-0">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">
              {KIND_LABEL[k]}
            </div>
            <div className="font-mono text-xs text-slate-300 tabular-nums">
              {usd(byKind?.[k])}
            </div>
          </div>
        ))}
      </div>

      {/* Rolling ticker — prominent total */}
      <div className="border-t border-navy-700/70 px-5 py-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Total Session Cost
          </span>
          <button
            onClick={() => reset()}
            className="rounded-md px-1.5 py-0.5 text-[10px] text-slate-500 transition hover:bg-navy-800 hover:text-slate-300"
          >
            Reset
          </button>
        </div>
        <div
          className={`mt-1 font-mono text-4xl font-bold tabular-nums ${pulse ? "animate-ledger-pulse" : ""}`}
          style={{ color: ACCENT }}
        >
          {usd(total)}
        </div>
        <p className="mt-1 font-mono text-[11px] text-slate-500">
          {count} event{count === 1 ? "" : "s"} · estimated
        </p>

        {/* Discoverability links to the new top-level views */}
        <div className="mt-3 flex gap-2">
          <Link
            href="/reports"
            className="flex-1 rounded-lg border border-navy-700 bg-navy-850 px-2 py-1.5 text-center text-[11px] font-medium text-slate-300 transition hover:border-[#00b194]/40 hover:text-slate-100"
          >
            Reports
          </Link>
          <Link
            href="/admin/pricing"
            className="flex-1 rounded-lg border border-navy-700 bg-navy-850 px-2 py-1.5 text-center text-[11px] font-medium text-slate-300 transition hover:border-[#00b194]/40 hover:text-slate-100"
          >
            Cost Matrix
          </Link>
        </div>
      </div>
    </aside>
  );
}
