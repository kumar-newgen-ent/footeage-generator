"use client";

import { useEffect, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/Badge";

export function Storyboard({ onPreviewAll, onEdit }) {
  const {
    clips,
    activeClipId,
    setActiveClipId,
    createClip,
    deleteClip,
    reorderClips,
    updateClip,
  } = useProject();
  const toast = useToast();
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const onDrop = async (targetId) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    const ids = clips.map((c) => c.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setDragId(null);
    setOverId(null);
    try {
      await reorderClips(ids);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const duplicate = async (clip) => {
    try {
      const sourceImage = clip.approvedImageUrl
        ? { url: clip.approvedImageUrl, gcsPath: clip.approvedImageGcsPath, version: 1 }
        : clip.imageVersions?.length
        ? { ...clip.imageVersions[clip.imageVersions.length - 1], version: 1 }
        : null;

      await createClip({
        sceneLabel: `Scene ${clips.length + 1}`,
        scenario: clip.scenario,
        location: clip.location,
        customLocation: clip.customLocation,
        clipLength: clip.clipLength,
        clipSize: clip.clipSize,
        charactersUsed: clip.charactersUsed,
        promptText: clip.promptText,
        ...(sourceImage ? { imageVersions: [sourceImage] } : {}),
        ...(clip.approvedImageUrl ? {
          approvedImageUrl: clip.approvedImageUrl,
          approvedImageGcsPath: clip.approvedImageGcsPath,
        } : {}),
        ...(clip.videoVersions?.length ? { videoVersions: clip.videoVersions } : {}),
        ...(clip.approvedVideoUrl ? {
          approvedVideoUrl: clip.approvedVideoUrl,
          approvedVideoGcsPath: clip.approvedVideoGcsPath,
        } : {}),
        ...(clip.status ? { status: clip.status } : {}),
      });
      toast.success("Clip duplicated");
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <aside className="flex min-h-0 flex-col border-l border-navy-800 bg-navy-900/40">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Storyboard
        </h2>
        <span className="text-[11px] text-slate-500">{clips.length} clips</span>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-2">
        {clips.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-navy-700 px-4 py-8 text-center">
            <p className="text-sm text-slate-400">No clips yet</p>
            <p className="mt-1 text-xs text-slate-600">
              Create your first clip in the editor.
            </p>
          </div>
        ) : (
          clips.map((clip, i) => (
            <div
              key={clip.id}
              draggable
              onDragStart={() => setDragId(clip.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverId(clip.id);
              }}
              onDragLeave={() => setOverId((o) => (o === clip.id ? null : o))}
              onDrop={() => onDrop(clip.id)}
              onClick={() => { setActiveClipId(clip.id); onEdit?.(); }}
              className={`group cursor-pointer rounded-xl border p-2.5 transition ${
                activeClipId === clip.id
                  ? "border-teal-500/50 bg-teal-500/5 shadow-glow"
                  : "border-navy-700 bg-navy-850/60 hover:border-navy-600 hover:bg-navy-800"
              } ${overId === clip.id ? "ring-2 ring-teal-500/40" : ""} ${
                dragId === clip.id ? "opacity-40" : ""
              }`}
            >
              <div className="flex gap-2.5">
                {/* drag handle + index */}
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    className="cursor-grab text-slate-600"
                    fill="currentColor"
                  >
                    <circle cx="9" cy="6" r="1.5" />
                    <circle cx="15" cy="6" r="1.5" />
                    <circle cx="9" cy="12" r="1.5" />
                    <circle cx="15" cy="12" r="1.5" />
                    <circle cx="9" cy="18" r="1.5" />
                    <circle cx="15" cy="18" r="1.5" />
                  </svg>
                </div>

                {/* thumbnail */}
                <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-navy-700 bg-navy-900">
                  {(clip.approvedImageUrl || clip.imageVersions?.[clip.imageVersions.length - 1]?.url) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={clip.approvedImageUrl || clip.imageVersions[clip.imageVersions.length - 1].url}
                      alt=""
                      className="h-full w-full object-cover"
                      onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.nextSibling.style.display = "flex"; }}
                    />
                  ) : null}
                  <div className="flex h-full w-full items-center justify-center text-lg text-navy-600" style={(clip.approvedImageUrl || clip.imageVersions?.[clip.imageVersions.length - 1]?.url) ? { display: "none" } : undefined}>
                    🎬
                  </div>
                  {clip.approvedVideoUrl && (
                    <span className="absolute bottom-0.5 right-0.5 rounded bg-navy-950/80 px-1 text-[9px] text-teal-300">
                      ▶ video
                    </span>
                  )}
                </div>

                {/* meta */}
                <div className="min-w-0 flex-1">
                  <EditableSceneLabel
                    value={clip.sceneLabel}
                    onSave={(v) => updateClip(clip.id, { sceneLabel: v })}
                  />
                  <div className="mt-1">
                    <StatusBadge status={clip.status} />
                  </div>
                  <p className="mt-1 truncate text-[10px] text-slate-500">
                    {clip.scenario || "No scenario yet"}
                  </p>
                </div>
              </div>

              {/* Confirm-delete inline UI */}
              {confirmDelete === clip.id ? (
                <div className="mt-2 flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                  <span className="text-[11px] text-slate-400">Delete this clip?</span>
                  <button
                    onClick={() => { setConfirmDelete(null); deleteClip(clip.id); }}
                    className="rounded-md px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10"
                  >
                    Yes, delete
                  </button>
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="rounded-md px-2 py-1 text-[11px] text-slate-400 hover:bg-navy-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                /* Hover actions */
                <div className="mt-2 flex items-center justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    onClick={(e) => { e.stopPropagation(); onEdit?.(clip); }}
                    className="rounded-md px-1.5 py-1 text-[11px] text-slate-400 hover:bg-navy-700 hover:text-slate-100"
                  >
                    Edit
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); duplicate(clip); }}
                    className="rounded-md px-1.5 py-1 text-[11px] text-slate-400 hover:bg-navy-700 hover:text-slate-100"
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmDelete(clip.id); }}
                    className="rounded-md px-1.5 py-1 text-[11px] text-slate-400 hover:bg-red-500/10 hover:text-red-400"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="border-t border-navy-800 p-3">
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={onPreviewAll}
          disabled={!clips.some((c) => c.approvedVideoUrl || c.approvedImageUrl)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="mr-1.5"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
          Preview All
        </Button>
      </div>
    </aside>
  );
}

/* Inline-editable scene label. Click to edit; Enter / blur saves and persists,
   Escape cancels. The saved label is what the export zip uses for filenames. */
function EditableSceneLabel({ value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);

  const commit = () => {
    setEditing(false);
    const next = v.trim();
    if (next && next !== value) onSave(next);
    else setV(value);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setV(value);
            setEditing(false);
          }
        }}
        className="w-full rounded border border-navy-600 bg-navy-850 px-1.5 py-0.5 text-xs font-medium text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500/50"
      />
    );
  }

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      className="block w-full truncate text-left text-xs font-medium text-slate-200 hover:text-teal-300"
      title="Click to rename scene"
    >
      {value}
    </button>
  );
}
