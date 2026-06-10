import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { ok, fail, handler, readJson } from "@/lib/http";
import { PRESET_CHARACTERS } from "@/config/presetCharacters";

export const dynamic = "force-dynamic";

const CONFIG_PATH = path.join(
  process.cwd(),
  "src",
  "config",
  "presetCharacters.js"
);

// Header comment preserved when the file is rewritten.
const HEADER = `/**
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
 *
 * NOTE: imageUrl values are managed via the hidden /admin/presets page, which
 * rewrites this file. Other fields are preserved as-is.
 */`;

function serialize(presets) {
  const items = presets
    .map(
      (p) => `  {
    id: ${JSON.stringify(p.id)},
    name: ${JSON.stringify(p.name)},
    role: ${JSON.stringify(p.role)},
    imageUrl: ${JSON.stringify(p.imageUrl || "")},
    appearanceDescription: ${JSON.stringify(p.appearanceDescription || "")},
  },`
    )
    .join("\n");
  return `${HEADER}\nexport const PRESET_CHARACTERS = [\n${items}\n];\n`;
}

// GET /api/admin/presets — current preset list.
export const GET = handler(async () => {
  return ok(PRESET_CHARACTERS);
});

// POST /api/admin/presets — body: { urls: { [id]: imageUrl } }
// Updates only imageUrl fields (by id) and rewrites the config file.
export const POST = handler(async (req) => {
  const { urls } = await readJson(req);
  if (!urls || typeof urls !== "object") {
    return fail("Expected { urls: { id: imageUrl } }", 400);
  }

  const updated = PRESET_CHARACTERS.map((p) =>
    Object.prototype.hasOwnProperty.call(urls, p.id)
      ? { ...p, imageUrl: String(urls[p.id] || "").trim() }
      : p
  );

  await fs.writeFile(CONFIG_PATH, serialize(updated), "utf8");
  return ok(updated);
});
