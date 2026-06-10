"use client";

import { useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { Projects } from "@/lib/apiClient";
import { LOCATIONS } from "@/lib/constants";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { RoleBadge } from "@/components/ui/Badge";

const TYPES = [
  { id: "location", label: "Change location" },
  { id: "style", label: "Change style / vibe" },
  { id: "appearance", label: "Update character appearance" },
];

export function BatchEditModal({ open, onClose }) {
  const { projectId, clips, characters, reload } = useProject();
  const toast = useToast();

  const [type, setType] = useState("location");
  const [scope, setScope] = useState("all"); // all | select
  const [selectedClips, setSelectedClips] = useState([]);
  const [location, setLocation] = useState(LOCATIONS[0].id);
  const [customLocation, setCustomLocation] = useState("");
  const [styleText, setStyleText] = useState("");
  const [characterId, setCharacterId] = useState(characters[0]?.id || "");
  const [appearance, setAppearance] = useState("");
  const [busy, setBusy] = useState(false);

  const toggleClip = (id) =>
    setSelectedClips((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id]
    );

  const apply = async () => {
    let value;
    if (type === "location") {
      value = customLocation.trim()
        ? { customLocation: customLocation.trim(), location: null }
        : { location, customLocation: null };
    } else if (type === "style") {
      if (!styleText.trim()) return toast.error("Describe the new style/vibe");
      value = { styleData: { descriptor: styleText.trim() } };
    } else {
      if (!characterId) return toast.error("Pick a character");
      if (!appearance.trim()) return toast.error("Describe the new appearance");
      value = { characterId, appearanceDescription: appearance.trim() };
    }

    setBusy(true);
    try {
      const { affected } = await Projects.batch(projectId, {
        type,
        clipIds: scope === "all" ? "all" : selectedClips,
        value,
      });
      await reload();
      toast.success(
        `${affected.length} clip${affected.length === 1 ? "" : "s"} updated. Affected clips reset to Draft so you can regenerate them`
      );
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Batch Edit"
      subtitle="Apply a change across clips. Affected clips reset to Draft so you can regenerate them."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply} loading={busy}>
            Apply Changes
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Type */}
        <div>
          <label className="label-base">What do you want to change?</label>
          <div className="grid grid-cols-3 gap-2">
            {TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition ${
                  type === t.id
                    ? "border-teal-500 bg-teal-500/10 text-teal-300"
                    : "border-navy-700 text-slate-400 hover:border-navy-600"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Type-specific inputs */}
        {type === "location" && (
          <div>
            <label className="label-base">New location</label>
            <div className="grid grid-cols-5 gap-2">
              {LOCATIONS.map((loc) => (
                <button
                  key={loc.id}
                  onClick={() => {
                    setLocation(loc.id);
                    setCustomLocation("");
                  }}
                  className={`rounded-lg border px-2 py-2 text-[11px] transition ${
                    location === loc.id && !customLocation
                      ? "border-teal-500 bg-teal-500/10 text-teal-300"
                      : "border-navy-700 text-slate-400 hover:border-navy-600"
                  }`}
                >
                  {loc.label}
                </button>
              ))}
            </div>
            <input
              className="input-base mt-2"
              placeholder="…or a custom location"
              value={customLocation}
              onChange={(e) => setCustomLocation(e.target.value)}
            />
          </div>
        )}

        {type === "style" && (
          <div>
            <label className="label-base">New style / vibe</label>
            <textarea
              className="input-base h-20 resize-none"
              placeholder="e.g. warm golden-hour lighting, soft film grain, optimistic mood"
              value={styleText}
              onChange={(e) => setStyleText(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              This becomes the project’s locked style for regenerated clips.
            </p>
          </div>
        )}

        {type === "appearance" && (
          <div className="space-y-3">
            <div>
              <label className="label-base">Character</label>
              <div className="flex flex-wrap gap-2">
                {characters.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCharacterId(c.id)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                      characterId === c.id
                        ? "border-teal-500 bg-teal-500/10 text-teal-300"
                        : "border-navy-700 text-slate-400 hover:border-navy-600"
                    }`}
                  >
                    {c.name}
                    <RoleBadge role={c.role} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label-base">New appearance description</label>
              <textarea
                className="input-base h-20 resize-none"
                placeholder="Describe the updated look"
                value={appearance}
                onChange={(e) => setAppearance(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Scope */}
        <div>
          <label className="label-base">Apply to</label>
          <div className="mb-2 flex gap-2">
            <button
              onClick={() => setScope("all")}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                scope === "all"
                  ? "border-teal-500 bg-teal-500/10 text-teal-300"
                  : "border-navy-700 text-slate-400 hover:border-navy-600"
              }`}
            >
              All clips
            </button>
            <button
              onClick={() => setScope("select")}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                scope === "select"
                  ? "border-teal-500 bg-teal-500/10 text-teal-300"
                  : "border-navy-700 text-slate-400 hover:border-navy-600"
              }`}
            >
              Select specific clips
            </button>
          </div>
          {scope === "select" && (
            <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto">
              {clips.map((c) => (
                <button
                  key={c.id}
                  onClick={() => toggleClip(c.id)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selectedClips.includes(c.id)
                      ? "border-teal-500 bg-teal-500/5"
                      : "border-navy-700 hover:border-navy-600"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                      selectedClips.includes(c.id)
                        ? "border-teal-500 bg-teal-500 text-navy-950"
                        : "border-navy-600"
                    }`}
                  >
                    {selectedClips.includes(c.id) ? "✓" : ""}
                  </span>
                  <span className="truncate text-slate-200">{c.sceneLabel}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
