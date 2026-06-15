"use client";

import { useEffect, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Generate, api } from "@/lib/apiClient";
import { CLIP_STATUS, FIXED_CLIP_LENGTH } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { AspectFrame } from "@/components/ui/AspectFrame";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";

export function ImageReview({ clip, size, onBack, onApproved }) {
  const { projectId, characters, clips, updateClip, project, patchProject } = useProject();
  const toast = useToast();
  const gen = useGeneration();

  const versions = clip.imageVersions || [];
  const [activeIdx, setActiveIdx] = useState(() => Math.max(0, (clip.imageVersions?.length || 1) - 1));
  const current = versions[activeIdx] || versions[versions.length - 1] || null;
  const [feedbackMode, setFeedbackMode] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Jump to the newest version whenever a new one is added.
    if ((clip.imageVersions?.length || 0) > 0) {
      setActiveIdx(clip.imageVersions.length - 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.imageVersions?.length]);

  const regenerate = async (extra) => {
    const version = (clip.imageVersions?.length || 0) + 1;

    // Re-build the prompt via Gemini with regeneration context before generating.
    let prompt = clip.promptText;
    try {
      const selectedChars = characters.filter((c) =>
        (clip.charactersUsed || []).includes(c.id)
      );
      const { promptText: enhanced } = await Generate.prompt({
        characters: selectedChars.map((c) => ({
          name: c.name,
          role: c.role,
          appearanceDescription: c.appearanceDescription,
        })),
        scenario: clip.scenario,
        location: clip.location,
        customLocation: clip.customLocation,
        clipLength: FIXED_CLIP_LENGTH,
        size,
        styleData: project?.styleLocked ? project?.styleData : null,
        imageStyleLock: project?.imageStyleLock || null,
        regenerating: true,
        previousFeedback: extra || "",
      });
      if (enhanced) prompt = enhanced;
    } catch (err) {
      console.warn("[ImageReview] prompt enhancement failed, using existing:", err.message);
      if (extra) prompt = `${clip.promptText}\n\nRevision note: ${extra}.`;
    }

    const result = await gen.run((signal) =>
      Generate.image(
        { projectId, target: { type: "clip", id: clip.id }, version, prompt, size, provider: "evolink" },
        signal
      )
    );
    if (result) {
      const next = [...(clip.imageVersions || []), result];
      await updateClip(clip.id, { imageVersions: next });
      setActiveIdx(next.length - 1);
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
      setActiveIdx(next.length - 1);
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

      // Image style lock: extract on the first approved image in this project.
      const alreadyHasApprovedImage = clips.some(
        (c) => c.id !== clip.id && c.approvedImageUrl
      );
      if (!alreadyHasApprovedImage && !project?.imageStyleLock && current.gcsPath) {
        try {
          const res = await api.post("/api/generate/style", {
            action: "image_style",
            imagePath: current.gcsPath,
          });
          if (res?.imageStyleLock) {
            await patchProject({ imageStyleLock: res.imageStyleLock });
          }
        } catch {
          /* non-fatal — generation continues without image style lock */
        }
      }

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

      <div className="flex items-center gap-3">
        {/* Version arrows — left side */}
        <div className="flex flex-col items-center justify-center gap-1">
          {versions.length > 1 ? (
            <>
              <button
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                disabled={activeIdx === 0}
                className={`flex h-7 w-7 items-center justify-center rounded transition ${activeIdx === 0 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                aria-label="Previous version"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <span className="text-xs font-semibold tabular-nums text-slate-300">v{activeIdx + 1}</span>
              <button
                onClick={() => setActiveIdx((i) => Math.min(versions.length - 1, i + 1))}
                disabled={activeIdx >= versions.length - 1}
                className={`flex h-7 w-7 items-center justify-center rounded transition ${activeIdx >= versions.length - 1 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                aria-label="Next version"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19l7-7-7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </>
          ) : (
            <span className="text-xs font-semibold tabular-nums text-slate-600">v1</span>
          )}
        </div>

        {/* Image */}
        <div className="relative flex-1">
          <AspectFrame size={size}>
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-600">No image</div>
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
      </div>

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
