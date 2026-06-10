/**
 * Client + server safe character-prompt construction. (No secrets, no
 * server-only deps — safe to import into client components.)
 *
 * This builds ONLY what the user sees and can edit in the "Generated Prompt"
 * box: role base + role appearance rules + the user's typed input. The fixed
 * framing rules and the face-uniqueness instruction are NEVER built here — they
 * are appended silently, server-side only, in api/generate/character/route.js
 * so the user can never break composition consistency by editing this prompt.
 */

// Role-based appearance defaults, folded into the visible prompt automatically
// based on the selected role. These are NOT shown in the appearance field.
export const ROLE_APPEARANCE_RULES = {
  Agent: "formal suit and tie, polished professional appearance",
  Manager: "business casual, semi-professional attire",
  Prospect: "casual everyday outfit, approachable and relaxed",
  Narrator: "professional female, smart formal attire",
};

/**
 * Build the user-visible/editable prompt:
 *   base + role appearance default + user input (optional).
 * Framing rules are intentionally NOT included here — they are enforced
 * server-side at the API call level.
 */
export function buildCharacterPrompt({ role, description }) {
  const roleLower = (role || "").toLowerCase();
  const lead = [`Photorealistic portrait of a ${roleLower}.`];
  if (ROLE_APPEARANCE_RULES[role]) lead.push(`${ROLE_APPEARANCE_RULES[role]}.`);
  const desc = (description || "").trim();
  if (desc) lead.push(desc);
  return lead.join(" ");
}
