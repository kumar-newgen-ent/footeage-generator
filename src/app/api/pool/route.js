import { ok, handler } from "@/lib/http";
import { PRESET_CHARACTERS } from "@/config/presetCharacters";
import fs from "fs/promises";
import path from "path";

const PRESETS_FILE = path.join(process.cwd(), "data", "presets.json");

async function readPresets() {
  try {
    const raw = await fs.readFile(PRESETS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// GET /api/pool — returns presets from data/presets.json if it exists,
// otherwise falls back to the static config.
export const GET = handler(async () => {
  const saved = await readPresets();
  return ok(saved ?? PRESET_CHARACTERS);
});
