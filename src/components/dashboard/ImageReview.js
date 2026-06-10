"use client";

import { useEffect, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Generate } from "@/lib/apiClient";
import { CLIP_STATUS } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { AspectFrame } from "@/components/ui/AspectFrame";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";

export function ImageReview({ clip, size, onBack, onApproved }) {
  const { projectId, updateClip } = useProject();
  const toast = useToast();
  const gen = useGeneration();

  const versions = clip.imageVersions || [];
  const [current, setCurrent] = useState(versions[versions.length - 1] || null);
  const [feedbackMode, setFeedbackMode] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Keep selection valid as versions change.
    setCurrent((c) => c || versions[versions.length - 1] || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.imageVersions?.length]);

  const regenerate = async (extra) => {
    const version = (clip.imageVersions?.length || 0) + 1;
    const prompt = extra
      ? `${clip.promptText}\n\nRevision note: ${extra}.`
      : clip.promptText;
    const result = await gen.run((signal) =>
      Generate.image(
        { projectId, target: { type: "clip", id: clip.id }, version, prompt, size },
        signal
      )
    );
    if (result) {
      const next = [...(clip.imageVersions || []), result];
      await updateClip(clip.id, { imageVersions: next });
      setCurrent(result);
      setFeedbackMode(false);
      setFeedback("");
    }
  };

  // Testing aid: skip the real image API and load a local placeholder so the
  // clip can be approved and advance to the video step.
  const usePlaceholder = async () => {
    const version = (clip.imageVersions?.length || 0) + 1;
    try {
      const result = await Generate.placeholder({
        projectId,
        target: { type: "clip", id: clip.id },
        version,
        size,
      });
      const next = [...(clip.imageVersions || []), result];
      await updateClip(clip.id, { imageVersions: next });
      setCurrent(result);
      setFeedbackMode(false);
      setFeedback("");
      gen.reset();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const approve = async () => {
    if (!current) return;
    setSaving(true);
    try {
      await updateClip(clip.id, {
        approvedImageUrl: current.url,
        approvedImageGcsPath: current.gcsPath,
        status: CLIP_STATUS.IN_PROGRESS,
      });
      toast.success("Image approved — now generate the video");
      onApproved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <button
        onClick={onBack}
        className="mb-4 text-xs font-medium text-slate-400 hover:text-slate-200"
      >
        ← Back to edit
      </button>

      <h3 className="mb-3 text-base font-semibold text-slate-100">
        Review generated image
      </h3>

      <div className="relative">
        <AspectFrame size={size}>
          {current ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.url}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-600">
              No image
            </div>
          )}
          <GenerationOverlay
            gen={gen}
            loadingLabel="Generating image…"
            onRetry={() => regenerate()}
            onCancel={gen.cancel}
            onPlaceholder={usePlaceholder}
          />
        </AspectFrame>
      </div>

      {/* Version history */}
      {versions.length > 0 && (
        <div className="mt-3 flex items-center gap-2 overflow-x-auto">
          <span className="text-[10px] uppercase tracking-wide text-slate-500">
            Versions
          </span>
          {versions.map((v) => (
            <button
              key={v.version}
              onClick={() => setCurrent(v)}
              className={`h-12 w-16 shrink-0 overflow-hidden rounded-md border-2 transition ${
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

      {/* Actions */}
      <div className="mt-5">
        {feedbackMode ? (
          <div className="space-y-2">
            <label className="label-base">What should change?</label>
            <input
              autoFocus
              className="input-base"
              placeholder="e.g. make the lighting warmer, move them closer together"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
            />
            <div className="flex gap-2">
              <Button
                onClick={() => regenerate(feedback)}
                loading={gen.isLoading}
                disabled={!feedback.trim()}
              >
                Regenerate with Feedback
              </Button>
              <Button variant="ghost" onClick={() => setFeedbackMode(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={approve} loading={saving} disabled={!current}>
              Approve →
            </Button>
            <Button
              variant="outline-danger"
              onClick={() => regenerate()}
              loading={gen.isLoading}
            >
              Regenerate Fully
            </Button>
            <Button variant="outline-muted" onClick={() => setFeedbackMode(true)}>
              Regenerate with Feedback
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
