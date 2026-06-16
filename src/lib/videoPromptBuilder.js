import "server-only";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  GUARD_PREAMBLE,
  VISION_GUARD,
  assertCleanUserText,
  wrapUntrusted,
  TEXT_LIMITS,
} from "@/lib/security/promptGuard";

export const INTEGRITY_RULES =
  "STRICT REQUIREMENTS: Maintain exact visual fidelity to the source image throughout the entire video. Do not change the appearance, clothing, hair, or position of any person. Do not alter the background, location, furniture, walls, or any objects in the scene. Do not add or remove any people or objects. Preserve the exact lighting conditions from the source image. All motion must consist of natural human movements only — no exaggerated gestures, no physically impossible actions, no sudden jumps, teleportation, or scene cuts. Camera movement must be minimal and stable. The output video must look like a natural, seamless animation of the still image. All human movements must be physically realistic with natural weight and momentum. Facial expressions must match the emotional context of the scene. Motion must feel like real humans reacting authentically, not like 3D animation or puppets.";

const AUTO_MOTION_FALLBACK =
  "Natural ambient motion — gentle breathing, soft environmental movement, subtle shifts in posture and weight. Emotionally present, physically grounded.";

function getGemini() {
  if (!process.env.GEMINI_API_KEY) return null;
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
}

export async function analyzeImage(imageBase64, mimeType) {
  const fallback = "A professional scene with people in an indoor setting.";
  try {
    const client = getGemini();
    if (!client) return fallback;
    const model = client.getGenerativeModel({ model: "gemini-3.1-flash-image" });
    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { data: imageBase64, mimeType } },
            {
              text: `${VISION_GUARD}

Analyse this image carefully and provide a concise factual description covering:
1. Number of people and their appearance (clothing, approximate age, gender)
2. The setting and location (indoor/outdoor, room type, furniture, background)
3. Lighting conditions (bright, dim, natural, artificial)
4. The mood and atmosphere
5. Any prominent objects or props
Keep the description factual and visual. Maximum 80 words.`,
            },
          ],
        },
      ],
    });
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 10 ? text : fallback;
  } catch (err) {
    console.error("[videoPromptBuilder] image analysis failed:", err.message);
    return fallback;
  }
}

export async function enhanceMotionDesc(userDescription) {
  // Security gate (before try, so a block propagates instead of being swallowed).
  const cleanDesc = assertCleanUserText(userDescription, {
    field: "userDescription",
    maxLen: TEXT_LIMITS.motion,
  });
  try {
    const client = getGemini();
    if (!client) return cleanDesc;
    const model = client.getGenerativeModel({ model: "gemini-3.1-flash-image" });
    const result = await model.generateContent(
      `${GUARD_PREAMBLE}

You are an expert video generation prompt engineer who specializes in human behavior, body language, and emotional expression. Your job is to take a user's simple motion description and transform it into a precise, physically detailed, emotionally rich video generation prompt.

You must think like a film director giving exact instructions to an actor. Every action has:
- A physical trigger (what causes the movement)
- A buildup (how the body prepares)
- The action itself (exact body parts, speed, force)
- A reaction (what happens immediately after)
- An emotional undertone (what the face and body are communicating)

RULES:
1. Break down every action into exact physical components. Never say 'he gets angry'. Say 'his jaw tightens, brow furrows sharply, shoulders rise and stiffen, hands press flat on the table surface'
2. Describe facial micro-expressions specifically: eyes widening, lips pressing together, nostrils flaring, eyebrows pulling inward — be exact
3. Describe movement with physics: weight shift before standing, momentum of throwing, the slight recoil after a sudden gesture
4. Describe the emotional arc: what does the body do in the 1 second before the action, during it, and immediately after
5. Make reactions realistic: shock means frozen for a split second, pupils dilate, hands come up slightly — not just a changed expression
6. Specify speed: explosive and sudden OR slow and deliberate OR building gradually
7. Keep output under 100 words — dense and precise, not verbose
8. Never change setting, clothing, people, or background
9. Never describe camera movement unless user specifically asked for it

EXAMPLE INPUT: 'client gets furious and throws paper at manager, manager is shocked'

EXAMPLE OUTPUT: 'The client's expression hardens suddenly — jaw clenching, eyes narrowing to slits. His right hand snatches the document from the desk with sharp explosive force and flings it across the table toward the manager. Papers scatter mid-air. The manager's head snaps back slightly, eyes wide open in genuine shock, both hands rising instinctively from the table surface, body leaning away.'

Now transform this user description into a precise physical prompt:
${wrapUntrusted("MOTION", cleanDesc)}`
    );
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 10 ? text : cleanDesc;
  } catch (err) {
    console.error("[videoPromptBuilder] enhance motion failed:", err.message);
    return cleanDesc;
  }
}

export async function generateAutoMotion(imageBase64, mimeType) {
  try {
    const client = getGemini();
    if (!client) return AUTO_MOTION_FALLBACK;
    const model = client.getGenerativeModel({ model: "gemini-3.1-flash-image" });
    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { data: imageBase64, mimeType } },
            {
              text: `${VISION_GUARD}

You are an expert video generation prompt engineer. Analyse this image and create a compelling motion prompt for animating it into video footage.

The motion should be:
1. Natural and physically realistic for the people and setting shown
2. Emotionally engaging — not just subtle breathing, but actual meaningful interaction between people
3. Specific about body language, eye contact, micro-expressions, and small gestures
4. Cinematic in quality — like a scene from a professional corporate film
5. Under 80 words

Do not change the setting, people, clothing, or background. Focus purely on bringing the scene to life with natural human motion and interaction.`,
            },
          ],
        },
      ],
    });
    const text = result?.response?.text?.()?.trim();
    return text && text.length > 10 ? text : AUTO_MOTION_FALLBACK;
  } catch (err) {
    console.error("[videoPromptBuilder] auto motion failed:", err.message);
    return AUTO_MOTION_FALLBACK;
  }
}

/**
 * Build a video generation visible prompt from image + user inputs.
 * Returns the visible portion only — callers append INTEGRITY_RULES before sending to the model.
 */
export async function buildVideoPrompt(imageBase64, mimeType, mode, userDescription, regenerating, previousFeedback) {
  // Security gate: block injection/over-length before either prompt is built.
  // (No delimiter-wrapping in the visible prompt — it goes to an image→video
  // model and is shown in the editable box, so we keep it as clean text.)
  const cleanDesc = assertCleanUserText(userDescription, { field: "userDescription", maxLen: TEXT_LIMITS.motion });
  const cleanFeedback = assertCleanUserText(previousFeedback, { field: "previousFeedback", maxLen: TEXT_LIMITS.feedback });

  let visiblePrompt;

  if (mode === "auto") {
    visiblePrompt = await generateAutoMotion(imageBase64, mimeType);
  } else {
    // analyzeImage (vision) and enhanceMotionDesc (text-only) are independent — run in parallel.
    const [imageAnalysis, enhanced] = await Promise.all([
      analyzeImage(imageBase64, mimeType),
      cleanDesc
        ? enhanceMotionDesc(cleanDesc)
        : Promise.resolve("Animate with natural ambient motion — breathing, subtle shifts in weight, soft environmental movement."),
    ]);
    visiblePrompt = `${imageAnalysis} ${enhanced}`;
  }

  if (regenerating) {
    if (cleanFeedback) {
      visiblePrompt += ` User feedback: ${cleanFeedback}. Fix this specifically. Also ensure all movements are physically natural with genuine emotional weight and momentum.`;
    } else {
      visiblePrompt +=
        " Previous generation showed artificial robotic movement. This time produce physically realistic human motion with genuine emotional expression. Every movement must have natural weight, momentum, and emotional authenticity. Make it look like real humans reacting to a real situation.";
    }
  } else if (cleanFeedback) {
    visiblePrompt += ` User feedback: ${cleanFeedback}.`;
  }

  return visiblePrompt;
}
