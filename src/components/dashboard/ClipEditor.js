"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { useGeneration } from "@/lib/useGeneration";
import { Generate } from "@/lib/apiClient";
import {
  FIXED_CLIP_SIZE,
  FIXED_CLIP_LENGTH,
  LOCATIONS,
  CLIP_STATUS,
} from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { RoleBadge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { AspectFrame } from "@/components/ui/AspectFrame";
import { GenerationOverlay } from "@/components/ui/GenerationOverlay";
import { ImageReview } from "./ImageReview";
import { VideoGeneration } from "./VideoGeneration";

export function ClipEditor({ onAddCharacter, onBack }) {
  const { clips, activeClipId, setActiveClipId, createClip, project } =
    useProject();
  const toast = useToast();
  const [creating, setCreating] = useState(false);

  const activeClip = clips.find((c) => c.id === activeClipId) || null;

  // Keep an active clip selected when possible.
  useEffect(() => {
    if (!activeClipId && clips.length) setActiveClipId(clips[0].id);
  }, [activeClipId, clips, setActiveClipId]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      await createClip({});
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  // Empty state
  if (!activeClip) {
    return (
      <section className="flex min-h-0 flex-col items-center justify-center bg-navy-950 p-8">
        <div className="flex max-w-sm flex-col items-center text-center">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-navy-850 text-3xl">
            🎬
          </div>
          <h2 className="text-lg font-semibold text-slate-100">
            {clips.length ? "Select a clip" : "No clips yet"}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {clips.length
              ? "Choose a clip from the storyboard, or create a new one."
              : "Create your first clip to start building this training sequence."}
          </p>
          <Button className="mt-6" loading={creating} onClick={handleCreate}>
            + Create New Clip
          </Button>
        </div>
      </section>
    );
  }

  return (
    <ClipWorkspace
      key={activeClip.id}
      clip={activeClip}
      onAddCharacter={onAddCharacter}
      onCreateClip={handleCreate}
      onBack={onBack}
    />
  );
}

/* ------------------------------------------------------------------ */

function ClipWorkspace({ clip, onAddCharacter, onCreateClip, onBack }) {
  const { updateClip } = useProject();

  // Determine the step from clip data, with local override for navigation.
  const derivedStep = clip.approvedVideoUrl
    ? "done"
    : clip.approvedImageUrl
    ? "video"
    : (clip.imageVersions?.length || 0) > 0
    ? "image"
    : "build";
  const [step, setStep] = useState(derivedStep);
  useEffect(() => setStep(derivedStep), [derivedStep, clip.id]);

  // Aspect ratio is fixed for every clip — no selector, no per-clip override.
  const size = FIXED_CLIP_SIZE;

  return (
    <section className="flex min-h-0 flex-col bg-navy-950">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-navy-800 px-5 py-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-navy-800 hover:text-slate-100"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Clips
            </button>
          )}
          <EditableLabel
            value={clip.sceneLabel}
            onChange={(v) => updateClip(clip.id, { sceneLabel: v })}
          />
          <StepIndicator step={step} />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {step === "build" ? (
          <BuildStep
            clip={clip}
            size={size}
            onAddCharacter={onAddCharacter}
            onGenerated={() => setStep("image")}
          />
        ) : step === "image" ? (
          <ImageReview
            clip={clip}
            size={size}
            onBack={() => setStep("build")}
            onApproved={() => setStep("video")}
          />
        ) : step === "video" ? (
          <VideoGeneration
            clip={clip}
            size={size}
            onBack={() => setStep("image")}
            onApproved={() => setStep("done")}
          />
        ) : (
          <DoneStep
            clip={clip}
            size={size}
            onEdit={() => setStep("build")}
            onNewClip={onCreateClip}
          />
        )}
      </div>
    </section>
  );
}

/* ---------------- Build step (Sections A–D) ---------------- */

function BuildStep({ clip, size, onAddCharacter, onGenerated }) {
  const { projectId, characters, updateClip, project } = useProject();
  const toast = useToast();
  const gen = useGeneration();

  const [selected, setSelected] = useState(clip.charactersUsed || []);
  const [scenario, setScenario] = useState(clip.scenario || "");
  const [location, setLocation] = useState(clip.location || null);
  const [customLocation, setCustomLocation] = useState(clip.customLocation || "");
  const [promptText, setPromptText] = useState(clip.promptText || "");
  const [promptLoading, setPromptLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedChars = useMemo(
    () => characters.filter((c) => selected.includes(c.id)),
    [characters, selected]
  );

  // Persist build fields (debounced).
  const persistTimer = useRef(null);
  useEffect(() => {
    clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      updateClip(clip.id, {
        charactersUsed: selected,
        scenario,
        location,
        customLocation,
        clipLength: FIXED_CLIP_LENGTH,
      });
    }, 600);
    return () => clearTimeout(persistTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, scenario, location, customLocation]);

  const buildPrompt = async () => {
    if (!selectedChars.length && !scenario.trim()) {
      return toast.error("Add at least one character or describe the scenario first");
    }
    setPromptLoading(true);
    try {
      const { promptText: pt } = await Generate.prompt({
        characters: selectedChars.map((c) => ({
          name: c.name,
          role: c.role,
          appearanceDescription: c.appearanceDescription,
        })),
        scenario,
        location,
        customLocation,
        clipLength: FIXED_CLIP_LENGTH,
        size,
        styleData: project?.styleLocked ? project?.styleData : null,
        imageStyleLock: project?.imageStyleLock || null,
      });
      setPromptText(pt);
      updateClip(clip.id, { promptText: pt });
    } catch (err) {
      toast.error(`Prompt: ${err.message}`);
    } finally {
      setPromptLoading(false);
    }
  };

  const toggleChar = (id) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const copyPrompt = () => {
    navigator.clipboard?.writeText(promptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const generateImage = async () => {
    if (!promptText.trim()) return toast.error("Build a prompt first");
    // Persist current build state before generating.
    await updateClip(clip.id, {
      charactersUsed: selected,
      scenario,
      location,
      customLocation,
      clipLength: FIXED_CLIP_LENGTH,
      promptText,
      clipSize: size,
      status: CLIP_STATUS.IN_PROGRESS,
    });
    const version = (clip.imageVersions?.length || 0) + 1;
    const result = await gen.run((signal) =>
      Generate.image(
        {
          projectId,
          target: { type: "clip", id: clip.id },
          version,
          prompt: promptText,
          size,
          provider: "evolink",
        },
        signal
      )
    );
    if (result) {
      await updateClip(clip.id, {
        imageVersions: [...(clip.imageVersions || []), result],
      });
      onGenerated();
    }
  };

  // Testing aid: skip the real image API and load a local placeholder so the
  // clip can advance to the image review / video steps.
  const usePlaceholder = async () => {
    const version = (clip.imageVersions?.length || 0) + 1;
    try {
      const result = await Generate.placeholder({
        projectId,
        target: { type: "clip", id: clip.id },
        version,
        size,
      });
      await updateClip(clip.id, {
        imageVersions: [...(clip.imageVersions || []), result],
        status: CLIP_STATUS.IN_PROGRESS,
      });
      gen.reset();
      onGenerated();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Section A — Characters */}
      <Section letter="A" title="Characters in this clip">
        {characters.length === 0 ? (
          <p className="text-sm text-slate-500">
            No cast yet — add a character to include in this scene.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {characters.map((c) => (
              <button
                key={c.id}
                onClick={() => toggleChar(c.id)}
                className={`relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition ${
                  selected.includes(c.id)
                    ? "border-teal-500 bg-teal-500/5"
                    : "border-navy-700 hover:border-navy-600"
                }`}
              >
                {/* Circular face image — grey placeholder when no imageUrl */}
                <Avatar
                  src={c.imageUrl}
                  name={c.name}
                  size={48}
                  fallback="neutral"
                />
                <p className="max-w-full truncate text-xs font-medium text-slate-100">
                  {c.name}
                </p>
                <RoleBadge role={c.role} />
                <span
                  className={`absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                    selected.includes(c.id)
                      ? "border-teal-500 bg-teal-500 text-navy-950"
                      : "border-navy-600"
                  }`}
                >
                  {selected.includes(c.id) ? "✓" : ""}
                </span>
              </button>
            ))}
          </div>
        )}
        <button
          onClick={onAddCharacter}
          className="mt-3 text-xs font-medium text-teal-400 hover:text-teal-300"
        >
          + Add New Character
        </button>
      </Section>

      {/* Section B — Scenario */}
      <Section letter="B" title="Scenario & setting">
        <label className="label-base">Describe the scenario</label>
        <textarea
          className="input-base h-20 resize-none"
          placeholder="Describe what is happening in this scene..."
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
        />

        <label className="label-base mt-4">Location</label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {LOCATIONS.map((loc) => (
            <button
              key={loc.id}
              onClick={() => {
                setLocation(loc.id);
                setCustomLocation("");
              }}
              className={`rounded-xl border px-2.5 py-3 text-center text-xs font-medium transition ${
                location === loc.id
                  ? "border-teal-500 bg-teal-500/5 text-teal-300"
                  : "border-navy-700 text-slate-300 hover:border-navy-600"
              }`}
            >
              {loc.label}
            </button>
          ))}
        </div>
        <input
          className="input-base mt-2"
          placeholder="…or type a custom location"
          value={customLocation}
          onChange={(e) => {
            setCustomLocation(e.target.value);
            if (e.target.value) setLocation(null);
          }}
        />
      </Section>

      {/* Section C — Prompt */}
      <Section letter="C" title="Image prompt">
        <Button
          onClick={buildPrompt}
          loading={promptLoading}
          disabled={promptLoading}
          className="mb-4 w-full"
        >
          {promptText ? "Rebuild Prompt" : "Build Prompt"}
        </Button>
        {promptText ? (
          <>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs text-slate-500">Editable — refine before generating</p>
              <button
                onClick={copyPrompt}
                className="text-xs font-medium text-teal-400 hover:text-teal-300"
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
            <textarea
              rows={6}
              className="input-base min-h-[8rem] resize-y font-mono text-[13px] leading-relaxed"
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
            />
            {project?.styleLocked && project?.styleData && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-teal-400/80">
                🔒 Locked style applied: {project.styleData.descriptor}
              </p>
            )}
          </>
        ) : (
          <p className="text-center text-xs text-slate-500">
            Fill in characters and scenario above, then click Build Prompt.
          </p>
        )}
      </Section>

      {/* Section D — Generate */}
      <Section letter="D" title="Generate image">
        {/* Warn if any selected character has no base image (needed for reference) */}
        {selectedChars
          .filter((c) => !c.imageUrl)
          .map((c) => (
            <p key={c.id} className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12px] text-amber-300">
              ⚠ Character <strong>{c.name}</strong> has no base image yet. Generate or assign an image to this character first for best consistency results.
            </p>
          ))}

        <div className="relative">
          <Button
            size="lg"
            className="w-full"
            onClick={generateImage}
            loading={gen.isLoading}
            disabled={!promptText.trim()}
          >
            Generate Image
          </Button>
          {(gen.isTimeout || gen.isError) && (
            <div className="relative mt-3 h-24">
              <GenerationOverlay
                gen={gen}
                onRetry={generateImage}
                onCancel={gen.cancel}
                onPlaceholder={usePlaceholder}
              />
            </div>
          )}
        </div>
      </Section>
    </div>
  );
}

/* ---------------- Done step ---------------- */

function DoneStep({ clip, size, onEdit, onNewClip }) {
  return (
    <div className="mx-auto max-w-xl pt-2">
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/5 px-4 py-3 text-sm text-teal-300">
        ✓ This clip is approved and locked to the storyboard.
      </div>
      <AspectFrame size={size}>
        {clip.approvedVideoUrl ? (
          <video
            src={clip.approvedVideoUrl}
            controls
            loop
            className="h-full w-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={clip.approvedImageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        )}
      </AspectFrame>
      <div className="mt-5 flex justify-between">
        <Button variant="secondary" onClick={onEdit}>
          Edit clip
        </Button>
        <Button onClick={onNewClip}>+ Create New Clip</Button>
      </div>
    </div>
  );
}

/* ---------------- small helpers ---------------- */

function Section({ letter, title, children }) {
  return (
    <div className="panel p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-teal-500/15 text-xs font-bold text-teal-300">
          {letter}
        </span>
        <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function StepIndicator({ step }) {
  const steps = ["build", "image", "video", "done"];
  const labels = { build: "Editing", image: "Image", video: "Video", done: "Done" };
  const idx = steps.indexOf(step);
  return (
    <div className="flex items-center gap-1.5">
      {steps.map((s, i) => (
        <div key={s} className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              i <= idx ? "bg-teal-400" : "bg-navy-700"
            }`}
          />
        </div>
      ))}
      <span className="ml-1 text-[11px] text-slate-500">{labels[step]}</span>
    </div>
  );
}

function EditableLabel({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  if (editing) {
    return (
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (v.trim() && v !== value) onChange(v.trim());
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="rounded-md border border-navy-600 bg-navy-850 px-2 py-1 text-sm font-semibold text-slate-100 focus:outline-none"
      />
    );
  }
  return (
    <button
      onClick={() => setEditing(true)}
      className="text-sm font-semibold text-slate-100 hover:text-teal-300"
      title="Rename scene"
    >
      {value}
    </button>
  );
}
