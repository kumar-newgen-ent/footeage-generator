// Shared constants used across client and server.
// Safe to import anywhere — no secrets, no node-only deps.

export const ROLES = ["Manager", "Prospect", "Agent", "Narrator"];

// Role-appropriate starting appearance descriptions, auto-filled when a role is
// chosen in the "Generate New" character tab. Users can edit after auto-fill.
export const ROLE_DEFAULT_PROMPTS = {
  Agent:
    "Professional insurance agent, formal suit and tie, polished appearance, confident posture",
  Manager:
    "Business casual attire, semi-professional look, approachable manager appearance",
  Prospect:
    "Casual everyday outfit, approachable and relaxed, how a typical person would dress",
  Narrator:
    "Professional female presenter, smart formal attire, warm and authoritative expression",
};

// Fixed, non-configurable clip output settings. There is no UI to change these
// — every clip is generated at 16:9 / 8s. Kept as backend constants only.
export const FIXED_CLIP_SIZE = "16:9";
export const FIXED_CLIP_LENGTH = 8;

export const CLIP_SIZES = [
  { id: "16:9", label: "16:9", hint: "Widescreen / Landscape", w: 16, h: 9 },
  { id: "9:16", label: "9:16", hint: "Vertical / Mobile", w: 9, h: 16 },
  { id: "1:1", label: "1:1", hint: "Square", w: 1, h: 1 },
];

export const CLIP_LENGTHS = [
  { id: 5, label: "5s" },
  { id: 10, label: "10s" },
  { id: 15, label: "15s" },
];

export const LOCATIONS = [
  {
    id: "office-reception",
    label: "Office Reception",
    description: "modern corporate office reception with a front desk",
  },
  {
    id: "meeting-room",
    label: "Meeting Room",
    description: "professional meeting room with a large table and screen",
  },
  {
    id: "outdoor",
    label: "Outdoor",
    description: "outdoor city plaza in front of a glass office building",
  },
  {
    id: "conference-room",
    label: "Conference Room",
    description: "spacious conference room with presentation displays",
  },
  {
    id: "coffee-shop",
    label: "Coffee Shop",
    description: "warm, casual coffee shop with soft lighting",
  },
];

export const CLIP_STATUS = {
  DRAFT: "Draft",
  IN_PROGRESS: "In Progress",
  APPROVED: "Approved",
};

export const PROJECT_STATUS = {
  DRAFT: "Draft",
  IN_PROGRESS: "In Progress",
  COMPLETE: "Complete",
};

export const PROJECT_TYPE = {
  UPLOAD_TO_FOOTAGE: "upload_to_footage",
  QUICK_GENERATE: "quick_generate",
  CONSISTENT_SERIES: "consistent_series",
};

// Derive the project status from its clips:
//   - "Complete" only when ALL clips are Approved
//   - "Draft" when there are no clips, or every clip is still Draft
//   - "In Progress" otherwise (any clip Draft/In Progress mixed in)
export function deriveProjectStatus(clips) {
  const list = clips || [];
  if (list.length === 0) return PROJECT_STATUS.DRAFT;
  if (list.every((c) => c.status === CLIP_STATUS.APPROVED)) {
    return PROJECT_STATUS.COMPLETE;
  }
  if (list.every((c) => c.status === CLIP_STATUS.DRAFT)) {
    return PROJECT_STATUS.DRAFT;
  }
  return PROJECT_STATUS.IN_PROGRESS;
}

export const EXPORT_RESOLUTIONS = [
  { id: "720p", label: "720p", height: 720 },
  { id: "1080p", label: "1080p", height: 1080 },
  { id: "source", label: "Source", height: null },
];

// Preset pool: deterministic set of preset characters by role.
// Images are generated on demand / cached in GCS; the seed makes them stable.
export const PRESET_POOL = [
  // Managers
  { id: "mgr-01", name: "Diane Carter", role: "Manager", seed: 1011, appearance: "woman in her 50s, silver bob haircut, navy blazer, confident posture" },
  { id: "mgr-02", name: "Robert Hughes", role: "Manager", seed: 1012, appearance: "man in his 50s, grey hair, charcoal suit, glasses, authoritative" },
  { id: "mgr-03", name: "Priya Nair", role: "Manager", seed: 1013, appearance: "woman in her 40s, dark hair tied back, maroon blazer, warm smile" },
  { id: "mgr-04", name: "Marcus Bell", role: "Manager", seed: 1014, appearance: "Black man in his 40s, short beard, tailored navy suit" },
  // Prospects
  { id: "cli-01", name: "Tom Walker", role: "Prospect", seed: 2021, appearance: "man in his 30s, casual button-down shirt, friendly approachable look" },
  { id: "cli-02", name: "Aisha Khan", role: "Prospect", seed: 2022, appearance: "woman in her 30s, hijab, smart-casual cardigan, holding a folder" },
  { id: "cli-03", name: "Helen Ross", role: "Prospect", seed: 2023, appearance: "woman in her 60s, short white hair, cozy sweater, kind expression" },
  { id: "cli-04", name: "Diego Morales", role: "Prospect", seed: 2024, appearance: "Hispanic man in his 40s, polo shirt, relaxed but attentive" },
  // Agents
  { id: "agt-01", name: "Sarah Lin", role: "Agent", seed: 3031, appearance: "woman in her 20s, ponytail, light blue dress shirt, branded lanyard" },
  { id: "agt-02", name: "James Okafor", role: "Agent", seed: 3032, appearance: "Black man in his 30s, white shirt, tie, neat short hair, headset" },
  { id: "agt-03", name: "Emily Chen", role: "Agent", seed: 3033, appearance: "Asian woman in her 30s, blazer over blouse, professional and warm" },
  { id: "agt-04", name: "Daniel Reed", role: "Agent", seed: 3034, appearance: "man in his 20s, light beard, rolled-up sleeves, friendly demeanor" },
];

export const GENERATION_TIMEOUT_MS = 100000;

// Aspect ratio -> Fal image dimensions
export const SIZE_TO_IMAGE_DIMS = {
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "1:1": { width: 1024, height: 1024 },
};
