import "server-only";
import { ok, fail, handler } from "@/lib/http";
import { uploadBuffer, detectImageMime } from "@/lib/storage";
import { extractAppearanceDescription } from "@/lib/gemini";
import { validateAndStripImage } from "@/lib/security/images";
import { assertCleanUserText, TEXT_LIMITS } from "@/lib/security/promptGuard";
import fs from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

const PRESETS_FILE = path.join(process.cwd(), "data", "presets.json");
const VALID_ROLES = ["Manager", "Prospect", "Agent"];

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

// POST /api/pool/upload  multipart form: file (image), name (string), role (string)
export const POST = handler(async (req) => {
  const form = await req.formData();
  const file = form.get("file");
  const name = (form.get("name") || "").trim();
  const role = (form.get("role") || "").trim();

  if (!file || typeof file === "string") return fail("No file provided", 400);
  const cleanName = assertCleanUserText(name, { field: "name", maxLen: TEXT_LIMITS.name });
  if (!cleanName) return fail("Name is required", 400);
  if (!VALID_ROLES.includes(role)) return fail("Invalid role", 400);

  // Security: validate the upload (real format/size/dimensions) and strip
  // metadata (EXIF/XMP) by re-encoding via sharp.
  const raw = Buffer.from(await file.arrayBuffer());
  const { buffer, mime: mimeType } = await validateAndStripImage({
    buffer: raw,
    mimeType: file.type,
  });

  const id = `custom-${Date.now()}`;
  const storagePath = `pool/${id}.png`;

  const { url } = await uploadBuffer(storagePath, buffer);

  // Extract appearance description (incl. exact clothing) for generation consistency
  const imageBase64 = buffer.toString("base64");
  const appearanceDescription = await extractAppearanceDescription(imageBase64, mimeType);
  console.log(`[pool/upload] appearance extracted for ${name}: ${appearanceDescription.slice(0, 80)}…`);

  const presets = await readPresets();
  presets.push({ id, name, role, imageUrl: url, gcsPath: storagePath, appearanceDescription });
  await writePresets(presets);

  return ok({ id, name, role, imageUrl: url, gcsPath: storagePath, appearanceDescription });
}, { rateLimit: "upload" });
