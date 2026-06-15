"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Pool, Generate, Upload } from "@/lib/apiClient";
import { ROLES } from "@/lib/constants";
import { buildCharacterPrompt } from "@/lib/characterPrompt";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { RoleBadge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { Spinner } from "@/components/ui/Spinner";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";

export function AddCharacterModal({ open, onClose, defaultTab = "pool" }) {
  const { projectId, addCharacter, characters } = useProject();
  const toast = useToast();
  const [tab, setTab] = useState(defaultTab);

  useEffect(() => {
    if (open) setTab(defaultTab);
  }, [open, defaultTab]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Character"
      subtitle="Pick from the preset pool or generate a new character."
      size="lg"
    >
      <div className="mb-5 flex gap-1 rounded-xl border border-navy-700 bg-navy-850 p-1">
        <TabButton active={tab === "pool"} onClick={() => setTab("pool")}>
          Preset Pool
        </TabButton>
        <TabButton active={tab === "generate"} onClick={() => setTab("generate")}>
          Generate New
        </TabButton>
      </div>

      {tab === "pool" ? (
        <PresetPool
          existing={characters}
          onAdd={addCharacter}
          onDone={onClose}
          toast={toast}
        />
      ) : (
        <GenerateCharacter
          projectId={projectId}
          onAdd={addCharacter}
          onDone={onClose}
          toast={toast}
        />
      )}
    </Modal>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition ${
        active ? "bg-teal-500 text-navy-950" : "text-slate-400 hover:text-slate-200"
      }`}
    >
      {children}
    </button>
  );
}

/* ---------------- Preset Pool ---------------- */

function PresetPool({ existing, onAdd, onDone, toast }) {
  const [presets, setPresets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("All");
  const [selected, setSelected] = useState({}); // presetId -> bool (kept across tabs)
  const [adding, setAdding] = useState(false);

  // Upload state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploadRole, setUploadRole] = useState("Agent");
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Remove state
  const [removing, setRemoving] = useState(null); // id being removed

  const reload = () => {
    setLoading(true);
    Pool.list()
      .then((data) => setPresets(data))
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filter only affects what's visible — selections persist across filters.
  const filtered = presets.filter(
    (p) => roleFilter === "All" || p.role === roleFilter
  );

  const existingNames = new Set(existing.map((c) => c.name));
  const toggle = (id) => setSelected((s) => ({ ...s, [id]: !s[id] }));
  const selectedCount = Object.values(selected).filter(Boolean).length;

  const addSelected = async () => {
    // Add ALL selected presets across every role tab, not just the visible ones.
    const chosen = presets.filter(
      (p) => selected[p.id] && !existingNames.has(p.name)
    );
    if (!chosen.length) return;
    setAdding(true);
    let added = 0;
    for (const p of chosen) {
      try {
        await onAdd({
          name: p.name,
          role: p.role,
          appearanceDescription: p.appearanceDescription,
          imageUrl: p.imageUrl || null,
          gcsPath: p.gcsPath || null,
          presetOrGenerated: "preset",
          presetId: p.id,
          versions: p.imageUrl ? [{ version: 1, url: p.imageUrl }] : [],
        });
        added++;
      } catch (err) {
        toast.error(`${p.name}: ${err.message}`);
      }
    }
    setAdding(false);
    if (added) {
      toast.success(`Added ${added} character${added === 1 ? "" : "s"}`);
      onDone();
    }
  };

  const handleUpload = async () => {
    if (!uploadFile || !uploadName || !uploadRole) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("name", uploadName);
      form.append("role", uploadRole);
      await Pool.upload(form);
      toast.success(`${uploadName} added to the preset pool`);
      setUploadOpen(false);
      setUploadName("");
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async (id) => {
    setRemoving(id);
    try {
      await Pool.remove(id);
      setSelected((s) => { const n = { ...s }; delete n[id]; return n; });
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRemoving(null);
    }
  };

  if (loading)
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-400">
        <Spinner size={18} className="text-teal-400" /> Loading preset pool…
      </div>
    );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {["All", ...ROLES].map((r) => (
            <button
              key={r}
              onClick={() => setRoleFilter(r)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                roleFilter === r
                  ? "bg-navy-700 text-slate-100"
                  : "text-slate-400 hover:bg-navy-800"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <button
          onClick={() => setUploadOpen((o) => !o)}
          className="shrink-0 rounded-lg border border-navy-700 px-3 py-1.5 text-xs font-medium text-teal-400 transition hover:border-teal-500/50 hover:bg-teal-500/5"
        >
          + Upload Image
        </button>
      </div>

      {/* Upload form */}
      {uploadOpen && (
        <div className="mb-4 space-y-3 rounded-xl border border-navy-700 bg-navy-900/60 p-4">
          <p className="text-xs font-semibold text-slate-300">Upload Preset Image</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-base">Name</label>
              <input
                className="input-base"
                placeholder="e.g. Sarah Lin"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
              />
            </div>
            <div>
              <label className="label-base">Category</label>
              <select
                className="input-base"
                value={uploadRole}
                onChange={(e) => setUploadRole(e.target.value)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label-base">Image file</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-navy-700 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-navy-600"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              className="flex-1"
              disabled={!uploadFile || !uploadName.trim() || uploading}
              loading={uploading}
              onClick={handleUpload}
            >
              Upload
            </Button>
            <Button variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Compact cards */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500">
          <span className="text-sm">No presets yet</span>
          <span className="text-xs">Use &quot;+ Upload Image&quot; above to add your first preset</span>
        </div>
      ) : (
        <div className="grid max-h-[52vh] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
          {filtered.map((p) => {
            const already = existingNames.has(p.name);
            const isRemoving = removing === p.id;
            return (
              <div
                key={p.id}
                onClick={() => !already && toggle(p.id)}
                className={`group relative overflow-hidden rounded-lg border text-left transition ${
                  selected[p.id]
                    ? "border-teal-500 shadow-glow"
                    : "border-navy-700 hover:border-navy-600"
                } ${already ? "opacity-40" : "cursor-pointer"}`}
              >
                <div className="relative flex aspect-square items-center justify-center bg-navy-850">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Avatar name={p.name} size={44} />
                  )}
                  {selected[p.id] && (
                    <div className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-teal-500 text-xs text-navy-950">
                      ✓
                    </div>
                  )}
                  {already && (
                    <div className="absolute inset-0 flex items-center justify-center bg-navy-950/60 text-[10px] font-medium text-slate-300">
                      Already added
                    </div>
                  )}
                  {/* Delete button — visible on hover */}
                  <button
                    onClick={(e) => { e.stopPropagation(); handleRemove(p.id); }}
                    disabled={isRemoving}
                    className="absolute left-1 top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-red-500/80 text-[10px] text-white transition hover:bg-red-500 group-hover:flex disabled:opacity-50"
                    title="Remove from pool"
                  >
                    {isRemoving ? "…" : "✕"}
                  </button>
                </div>
                <div className="p-1.5">
                  <p className="truncate text-[11px] font-medium text-slate-100">
                    {p.name}
                  </p>
                  <div className="mt-0.5">
                    <RoleBadge role={p.role} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-5 flex items-center justify-between">
        <span className="text-xs text-slate-500">{selectedCount} selected</span>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button onClick={addSelected} loading={adding} disabled={!selectedCount}>
            Add Selected
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Generate New ---------------- */

// The full, user-visible/editable prompt (role appearance defaults + the user's
// own input + fixed framing rules) is built by buildCharacterPrompt. The
// role-based appearance rules are folded in here automatically — they are never
// shown in the appearance description field. Only the silent face-uniqueness
// instruction is added server-side.

function GenerateCharacter({ projectId, onAdd, onDone, toast }) {
  const gen = useGeneration();
  const [name, setName] = useState("");
  const [role, setRole] = useState("Agent");
  // Item 22 — appearance description starts EMPTY for every role; role rules are
  // injected into the constructed prompt, not into this field.
  const [description, setDescription] = useState("");
  const [promptText, setPromptText] = useState(
    buildCharacterPrompt({ role: "Agent", description: "" })
  );
  const promptEdited = useRef(false);
  const [copied, setCopied] = useState(false);
  const [versions, setVersions] = useState([]);
  const [current, setCurrent] = useState(null);
  const [tempId] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `char-${Date.now()}`
  );
  const [feedbackMode, setFeedbackMode] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  // Item 22 — choosing a role only changes the role. The appearance description
  // field is never auto-filled; the role's appearance rules are injected into
  // the constructed prompt below instead.
  const chooseRole = (r) => {
    setRole(r);
  };

  // Item 16 — keep the live prompt in sync with role/description until the user
  // edits the prompt box directly.
  useEffect(() => {
    if (!promptEdited.current) {
      setPromptText(buildCharacterPrompt({ role, description }));
    }
  }, [role, description]);

  const copyPrompt = () => {
    navigator.clipboard?.writeText(promptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const generate = async (extra) => {
    if (!promptText.trim()) {
      toast.error("Build a prompt first");
      return;
    }
    const version = versions.length + 1;
    const prompt = extra
      ? `${promptText}\n\nRevision note: ${extra}.`
      : promptText;
    const result = await gen.run((signal) =>
      Generate.character(
        {
          projectId,
          characterId: tempId,
          version,
          prompt,
          role,
          size: "1:1",
        },
        signal
      )
    );
    if (result) {
      setVersions((v) => [...v, result]);
      setCurrent(result);
      setFeedbackMode(false);
      setFeedback("");
    }
  };

  const approve = async () => {
    if (!name.trim()) return toast.error("Give the character a name");
    if (!current) return toast.error("Generate an image first");
    setSaving(true);
    try {
      // Item 8 — upload the approved image to UploadThing and store its URL.
      // Falls back to the local URL silently if UploadThing is unavailable.
      let imageUrl = current.url;
      try {
        const up = await Upload.image({
          gcsPath: current.gcsPath,
          name: `${name.trim() || "character"}.png`,
        });
        if (up?.url) imageUrl = up.url;
      } catch {
        /* keep local url */
      }

      await onAdd({
        characterId: tempId,
        name: name.trim(),
        role,
        appearanceDescription: description.trim(),
        imageUrl,
        gcsPath: current.gcsPath,
        presetOrGenerated: "generated",
        versions,
      });
      toast.success(`Added ${name.trim()}`);
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      {/* Left: inputs */}
      <div className="space-y-4">
        <div>
          <label className="label-base">Name</label>
          <input
            className="input-base"
            placeholder="e.g. Sarah Lin"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div>
          <label className="label-base">Role</label>
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map((r) => (
              <button
                key={r}
                onClick={() => chooseRole(r)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  role === r
                    ? "border-teal-500 bg-teal-500/10 text-teal-300"
                    : "border-navy-700 text-slate-400 hover:border-navy-600"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label-base">Appearance description</label>
          <textarea
            className="input-base h-24 resize-none"
            placeholder="Describe specific features — age, ethnicity, hair, expression... (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Item 16 — live, editable prompt preview */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label-base mb-0">
              Generated Prompt — edit before generating
            </label>
            <button
              onClick={copyPrompt}
              className="text-xs font-medium text-teal-400 hover:text-teal-300"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <textarea
            className="input-base h-24 resize-none font-mono text-[12px] leading-relaxed"
            value={promptText}
            onChange={(e) => {
              promptEdited.current = true;
              setPromptText(e.target.value);
            }}
          />
        </div>

        <Button
          className="w-full"
          onClick={() => generate()}
          loading={gen.isLoading}
          disabled={!promptText.trim()}
        >
          {versions.length ? "Regenerate Fully" : "Generate Character"}
        </Button>
      </div>

      {/* Right: preview + versions + actions */}
      <div>
        <div className="relative aspect-square overflow-hidden rounded-xl border border-navy-700 bg-navy-850">
          {current ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.url} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-600">
              <span className="text-3xl">👤</span>
              <span className="text-xs">Generated image appears here</span>
            </div>
          )}
          <GenerationOverlay
            gen={gen}
            loadingLabel="Generating character…"
            onRetry={() => generate()}
            onCancel={gen.cancel}
          />
        </div>

        {/* Item 17 — version history thumbnails */}
        {versions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide text-slate-500">
              Versions
            </span>
            {versions.map((v) => (
              <button
                key={v.version}
                onClick={() => setCurrent(v)}
                className={`h-11 w-11 overflow-hidden rounded-md border-2 transition ${
                  current?.version === v.version
                    ? "border-teal-500"
                    : "border-navy-700 opacity-70 hover:opacity-100"
                }`}
                title={`v${v.version}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Item 18 — Approve / Regenerate Fully / Regenerate with Feedback */}
        {current && (
          <div className="mt-4 space-y-2">
            {feedbackMode ? (
              <div className="space-y-2">
                <input
                  className="input-base"
                  autoFocus
                  placeholder="What should change? e.g. shorter hair, navy suit"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => generate(feedback)}
                    loading={gen.isLoading}
                    disabled={!feedback.trim()}
                  >
                    Regenerate
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setFeedbackMode(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={approve} loading={saving} disabled={!name.trim()}>
                  Approve
                </Button>
                <Button variant="outline" onClick={() => generate()}>
                  Regenerate Fully
                </Button>
                <Button
                  variant="outline"
                  className="col-span-2"
                  onClick={() => setFeedbackMode(true)}
                >
                  Regenerate with Feedback
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
