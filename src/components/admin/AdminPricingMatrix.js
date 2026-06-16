"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  loadMatrix,
  saveMatrix,
  resetMatrix,
  exportMatrixJson,
  sortedVersions,
  currentVersion,
  formatVersionPrice,
  TYPE_FIELDS,
} from "@/lib/cost/costMatrix";
import { todayISO } from "@/lib/cost/reportData";

const ACCENT = "#00b194";

/**
 * AdminPricingMatrix — manage the cost_matrix without touching code (/admin/pricing).
 *
 * Add/remove models, append dated price versions, and export cost_matrix.json
 * to commit. All edits persist to localStorage. Reads/writes only the isolated
 * costMatrix module — no app state touched.
 */
export default function AdminPricingMatrix() {
  const [matrix, setMatrix] = useState(null); // null until mounted (avoids SSR mismatch)
  const [today, setToday] = useState("2026-06-16"); // live current date, set on mount
  const [versionFor, setVersionFor] = useState(null); // model id getting a new version
  const [addingModel, setAddingModel] = useState(false);

  useEffect(() => {
    setMatrix(loadMatrix());
    setToday(todayISO());
  }, []);

  function commit(next) {
    setMatrix(next);
    saveMatrix(next);
  }

  function addVersion(modelId, version) {
    commit({
      ...matrix,
      models: matrix.models.map((m) =>
        m.id === modelId ? { ...m, versions: [...m.versions, version] } : m
      ),
    });
  }

  function removeModel(modelId) {
    if (!window.confirm("Remove this model from the cost matrix?")) return;
    commit({ ...matrix, models: matrix.models.filter((m) => m.id !== modelId) });
  }

  function addModel(model) {
    commit({ ...matrix, models: [...matrix.models, model] });
  }

  function onReset() {
    if (!window.confirm("Reset the cost matrix to built-in defaults? This discards local edits."))
      return;
    setMatrix(resetMatrix());
  }

  if (!matrix) {
    return <div className="px-6 py-10 text-sm text-slate-500">Loading cost matrix…</div>;
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      {/* Header */}
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Admin · Pricing
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Cost Matrix</h1>
        </div>
        <Link
          href="/"
          className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-sm text-slate-300 transition hover:text-slate-100"
        >
          ← Projects
        </Link>
      </div>
      <p className="mb-5 max-w-2xl text-sm text-slate-400">
        Update model prices without touching code. Every change creates a dated
        version, so historical videos keep the price in effect when they were
        generated. Changes are saved in this browser — export the JSON to commit
        it to GitHub.
      </p>

      {/* Header actions */}
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          onClick={() => setAddingModel(true)}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold"
          style={{ backgroundColor: ACCENT, color: "#04201b" }}
        >
          + Add model
        </button>
        <button
          onClick={() => exportMatrixJson(matrix)}
          className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-[#00b194]/40"
        >
          Export cost_matrix.json
        </button>
        <button
          onClick={onReset}
          className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:border-red-500/40 hover:text-red-300"
        >
          Reset to defaults
        </button>
      </div>

      {/* Matrix table */}
      <div className="overflow-hidden rounded-2xl border border-navy-700/70 bg-navy-900/80 shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-navy-700/70 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-4 py-2.5 font-medium">Model</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Current price · Version history</th>
              <th className="px-4 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {matrix.models.map((m) => {
              const current = currentVersion(m, today);
              const versions = sortedVersions(m);
              return (
                <tr
                  key={m.id}
                  className="border-b border-navy-800/60 align-top last:border-0"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-100">{m.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{m.provider}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded border border-navy-700 bg-navy-850 px-1.5 py-0.5 font-mono text-[11px] capitalize text-slate-300">
                      {m.type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <ul className="space-y-1">
                      {versions.map((v, i) => {
                        const isCurrent = current && v.effectiveDate === current.effectiveDate;
                        return (
                          <li key={i} className="flex items-center gap-2 font-mono text-xs">
                            <span className="w-20 shrink-0 text-slate-500">
                              {v.effectiveDate}
                            </span>
                            <span
                              className={
                                isCurrent ? "font-semibold" : "text-slate-500 line-through"
                              }
                              style={isCurrent ? { color: ACCENT } : {}}
                            >
                              {formatVersionPrice(m.type, v)}
                            </span>
                            {isCurrent && (
                              <span
                                className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor: "rgba(0,177,148,0.12)",
                                  color: ACCENT,
                                }}
                              >
                                in effect today
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setVersionFor(m.id)}
                        className="rounded-md border border-navy-700 bg-navy-850 px-2 py-1 text-xs text-slate-200 transition hover:border-[#00b194]/40"
                      >
                        New price version
                      </button>
                      <button
                        onClick={() => removeModel(m.id)}
                        className="rounded-md border border-navy-700 bg-navy-850 px-2 py-1 text-xs text-slate-400 transition hover:border-red-500/40 hover:text-red-300"
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {versionFor && (
        <NewVersionModal
          model={matrix.models.find((m) => m.id === versionFor)}
          today={today}
          onClose={() => setVersionFor(null)}
          onSave={(version) => {
            addVersion(versionFor, version);
            setVersionFor(null);
          }}
        />
      )}
      {addingModel && (
        <AddModelModal
          today={today}
          onClose={() => setAddingModel(false)}
          existingIds={matrix.models.map((m) => m.id)}
          onSave={(model) => {
            addModel(model);
            setAddingModel(false);
          }}
        />
      )}
    </div>
  );
}

// ── Modals ───────────────────────────────────────────────────────────────────

function ModalShell({ title, children, onClose }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-navy-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md animate-scale-in rounded-2xl border border-navy-700 bg-navy-900 p-5 shadow-card">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-100">{title}</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function NewVersionModal({ model, today, onClose, onSave }) {
  const fields = TYPE_FIELDS[model.type] || [];
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map((f) => [f.key, ""]))
  );
  const [effectiveDate, setEffectiveDate] = useState(today);

  function save() {
    const version = { effectiveDate };
    for (const f of fields) version[f.key] = Number(values[f.key]) || 0;
    onSave(version);
  }

  const valid = effectiveDate && fields.every((f) => values[f.key] !== "");

  return (
    <ModalShell title={`New price version · ${model.name}`} onClose={onClose}>
      <div className="space-y-3">
        {fields.map((f) => (
          <div key={f.key}>
            <label className="label-base">{f.label} (USD)</label>
            <input
              type="number"
              step="0.001"
              min="0"
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              className="input-base font-mono"
              placeholder="0.000"
            />
          </div>
        ))}
        <div>
          <label className="label-base">Effective date</label>
          <input
            type="date"
            value={effectiveDate}
            onChange={(e) => setEffectiveDate(e.target.value)}
            className="input-base"
          />
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-lg border border-navy-700 px-3 py-1.5 text-sm text-slate-300"
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={!valid}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40"
          style={{ backgroundColor: ACCENT, color: "#04201b" }}
        >
          Save new version
        </button>
      </div>
    </ModalShell>
  );
}

function AddModelModal({ onClose, onSave, existingIds, today }) {
  const [name, setName] = useState("");
  const [type, setType] = useState("tokens");
  const [provider, setProvider] = useState("");
  const fields = TYPE_FIELDS[type] || [];
  const [values, setValues] = useState({});
  const [effectiveDate, setEffectiveDate] = useState(today);

  const id = name.trim().toLowerCase().replace(/\s+/g, "-");
  const dupe = existingIds.includes(id);
  const valid = name.trim() && !dupe && fields.every((f) => values[f.key] != null && values[f.key] !== "");

  function save() {
    const version = { effectiveDate };
    for (const f of fields) version[f.key] = Number(values[f.key]) || 0;
    onSave({ id, name: name.trim(), type, provider: provider.trim() || "custom", versions: [version] });
  }

  return (
    <ModalShell title="Add model" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="label-base">Model name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input-base"
            placeholder="e.g. Gemini 3.5 Flash"
          />
          {dupe && <p className="mt-1 text-xs text-red-400">A model with this id already exists.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label-base">Billing type</label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setValues({});
              }}
              className="input-base"
            >
              <option value="tokens">Tokens</option>
              <option value="image">Image</option>
              <option value="seconds">Seconds</option>
            </select>
          </div>
          <div>
            <label className="label-base">Provider</label>
            <input
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="input-base"
              placeholder="google / evolink…"
            />
          </div>
        </div>
        {fields.map((f) => (
          <div key={f.key}>
            <label className="label-base">{f.label} (USD)</label>
            <input
              type="number"
              step="0.001"
              min="0"
              value={values[f.key] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              className="input-base font-mono"
              placeholder="0.000"
            />
          </div>
        ))}
        <div>
          <label className="label-base">Effective date</label>
          <input
            type="date"
            value={effectiveDate}
            onChange={(e) => setEffectiveDate(e.target.value)}
            className="input-base"
          />
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-lg border border-navy-700 px-3 py-1.5 text-sm text-slate-300"
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={!valid}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40"
          style={{ backgroundColor: ACCENT, color: "#04201b" }}
        >
          Add model
        </button>
      </div>
    </ModalShell>
  );
}
