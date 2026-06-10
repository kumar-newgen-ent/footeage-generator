/**
 * Preset character pool (client + server safe — no secrets).
 *
 * The "Add Character → Preset Pool" tab reads from this array. Each preset:
 *   - id: stable unique id
 *   - name: display name
 *   - role: one of "Manager" | "Prospect" | "Agent" | "Narrator"
 *   - imageUrl: UploadThing URL — leave "" for now; fill later and the pool
 *     will display it automatically (the UI shows imageUrl when present and a
 *     name-initials placeholder when it's empty).
 *   - appearanceDescription: how the character looks, used when added to a cast.
 */
export const PRESET_CHARACTERS = [
  // Managers
  {
    id: "preset-mgr-01",
    name: "Diane Carter",
    role: "Manager",
    imageUrl: "",
    appearanceDescription:
      "Woman in her 50s, silver bob haircut, navy blazer, confident and approachable manager presence",
  },
  {
    id: "preset-mgr-02",
    name: "Robert Hughes",
    role: "Manager",
    imageUrl: "",
    appearanceDescription:
      "Man in his 50s, grey hair, glasses, business casual blazer, calm authoritative manager look",
  },
  {
    id: "preset-mgr-03",
    name: "Priya Nair",
    role: "Manager",
    imageUrl: "",
    appearanceDescription:
      "Woman in her 40s, dark hair tied back, maroon blazer, warm professional smile",
  },

  // Prospects
  {
    id: "preset-pro-01",
    name: "Tom Walker",
    role: "Prospect",
    imageUrl: "",
    appearanceDescription:
      "Man in his 30s, casual button-down shirt, friendly approachable everyday look",
  },
  {
    id: "preset-pro-02",
    name: "Aisha Khan",
    role: "Prospect",
    imageUrl: "",
    appearanceDescription:
      "Woman in her 30s, hijab, smart-casual cardigan, relaxed and approachable",
  },
  {
    id: "preset-pro-03",
    name: "Diego Morales",
    role: "Prospect",
    imageUrl: "",
    appearanceDescription:
      "Hispanic man in his 40s, polo shirt, casual and attentive everyday appearance",
  },

  // Agents
  {
    id: "preset-agt-01",
    name: "Sarah Lin",
    role: "Agent",
    imageUrl: "",
    appearanceDescription:
      "Woman in her 20s, ponytail, formal suit, polished professional insurance agent look",
  },
  {
    id: "preset-agt-02",
    name: "James Okafor",
    role: "Agent",
    imageUrl: "",
    appearanceDescription:
      "Black man in his 30s, formal suit and tie, neat short hair, confident agent posture",
  },
  {
    id: "preset-agt-03",
    name: "Emily Chen",
    role: "Agent",
    imageUrl: "",
    appearanceDescription:
      "Asian woman in her 30s, tailored blazer over blouse, professional and confident",
  },

  // Narrators
  {
    id: "preset-nar-01",
    name: "Olivia Bennett",
    role: "Narrator",
    imageUrl: "",
    appearanceDescription:
      "Professional female presenter, smart formal attire, warm and authoritative expression",
  },
  {
    id: "preset-nar-02",
    name: "Grace Miller",
    role: "Narrator",
    imageUrl: "",
    appearanceDescription:
      "Female presenter in her 40s, elegant blazer, composed and engaging on-camera presence",
  },
];
