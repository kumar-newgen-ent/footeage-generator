import "server-only";
import { ok, fail, handler, readJson } from "@/lib/http";
import { uploadBuffer, paths } from "@/lib/storage";
import { createClip, getClip, updateClip } from "@/lib/store";
import { generateImage as evolinkGenerateImage } from "@/lib/evolinkImage";
import { generateImage as geminiGenerateImage } from "@/lib/geminiImage";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function getGemini() {
  if (!process.env.GEMINI_API_KEY) return null;
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
}

function buildFallbackPrompt(description, style) {
  const { setting = "", mood = "" } = style || {};
  const parts = [description.trim()];
  if (setting) parts.push(setting);
  if (mood) parts.push(mood);
  parts.push("Professional photography, photorealistic, high quality, sharp focus, 8k");
  return parts.join(". ");
}

async function buildImagePromptWithGemini(description, style, regenerating = false, previousFeedback = "") {
  const fallback = buildFallbackPrompt(description, style);
  try {
    const client = getGemini();
    if (!client) return fallback;
    const model = client.getGenerativeModel({ model: "gemini-1.5-flash-latest" });
    const { setting = "", mood = "", aspectRatio = "16:9" } = style || {};

    let instruction = `You are an expert image generation prompt engineer specializing in corporate and professional photography. The user has described a scene they want generated. Your job is to transform their simple description — even just a few words — into a detailed, professional image generation prompt.

You must automatically infer everything the user did not specify:
- Appropriate professional setting and environment
- Lighting that suits the scene (natural window light for friendly scenes, clean studio light for formal scenes, warm ambient for casual scenes)
- Camera angle (eye level for conversation scenes, slight above for authority scenes)
- Depth of field (subjects sharp, background slightly soft)
- Clothing appropriate to each person's role
- Facial expressions matching the scene context
- Body language that feels natural and professional

RULES:
1. Always produce photorealistic corporate photography style output
2. Add exact physical positioning of every person — where they are sitting or standing, what direction they face, what they are doing with their hands
3. Add specific environment details — type of furniture, wall features, lighting sources, time of day feel
4. Make people look like real professionals with specific clothing (navy suit, white blouse, grey blazer etc.)
5. Add photography technical details: 'sharp focus on faces and hands, soft bokeh background, even professional lighting'
6. Always end with: 'photorealistic, 8K resolution, professional corporate photography, shot on Canon EOS R5'
7. Output must be under 120 words
8. Never include violent, inappropriate, or unprofessional content

EXAMPLE INPUT: 'agent talking to client'
EXAMPLE OUTPUT: 'A confident male insurance agent in a sharp navy suit sits across a polished oak desk from a middle-aged couple. The agent leans slightly forward, gesturing toward an open policy document with his right hand, making direct eye contact with the husband. The couple listens attentively, the wife with a slight reassuring smile. Warm afternoon sunlight streams through tall windows behind the agent. Modern corporate office background with soft bokeh. Sharp focus on faces and document. Photorealistic, 8K resolution, professional corporate photography, shot on Canon EOS R5.'`;

    if (regenerating) {
      instruction = `The previous generation was unsatisfactory. Generate a more visually compelling, better composed, and more professionally lit version. Change the composition and angle significantly.\n\n${instruction}`;
    }
    if (previousFeedback?.trim()) {
      instruction += `\n\nUser feedback on previous: ${previousFeedback.trim()}. Address this specifically in the new prompt.`;
    }

    const styleLines = [
      setting && `Setting preference: ${setting}`,
      mood && `Mood/Lighting preference: ${mood}`,
      aspectRatio && `Aspect ratio: ${aspectRatio}`,
    ].filter(Boolean).join("\n");
    if (styleLines) instruction += `\n\nStyle preferences:\n${styleLines}`;

    instruction += `\n\nNow generate a detailed image prompt for this scene: ${description}`;

    const result = await model.generateContent(instruction);
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 20 ? text : fallback;
  } catch (err) {
    console.error("[quick-image] build prompt failed:", err.message);
    return fallback;
  }
}

export const POST = handler(async (req) => {
  const body = await readJson(req);
  const { action } = body;
  if (action === "build_prompt") return handleBuildPrompt(body);
  if (action === "generate_image") return handleGenerateImage(body);
  if (action === "approve_image") return handleApproveImage(body);
  if (action === "placeholder_image") return handlePlaceholderImage(body);
  return fail("Unknown action", 400);
});

// ─── build_prompt ──────────────────────────────────────────────────────────────

async function handleBuildPrompt({ description, style, projectId, clipId, sceneLabel, regenerating = false, previousFeedback = "" }) {
  if (!description || !description.trim()) {
    return fail("description is required", 400);
  }
  if (description.trim().length < 10) {
    return fail("description must be at least 10 characters", 400);
  }

  // Create clip on first build; reuse on subsequent builds/regenerations.
  let clip;
  if (clipId) {
    clip = await getClip(projectId, clipId);
    if (!clip) return fail("Clip not found", 404);
  } else {
    if (!projectId) return fail("projectId is required", 400);
    clip = await createClip(projectId, {
      sceneLabel: sceneLabel || undefined,
      clipType: "quick_generate",
    });
    if (!clip) return fail("Project not found", 404);
  }

  const imagePrompt = await buildImagePromptWithGemini(
    description.trim(), style || {}, regenerating, previousFeedback
  );

  const updatedClip = await updateClip(projectId, clip.id, {
    visiblePrompt: imagePrompt,
    ...(sceneLabel && !clipId ? { sceneLabel } : {}),
  });

  return ok({ imagePrompt, clipId: clip.id, updatedClip });
}

// ─── generate_image ────────────────────────────────────────────────────────────

async function handleGenerateImage({ projectId, clipId, prompt, size = "16:9", seed, provider = "gemini", sceneLabel }) {
  if (!projectId) return fail("projectId is required", 400);
  if (!prompt || prompt.trim().length < 10) return fail("prompt is required", 400);

  let clip;
  if (clipId) {
    clip = await getClip(projectId, clipId);
    if (!clip) return fail("Clip not found", 404);
  } else {
    clip = await createClip(projectId, {
      sceneLabel: sceneLabel || undefined,
      clipType: "quick_generate",
    });
    if (!clip) return fail("Project not found", 404);
  }

  const generateFn = provider === "evolink" ? evolinkGenerateImage : geminiGenerateImage;
  const image = await generateFn({ prompt: prompt.trim(), size, seed });

  const existingVersions = clip.imageVersions || [];
  const version = existingVersions.length + 1;
  const storagePath = paths.clipImage(projectId, clip.id, version);
  const { url, gcsPath } = await uploadBuffer(storagePath, image.buffer, image.mime);

  const newVersions = [
    ...existingVersions,
    {
      version,
      url,
      gcsPath,
      seed: image.seed,
      mime: image.mime,
      prompt: prompt.trim(),
      createdAt: new Date().toISOString(),
    },
  ];

  const updatedClip = await updateClip(projectId, clip.id, {
    clipType: "quick_generate",
    ...(sceneLabel && !clipId ? { sceneLabel } : {}),
    imageVersions: newVersions,
  });

  return ok({ clip: updatedClip, url, gcsPath, version, seed: image.seed });
}

// ─── placeholder_image ────────────────────────────────────────────────────────

const PLACEHOLDER_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==",
  "base64"
);

async function handlePlaceholderImage({ projectId, clipId }) {
  if (!projectId || !clipId) return fail("projectId and clipId are required", 400);
  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);

  const existingVersions = clip.imageVersions || [];
  const version = existingVersions.length + 1;
  const storagePath = paths.clipImage(projectId, clipId, version);
  const { url, gcsPath } = await uploadBuffer(storagePath, PLACEHOLDER_PNG, "image/png");

  const byUrl = existingVersions.find((v) => v.url === url);
  if (byUrl) return ok({ url: byUrl.url, version: byUrl.version, updatedClip: clip });

  const newVersions = [
    ...existingVersions,
    { version, url, gcsPath, seed: null, mime: "image/png", prompt: "placeholder", placeholder: true, createdAt: new Date().toISOString() },
  ];
  const updatedClip = await updateClip(projectId, clipId, { imageVersions: newVersions });
  return ok({ url, gcsPath, version, updatedClip });
}

// ─── approve_image ─────────────────────────────────────────────────────────────

async function handleApproveImage({ projectId, clipId, imageUrl }) {
  if (!projectId || !clipId) return fail("projectId and clipId are required", 400);
  if (!imageUrl) return fail("imageUrl is required", 400);

  const clip = await getClip(projectId, clipId);
  if (!clip) return fail("Clip not found", 404);

  const matchingVersion = (clip.imageVersions || []).find((v) => v.url === imageUrl);
  if (!matchingVersion) return fail("Image version not found", 404);

  const updatedClip = await updateClip(projectId, clipId, {
    approvedImageUrl: imageUrl,
    approvedImageGcsPath: matchingVersion.gcsPath,
    // These fields let the upload-footage video pipeline read the image directly.
    sourceImageGcsPath: matchingVersion.gcsPath,
    sourceImageUrl: imageUrl,
    sourceImageMime: matchingVersion.mime || "image/png",
    status: "In Progress",
  });

  return ok({ updatedClip });
}
