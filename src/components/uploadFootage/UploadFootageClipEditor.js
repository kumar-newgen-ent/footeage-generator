"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { trackCost } from "@/lib/cost/costEngine";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_DESC = 500;
const POLL_INTERVAL_MS = 5000;
const GEN_TIMEOUT_MS = 300000; // 5 min — Seedance 1.5 Pro 1080p takes 2–4 min

function deduplicateVersionsByUrl(versions) {
  const seen = new Set();
  return (versions || [])
    .filter((v) => {
      if (!v.url || seen.has(v.url)) return false;
      seen.add(v.url);
      return true;
    })
    .map((v, i) => ({ ...v, version: i + 1 }));
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatBytes(n) {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(sec) {
  if (!sec || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Props:
//   onDone          — () => void: back to dashboard
//   onRequestExport — () => void: open export modal
//   editClip        — clip object when editing an existing clip (step 2, pre-filled)
//   duplicateLabel  — string when duplicating (step 1 with scene label pre-filled)
export function UploadFootageClipEditor({
  onDone,
  onRequestExport,
  editClip,
  duplicateLabel,
}) {
  const { projectId, setClips, setActiveClipId } = useProject();
  const toast = useToast();
  const fileInputRef = useRef(null);
  const prevUrlRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const genTimeoutRef = useRef(null);
  const videoRef = useRef(null);
  // Prevents multiple concurrent in-flight poll responses from each processing a completion.
  const pollDoneRef = useRef(false);
  // Signals the videoVersions effect to jump to the newly-added last version.
  const pendingJumpToLastRef = useRef(false);

  // — Step 1 / 2 state (initialized from editClip/duplicateLabel if provided) —
  const [step, setStep] = useState(() => (editClip ? 2 : 1));
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(() => editClip?.sourceImageUrl || null);
  const [imageDims, setImageDims] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [sceneLabel, setSceneLabel] = useState(
    () => editClip?.sceneLabel || duplicateLabel || ""
  );
  const [saving, setSaving] = useState(false);
  const [clipId, setClipId] = useState(() => editClip?.id || null);
  const [mode, setMode] = useState("auto");
  const [userDesc, setUserDesc] = useState("");
  const [buildingPrompt, setBuildingPrompt] = useState(false);
  const [visiblePrompt, setVisiblePrompt] = useState(() => editClip?.visiblePrompt || null);
  const [editedPrompt, setEditedPrompt] = useState(() => editClip?.visiblePrompt || "");
  const [copied, setCopied] = useState(false);

  // — Generation / review state —
  // genPhase: null | "generating" | "review" | "approved"
  // Start in "review" when opening a clip that already has generated videos.
  const [genPhase, setGenPhase] = useState(() =>
    (editClip?.videoVersions?.length ?? 0) > 0 ? "review" : null
  );
  const [taskId, setTaskId] = useState(null);
  const [genTimedOut, setGenTimedOut] = useState(false);
  const [videoVersions, setVideoVersions] = useState(
    () => deduplicateVersionsByUrl(editClip?.videoVersions)
  );
  const [activeVersionIdx, setActiveVersionIdx] = useState(
    () => Math.max(0, deduplicateVersionsByUrl(editClip?.videoVersions).length - 1)
  );

  // — Video player state —
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoLooping, setVideoLooping] = useState(true);

  // — Regenerate with feedback —
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [regenerating, setRegenerating] = useState(false);

  // — Generation failure —
  const [genError, setGenError] = useState(null);

  // Derived — must be before effects so it can be used as a dep.
  const activeVideoUrl = videoVersions[activeVersionIdx]?.url || null;

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPolling();
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Reload the video element whenever the active URL changes (covers: new version added,
  // user navigating with arrows, first version arriving). This replaces the old
  // [activeVersionIdx] dep which failed to fire when the index stayed at 0.
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      setVideoPlaying(false);
      setVideoProgress(0);
    }
  }, [activeVideoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a new version is appended, jump activeVersionIdx to the last entry.
  // We can't call setActiveVersionIdx inside the setVideoVersions updater (side-effect
  // in a pure function), so we use a ref flag and this effect instead.
  useEffect(() => {
    if (pendingJumpToLastRef.current && videoVersions.length > 0) {
      pendingJumpToLastRef.current = false;
      setActiveVersionIdx(videoVersions.length - 1);
    }
  }, [videoVersions]);

  // ─── Polling helpers ────────────────────────────────────────────────────────

  function stopPolling() {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    if (genTimeoutRef.current) clearTimeout(genTimeoutRef.current);
    pollIntervalRef.current = null;
    genTimeoutRef.current = null;
  }

  function startPolling(tid) {
    stopPolling();
    pollDoneRef.current = false; // reset for this generation attempt
    pollIntervalRef.current = setInterval(async () => {
      // If another in-flight response already handled completion, discard this one.
      if (pollDoneRef.current) return;
      try {
        const res = await fetch("/api/generate/upload-footage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "poll_video", projectId, clipId, taskId: tid }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) throw new Error(json.error || "Generation failed — please try again");
        if (json.data.done) {
          // Claim the completion. Any concurrent response that arrives after this
          // point will hit the guard above and return without doing anything.
          if (pollDoneRef.current) return;
          pollDoneRef.current = true;
          stopPolling();
          const { videoUrl, updatedClip } = json.data;
          pendingJumpToLastRef.current = true;
          setVideoVersions((prev) => {
            if (prev.some((v) => v.url === videoUrl)) return prev;
            return [...prev, { version: prev.length + 1, url: videoUrl }];
          });
          if (updatedClip) {
            setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
          }
          setGenPhase("review");
        }
      } catch (err) {
        if (pollDoneRef.current) return;
        stopPolling();
        setGenError(err.message || "Something went wrong. Please try again.");
        setGenPhase("failed");
      }
    }, POLL_INTERVAL_MS);

    genTimeoutRef.current = setTimeout(() => setGenTimedOut(true), GEN_TIMEOUT_MS);
  }

  // ─── Step 1 handlers ────────────────────────────────────────────────────────

  function pick(selectedFile) {
    setValidationError(null);
    if (!ALLOWED_TYPES.includes(selectedFile.type)) {
      setValidationError("Please upload a JPG, PNG, or WEBP image");
      return;
    }
    if (selectedFile.size > MAX_BYTES) {
      setValidationError("File too large. Maximum size is 10 MB");
      return;
    }
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    const url = URL.createObjectURL(selectedFile);
    prevUrlRef.current = url;
    setFile(selectedFile);
    setPreviewUrl(url);
    setImageDims(null);
    const img = new Image();
    img.onload = () => setImageDims({ width: img.naturalWidth, height: img.naturalHeight });
    img.src = url;
  }

  async function handleUseImage() {
    if (!file) return;
    setSaving(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          projectId,
          imageBase64: base64,
          mimeType: file.type,
          sceneLabel: sceneLabel.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to save image");
      const clip = json.data.clip;
      setClips((prev) => [...prev, clip].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
      setActiveClipId(clip.id);
      setClipId(clip.id);
      setStep(2);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  // ─── Step 2 handlers ────────────────────────────────────────────────────────

  async function handleBuildPrompt() {
    setBuildingPrompt(true);
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          projectId,
          clipId,
          mode,
          userDescription: userDesc.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to build prompt");
      trackCost({ kind: "llm", label: "motion prompt (vision)" });
      const { visiblePrompt: vp, updatedClip } = json.data;
      setVisiblePrompt(vp);
      setEditedPrompt(vp);
      if (updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBuildingPrompt(false);
    }
  }

  function handleCopyPrompt() {
    navigator.clipboard?.writeText(editedPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // ─── Generation handlers ─────────────────────────────────────────────────────

  async function handleGenerateFootage() {
    if (!editedPrompt.trim()) return;
    setGenPhase("generating");
    setGenTimedOut(false);
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_video",
          projectId,
          clipId,
          visiblePrompt: editedPrompt.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to start generation");
      trackCost({ kind: "video", provider: "evolink", durationSeconds: 8, label: "video (seedance)" });
      const { taskId: tid } = json.data;
      setTaskId(tid);
      startPolling(tid);
    } catch (err) {
      stopPolling();
      setGenError(err.message || "Something went wrong. Please try again.");
      setGenPhase("failed");
    }
  }

  function handleRetryGeneration() {
    setGenError(null);
    handleGenerateFootage();
  }

  function handleCancelGeneration() {
    stopPolling();
    setGenPhase(null);
    setTaskId(null);
    setGenTimedOut(false);
  }

  function handleKeepWaiting() {
    setGenTimedOut(false);
    clearTimeout(genTimeoutRef.current);
    genTimeoutRef.current = setTimeout(() => setGenTimedOut(true), GEN_TIMEOUT_MS);
  }

  async function handleUsePlaceholder() {
    stopPolling();
    setGenTimedOut(false);
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "placeholder_video", projectId, clipId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load placeholder");
      trackCost({ kind: "video", provider: "evolink", durationSeconds: 8, label: "video (placeholder)", placeholder: true });
      const { videoUrl, updatedClip } = json.data;
      pendingJumpToLastRef.current = true;
      setVideoVersions((prev) => {
        if (prev.some((v) => v.url === videoUrl)) return prev;
        return [...prev, { version: prev.length + 1, url: videoUrl, placeholder: true }];
      });
      if (updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
      }
      setGenPhase("review");
    } catch (err) {
      toast.error(err.message);
      setGenPhase("review");
    }
  }

  // ─── Review handlers ─────────────────────────────────────────────────────────

  async function handleApproveClip() {
    const activeVideo = videoVersions[activeVersionIdx];
    if (!activeVideo) return;
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_clip",
          projectId,
          clipId,
          videoUrl: activeVideo.url,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to approve clip");
      if (json.data.updatedClip) {
        setClips((prev) =>
          prev.map((c) => (c.id === json.data.updatedClip.id ? json.data.updatedClip : c))
        );
      }
      setGenPhase("approved");
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleRegenerate(withFeedback = false) {
    setRegenerating(true);
    setFeedbackOpen(false);
    setGenPhase("generating");
    setGenTimedOut(false);
    try {
      // Rebuild prompt with regenerate flag / feedback
      const buildRes = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          projectId,
          clipId,
          mode,
          userDescription: userDesc.trim(),
          regenerating: true,
          previousFeedback: withFeedback ? feedback.trim() : "",
        }),
      });
      const buildJson = await buildRes.json();
      if (!buildRes.ok || !buildJson.ok) throw new Error(buildJson.error || "Failed to rebuild prompt");
      trackCost({ kind: "llm", label: "motion prompt (vision)" });
      const newPrompt = buildJson.data.visiblePrompt;
      setVisiblePrompt(newPrompt);
      setEditedPrompt(newPrompt);

      // Start new generation
      const genRes = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_video",
          projectId,
          clipId,
          visiblePrompt: newPrompt,
        }),
      });
      const genJson = await genRes.json();
      if (!genRes.ok || !genJson.ok) throw new Error(genJson.error || "Failed to start regeneration");
      trackCost({ kind: "video", provider: "evolink", durationSeconds: 8, label: "video (seedance)" });
      const { taskId: tid } = genJson.data;
      setTaskId(tid);
      startPolling(tid);
    } catch (err) {
      stopPolling();
      setGenPhase("review");
      toast.error(err.message);
    } finally {
      setRegenerating(false);
      if (withFeedback) setFeedback("");
    }
  }

  function handleAddAnother() {
    // Reset all state for a fresh editor
    stopPolling();
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    prevUrlRef.current = null;
    setStep(1);
    setFile(null);
    setPreviewUrl(null);
    setImageDims(null);
    setValidationError(null);
    setSceneLabel("");
    setClipId(null);
    setMode("auto");
    setUserDesc("");
    setVisiblePrompt(null);
    setEditedPrompt("");
    setGenPhase(null);
    setTaskId(null);
    setGenTimedOut(false);
    setVideoVersions([]);
    setActiveVersionIdx(0);
    setFeedbackOpen(false);
    setFeedback("");
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (genPhase === "approved") {
    return (
      <ApprovedScreen
        sceneLabel={sceneLabel}
        onEdit={() => { setGenPhase(null); setStep(1); }}
        onNextClip={handleAddAnother}
      />
    );
  }

  if (genPhase === "generating") {
    return (
      <GeneratingScreen
        timedOut={genTimedOut}
        onCancel={handleCancelGeneration}
        onKeepWaiting={handleKeepWaiting}
        onUsePlaceholder={handleUsePlaceholder}
      />
    );
  }

  if (genPhase === "failed") {
    return (
      <GenerationFailedScreen
        error={genError}
        onRetry={handleRetryGeneration}
        onUsePlaceholder={() => { setGenError(null); handleUsePlaceholder(); }}
        onCancel={() => { setGenPhase(null); setGenError(null); }}
      />
    );
  }

  if (genPhase === "review") {
    return (
      <ReviewScreen
        previewUrl={previewUrl}
        videoUrl={activeVideoUrl}
        videoRef={videoRef}
        videoPlaying={videoPlaying}
        setVideoPlaying={setVideoPlaying}
        videoProgress={videoProgress}
        setVideoProgress={setVideoProgress}
        videoDuration={videoDuration}
        setVideoDuration={setVideoDuration}
        videoLooping={videoLooping}
        setVideoLooping={setVideoLooping}
        videoVersions={videoVersions}
        activeVersionIdx={activeVersionIdx}
        setActiveVersionIdx={setActiveVersionIdx}
        feedbackOpen={feedbackOpen}
        setFeedbackOpen={setFeedbackOpen}
        feedback={feedback}
        setFeedback={setFeedback}
        regenerating={regenerating}
        onApprove={handleApproveClip}
        onRegenerate={() => handleRegenerate(false)}
        onRegenerateWithFeedback={() => handleRegenerate(true)}
        onCancel={() => setGenPhase(null)}
      />
    );
  }

  // Normal step 1 / 2 flow
  return (
    <div className="flex min-h-0 flex-col overflow-y-auto border-r border-navy-800">
      <StepBar step={step} onBack={onDone} />
      {step === 1 ? (
        <Step1
          file={file}
          previewUrl={previewUrl}
          imageDims={imageDims}
          validationError={validationError}
          isDragOver={isDragOver}
          setIsDragOver={setIsDragOver}
          sceneLabel={sceneLabel}
          setSceneLabel={setSceneLabel}
          saving={saving}
          fileInputRef={fileInputRef}
          onPick={pick}
          onUseImage={handleUseImage}
        />
      ) : (
        <Step2
          previewUrl={previewUrl}
          mode={mode}
          setMode={(m) => { setMode(m); setVisiblePrompt(null); setEditedPrompt(""); }}
          userDesc={userDesc}
          setUserDesc={setUserDesc}
          buildingPrompt={buildingPrompt}
          visiblePrompt={visiblePrompt}
          editedPrompt={editedPrompt}
          setEditedPrompt={setEditedPrompt}
          copied={copied}
          onBuildPrompt={handleBuildPrompt}
          onCopyPrompt={handleCopyPrompt}
          onChangeImage={() => { setStep(1); setVisiblePrompt(null); setEditedPrompt(""); }}
          onRebuild={() => { setVisiblePrompt(null); setEditedPrompt(""); }}
          onGenerate={handleGenerateFootage}
        />
      )}
    </div>
  );
}

// ─── Step indicator bar ──────────────────────────────────────────────────────

function StepBar({ step, onBack }) {
  return (
    <div className="flex shrink-0 items-center gap-0 border-b border-navy-800 bg-navy-900/40 px-6 py-3">
      <StepPill active={step === 1} done={step === 2} num="1" label={step === 1 ? "Step 1 of 2 — Upload Image" : "Upload Image"} />
      <div className="mx-3 h-px w-8 bg-navy-700" />
      <StepPill active={step === 2} done={false} num="2" label={step === 2 ? "Step 2 of 2 — Motion Instructions" : "Motion Instructions"} />
      <div className="ml-auto">
        <button onClick={onBack} className="rounded-lg px-3 py-1.5 text-xs text-slate-500 transition hover:bg-navy-800 hover:text-slate-300">
          ← Back to dashboard
        </button>
      </div>
    </div>
  );
}

function StepPill({ active, done, num, label }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${active ? "bg-teal-500 text-navy-950" : done ? "bg-teal-900 text-teal-400" : "bg-navy-700 text-slate-500"}`}>
        {done ? "✓" : num}
      </span>
      <span className={`text-xs font-medium ${active ? "text-slate-200" : "text-slate-600"}`}>{label}</span>
    </div>
  );
}

// ─── Step 1 ──────────────────────────────────────────────────────────────────

function Step1({ file, previewUrl, imageDims, validationError, isDragOver, setIsDragOver, sceneLabel, setSceneLabel, saving, fileInputRef, onPick, onUseImage }) {
  function handleDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) onPick(dropped);
  }

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-lg">
        <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />

        {!file ? (
          <div role="button" tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-8 py-16 text-center transition ${isDragOver ? "border-teal-400 bg-teal-500/5" : "border-teal-500/30 bg-navy-900/30 hover:border-teal-500/60 hover:bg-navy-900/60"}`}>
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-400">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">Drag and drop your image here</p>
              <p className="mt-1 text-xs text-slate-500">or click to browse — JPG, PNG, WEBP up to 10 MB</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="w-full overflow-hidden rounded-xl border border-navy-700 bg-navy-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Preview" className="max-h-64 w-full object-contain" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-slate-200">{file.name}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {imageDims ? `${imageDims.width} × ${imageDims.height}px · ` : ""}{formatBytes(file.size)}
              </p>
            </div>
            <Button onClick={onUseImage} disabled={saving} loading={saving}>
              {saving ? "Saving…" : "Use This Image"}
            </Button>
            <button onClick={() => fileInputRef.current?.click()} className="text-xs text-slate-500 transition hover:text-teal-300">
              Upload Different Image
            </button>
          </div>
        )}

        {validationError && <p className="mt-3 text-center text-xs text-rose-400">{validationError}</p>}

        <div className="mt-6">
          <label className="label-base">Scene Label (optional)</label>
          <input className="input-base" placeholder="e.g. Scene 1 — Introduction"
            value={sceneLabel} onChange={(e) => setSceneLabel(e.target.value)} />
          <p className="mt-1 text-[11px] text-slate-600">Used to name the file in your export</p>
        </div>
      </div>
    </div>
  );
}

// ─── Step 2 ──────────────────────────────────────────────────────────────────

function Step2({ previewUrl, mode, setMode, userDesc, setUserDesc, buildingPrompt, visiblePrompt, editedPrompt, setEditedPrompt, copied, onBuildPrompt, onCopyPrompt, onChangeImage, onRebuild, onGenerate }) {
  const descDisabled = mode === "describe" && !userDesc.trim();

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-lg space-y-6">
        {/* Source thumbnail */}
        <div className="flex items-center gap-3">
          {previewUrl && (
            <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-navy-700 bg-navy-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="" className="h-full w-full object-cover" />
            </div>
          )}
          <div>
            <p className="text-xs text-slate-400">Source image uploaded</p>
            <button onClick={onChangeImage} className="text-xs text-teal-400 transition hover:text-teal-300">Change Image</button>
          </div>
        </div>

        {/* Mode toggle */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Motion Mode</p>
          <div className="flex rounded-lg border border-navy-700 bg-navy-850 p-0.5">
            {[{ id: "auto", label: "Auto Animate" }, { id: "describe", label: "Describe Motion" }].map((m) => (
              <button key={m.id} onClick={() => setMode(m.id)}
                className={`flex-1 rounded-md px-4 py-2 text-xs font-medium transition ${mode === m.id ? "bg-teal-500 text-navy-950" : "text-slate-400 hover:text-slate-200"}`}>
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {mode === "auto" ? (
          <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4">
            <p className="text-sm leading-relaxed text-slate-300">
              The AI will analyse your image and apply gentle natural motion — subtle movements, natural breathing, slight camera movement — while keeping all visual elements exactly as they appear in your image. No changes will be made to people, clothing, location, or background.
            </p>
          </div>
        ) : (
          <div>
            <label className="label-base">Describe the motion</label>
            <textarea className="input-base min-h-[160px] resize-none"
              placeholder={"Describe the motion you want...\n\nGood examples:\n• The agent nods and leans slightly forward\n• The manager gestures toward the document on the table\n• Both people smile and maintain eye contact\n\nAvoid: moving between locations, changing clothing, adding new people"}
              value={userDesc} onChange={(e) => setUserDesc(e.target.value.slice(0, MAX_DESC))} />
            <div className="mt-1 flex items-start justify-between gap-2">
              <p className="text-[11px] text-slate-600">Be specific about what you want to happen.</p>
              <span className="shrink-0 text-[11px] text-slate-600">{userDesc.length}/{MAX_DESC}</span>
            </div>
          </div>
        )}

        {!visiblePrompt && (
          <Button className="w-full" disabled={buildingPrompt || descDisabled} loading={buildingPrompt} onClick={onBuildPrompt}>
            {buildingPrompt ? "Building Prompt…" : "Build Prompt"}
          </Button>
        )}

        {visiblePrompt && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Video Generation Prompt</p>
                <p className="text-[11px] text-slate-500">Review and edit before generating. The AI will strictly follow this prompt.</p>
              </div>
              <button onClick={onCopyPrompt}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-navy-600 hover:text-slate-200">
                {copied ? (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>Copied</>
                ) : (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" stroke="currentColor" strokeWidth="2" /></svg>Copy</>
                )}
              </button>
            </div>
            <textarea className="input-base min-h-[120px] resize-none font-mono text-xs"
              value={editedPrompt} onChange={(e) => setEditedPrompt(e.target.value)} />
            <Button className="w-full" onClick={onGenerate} disabled={!editedPrompt.trim()}>
              Generate Footage
            </Button>
            <div className="text-center">
              <button onClick={onRebuild} className="text-xs text-slate-500 transition hover:text-teal-300">
                Rebuild Prompt
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Generating overlay ───────────────────────────────────────────────────────

function GeneratingScreen({ timedOut, onCancel, onKeepWaiting, onUsePlaceholder }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-navy-800">
        {timedOut ? (
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" className="text-amber-400">
            <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <Spinner size={36} className="text-teal-400" />
        )}
      </div>

      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-slate-100">
          {timedOut ? "This is taking longer than expected" : "Converting your image to footage…"}
        </p>
        <p className="mt-2 text-sm text-slate-400">
          {timedOut
            ? "Kling is still processing. You can keep waiting or use a placeholder to continue."
            : "This usually takes 30–60 seconds"}
        </p>
      </div>

      {timedOut ? (
        <div className="flex flex-col items-center gap-3 w-full max-w-xs">
          <Button className="w-full" onClick={onKeepWaiting}>Keep Waiting</Button>
          <Button variant="outline-muted" className="w-full" onClick={onUsePlaceholder}>Use Placeholder</Button>
          <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">Cancel</button>
        </div>
      ) : (
        <button onClick={onCancel} className="rounded-lg border border-navy-700 px-4 py-2 text-sm text-slate-400 transition hover:bg-navy-800 hover:text-slate-200">
          Cancel
        </button>
      )}
    </div>
  );
}

// ─── Review screen ────────────────────────────────────────────────────────────

function ReviewScreen({
  previewUrl, videoUrl, videoRef,
  videoPlaying, setVideoPlaying,
  videoProgress, setVideoProgress,
  videoDuration, setVideoDuration,
  videoLooping, setVideoLooping,
  videoVersions, activeVersionIdx, setActiveVersionIdx,
  feedbackOpen, setFeedbackOpen, feedback, setFeedback,
  regenerating, onApprove, onRegenerate, onRegenerateWithFeedback, onCancel,
}) {
  function togglePlay() {
    if (!videoRef.current) return;
    if (videoPlaying) {
      videoRef.current.pause();
      setVideoPlaying(false);
    } else {
      videoRef.current.play().catch(() => {});
      setVideoPlaying(true);
    }
  }

  function seekTo(val) {
    const t = parseFloat(val);
    if (videoRef.current) videoRef.current.currentTime = t;
    setVideoProgress(t);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-r border-navy-800">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-navy-800 bg-navy-900/40 px-6 py-3">
        <p className="text-sm font-semibold text-slate-200">Review Generated Footage</p>
        <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">← Back to prompt</button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-2xl space-y-6">
          {/* Side-by-side comparison */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            {/* Source image */}
            <div className="space-y-2">
              <p className="text-center text-xs font-medium uppercase tracking-wide text-slate-500">Source Image</p>
              <div className="overflow-hidden rounded-xl border border-navy-700 bg-navy-900">
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="Source" className="h-44 w-full object-cover" />
                ) : (
                  <div className="flex h-44 items-center justify-center text-slate-600">No image</div>
                )}
              </div>
            </div>

            {/* Version navigation / arrow */}
            <div className="flex flex-col items-center justify-center gap-1">
              {videoVersions.length > 1 ? (
                <>
                  <button
                    onClick={() => { setActiveVersionIdx((i) => Math.max(0, i - 1)); setVideoProgress(0); setVideoPlaying(false); }}
                    disabled={activeVersionIdx === 0}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx === 0 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                    aria-label="Previous version"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                  <span className="text-xs font-semibold tabular-nums text-slate-300">
                    v{activeVersionIdx + 1}
                  </span>
                  <button
                    onClick={() => { setActiveVersionIdx((i) => Math.min(videoVersions.length - 1, i + 1)); setVideoProgress(0); setVideoPlaying(false); }}
                    disabled={activeVersionIdx >= videoVersions.length - 1}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx >= videoVersions.length - 1 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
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

            {/* Video player */}
            <div className="space-y-2">
              <p className="text-center text-xs font-medium uppercase tracking-wide text-slate-500">Generated Footage</p>
              <div className="overflow-hidden rounded-xl border border-navy-700 bg-navy-950">
                {videoUrl ? (
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    preload="auto"
                    loop={videoLooping}
                    className="h-44 w-full object-cover"
                    onTimeUpdate={(e) => setVideoProgress(e.target.currentTime)}
                    onLoadedMetadata={(e) => setVideoDuration(e.target.duration)}
                    onEnded={() => { if (!videoLooping) setVideoPlaying(false); }}
                  />
                ) : (
                  <div className="flex h-44 items-center justify-center text-slate-600 text-sm">No video</div>
                )}
              </div>
            </div>
          </div>

          {/* Video controls */}
          {videoUrl && (
            <div className="space-y-2 rounded-xl border border-navy-700 bg-navy-900/50 p-3">
              <input type="range" min={0} max={videoDuration || 0} step={0.1} value={videoProgress}
                onChange={(e) => seekTo(e.target.value)}
                className="w-full cursor-pointer accent-teal-400" style={{ height: "4px" }} />
              <div className="flex items-center justify-between">
                <button onClick={togglePlay}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-800 text-slate-200 transition hover:bg-navy-700">
                  {videoPlaying ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                  )}
                </button>
                <span className="text-xs tabular-nums text-slate-500">
                  {formatTime(videoProgress)} / {formatTime(videoDuration)}
                </span>
                <button onClick={() => setVideoLooping((l) => !l)}
                  className={`rounded-lg px-2 py-1 text-xs transition ${videoLooping ? "bg-teal-500/20 text-teal-400" : "text-slate-500 hover:text-slate-300"}`}>
                  Loop
                </button>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-3">
            {/* Approve — enhanced primary action */}
            <button
              onClick={onApprove}
              className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 px-6 py-5 text-left shadow-lg shadow-teal-500/25 transition-all hover:from-teal-400 hover:to-emerald-400 hover:shadow-teal-500/40 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-base font-bold text-white">Approve Clip</p>
                  <p className="text-xs text-teal-100/75">Lock this version to your storyboard</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 transition group-hover:bg-white/30">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                    <path d="M20 6L9 17l-5-5" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
            </button>

            {/* Secondary regenerate options */}
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={regenerating}
                onClick={onRegenerate}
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
                <textarea className="input-base min-h-[80px] resize-none"
                  placeholder={"Be specific...\n\nExamples:\n• The person moved unnaturally\n• The background changed slightly\n• The motion was too fast"}
                  value={feedback} onChange={(e) => setFeedback(e.target.value)} />
                <button
                  disabled={!feedback.trim() || regenerating}
                  onClick={onRegenerateWithFeedback}
                  className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {regenerating ? "Regenerating…" : "Submit & Regenerate"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Generation failed screen ────────────────────────────────────────────────

function GenerationFailedScreen({ error, onRetry, onUsePlaceholder, onCancel }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-red-500/10 text-red-400">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-slate-100">Generation failed</p>
        <p className="mt-2 text-sm text-slate-400">
          {error || "Something went wrong. Please try again."}
        </p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button className="w-full" onClick={onRetry}>Retry</Button>
        <Button variant="outline-muted" className="w-full" onClick={onUsePlaceholder}>
          Use Placeholder
        </Button>
        <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── Approved / success screen ────────────────────────────────────────────────

function ApprovedScreen({ sceneLabel, onEdit, onNextClip }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-500/15 text-teal-400">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M22 11.08V12a10 10 0 11-5.93-9.14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 4L12 14.01l-3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      <div className="max-w-sm text-center">
        <p className="text-xl font-semibold text-slate-100">Clip approved!</p>
        {sceneLabel && (
          <p className="mt-2 text-sm text-slate-400">
            <span className="font-medium text-slate-200">{sceneLabel}</span> has been saved to your storyboard.
          </p>
        )}
      </div>

      <div className="flex w-full max-w-xs gap-3">
        <Button variant="secondary" className="flex-1" onClick={onEdit}>Edit clip</Button>
        <Button className="flex-1" onClick={onNextClip}>Next Clip
        </Button>
      </div>
    </div>
  );
}
