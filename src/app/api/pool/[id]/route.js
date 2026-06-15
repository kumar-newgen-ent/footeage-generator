import "server-only";
import { ok, fail, handler } from "@/lib/http";
import fs from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

const PRESETS_FILE = path.join(process.cwd(), "data", "presets.json");

async function readPresets() {
  try {
    const raw = await fs.readFile(PRESETS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writePresets(list) {
  await fs.mkdir(path.dirname(PRESETS_FILE), { recursive: true });
  await fs.writeFile(PRESETS_FILE, JSON.stringify(list, null, 2));
}

// DELETE /api/pool/[id]
export const DELETE = handler(async (req, { params }) => {
  const { id } = params;
  const presets = await readPresets();
  const idx = presets.findIndex((p) => p.id === id);
  if (idx === -1) return fail("Preset not found", 404);

  const [removed] = presets.splice(idx, 1);
  await writePresets(presets);

  // Best-effort delete the image file
  if (removed.imageUrl) {
    const imgPath = path.join(
      process.cwd(),
      "public",
      removed.imageUrl.replace(/^\//, "")
    );
    try {
      await fs.unlink(imgPath);
    } catch {
      // ignore — file may not exist on disk
    }
  }

  return ok(null);
});
