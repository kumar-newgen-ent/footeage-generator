"use client";

import { useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { EXPORT_RESOLUTIONS } from "@/lib/constants";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

export function ExportModal({ open, onClose }) {
  const { projectId, project, clips } = useProject();
  const toast = useToast();
  const [resolution, setResolution] = useState("1080p");
  const [mode, setMode] = useState("both"); // both | videos
  const [busy, setBusy] = useState(false);

  const approved = clips.filter((c) =>
    mode === "videos"
      ? c.approvedVideoUrl
      : c.approvedVideoUrl || c.approvedImageUrl
  );

  const exportZip = async () => {
    setBusy(true);
    try {
      const url = `/api/projects/${projectId}/export?mode=${mode}&resolution=${resolution}`;
      const res = await fetch(url);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Export failed — nothing to download");
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${(project?.name || "project").replace(/[^\w-]+/g, "_")}_footage.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
      toast.success("Export started — check your downloads");
      onClose();
    } catch (err) {
      toast.error(err.message || "Export failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Footage"
      subtitle="Download approved clips as a zip, named by scene labels."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={exportZip} loading={busy} disabled={!approved.length}>
            Download .zip
          </Button>
        </>
      }
    >
      {/* preview strip */}
      <div className="mb-5">
        <p className="mb-2 text-[11px] text-slate-400">
          Only approved clips are included in the export.
        </p>
        <label className="label-base">
          {mode === "videos" ? "Videos" : "Media"} to export ({approved.length} clip{approved.length !== 1 ? "s" : ""})
        </label>
        {approved.length ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {approved.map((c, i) => (
              <div key={c.id} className="shrink-0 text-center">
                <div className="relative h-16 w-24 overflow-hidden rounded-lg border border-navy-700 bg-navy-850">
                  {c.sourceImageUrl || c.approvedImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.sourceImageUrl || c.approvedImageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-navy-600">
                      🎬
                    </div>
                  )}
                  <span className="absolute left-1 top-1 rounded bg-navy-950/80 px-1 text-[9px] text-slate-300">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className="mt-1 w-24 truncate text-[10px] text-slate-500">
                  {c.sceneLabel}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            {mode === "videos"
              ? "No approved videos to export yet."
              : "No approved clips to export yet."}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-5">
        <div>
          <label className="label-base">Resolution</label>
          <div className="flex flex-col gap-2">
            {EXPORT_RESOLUTIONS.map((r) => (
              <button
                key={r.id}
                onClick={() => setResolution(r.id)}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                  resolution === r.id
                    ? "border-teal-500 bg-teal-500/10 text-teal-300"
                    : "border-navy-700 text-slate-400 hover:border-navy-600"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label-base">Include</label>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => setMode("videos")}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                mode === "videos"
                  ? "border-teal-500 bg-teal-500/10 text-teal-300"
                  : "border-navy-700 text-slate-400 hover:border-navy-600"
              }`}
            >
              Videos only
            </button>
            <button
              onClick={() => setMode("both")}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                mode === "both"
                  ? "border-teal-500 bg-teal-500/10 text-teal-300"
                  : "border-navy-700 text-slate-400 hover:border-navy-600"
              }`}
            >
              Images + Videos
            </button>
          </div>
        </div>
      </div>
      <p className="mt-4 text-[11px] text-slate-500">
        Each file is named by its scene label.
      </p>
    </Modal>
  );
}
