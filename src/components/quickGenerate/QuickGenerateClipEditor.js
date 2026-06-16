"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { trackCost } from "@/lib/cost/costEngine";

const MAX_DESC = 500;
const POLL_INTERVAL_MS = 5000;
const GEN_TIMEOUT_MS = 300000; // 5 min
const IMAGE_GEN_TIMEOUT_MS = 30000; // 30s

const DEFAULT_MOOD = "soft diffused neutral lighting, calm professional tones";

function deduplicateByUrl(versions) {
  const seen = new Set();
  return (versions || [])
    .filter((v) => {
      if (!v.url || seen.has(v.url)) return false;
      seen.add(v.url);
      return true;
    })
    .map((v, i) => ({ ...v, version: i + 1 }));
}

function formatTime(sec) {
  if (!sec || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Props:
//   onDone          — () => void
//   onRequestExport — () => void
//   editClip        — clip object when editing an existing clip
//   duplicateLabel  — string when duplicating
export function QuickGenerateClipEditor({ onDone, onRequestExport, editClip, duplicateLabel }) {
  const { projectId, setClips, setActiveClipId } = useProject();
  const toast = useToast();

  const videoRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const genTimeoutRef = useRef(null);
  const pollDoneRef = useRef(false);
  const pendingJumpToLastRef = useRef(false);
  const imageGenTimeoutRef = useRef(null);
  const imageAbortRef = useRef(null);

  // Determine initial step from editClip
  const initStep = () => {
    if (!editClip) return 1;
    if (editClip.sourceImageGcsPath || (editClip.videoVersions || []).length > 0) return 3;
    if ((editClip.imageVersions || []).length > 0) return 2;
    return 1;
  };

  // ─── Step 1 state ──────────────────────────────────────────────────────────
  const [step, setStep] = useState(initStep);
  const [sceneLabel, setSceneLabel] = useState(() => editClip?.sceneLabel || duplicateLabel || "");
  const [description, setDescription] = useState("");
  const [style, setStyle] = useState({ aspectRatio: "16:9", setting: "", mood: DEFAULT_MOOD });
  const provider = "gemini";
  const [imagePrompt, setImagePrompt] = useState("");
  const [editedImagePrompt, setEditedImagePrompt] = useState("");
  const [buildingPrompt, setBuildingPrompt] = useState(false);
  const [descError, setDescError] = useState(null);
  const [buildPromptError, setBuildPromptError] = useState(null);
  const [copiedImagePrompt, setCopiedImagePrompt] = useState(false);

  // ─── Step 2 state ──────────────────────────────────────────────────────────
  const [clipId, setClipId] = useState(() => editClip?.id || null);
  const [imageVersions, setImageVersions] = useState(() => deduplicateByUrl(editClip?.imageVersions));
  const [activeImageIdx, setActiveImageIdx] = useState(
    () => Math.max(0, deduplicateByUrl(editClip?.imageVersions).length - 1)
  );
  const [approvingImage, setApprovingImage] = useState(false);
  const [imageGenPhase, setImageGenPhase] = useState(null); // null|"generating"|"failed"
  const [imageGenTimedOut, setImageGenTimedOut] = useState(false);
  const [imageGenError, setImageGenError] = useState(null);
  const [isImageRegen, setIsImageRegen] = useState(false);
  const [imageFeedbackOpen, setImageFeedbackOpen] = useState(false);
  const [imageFeedback, setImageFeedback] = useState("");

  // ─── Step 3 / video state ──────────────────────────────────────────────────
  const [motionMode, setMotionMode] = useState("auto");
  const [motionDesc, setMotionDesc] = useState("");
  const [buildingMotionPrompt, setBuildingMotionPrompt] = useState(false);
  const [buildMotionError, setBuildMotionError] = useState(null);
  const [visiblePrompt, setVisiblePrompt] = useState(() => editClip?.visiblePrompt || null);
  const [editedPrompt, setEditedPrompt] = useState(() => editClip?.visiblePrompt || "");
  const [copied, setCopied] = useState(false);
  const [genPhase, setGenPhase] = useState(null); // null|"generating"|"review"|"approved"|"failed"
  const [taskId, setTaskId] = useState(null);
  const [genTimedOut, setGenTimedOut] = useState(false);
  const [videoVersions, setVideoVersions] = useState(() => deduplicateByUrl(editClip?.videoVersions));
  const [activeVersionIdx, setActiveVersionIdx] = useState(
    () => Math.max(0, deduplicateByUrl(editClip?.videoVersions).length - 1)
  );
  const [genError, setGenError] = useState(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [regenerating, setRegenerating] = useState(false);

  // Edit warning: shown when opening an already-approved clip
  const [approvedWarningDismissed, setApprovedWarningDismissed] = useState(false);

  // ─── Video player state ────────────────────────────────────────────────────
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoLooping, setVideoLooping] = useState(true);

  const activeImageUrl =
    imageVersions[activeImageIdx]?.url ||
    editClip?.approvedImageUrl ||
    editClip?.sourceImageUrl ||
    null;
  const activeVideoUrl = videoVersions[activeVersionIdx]?.url || null;

  useEffect(() => {
    return () => { stopPolling(); clearImageGen(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      setVideoPlaying(false);
      setVideoProgress(0);
    }
  }, [activeVideoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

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

  function clearImageGen() {
    clearTimeout(imageGenTimeoutRef.current);
    imageAbortRef.current?.abort();
    imageGenTimeoutRef.current = null;
  }

  function startPolling(tid) {
    stopPolling();
    pollDoneRef.current = false;
    pollIntervalRef.current = setInterval(async () => {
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

  async function handleBuildImagePrompt() {
    const trimmed = description.trim();
    if (!trimmed) {
      setDescError("Please describe the scene you want to generate");
      return;
    }
    if (trimmed.length < 10) {
      setDescError("Please provide more detail about your scene");
      return;
    }
    setDescError(null);
    setBuildPromptError(null);
    setBuildingPrompt(true);
    try {
      const res = await fetch("/api/generate/quick-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          description: trimmed,
          style,
          projectId,
          clipId: clipId || undefined,
          sceneLabel: sceneLabel.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to build prompt");
      trackCost({ kind: "llm", label: "image prompt" });
      const { imagePrompt: ip, clipId: newClipId, updatedClip } = json.data;
      setImagePrompt(ip);
      setEditedImagePrompt(ip);
      if (newClipId && !clipId) {
        setClipId(newClipId);
        if (updatedClip) {
          setClips((prev) =>
            [...prev.filter((c) => c.id !== updatedClip.id), updatedClip].sort(
              (a, b) => (a.order ?? 0) - (b.order ?? 0)
            )
          );
          setActiveClipId(updatedClip.id);
        }
      } else if (updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
      }
    } catch (err) {
      setBuildPromptError(err.message || "Failed to build prompt. Please try again.");
    } finally {
      setBuildingPrompt(false);
    }
  }

  function handleCopyImagePrompt() {
    navigator.clipboard?.writeText(editedImagePrompt);
    setCopiedImagePrompt(true);
    setTimeout(() => setCopiedImagePrompt(false), 1500);
  }

  async function handleGenerateImage() {
    if (!editedImagePrompt.trim()) return;
    clearImageGen();
    const controller = new AbortController();
    imageAbortRef.current = controller;

    setImageGenPhase("generating");
    setImageGenTimedOut(false);
    setImageGenError(null);
    setIsImageRegen(false);
    imageGenTimeoutRef.current = setTimeout(() => setImageGenTimedOut(true), IMAGE_GEN_TIMEOUT_MS);

    try {
      const res = await fetch("/api/generate/quick-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_image",
          projectId,
          clipId: clipId || undefined,
          prompt: editedImagePrompt.trim(),
          size: style.aspectRatio || "16:9",
          provider,
          sceneLabel: sceneLabel.trim() || undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(imageGenTimeoutRef.current);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to generate image");
      trackCost({ kind: "image", provider, size: style.aspectRatio || "16:9", label: "quick image" });
      const { clip } = json.data;
      if (!clipId) {
        setClipId(clip.id);
        setClips((prev) => [...prev, clip].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
        setActiveClipId(clip.id);
      } else {
        setClips((prev) => prev.map((c) => (c.id === clip.id ? clip : c)));
      }
      const deduped = deduplicateByUrl(clip.imageVersions);
      setImageVersions(deduped);
      setActiveImageIdx(deduped.length - 1);
      setImageGenPhase(null);
      setStep(2);
    } catch (err) {
      clearTimeout(imageGenTimeoutRef.current);
      if (err.name === "AbortError") return;
      setImageGenError(err.message || "Image generation failed. Please try again.");
      setImageGenPhase("failed");
    }
  }

  // ─── Step 2 handlers ────────────────────────────────────────────────────────

  function handleImageCancelGeneration() {
    clearImageGen();
    setImageGenPhase(null);
    setImageGenTimedOut(false);
    if (!isImageRegen) setStep(1);
  }

  function handleImageKeepWaiting() {
    setImageGenTimedOut(false);
    clearTimeout(imageGenTimeoutRef.current);
    imageGenTimeoutRef.current = setTimeout(() => setImageGenTimedOut(true), IMAGE_GEN_TIMEOUT_MS);
  }

  async function handleImageUsePlaceholder() {
    clearImageGen();
    setImageGenTimedOut(false);
    setImageGenPhase(null);
    try {
      const res = await fetch("/api/generate/quick-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "placeholder_image", projectId, clipId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load placeholder");
      trackCost({ kind: "image", provider, size: style.aspectRatio || "16:9", label: "quick image (placeholder)", placeholder: true });
      const { updatedClip } = json.data;
      if (updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
        const deduped = deduplicateByUrl(updatedClip.imageVersions);
        setImageVersions(deduped);
        setActiveImageIdx(deduped.length - 1);
      }
      setStep(2);
    } catch (err) {
      toast.error(err.message);
      setStep(2);
    }
  }

  async function doRegenerateImage(regenPrompt) {
    clearImageGen();
    const controller = new AbortController();
    imageAbortRef.current = controller;

    setImageGenPhase("generating");
    setImageGenTimedOut(false);
    setImageGenError(null);
    setIsImageRegen(true);
    setImageFeedbackOpen(false);
    imageGenTimeoutRef.current = setTimeout(() => setImageGenTimedOut(true), IMAGE_GEN_TIMEOUT_MS);

    try {
      const res = await fetch("/api/generate/quick-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_image",
          projectId,
          clipId,
          prompt: regenPrompt,
          size: style.aspectRatio || "16:9",
          provider,
        }),
        signal: controller.signal,
      });
      clearTimeout(imageGenTimeoutRef.current);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to regenerate");
      trackCost({ kind: "image", provider, size: style.aspectRatio || "16:9", label: "quick image (regen)" });
      const { clip } = json.data;
      setClips((prev) => prev.map((c) => (c.id === clip.id ? clip : c)));
      const deduped = deduplicateByUrl(clip.imageVersions);
      setImageVersions(deduped);
      setActiveImageIdx(deduped.length - 1);
      setImageGenPhase(null);
    } catch (err) {
      clearTimeout(imageGenTimeoutRef.current);
      if (err.name === "AbortError") return;
      setImageGenError(err.message || "Regeneration failed. Please try again.");
      setImageGenPhase("failed");
    }
  }

  function handleRegenerateImageFully() {
    const regenPrompt =
      editedImagePrompt.trim() +
      " Previous generation was unsatisfactory. Generate a more visually compelling, professionally lit, and better composed scene. Change the composition significantly from the previous attempt.";
    doRegenerateImage(regenPrompt);
  }

  function handleRegenerateImageWithFeedback() {
    const feedbackText = imageFeedback.trim();
    const regenPrompt =
      editedImagePrompt.trim() + (feedbackText ? ` User feedback: ${feedbackText}.` : "");
    setImageFeedback("");
    doRegenerateImage(regenPrompt);
  }

  async function handleApproveImage() {
    if (!activeImageUrl) return;
    setApprovingImage(true);
    try {
      const res = await fetch("/api/generate/quick-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_image", projectId, clipId, imageUrl: activeImageUrl }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to approve image");
      if (json.data.updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === json.data.updatedClip.id ? json.data.updatedClip : c)));
      }
      setStep(3);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setApprovingImage(false);
    }
  }

  // ─── Step 3 handlers ────────────────────────────────────────────────────────

  async function handleBuildMotionPrompt() {
    setBuildMotionError(null);
    setBuildingMotionPrompt(true);
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          projectId,
          clipId,
          mode: motionMode,
          userDescription: motionDesc.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to build motion prompt");
      trackCost({ kind: "llm", label: "motion prompt (vision)" });
      const { visiblePrompt: vp, updatedClip } = json.data;
      setVisiblePrompt(vp);
      setEditedPrompt(vp);
      if (updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
      }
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

  async function handleGenerateFootage() {
    if (!editedPrompt.trim()) return;
    setGenPhase("generating");
    setGenTimedOut(false);
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_video", projectId, clipId, visiblePrompt: editedPrompt.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to start generation");
      trackCost({ kind: "video", provider: "evolink", durationSeconds: 8, label: "video (seedance)" });
      setTaskId(json.data.taskId);
      startPolling(json.data.taskId);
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

  async function handleApproveClip() {
    const activeVideo = videoVersions[activeVersionIdx];
    if (!activeVideo) return;
    try {
      const res = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_clip", projectId, clipId, videoUrl: activeVideo.url }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to approve clip");
      if (json.data.updatedClip) {
        setClips((prev) => prev.map((c) => (c.id === json.data.updatedClip.id ? json.data.updatedClip : c)));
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
      const buildRes = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_prompt",
          projectId,
          clipId,
          mode: motionMode,
          userDescription: motionDesc.trim(),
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

      const genRes = await fetch("/api/generate/upload-footage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_video", projectId, clipId, visiblePrompt: newPrompt }),
      });
      const genJson = await genRes.json();
      if (!genRes.ok || !genJson.ok) throw new Error(genJson.error || "Failed to start regeneration");
      trackCost({ kind: "video", provider: "evolink", durationSeconds: 8, label: "video (seedance)" });
      setTaskId(genJson.data.taskId);
      startPolling(genJson.data.taskId);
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
    stopPolling();
    clearImageGen();
    setStep(1);
    setSceneLabel("");
    setDescription("");
    setStyle({ aspectRatio: "16:9", setting: "", mood: DEFAULT_MOOD });
    setImagePrompt("");
    setEditedImagePrompt("");
    setBuildingPrompt(false);
    setDescError(null);
    setBuildPromptError(null);
    setClipId(null);
    setImageVersions([]);
    setActiveImageIdx(0);
    setApprovingImage(false);
    setImageGenPhase(null);
    setImageGenTimedOut(false);
    setImageGenError(null);
    setIsImageRegen(false);
    setImageFeedbackOpen(false);
    setImageFeedback("");
    setMotionMode("auto");
    setMotionDesc("");
    setVisiblePrompt(null);
    setEditedPrompt("");
    setGenPhase(null);
    setTaskId(null);
    setGenTimedOut(false);
    setVideoVersions([]);
    setActiveVersionIdx(0);
    setFeedbackOpen(false);
    setFeedback("");
    setGenError(null);
    setBuildMotionError(null);
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (editClip?.approvedVideoUrl && !approvedWarningDismissed) {
    return (
      <EditApprovedWarning
        sceneLabel={editClip.sceneLabel}
        onConfirm={() => { setApprovedWarningDismissed(true); setStep(1); setVisiblePrompt(null); setEditedPrompt(""); }}
        onCancel={onDone}
      />
    );
  }

  if (imageGenPhase === "generating") {
    return (
      <ImageGeneratingScreen
        timedOut={imageGenTimedOut}
        isRegen={isImageRegen}
        onCancel={handleImageCancelGeneration}
        onKeepWaiting={handleImageKeepWaiting}
        onUsePlaceholder={handleImageUsePlaceholder}
      />
    );
  }

  if (imageGenPhase === "failed") {
    return (
      <ImageGenerationFailedScreen
        error={imageGenError}
        onRetry={() => { setImageGenPhase(null); setImageGenError(null); isImageRegen ? doRegenerateImage(editedImagePrompt.trim()) : handleGenerateImage(); }}
        onUsePlaceholder={() => { setImageGenError(null); handleImageUsePlaceholder(); }}
        onCancel={() => { setImageGenPhase(null); setImageGenError(null); if (!isImageRegen) setStep(1); }}
      />
    );
  }

  if (genPhase === "approved") {
    return (
      <ApprovedScreen
        sceneLabel={sceneLabel}
        onEdit={() => { setGenPhase(null); setStep(1); setApprovedWarningDismissed(true); }}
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
      <VideoReviewScreen
        previewUrl={activeImageUrl}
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

  return (
    <div className="flex min-h-0 flex-col overflow-y-auto border-r border-navy-800">
      <StepBar step={step} onBack={onDone} onChangeDescription={() => setStep(1)} onChangeImage={() => { setGenPhase(null); setStep(2); }} />
      {step === 1 && (
        <Step1
          sceneLabel={sceneLabel}
          setSceneLabel={setSceneLabel}
          description={description}
          setDescription={(v) => { setDescription(v); if (descError) setDescError(null); if (buildPromptError) setBuildPromptError(null); }}
          style={style}
          setStyle={setStyle}
          imagePrompt={imagePrompt}
          editedImagePrompt={editedImagePrompt}
          setEditedImagePrompt={setEditedImagePrompt}
          buildingPrompt={buildingPrompt}
          descError={descError}
          buildPromptError={buildPromptError}
          copiedImagePrompt={copiedImagePrompt}
          onBuildPrompt={handleBuildImagePrompt}
          onCopyImagePrompt={handleCopyImagePrompt}
          onGenerate={handleGenerateImage}
          onRebuild={() => { setImagePrompt(""); setEditedImagePrompt(""); }}
        />
      )}
      {step === 2 && (
        <Step2
          imageVersions={imageVersions}
          activeImageIdx={activeImageIdx}
          setActiveImageIdx={setActiveImageIdx}
          approvingImage={approvingImage}
          imageFeedbackOpen={imageFeedbackOpen}
          setImageFeedbackOpen={setImageFeedbackOpen}
          imageFeedback={imageFeedback}
          setImageFeedback={setImageFeedback}
          onRegenerateFully={handleRegenerateImageFully}
          onRegenerateWithFeedback={handleRegenerateImageWithFeedback}
          onApprove={handleApproveImage}
          onBackToDescription={() => setStep(1)}
        />
      )}
      {step === 3 && (
        <Step3
          previewUrl={activeImageUrl}
          motionMode={motionMode}
          setMotionMode={(m) => { setMotionMode(m); setVisiblePrompt(null); setEditedPrompt(""); setBuildMotionError(null); }}
          motionDesc={motionDesc}
          setMotionDesc={(v) => { setMotionDesc(v); if (buildMotionError) setBuildMotionError(null); }}
          buildingMotionPrompt={buildingMotionPrompt}
          buildMotionError={buildMotionError}
          visiblePrompt={visiblePrompt}
          editedPrompt={editedPrompt}
          setEditedPrompt={setEditedPrompt}
          copied={copied}
          onBuildMotionPrompt={handleBuildMotionPrompt}
          onCopyPrompt={handleCopyPrompt}
          onRebuild={() => { setVisiblePrompt(null); setEditedPrompt(""); }}
          onGenerate={handleGenerateFootage}
          onBackToImage={() => { setGenPhase(null); setStep(2); }}
        />
      )}
    </div>
  );
}

// ─── Step indicator bar ──────────────────────────────────────────────────────

function StepBar({ step, onBack, onChangeDescription, onChangeImage }) {
  return (
    <div className="flex shrink-0 items-center gap-0 border-b border-navy-800 bg-navy-900/40 px-6 py-3">
      <div className="flex items-center gap-2">
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${step === 1 ? "bg-teal-500 text-navy-950" : step > 1 ? "bg-teal-900 text-teal-400" : "bg-navy-700 text-slate-500"}`}>
          {step > 1 ? "✓" : "1"}
        </span>
        <div className="flex flex-col">
          <span className={`text-xs font-medium ${step === 1 ? "text-slate-200" : "text-slate-600"}`}>
            {step === 1 ? "Step 1 of 3 — Describe Your Scene" : "Describe Your Scene"}
          </span>
          {step > 1 && (
            <button onClick={onChangeDescription} className="text-left text-[10px] text-teal-500 transition hover:text-teal-300">
              Change Description
            </button>
          )}
        </div>
      </div>
      <div className="mx-3 h-px w-6 bg-navy-700" />
      <div className="flex items-center gap-2">
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${step === 2 ? "bg-teal-500 text-navy-950" : step > 2 ? "bg-teal-900 text-teal-400" : "bg-navy-700 text-slate-500"}`}>
          {step > 2 ? "✓" : "2"}
        </span>
        <div className="flex flex-col">
          <span className={`text-xs font-medium ${step === 2 ? "text-slate-200" : "text-slate-600"}`}>
            {step === 2 ? "Step 2 of 3 — Review Generated Image" : "Review Generated Image"}
          </span>
          {step === 3 && (
            <button onClick={onChangeImage} className="text-left text-[10px] text-teal-500 transition hover:text-teal-300">
              Change Image
            </button>
          )}
        </div>
      </div>
      <div className="mx-3 h-px w-6 bg-navy-700" />
      <StepPill active={step === 3} done={false} num="3" label={step === 3 ? "Step 3 of 3 — Generate Footage" : "Generate Footage"} />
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

// ─── Step 1: Scene Description ───────────────────────────────────────────────

function Step1({ sceneLabel, setSceneLabel, description, setDescription, style, setStyle, imagePrompt, editedImagePrompt, setEditedImagePrompt, buildingPrompt, descError, buildPromptError, copiedImagePrompt, onBuildPrompt, onCopyImagePrompt, onGenerate, onRebuild }) {
  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-lg space-y-6">

        {/* Description */}
        <div>
          <label className="label-base">Scene Description</label>
          <textarea
            className={`input-base min-h-[160px] resize-none ${descError ? "border-rose-500/60 focus:border-rose-500" : ""}`}
            placeholder={"Describe the scene you want to generate...\n\nExamples:\n• A confident insurance agent presenting a policy document to a couple at a modern office desk\n• A manager reviewing charts on a laptop while a colleague points at the screen with interest\n• Two professionals shaking hands in a bright corporate lobby after a successful meeting"}
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESC))}
          />
          <div className="mt-1 flex items-start justify-between gap-2">
            {descError ? (
              <p className="text-xs text-rose-400">{descError}</p>
            ) : (
              <span />
            )}
            <span className="shrink-0 text-[11px] text-slate-600">{description.length}/{MAX_DESC}</span>
          </div>
        </div>

        {/* Scene Label */}
        <div>
          <label className="label-base">Scene Label (optional)</label>
          <input className="input-base" placeholder="e.g. Scene 1 — Introduction"
            value={sceneLabel} onChange={(e) => setSceneLabel(e.target.value)} />
          <p className="mt-1 text-[11px] text-slate-600">Used to name the file in your export</p>
        </div>

        {/* Style options */}
        <div className="space-y-4 rounded-xl border border-navy-700 bg-navy-900/30 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Style Options</p>

          {/* Setting */}
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">Setting / Location (optional)</label>
            <input className="input-base text-sm" placeholder="e.g. modern office, outdoor plaza, coffee shop"
              value={style.setting} onChange={(e) => setStyle((s) => ({ ...s, setting: e.target.value }))} />
          </div>

        </div>

        {/* Build Prompt button */}
        {!imagePrompt && (
          <div className="space-y-2">
            <Button className="w-full" disabled={buildingPrompt} loading={buildingPrompt} onClick={onBuildPrompt}>
              {buildingPrompt ? "Building Prompt…" : "Build Image Prompt"}
            </Button>
            {buildPromptError && (
              <p className="text-center text-xs text-rose-400">{buildPromptError}</p>
            )}
          </div>
        )}

        {/* Prompt review + generate */}
        {imagePrompt && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Image Generation Prompt</p>
                <p className="text-[11px] text-slate-500">Review and edit before generating. You can modify this prompt directly.</p>
              </div>
              <button onClick={onCopyImagePrompt}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-navy-600 hover:text-slate-200">
                {copiedImagePrompt ? (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>Copied</>
                ) : (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" stroke="currentColor" strokeWidth="2" /></svg>Copy</>
                )}
              </button>
            </div>
            <textarea className="input-base min-h-[120px] resize-none font-mono text-xs"
              value={editedImagePrompt} onChange={(e) => setEditedImagePrompt(e.target.value)} />
            <Button className="w-full" disabled={!editedImagePrompt.trim()} onClick={onGenerate}>
              Generate Image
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

// ─── Step 2: Image Review ────────────────────────────────────────────────────

function Step2({ imageVersions, activeImageIdx, setActiveImageIdx, approvingImage, imageFeedbackOpen, setImageFeedbackOpen, imageFeedback, setImageFeedback, onRegenerateFully, onRegenerateWithFeedback, onApprove, onBackToDescription }) {
  const activeImage = imageVersions[activeImageIdx];

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-lg space-y-6">
        <div>
          <p className="text-sm font-semibold text-slate-100">Review Generated Image</p>
          <p className="mt-0.5 text-xs text-slate-500">Approve to continue to video generation, or regenerate for a different result.</p>
        </div>

        {/* Image + version arrows */}
        <div className="flex items-center gap-3">
          {/* Vertical prev/next arrows */}
          <div className="flex flex-col items-center justify-center gap-1">
            {imageVersions.length > 1 ? (
              <>
                <button
                  onClick={() => setActiveImageIdx((i) => Math.max(0, i - 1))}
                  disabled={activeImageIdx === 0}
                  className={`flex h-7 w-7 items-center justify-center rounded transition ${activeImageIdx === 0 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                  aria-label="Previous version"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <span className="text-xs font-semibold tabular-nums text-slate-300">v{activeImageIdx + 1}</span>
                <button
                  onClick={() => setActiveImageIdx((i) => Math.min(imageVersions.length - 1, i + 1))}
                  disabled={activeImageIdx >= imageVersions.length - 1}
                  className={`flex h-7 w-7 items-center justify-center rounded transition ${activeImageIdx >= imageVersions.length - 1 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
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
          <div className="flex-1 overflow-hidden rounded-xl border border-navy-700 bg-navy-950">
            {activeImage?.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={activeImage.url} alt="Generated" className="max-h-96 w-full object-contain" />
            ) : (
              <div className="flex h-48 items-center justify-center text-slate-600">No image</div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-3">
          <Button className="w-full" disabled={approvingImage} loading={approvingImage} onClick={onApprove}>
            Approve Image &amp; Continue
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline-danger" disabled={approvingImage} onClick={onRegenerateFully}>
              Regenerate Fully
            </Button>
            <Button variant="outline-muted" disabled={approvingImage} onClick={() => setImageFeedbackOpen((o) => !o)}>
              Regenerate with Feedback
            </Button>
          </div>

          {imageFeedbackOpen && (
            <div className="space-y-2 rounded-xl border border-navy-700 bg-navy-900/50 p-4">
              <label className="label-base">What was wrong with this image?</label>
              <textarea
                className="input-base min-h-[80px] resize-none"
                placeholder={"What was wrong? e.g. Wrong number of people, bad lighting, wrong setting..."}
                value={imageFeedback}
                onChange={(e) => setImageFeedback(e.target.value)}
              />
              <Button
                className="w-full"
                disabled={!imageFeedback.trim()}
                onClick={onRegenerateWithFeedback}
              >
                Submit &amp; Regenerate
              </Button>
            </div>
          )}

          <div className="text-center">
            <button onClick={onBackToDescription} className="text-xs text-slate-500 transition hover:text-teal-300">
              ← Edit description
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Step 3: Motion & Video ──────────────────────────────────────────────────

function Step3({ previewUrl, motionMode, setMotionMode, motionDesc, setMotionDesc, buildingMotionPrompt, buildMotionError, visiblePrompt, editedPrompt, setEditedPrompt, copied, onBuildMotionPrompt, onCopyPrompt, onRebuild, onGenerate, onBackToImage }) {
  const descDisabled = motionMode === "describe" && !motionDesc.trim();

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-lg space-y-6">
        {/* Approved image thumbnail */}
        {previewUrl && (
          <div className="flex items-center gap-3 rounded-xl border border-teal-500/20 bg-navy-900/30 p-3">
            <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-navy-700 bg-navy-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Approved" className="h-full w-full object-cover" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" className="shrink-0 text-teal-400">
                  <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <p className="text-xs font-semibold text-teal-400">Approved Image</p>
              </div>
              <button onClick={onBackToImage} className="mt-0.5 text-[11px] text-slate-500 transition hover:text-teal-300">
                ← Change Image
              </button>
            </div>
          </div>
        )}

        {/* Motion mode toggle */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Motion Mode</p>
          <div className="flex rounded-lg border border-navy-700 bg-navy-850 p-0.5">
            {[{ id: "auto", label: "Auto Animate" }, { id: "describe", label: "Describe Motion" }].map((m) => (
              <button key={m.id} onClick={() => setMotionMode(m.id)}
                className={`flex-1 rounded-md px-4 py-2 text-xs font-medium transition ${motionMode === m.id ? "bg-teal-500 text-navy-950" : "text-slate-400 hover:text-slate-200"}`}>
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
            <textarea className="input-base min-h-[160px] resize-none"
              placeholder={"Describe the motion you want...\n\nGood examples:\n• The agent nods and leans slightly forward\n• The manager gestures toward the document on the table\n• Both people smile and maintain eye contact\n\nAvoid: moving between locations, changing clothing, adding new people"}
              value={motionDesc}
              onChange={(e) => setMotionDesc(e.target.value.slice(0, MAX_DESC))}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600">Be specific about what you want to happen.</p>
              <span className="shrink-0 text-[11px] text-slate-600">{motionDesc.length}/{MAX_DESC}</span>
            </div>
          </div>
        )}

        {!visiblePrompt && (
          <div className="space-y-2">
            <Button className="w-full" disabled={buildingMotionPrompt || descDisabled} loading={buildingMotionPrompt} onClick={onBuildMotionPrompt}>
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

// ─── Image generating overlay ────────────────────────────────────────────────

function ImageGeneratingScreen({ timedOut, isRegen, onCancel, onKeepWaiting, onUsePlaceholder }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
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
          {timedOut ? "Taking longer than expected" : "Generating your image…"}
        </p>
        <p className="mt-2 text-sm text-slate-400">
          {timedOut
            ? "Image generation is still in progress. Keep waiting or use a placeholder to proceed."
            : "This usually takes 10–20 seconds"}
        </p>
      </div>
      {timedOut ? (
        <div className="flex w-full max-w-xs flex-col items-center gap-3">
          <Button className="w-full" onClick={onKeepWaiting}>Keep Waiting</Button>
          <Button variant="outline-muted" className="w-full" onClick={onUsePlaceholder}>Use Placeholder</Button>
          <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">Cancel</button>
        </div>
      ) : (
        <button onClick={onCancel} className="rounded-lg border border-navy-700 px-4 py-2 text-sm text-slate-400 transition hover:bg-navy-800 hover:text-slate-200">
          {isRegen ? "Cancel" : "Cancel"}
        </button>
      )}
    </div>
  );
}

function ImageGenerationFailedScreen({ error, onRetry, onUsePlaceholder, onCancel }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-red-500/10 text-red-400">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-slate-100">Generation failed</p>
        <p className="mt-2 text-sm text-slate-400">{error || "Something went wrong. Please try again."}</p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button variant="outline" className="w-full" onClick={onRetry}>Retry</Button>
        <Button variant="outline-muted" className="w-full" onClick={onUsePlaceholder}>Use Placeholder</Button>
        <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">Cancel</button>
      </div>
    </div>
  );
}

// ─── Generating overlay ───────────────────────────────────────────────────────

function GeneratingScreen({ timedOut, onCancel, onKeepWaiting, onUsePlaceholder }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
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
          {timedOut ? "This is taking longer than expected" : "Generating your footage…"}
        </p>
        <p className="mt-2 text-sm text-slate-400">
          {timedOut
            ? "Video generation is still in progress. Keep waiting or use a placeholder."
            : "This usually takes 30–120 seconds"}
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

// ─── Video review screen ──────────────────────────────────────────────────────

function VideoReviewScreen({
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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-r border-navy-800">
      <div className="flex shrink-0 items-center justify-between border-b border-navy-800 bg-navy-900/40 px-6 py-3">
        <p className="text-sm font-semibold text-slate-200">Review Generated Footage</p>
        <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">← Back to prompt</button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-2xl space-y-6">
          {/* Side-by-side comparison */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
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

            <div className="flex flex-col items-center justify-center gap-1">
              {videoVersions.length > 1 ? (
                <>
                  <button
                    onClick={() => { setActiveVersionIdx((i) => Math.max(0, i - 1)); setVideoProgress(0); setVideoPlaying(false); }}
                    disabled={activeVersionIdx === 0}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx === 0 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                  <span className="text-xs font-semibold tabular-nums text-slate-300">v{activeVersionIdx + 1}</span>
                  <button
                    onClick={() => { setActiveVersionIdx((i) => Math.min(videoVersions.length - 1, i + 1)); setVideoProgress(0); setVideoPlaying(false); }}
                    disabled={activeVersionIdx >= videoVersions.length - 1}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${activeVersionIdx >= videoVersions.length - 1 ? "cursor-not-allowed text-slate-700" : "text-slate-400 hover:bg-navy-700 hover:text-slate-200"}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 19l7-7-7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                </>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-slate-600">
                  <path d="M5 12h14m-7-7l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>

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
                onChange={(e) => {
                  const t = parseFloat(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = t;
                  setVideoProgress(t);
                }}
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
                  placeholder={"Be specific...\n\nExamples:\n• The motion was too fast or unnatural\n• The background changed slightly\n• A person moved in an impossible way"}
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
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-slate-100">Generation failed</p>
        <p className="mt-2 text-sm text-slate-400">{error || "Something went wrong. Please try again."}</p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button className="w-full" onClick={onRetry}>Retry</Button>
        <Button variant="outline-muted" className="w-full" onClick={onUsePlaceholder}>Use Placeholder</Button>
        <button onClick={onCancel} className="text-xs text-slate-500 transition hover:text-slate-300">Cancel</button>
      </div>
    </div>
  );
}

// ─── Edit approved clip warning ──────────────────────────────────────────────

function EditApprovedWarning({ sceneLabel, onConfirm, onCancel }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
          <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-slate-100">This clip is already approved</p>
        {sceneLabel && <p className="mt-1 text-sm text-slate-400">{sceneLabel}</p>}
        <p className="mt-3 text-sm text-slate-400">
          Editing this clip will reset it to Draft. You will need to regenerate the image and footage.
        </p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button className="w-full" onClick={onConfirm}>Confirm Edit</Button>
        <Button variant="outline-muted" className="w-full" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Approved screen ──────────────────────────────────────────────────────────

function ApprovedScreen({ sceneLabel, onEdit, onNextClip }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 border-r border-navy-800 p-8">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-500/15 text-teal-400">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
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
        <Button className="flex-1" onClick={onNextClip}>Next Clip</Button>
      </div>
    </div>
  );
}
