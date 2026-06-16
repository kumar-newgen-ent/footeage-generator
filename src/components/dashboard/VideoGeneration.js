"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Generate } from "@/lib/apiClient";
import { trackCost } from "@/lib/cost/costEngine";
import { CLIP_STATUS, PROJECT_STATUS, FIXED_CLIP_LENGTH } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { AspectFrame } from "@/components/ui/AspectFrame";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";

const MAX_DESC = 500;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("aborted", "AbortError"));
    });
  });
}

export function VideoGeneration({ clip, size, onBack, onApproved }) {
  const { projectId, clips, updateClip, patchProject, project } = useProject();
  const toast = useToast();
  const gen = useGeneration();

  const versions = clip.videoVersions || [];
  const [current, setCurrent] = useState(versions[versions.length - 1] || null);
  const [saving, setSaving] = useState(false);

  // Standard form states
  const [motionMode, setMotionMode] = useState("auto");
  const [motionDesc, setMotionDesc] = useState("");
  const [buildingMotionPrompt, setBuildingMotionPrompt] = useState(false);
  const [buildMotionError, setBuildMotionError] = useState(null);
  const [visiblePrompt, setVisiblePrompt] = useState(null);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [copied, setCopied] = useState(false);

  // Regeneration / feedback
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    setCurrent((c) => c || versions[versions.length - 1] || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.videoVersions?.length]);

  // ─── Build prompt ──────────────────────────────────────────────────────────

  async function handleBuildMotionPrompt() {
    setBuildMotionError(null);
    setBuildingMotionPrompt(true);
    try {
      const res = await fetch("/api/generate/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          imageGcsPath: clip.approvedImageGcsPath,
          imageUrl: clip.approvedImageUrl,
          mode: motionMode,
          userDescription: motionDesc.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to build prompt");
      trackCost({ kind: "llm", label: "motion prompt (vision)" });
      setVisiblePrompt(json.data.visiblePrompt);
      setEditedPrompt(json.data.visiblePrompt);
    } catch (err) {
      setBuildMotionError(err.message || "Failed to build prompt. Please try again.");
    } finally {
      setBuildingMotionPrompt(false);
    }
  }

  function handleCopyPrompt() {
    navigator.clipboard?.writeText(editedPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // ─── Generation ────────────────────────────────────────────────────────────

  async function startGeneration(prompt) {
    const version = (clip.videoVersions?.length || 0) + 1;
    const result = await gen.run(async (signal) => {
      const { operationName } = await Generate.videoStart(
        {
          action: "generate_video",
          visiblePrompt: prompt,
          imageGcsPath: clip.approvedImageGcsPath,
          imageUrl: clip.approvedImageUrl,
          size: "16:9",
          durationSeconds: FIXED_CLIP_LENGTH,
          version,
        },
        signal
      );
      // eslint-disable-next-line no-constant-condition
      while (true) {
        if (signal.aborted) throw new DOMException("aborted", "AbortError");
        const poll = await Generate.videoPoll(
          { projectId, clipId: clip.id, version, operationName },
          signal
        );
        if (poll.done) return poll;
        await sleep(6000, signal);
      }
    });

    if (result?.done) {
      const next = [
        ...(clip.videoVersions || []),
        { version: result.version, url: result.url, gcsPath: result.gcsPath },
      ];
      await updateClip(clip.id, { videoVersions: next });
      setCurrent({ version: result.version, url: result.url, gcsPath: result.gcsPath });
    }
  }

  const handleGenerateFootage = () => startGeneration(editedPrompt.trim());

  async function handleRegenerate(withFeedback = false) {
    setRegenerating(true);
    setFeedbackOpen(false);
    try {
      const res = await fetch("/api/generate/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          imageGcsPath: clip.approvedImageGcsPath,
          imageUrl: clip.approvedImageUrl,
          mode: motionMode,
          userDescription: motionDesc.trim(),
          regenerating: true,
          previousFeedback: withFeedback ? feedback.trim() : "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to rebuild prompt");
      trackCost({ kind: "llm", label: "motion prompt (vision)" });
      const newPrompt = json.data.visiblePrompt;
      setVisiblePrompt(newPrompt);
      setEditedPrompt(newPrompt);
      if (withFeedback) setFeedback("");
      await startGeneration(newPrompt);
    } catch (err) {
      toast.error(err.message || "Failed to regenerate");
    } finally {
      setRegenerating(false);
    }
  }

  const usePlaceholder = async () => {
    const version = (clip.videoVersions?.length || 0) + 1;
    try {
      const result = await Generate.videoPlaceholder({ projectId, clipId: clip.id, version });
      const v = { version: result.version, url: result.url, gcsPath: result.gcsPath };
      await updateClip(clip.id, { videoVersions: [...(clip.videoVersions || []), v] });
      setCurrent(v);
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
        approvedVideoUrl: current.url,
        approvedVideoGcsPath: current.gcsPath,
        status: CLIP_STATUS.APPROVED,
      });

      const alreadyApproved = clips.some(
        (c) => c.id !== clip.id && c.status === CLIP_STATUS.APPROVED
      );
      if (!alreadyApproved && !project?.styleLocked) {
        try {
          const { styleData } = await Generate.style({ promptText: clip.promptText, scenario: clip.scenario });
          await patchProject({ styleData, styleLocked: true });
          toast.success("Style locked — future clips will match automatically");
        } catch { /* non-fatal */ }
      }

      const approvedCount =
        clips.filter((c) => c.id !== clip.id && c.status === CLIP_STATUS.APPROVED).length + 1;
      const allApproved = approvedCount === clips.length;
      await patchProject({ status: allApproved ? PROJECT_STATUS.COMPLETE : PROJECT_STATUS.IN_PROGRESS });

      toast.success("Clip approved and locked to the storyboard");
      onApproved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const descDisabled = motionMode === "describe" && !motionDesc.trim();

  const activeVersionIdx = versions.findIndex((v) => v.version === current?.version);

  return (
    <div className="mx-auto max-w-2xl">
      <button onClick={onBack} className="mb-4 text-xs font-medium text-slate-400 hover:text-slate-200">
        ← Back to image
      </button>

      <h3 className="mb-3 text-base font-semibold text-slate-100">Generate Footage</h3>

      {/* Video / image preview */}
      {current && gen.status === "idle" ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Source image */}
          <div className="space-y-2">
            <p className="text-center text-xs font-medium uppercase tracking-wide text-slate-500">Source Image</p>
            <div className="overflow-hidden rounded-xl border border-navy-700 bg-navy-900">
              {clip.approvedImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={clip.approvedImageUrl} alt="Source" className="h-44 w-full object-cover" />
              ) : (
                <div className="flex h-44 items-center justify-center text-slate-600">No image</div>
              )}
            </div>
          </div>

          {/* Version navigation */}
          <div className="flex flex-col items-center justify-center gap-1">
            {versions.length > 1 ? (
              <>
                <button
                  onClick={() => setCurrent(versions[Math.max(0, activeVersionIdx - 1)])}
                  disabled={activeVersionIdx === 0}
                  className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx === 0 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                  aria-label="Previous version"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <span className="text-xs font-semibold tabular-nums text-slate-300">v{activeVersionIdx + 1}</span>
                <button
                  onClick={() => setCurrent(versions[Math.min(versions.length - 1, activeVersionIdx + 1)])}
                  disabled={activeVersionIdx >= versions.length - 1}
                  className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx >= versions.length - 1 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                  aria-label="Next version"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19l7-7-7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              </>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-slate-600">
                <path d="M5 12h14m-7-7l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>

          {/* Generated footage */}
          <div className="space-y-2">
            <p className="text-center text-xs font-medium uppercase tracking-wide text-slate-500">Generated Footage</p>
            <div className="overflow-hidden rounded-xl border border-navy-700 bg-navy-950">
              <video
                key={current.url}
                src={current.url}
                controls
                loop
                autoPlay
                muted
                playsInline
                className="h-44 w-full object-cover"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="relative">
          <AspectFrame size={size}>
            {current ? (
              <video
                key={current.url}
                src={current.url}
                controls
                loop
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            ) : clip.approvedImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={clip.approvedImageUrl} alt="" className="h-full w-full object-cover opacity-60" />
            ) : null}
            {!current && gen.status === "idle" && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-lg bg-navy-950/70 px-3 py-1.5 text-xs text-slate-300">
                  Approved image — ready to animate
                </span>
              </div>
            )}
            <GenerationOverlay
              gen={gen}
              loadingLabel="Generating footage…"
              onRetry={handleGenerateFootage}
              onCancel={gen.cancel}
              onPlaceholder={usePlaceholder}
            />
          </AspectFrame>
        </div>
      )}

      {/* Standard video generation form */}
      <div className="mt-5 space-y-4">
        {/* Mode toggle */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Motion Mode</p>
          <div className="flex rounded-lg border border-navy-700 bg-navy-850 p-0.5">
            {[{ id: "auto", label: "Auto Animate" }, { id: "describe", label: "Describe Motion" }].map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setMotionMode(m.id);
                  setVisiblePrompt(null);
                  setEditedPrompt("");
                  setBuildMotionError(null);
                }}
                className={`flex-1 rounded-md px-4 py-2 text-xs font-medium transition ${
                  motionMode === m.id ? "bg-teal-500 text-navy-950" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {motionMode === "auto" ? (
          <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4">
            <p className="text-sm leading-relaxed text-slate-300">
              The AI will analyse your image and apply gentle natural motion — subtle movements, natural breathing, slight camera movement — while keeping all visual elements exactly as they appear in your image. No changes will be made to people, clothing, location, or background.
            </p>
          </div>
        ) : (
          <div>
            <label className="label-base">Describe the motion</label>
            <textarea
              className="input-base min-h-[160px] resize-none"
              placeholder={"Describe the motion you want...\n\nGood examples:\n• The agent nods and leans slightly forward\n• The manager gestures toward the document on the table\n• Both people smile and maintain eye contact\n\nAvoid: moving between locations, changing clothing, adding new people"}
              value={motionDesc}
              onChange={(e) => {
                setMotionDesc(e.target.value.slice(0, MAX_DESC));
                if (buildMotionError) setBuildMotionError(null);
              }}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600">Be specific about what you want to happen.</p>
              <span className="shrink-0 text-[11px] text-slate-600">{motionDesc.length}/{MAX_DESC}</span>
            </div>
          </div>
        )}

        {!visiblePrompt && (
          <div className="space-y-2">
            <Button
              className="w-full"
              disabled={buildingMotionPrompt || descDisabled}
              loading={buildingMotionPrompt}
              onClick={handleBuildMotionPrompt}
            >
              {buildingMotionPrompt ? "Building Prompt…" : "Build Prompt"}
            </Button>
            {buildMotionError && (
              <p className="text-center text-xs text-rose-400">{buildMotionError}</p>
            )}
          </div>
        )}

        {visiblePrompt && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Video Generation Prompt</p>
                <p className="text-[11px] text-slate-500">Review and edit before generating. The AI will strictly follow this prompt.</p>
              </div>
              <button
                onClick={handleCopyPrompt}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-navy-600 hover:text-slate-200"
              >
                {copied ? (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>Copied</>
                ) : (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" stroke="currentColor" strokeWidth="2" /></svg>Copy</>
                )}
              </button>
            </div>
            <textarea
              className="input-base min-h-[120px] resize-none font-mono text-xs"
              value={editedPrompt}
              onChange={(e) => setEditedPrompt(e.target.value)}
            />
            <Button className="w-full" onClick={handleGenerateFootage} disabled={!editedPrompt.trim()}>
              Generate Footage
            </Button>
            <div className="text-center">
              <button
                onClick={() => { setVisiblePrompt(null); setEditedPrompt(""); }}
                className="text-xs text-slate-500 transition hover:text-teal-300"
              >
                Rebuild Prompt
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Approve / Regenerate — shown once a video version exists */}
      {current && (
        <div className="mt-5 space-y-3">
          {/* Approve — enhanced primary action */}
          <button
            onClick={approve}
            disabled={saving}
            className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 px-6 py-5 text-left shadow-lg shadow-teal-500/25 transition-all hover:from-teal-400 hover:to-emerald-400 hover:shadow-teal-500/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-base font-bold text-white">{saving ? "Saving…" : "Approve Clip"}</p>
                <p className="text-xs text-teal-100/75">Lock this version to your storyboard</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 transition group-hover:bg-white/30">
                {saving ? (
                  <svg className="animate-spin" width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="3" strokeDasharray="31.4" strokeDashoffset="23.6" />
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                    <path d="M20 6L9 17l-5-5" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            </div>
          </button>

          {/* Secondary regenerate options */}
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={regenerating}
              onClick={() => handleRegenerate(false)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-navy-700 bg-navy-900/50 px-3 py-2.5 text-xs font-medium text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/5 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {regenerating ? (
                <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="31.4" strokeDashoffset="23.6" /></svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M1 4v6h6M23 20v-6h-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
              Regenerate
            </button>
            <button
              disabled={regenerating}
              onClick={() => setFeedbackOpen((o) => !o)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${feedbackOpen ? "border-amber-500/40 bg-amber-500/5 text-amber-400" : "border-navy-700 bg-navy-900/50 text-slate-400 hover:border-amber-500/40 hover:bg-amber-500/5 hover:text-amber-400"}`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              With Feedback
            </button>
          </div>

          {feedbackOpen && (
            <div className="space-y-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
              <label className="label-base">What should be different?</label>
              <textarea
                className="input-base min-h-[80px] resize-none"
                placeholder={"Be specific...\n\nExamples:\n• The motion was too fast or unnatural\n• The background changed slightly\n• A person moved in an impossible way"}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
              <button
                disabled={!feedback.trim() || regenerating}
                onClick={() => handleRegenerate(true)}
                className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {regenerating ? "Regenerating…" : "Submit & Regenerate"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
