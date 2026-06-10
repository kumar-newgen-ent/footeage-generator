import "server-only";

/**
 * Fixed character-generation framing rules that are appended to the ACTUAL API
 * prompt only — never returned to the client and never shown in the live prompt
 * box. They are enforced on every generation regardless of what the user typed
 * or edited, so character composition stays consistent.
 */

export function buildGenerationRules(role) {
  if (role === "Narrator") {
    return (
      "professional environment background such as office meeting room or " +
      "library, background slightly blurred soft focus, subject sharp and " +
      "center of frame, warm professional lighting"
    );
  }
  return (
    "head to knee framing, plain white background, standing straight or " +
    "natural casual position, facing camera with friendly neutral expression, " +
    "single person only no other people in frame, good soft lighting no harsh " +
    "shadows"
  );
}

export const UNIQUENESS_INSTRUCTION =
  "Reference images of the existing characters in this project are provided. " +
  "Generate a person who looks distinctly different from these existing " +
  "characters in terms of skin tone, age range, hair color, and facial features.";
