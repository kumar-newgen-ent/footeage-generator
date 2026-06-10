import "server-only";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { LOCATIONS } from "./constants";

let client;
function model() {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!client) client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return client.getGenerativeModel({ model: "gemini-1.5-flash" });
}

function locationText(location, customLocation) {
  if (customLocation) return customLocation;
  const found = LOCATIONS.find((l) => l.id === location || l.label === location);
  return found ? found.description : location || "a professional setting";
}

function castText(characters = []) {
  if (!characters.length) return "the people in frame";
  return characters
    .map((c) => `${c.name} (${c.role}: ${c.appearanceDescription || c.appearance || "professional appearance"})`)
    .join("; ");
}

/**
 * Deterministic local prompt builder — used as the instant baseline and as a
 * fallback when Gemini is unavailable, so the live preview is never empty.
 */
export function buildLocalPrompt({
  characters = [],
  scenario = "",
  location,
  customLocation,
  clipLength = 5,
  size = "16:9",
  styleData,
}) {
  const cast = castText(characters);
  const place = locationText(location, customLocation);
  const stylePart = styleData?.descriptor
    ? ` Visual style: ${styleData.descriptor}.`
    : " Cinematic, clean corporate look, soft natural lighting, shallow depth of field, photorealistic.";
  const scene = scenario?.trim() || "having a professional conversation";
  return (
    `Photorealistic corporate training scene in ${place}. ` +
    `Featuring ${cast}. The scene: ${scene}. ` +
    `Framed for ${size} aspect ratio, composed as the opening frame of a ${clipLength}-second clip.` +
    stylePart +
    ` High detail, professional photography, realistic skin tones, no text, no watermark.`
  );
}

/**
 * Use Gemini Flash to construct a polished image-generation prompt.
 * Falls back to the local builder on any error.
 */
export async function constructPrompt(params) {
  const baseline = buildLocalPrompt(params);
  const m = model();
  if (!m) return baseline;

  const { characters = [], scenario, location, customLocation, clipLength, size, styleData } = params;
  const instruction = `You are a prompt engineer for a photorealistic image generator that creates the opening frame of corporate insurance-training video clips.

Write ONE cohesive image prompt (3-5 sentences, no lists, no preamble) using these inputs:
- Characters (keep their described appearance EXACTLY, do not invent new looks): ${castText(characters)}
- Scenario: ${scenario || "a professional interaction"}
- Location: ${locationText(location, customLocation)}
- Aspect ratio: ${size}
- This is the first frame of a ${clipLength}-second clip.
${styleData?.descriptor ? `- MANDATORY visual style to match exactly: ${styleData.descriptor}` : "- Style: cinematic, clean, photorealistic corporate look."}

Rules: photorealistic, professional, suitable for corporate training; preserve each character's appearance; describe composition, lighting, and mood; end with "no text, no watermark". Output only the prompt text.`;

  try {
    const result = await m.generateContent(instruction);
    const text = result?.response?.text?.().trim();
    return text && text.length > 20 ? text : baseline;
  } catch (err) {
    console.error("[gemini] constructPrompt failed, using fallback:", err.message);
    return baseline;
  }
}

/**
 * Extract a reusable style descriptor from an approved clip so all future
 * clips match. Returns { descriptor, palette, lighting, lens, mood }.
 */
export async function extractStyle({ promptText, scenario }) {
  const fallback = {
    descriptor:
      "photorealistic, soft natural lighting, neutral corporate color palette, shallow depth of field, cinematic 35mm look",
    lighting: "soft natural light",
    palette: "neutral corporate tones",
    lens: "35mm shallow depth of field",
    mood: "professional and approachable",
  };
  const m = model();
  if (!m) return fallback;

  const instruction = `Analyze this image prompt from an approved corporate-training clip and extract its VISUAL STYLE so future clips can match it. Ignore the specific people, location, and action — capture only lighting, color palette, lens/depth, and overall mood.

Prompt: """${promptText || scenario || ""}"""

Respond with ONLY minified JSON: {"descriptor": "<one sentence combining all style elements>", "lighting": "", "palette": "", "lens": "", "mood": ""}`;

  try {
    const result = await m.generateContent(instruction);
    let text = result?.response?.text?.().trim() || "";
    text = text.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(text);
    if (parsed?.descriptor) return { ...fallback, ...parsed };
    return fallback;
  } catch (err) {
    console.error("[gemini] extractStyle failed, using fallback:", err.message);
    return fallback;
  }
}
