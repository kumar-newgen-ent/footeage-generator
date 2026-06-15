"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useProject } from "@/lib/ProjectContext";
import { deriveProjectStatus } from "@/lib/constants";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { CastPanel } from "./CastPanel";
import { Storyboard } from "./Storyboard";
import { ClipEditor } from "./ClipEditor";
import { AddCharacterModal } from "./AddCharacterModal";
import { BatchEditModal } from "./BatchEditModal";
import { ExportModal } from "./ExportModal";
import { PreviewAllModal } from "./PreviewAllModal";

export function Dashboard() {
  const {
    project,
    clips,
    createClip,
    setActiveClipId,
    loading,
    error,
    reload,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useProject();
  const toast = useToast();

  const [addCharOpen, setAddCharOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const openFreshEditor = async () => {
    try {
      await createClip({});
      setEditorOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openEditorForClip = (clip) => {
    setActiveClipId(clip.id);
    setEditorOpen(true);
  };

  const closeEditor = () => setEditorOpen(false);

  // Global undo/redo keyboard shortcuts.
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

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center gap-3 bg-navy-950 text-slate-400">
        <Spinner size={22} className="text-teal-400" /> Loading project…
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-navy-950">
        <p className="text-sm text-red-300">Couldn’t load this project.</p>
        <p className="max-w-md text-center text-xs text-slate-500">{error}</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={reload}>
            Retry
          </Button>
          <Link href="/">
            <Button variant="ghost">Back to home</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-navy-950">
      {/* Top bar */}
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
            <p className="text-[11px] text-slate-500">
              {deriveProjectStatus(clips)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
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
          <Button variant="secondary" size="sm" onClick={() => setBatchOpen(true)}>
            Batch Edit
          </Button>
          <Button size="sm" onClick={() => setExportOpen(true)}>
            Export
          </Button>
        </div>
      </header>

      {editorOpen ? (
        /* Three-panel editing layout */
        <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)_320px]">
          <CastPanel onAddCharacter={() => setAddCharOpen(true)} />
          <ClipEditor onAddCharacter={() => setAddCharOpen(true)} onBack={closeEditor} />
          <Storyboard onPreviewAll={() => setPreviewOpen(true)} onEdit={openEditorForClip} />
        </div>
      ) : (
        /* Two-panel home layout — matches use cases 1 & 2 */
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_320px]">
          <MainArea clips={clips} onOpenEditor={openFreshEditor} onEditClip={openEditorForClip} />
          <Storyboard onPreviewAll={() => setPreviewOpen(true)} onEdit={openEditorForClip} />
        </div>
      )}

      {/* Modals */}
      <AddCharacterModal
        open={addCharOpen}
        onClose={() => setAddCharOpen(false)}
      />
      <BatchEditModal open={batchOpen} onClose={() => setBatchOpen(false)} />
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <PreviewAllModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        onProceedToExport={() => setExportOpen(true)}
      />
    </div>
  );
}

/* Home clips list — shown when editor is closed, mirrors use cases 1 & 2. */
function MainArea({ clips, onOpenEditor, onEditClip }) {
  if (clips.length === 0) {
    return (
      <main className="flex flex-col items-center justify-center gap-6 overflow-y-auto border-r border-navy-800 p-8">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-400">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="2" />
            <line x1="3" y1="11" x2="21" y2="11" stroke="currentColor" strokeWidth="1.5" />
            <rect x="5" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
            <rect x="9" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
            <rect x="13" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
          </svg>
        </div>
        <div className="max-w-sm text-center">
          <h2 className="text-xl font-semibold text-slate-100">Build a consistent series</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Create clips with shared characters and locations for a structured, cohesive training module.
          </p>
        </div>
        <Button size="lg" onClick={onOpenEditor}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Create First Clip
        </Button>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-col overflow-y-auto border-r border-navy-800 p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-300">Clips ({clips.length})</h2>
        <Button size="sm" onClick={onOpenEditor}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Add New Clip
        </Button>
      </div>
      <div className="space-y-2">
        {clips.map((clip) => (
          <div
            key={clip.id}
            onClick={() => onEditClip(clip)}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-navy-700 bg-navy-900/40 px-4 py-3 transition hover:border-navy-600 hover:bg-navy-800/60"
          >
            <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-navy-700 bg-navy-850">
              {(clip.approvedImageUrl || clip.imageVersions?.[clip.imageVersions.length - 1]?.url) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={clip.approvedImageUrl || clip.imageVersions[clip.imageVersions.length - 1].url}
                  alt=""
                  className="h-full w-full object-cover"
                />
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
            {clip.approvedVideoUrl && (
              <span className="shrink-0 rounded-full bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-400">
                ▶ video
              </span>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}

/* Inline-editable project name with a pencil button. */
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
