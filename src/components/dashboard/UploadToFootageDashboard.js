"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useProject } from "@/lib/ProjectContext";
import { deriveProjectStatus } from "@/lib/constants";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { ExportModal } from "./ExportModal";
import { PreviewAllModal } from "./PreviewAllModal";
import { UploadFootageClipEditor } from "@/components/uploadFootage/UploadFootageClipEditor";
import { UploadFootageStoryboard } from "@/components/uploadFootage/UploadFootageStoryboard";
import { CLIP_STATUS } from "@/lib/constants";

export function UploadToFootageDashboard() {
  const { clips, createClip, updateClip, undo, redo, canUndo, canRedo } = useProject();
  const toast = useToast();
  const [exportOpen, setExportOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  // editClip: the clip object being edited; duplicateLabel: scene label when duplicating
  const [editorConfig, setEditorConfig] = useState(null);
  // editWarning: clip that needs an "are you sure" before edit because it's Approved
  const [editWarning, setEditWarning] = useState(null);

  const openFreshEditor = () => {
    setEditorConfig(null);
    setEditorOpen(true);
  };

  const requestEdit = (clip) => {
    if (clip.status === CLIP_STATUS.APPROVED) {
      setEditWarning(clip);
    } else {
      setEditorConfig({ editClip: clip });
      setEditorOpen(true);
    }
  };

  const confirmEdit = async () => {
    const clip = editWarning;
    setEditWarning(null);
    try {
      await updateClip(clip.id, { status: CLIP_STATUS.DRAFT });
    } catch (err) {
      toast.error(err.message);
    }
    setEditorConfig({ editClip: { ...clip, status: CLIP_STATUS.DRAFT } });
    setEditorOpen(true);
  };

  const requestDuplicate = async (clip) => {
    try {
      await createClip({
        sceneLabel: `${clip.sceneLabel} (copy)`,
        sourceImageUrl: clip.sourceImageUrl,
        sourceImageGcsPath: clip.sourceImageGcsPath,
        ...(clip.videoVersions?.length ? { videoVersions: clip.videoVersions } : {}),
      });
      toast.success("Clip duplicated");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditorConfig(null);
  };

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        (e.key.toLowerCase() === "z" && e.shiftKey) ||
        e.key.toLowerCase() === "y"
      ) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return (
    <div className="flex h-screen flex-col bg-navy-950">
      {/* Top bar — matches existing dashboard exactly */}
      <header className="flex shrink-0 items-center justify-between border-b border-navy-800 bg-navy-900/60 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-navy-800 hover:text-slate-100"
            aria-label="Back to home"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M15 18l-6-6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
          <div>
            <EditableProjectName />
            <p className="text-[11px] text-slate-500">{deriveProjectStatus(clips)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Undo / Redo */}
          <div className="mr-1 flex items-center gap-1 rounded-lg border border-navy-700 bg-navy-850 p-0.5">
            <button
              onClick={undo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="rounded-md px-2 py-1 text-slate-400 transition hover:bg-navy-800 hover:text-slate-100 disabled:opacity-30"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              onClick={redo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="rounded-md px-2 py-1 text-slate-400 transition hover:bg-navy-800 hover:text-slate-100 disabled:opacity-30"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M15 14l5-5-5-5m5 5H9a5 5 0 0 0 0 10h4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
          <Button size="sm" onClick={() => setExportOpen(true)}>
            Export
          </Button>
        </div>
      </header>

      {/* Two-column body: main + storyboard (320 px fixed) */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_320px]">
        {editorOpen ? (
          <UploadFootageClipEditor
            key={editorConfig?.editClip?.id || "fresh"}
            onDone={closeEditor}
            onRequestExport={() => setExportOpen(true)}
            editClip={editorConfig?.editClip}
          />
        ) : (
          <MainArea clips={clips} onOpenEditor={openFreshEditor} />
        )}
        <UploadFootageStoryboard
          onPreviewAll={() => setPreviewOpen(true)}
          onEdit={requestEdit}
          onDuplicate={requestDuplicate}
        />
      </div>

      {/* Edit-approved-clip warning dialog */}
      {editWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-sm rounded-2xl border border-navy-700 bg-navy-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100">Edit approved clip?</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              This clip is approved. Editing it will reset its status back to Draft and you will need to regenerate and re-approve the footage.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setEditWarning(null)}>Cancel</Button>
              <Button variant="outline-danger" onClick={confirmEdit}>Edit Anyway</Button>
            </div>
          </div>
        </div>
      )}

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <PreviewAllModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        onProceedToExport={() => {
          setPreviewOpen(false);
          setExportOpen(true);
        }}
      />
    </div>
  );
}

/* Main working area — empty state or active state. */
function MainArea({ clips, onOpenEditor }) {
  if (clips.length === 0) {
    return (
      <main className="flex flex-col items-center justify-center gap-6 overflow-y-auto p-8">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-400">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="max-w-sm text-center">
          <h2 className="text-xl font-semibold text-slate-100">
            Upload an image to get started
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Upload any image and our AI will convert it into smooth, natural
            video footage
          </p>
        </div>

        <Button size="lg" onClick={onOpenEditor}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          Upload Image &amp; Create Clip
        </Button>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-col overflow-y-auto border-r border-navy-800 p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-300">
          Clips ({clips.length})
        </h2>
        <Button size="sm" onClick={onOpenEditor}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 5v14M5 12h14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          Add New Clip
        </Button>
      </div>

      <div className="space-y-2">
        {clips.map((clip) => (
          <div
            key={clip.id}
            className="flex items-center gap-3 rounded-xl border border-navy-700 bg-navy-900/40 px-4 py-3"
          >
            <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-navy-700 bg-navy-850">
              {clip.sourceImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={clip.sourceImageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-600 text-base">🎬</div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-200">
                {clip.sceneLabel || `Scene ${clip.order + 1}`}
              </p>
              <p className="text-xs capitalize text-slate-500">{clip.status}</p>
            </div>
            {clip.visiblePrompt && (
              <span className="shrink-0 rounded-full bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-400">
                Prompt ready
              </span>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}

/* Inline-editable project name — mirrors the same component in Dashboard. */
function EditableProjectName() {
  const { project, patchProject } = useProject();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(project.name);

  useEffect(() => setValue(project.name), [project.name]);

  const save = async () => {
    setEditing(false);
    const next = value.trim();
    if (!next || next === project.name) {
      setValue(project.name);
      return;
    }
    try {
      await patchProject({ name: next });
    } catch (err) {
      toast.error(err.message);
      setValue(project.name);
    }
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setValue(project.name);
            setEditing(false);
          }
        }}
        className="rounded-md border border-navy-600 bg-navy-850 px-2 py-0.5 text-sm font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
      />
    );
  }

  return (
    <div className="group flex items-center gap-1.5">
      <h1 className="text-sm font-semibold text-slate-100">{project.name}</h1>
      <button
        onClick={() => setEditing(true)}
        className="rounded p-0.5 text-slate-500 transition hover:bg-navy-800 hover:text-teal-300"
        aria-label="Rename project"
        title="Rename project"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
