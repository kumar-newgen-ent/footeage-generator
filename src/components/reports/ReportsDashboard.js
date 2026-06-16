"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getReportData, TIMEFRAMES, REFERENCE_DATE, todayISO } from "@/lib/cost/reportData";

const ACCENT = "#00b194";

function usd(n, dp = 2) {
  return `$${(Number(n) || 0).toFixed(dp)}`;
}

/**
 * ReportsDashboard — Cost Aggregation view (/reports).
 *
 * Modular & prop-friendly: pass `data` to render any aggregation; by default it
 * pulls from the isolated reportData module (mock today, real later — see that
 * file's swap note). No app state is touched.
 */
export default function ReportsDashboard({ data: dataProp } = {}) {
  const [timeframe, setTimeframe] = useState("this_month");
  // `today` starts at the stable SSR seed, then becomes the real current date
  // on mount — keeps "This month / Last month" anchored to the actual today.
  const [today, setToday] = useState(REFERENCE_DATE);
  useEffect(() => setToday(todayISO()), []);

  const [custom, setCustom] = useState({ from: "2026-05-01", to: today });
  const [sort, setSort] = useState({ key: "date", dir: "desc" });

  const data = useMemo(
    () => dataProp || getReportData(timeframe, custom, today),
    [dataProp, timeframe, custom, today]
  );

  const sortedVideos = useMemo(() => {
    const rows = [...data.videos];
    const { key, dir } = sort;
    rows.sort((a, b) => {
      let av = a[key];
      let bv = b[key];
      if (key === "languages") {
        av = a.languages.join(",");
        bv = b.languages.join(",");
      }
      if (av < bv) return dir === "asc" ? -1 : 1;
      if (av > bv) return dir === "asc" ? 1 : -1;
      return 0;
    });
    return rows;
  }, [data.videos, sort]);

  function toggleSort(key) {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" }
    );
  }

  const maxDay = Math.max(1, ...data.perDay.map((d) => d.cost));

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Header */}
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Cost Aggregation
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Total {data.periodLabel} Cost
          </h1>
        </div>
        <Link
          href="/"
          className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-sm text-slate-300 transition hover:text-slate-100"
        >
          ← Projects
        </Link>
      </div>

      {/* Mock-data banner */}
      <div className="mb-5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-300/90">
        Illustrative data for demo. Wire <code className="font-mono">reportData.getVideos()</code> to
        persisted generation records to make these figures real.
      </div>

      {/* Timeframe pills */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {TIMEFRAMES.map((tf) => {
          const active = tf.id === timeframe;
          return (
            <button
              key={tf.id}
              onClick={() => setTimeframe(tf.id)}
              className="rounded-full border px-3.5 py-1.5 text-sm font-medium transition"
              style={
                active
                  ? { backgroundColor: ACCENT, borderColor: ACCENT, color: "#04201b" }
                  : {}
              }
            >
              <span className={active ? "" : "text-slate-300"}>{tf.label}</span>
            </button>
          );
        })}
        {timeframe === "custom" && (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <input
              type="date"
              value={custom.from}
              onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
              className="input-base !w-auto !py-1.5"
            />
            <span>→</span>
            <input
              type="date"
              value={custom.to}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
              className="input-base !w-auto !py-1.5"
            />
          </div>
        )}
      </div>

      {/* KPI cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total Cost" value={usd(data.totalCost)} accent />
        <KpiCard label="Videos" value={String(data.videoCount)} />
        <KpiCard label="Avg / Video" value={usd(data.avgPerVideo, 3)} />
        <KpiCard
          label="Localized Share"
          value={`${Math.round(data.localizedShare * 100)}%`}
        />
      </div>

      {/* Cost per day bar chart */}
      <Panel title="Cost per day" className="mb-6">
        <div className="flex h-52 items-stretch gap-1.5 overflow-x-auto pt-2">
          {data.perDay.map((d, i) => (
            <div key={i} className="flex min-w-[10px] flex-1 flex-col items-center">
              {/* bar area fills the column height; bar sits at the bottom */}
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t transition-all"
                  style={{
                    height: `${maxDay > 0 ? (d.cost / maxDay) * 100 : 0}%`,
                    backgroundColor: d.cost > 0 ? ACCENT : "#1f2c4d",
                    minHeight: d.cost > 0 ? "4px" : "0",
                  }}
                  title={`${d.day}: ${usd(d.cost, 3)}`}
                />
              </div>
              <span className="mt-1 h-3 font-mono text-[9px] leading-none text-slate-600">
                {d.day}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      {/* By language / by model */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HBarPanel title="By Language" rows={data.byLanguage} total={data.totalCost} />
        <HBarPanel title="By Model" rows={data.byModel} total={data.totalCost} />
      </div>

      {/* Videos table */}
      <Panel title="Videos" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy-700/70 text-left text-[11px] uppercase tracking-wide text-slate-500">
                {[
                  ["assetId", "Asset ID"],
                  ["date", "Date"],
                  ["level", "Level"],
                  ["languages", "Languages"],
                  ["durationSec", "Duration"],
                  ["costUsd", "Cost"],
                ].map(([key, label]) => (
                  <th
                    key={key}
                    onClick={() => toggleSort(key)}
                    className="cursor-pointer select-none px-3 py-2 font-medium hover:text-slate-300"
                  >
                    {label}
                    {sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedVideos.map((v, i) => (
                <tr
                  key={i}
                  className="border-b border-navy-800/60 text-slate-300 last:border-0 hover:bg-navy-850/40"
                >
                  <td className="px-3 py-2.5 font-medium text-slate-200">{v.assetId}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-400">{v.date}</td>
                  <td className="px-3 py-2.5">
                    <span className="rounded border border-navy-700 bg-navy-850 px-1.5 py-0.5 font-mono text-[11px]">
                      {v.level}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs">{v.languages.join(", ")}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-400">{v.durationSec}s</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums" style={{ color: ACCENT }}>
                    {usd(v.costUsd, 3)}
                  </td>
                </tr>
              ))}
              {sortedVideos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    No videos in this timeframe.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function KpiCard({ label, value, accent }) {
  return (
    <div className="rounded-2xl border border-navy-700/70 bg-navy-900/80 p-4 shadow-card">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div
        className="mt-1 font-mono text-2xl font-bold tabular-nums"
        style={{ color: accent ? ACCENT : "#e2e8f0" }}
      >
        {value}
      </div>
    </div>
  );
}

function Panel({ title, children, className = "" }) {
  return (
    <div className={`rounded-2xl border border-navy-700/70 bg-navy-900/80 p-4 shadow-card ${className}`}>
      <h3 className="mb-3 text-sm font-semibold text-slate-200">{title}</h3>
      {children}
    </div>
  );
}

function HBarPanel({ title, rows, total }) {
  const max = Math.max(1, ...rows.map((r) => r.cost));
  return (
    <Panel title={title}>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">{r.name}</span>
              <span className="font-mono tabular-nums text-slate-400">
                {usd(r.cost)}
                <span className="ml-1 text-slate-600">
                  ({total ? Math.round((r.cost / total) * 100) : 0}%)
                </span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-navy-800">
              <div
                className="h-full rounded-full"
                style={{ width: `${(r.cost / max) * 100}%`, backgroundColor: ACCENT }}
              />
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="text-xs text-slate-500">No data.</li>}
      </ul>
    </Panel>
  );
}
