"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Generate } from "@/lib/apiClient";
import { CLIP_STATUS, PROJECT_STATUS, FIXED_CLIP_LENGTH } from "@/lib/constants";

// Sensible default the AI uses when the user doesn't write their own motion.
const DEFAULT_MOTION =
  "Subtle natural movement, slight ambient motion, people in a relaxed professional interaction, no abrupt cuts";
import { Button } from "@/components/ui/Button";
import { AspectFrame } from "@/components/ui/AspectFrame";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";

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
  const [mode, setMode] = useState("auto"); // auto | specific
  // Single shared box: pre-filled motion prompt in auto mode, free-text in
  // specific mode. `motionEdited` stops us clobbering the user's own text.
  const [motion, setMotion] = useState(DEFAULT_MOTION);
  const motionEdited = useRef(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCurrent((c) => c || versions[versions.length - 1] || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.videoVersions?.length]);

  const chooseMode = (m) => {
    setMode(m);
    if (!motionEdited.current) {
      // Specific mode starts blank for the user's description; auto re-fills
      // the default motion prompt.
      setMotion(m === "specific" ? "" : DEFAULT_MOTION);
    }
  };

  const copyMotion = () => {
    navigator.clipboard?.writeText(motion);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const generate = async () => {
    const version = (clip.videoVersions?.length || 0) + 1;
    const motionPrompt = motion.trim() || DEFAULT_MOTION;

    const result = await gen.run(async (signal) => {
      const { operationName } = await Generate.videoStart(
        {
          version,
          prompt: motionPrompt,
          imageGcsPath: clip.approvedImageGcsPath,
          imageUrl: clip.approvedImageUrl,
          size,
          durationSeconds: FIXED_CLIP_LENGTH,
        },
        signal
      );
      // Poll until the operation completes.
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
  };

  // Testing aid: skip the real video API call (and its credits) and load a
  // bundled placeholder video so the clip can be approved and locked.
  const usePlaceholder = async () => {
    const version = (clip.videoVersions?.length || 0) + 1;
    try {
      const result = await Generate.videoPlaceholder({
        projectId,
        clipId: clip.id,
        version,
      });
      const v = {
        version: result.version,
        url: result.url,
        gcsPath: result.gcsPath,
      };
      await updateClip(clip.id, {
        videoVersions: [...(clip.videoVersions || []), v],
      });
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

      // Style auto-lock: on the first approved clip, extract & lock the style.
      const alreadyApproved = clips.some(
        (c) => c.id !== clip.id && c.status === CLIP_STATUS.APPROVED
      );
      if (!alreadyApproved && !project?.styleLocked) {
        try {
          const { styleData } = await Generate.style({
            promptText: clip.promptText,
            scenario: clip.scenario,
          });
          await patchProject({ styleData, styleLocked: true });
          toast.success("Style locked — future clips will match automatically");
        } catch {
          /* non-fatal */
        }
      }

      // Update project status.
      const approvedCount =
        clips.filter((c) => c.id !== clip.id && c.status === CLIP_STATUS.APPROVED)
          .length + 1;
      const allApproved = approvedCount === clips.length;
      await patchProject({
        status: allApproved ? PROJECT_STATUS.COMPLETE : PROJECT_STATUS.IN_PROGRESS,
      });

      toast.success("Clip approved and locked to the storyboard");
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
        ← Back to image
      </button>

      <h3 className="mb-3 text-base font-semibold text-slate-100">
        Generate Video
      </h3>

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
            <img
              src={clip.approvedImageUrl}
              alt=""
              className="h-full w-full object-cover opacity-60"
            />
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
            loadingLabel="Generating video…"
            onRetry={generate}
            onCancel={gen.cancel}
            onPlaceholder={usePlaceholder}
          />
        </AspectFrame>
      </div>

      {/* version history — clickable video thumbnails */}
      {versions.length > 0 && (
        <div className="mt-3 flex items-center gap-2 overflow-x-auto">
          <span className="text-[10px] uppercase tracking-wide text-slate-500">
            Versions
          </span>
          {versions.map((v) => (
            <button
              key={v.version}
              onClick={() => setCurrent(v)}
              className={`relative h-12 w-16 shrink-0 overflow-hidden rounded-md border-2 transition ${
                current?.version === v.version
                  ? "border-teal-500"
                  : "border-navy-700 opacity-70 hover:opacity-100"
              }`}
              title={`v${v.version}`}
            >
              <video
                src={v.url}
                muted
                preload="metadata"
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-0 right-0 bg-navy-950/80 px-1 text-[9px] text-slate-200">
                v{v.version}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* mode selector */}
      <div className="mt-5 panel p-4">
        <div className="flex gap-2">
          <button
            onClick={() => chooseMode("auto")}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${
              mode === "auto"
                ? "border-teal-500 bg-teal-500/10 text-teal-300"
                : "border-navy-700 text-slate-400 hover:border-navy-600"
            }`}
          >
            Auto Generate
            <span className="mt-0.5 block text-[10px] text-slate-500">
              Subtle automatic motion
            </span>
          </button>
          <button
            onClick={() => chooseMode("specific")}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${
              mode === "specific"
                ? "border-teal-500 bg-teal-500/10 text-teal-300"
                : "border-navy-700 text-slate-400 hover:border-navy-600"
            }`}
          >
            Specific Description
            <span className="mt-0.5 block text-[10px] text-slate-500">
              Describe the action
            </span>
          </button>
        </div>

        {/* Motion prompt box — editable in both modes, with a copy button.
            Auto: pre-filled default motion. Specific: user's free-text action. */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label-base mb-0">
              {mode === "auto"
                ? "Motion Prompt — edit before generating"
                : "Describe the action or motion for this clip"}
            </label>
            <button
              onClick={copyMotion}
              className="text-xs font-medium text-teal-400 hover:text-teal-300"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <textarea
            rows={4}
            className="input-base min-h-[6rem] resize-y"
            placeholder={
              mode === "auto"
                ? "Describe the motion the AI should apply…"
                : "e.g. the agent gestures toward the form while the prospect nods"
            }
            value={motion}
            onChange={(e) => {
              motionEdited.current = true;
              setMotion(e.target.value);
            }}
          />
        </div>
      </div>

      {/* actions */}
      <div className="mt-5 flex flex-wrap gap-2">
        {!current ? (
          <Button
            size="lg"
            onClick={generate}
            loading={gen.isLoading}
            disabled={mode === "specific" && !motion.trim()}
          >
            Generate Video
          </Button>
        ) : (
          <>
            <Button onClick={approve} loading={saving}>
              Approve & Lock Clip
            </Button>
            <Button
              variant="outline-danger"
              onClick={generate}
              loading={gen.isLoading}
            >
              Regenerate Fully
            </Button>
            <Button
              variant="outline-muted"
              onClick={() => chooseMode("specific")}
            >
              Regenerate with Feedback
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
