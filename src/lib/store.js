import "server-only";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import {
  PROJECT_STATUS,
  CLIP_STATUS,
} from "./constants";

/**
 * Local JSON-file data store (replaces Firestore).
 * One file per project at /data/projects/{projectId}.json, shaped as:
 *   { project: {...}, characters: [...], clips: [...] }
 */

const DATA_DIR = path.join(process.cwd(), "data", "projects");

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}
function fileFor(id) {
  return path.join(DATA_DIR, `${id}.json`);
}
function now() {
  return new Date().toISOString();
}
function genId() {
  return crypto.randomUUID();
}

async function readFile(id) {
  try {
    const raw = await fs.readFile(fileFor(id), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function writeFile(id, data) {
  await ensureDir();
  await fs.writeFile(fileFor(id), JSON.stringify(data, null, 2), "utf8");
}

// Per-project async mutex so concurrent requests don't clobber each other.
const chains = new Map();
function withLock(id, fn) {
  const prev = chains.get(id) || Promise.resolve();
  const run = prev.then(fn, fn);
  chains.set(
    id,
    run.then(
      () => {},
      () => {}
    )
  );
  return run;
}

// ---------------- Projects ----------------

export async function listProjects() {
  await ensureDir();
  const files = await fs.readdir(DATA_DIR);
  const projects = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    try {
      const data = JSON.parse(await fs.readFile(path.join(DATA_DIR, f), "utf8"));
      if (!data?.project) continue;
      const clips = data.clips || [];
      // Use the first available clip image as the project thumbnail.
      // Priority: approved image → source image (upload-to-footage) → latest draft image version.
      let thumbnailUrl = null;
      for (const clip of clips) {
        const url =
          clip.approvedImageUrl ||
          clip.sourceImageUrl ||
          clip.imageVersions?.[clip.imageVersions.length - 1]?.url ||
          null;
        if (url) { thumbnailUrl = url; break; }
      }
      projects.push(thumbnailUrl ? { ...data.project, thumbnailUrl } : data.project);
    } catch {
      /* skip corrupt file */
    }
  }
  projects.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return projects;
}

export async function createProject(name, type = "consistent_series") {
  const id = genId();
  const ts = now();
  const project = {
    id,
    name,
    type,
    status: PROJECT_STATUS.DRAFT,
    clipCount: 0,
    clipSize: null,
    styleLocked: false,
    styleData: null,
    createdAt: ts,
    updatedAt: ts,
  };
  await writeFile(id, { project, characters: [], clips: [] });
  return project;
}

export async function getProject(id) {
  const data = await readFile(id);
  return data?.project || null;
}

export async function getBundle(id) {
  const data = await readFile(id);
  if (!data?.project) return null;
  return {
    project: data.project,
    characters: (data.characters || []).sort((a, b) =>
      (a.createdAt || "").localeCompare(b.createdAt || "")
    ),
    clips: (data.clips || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  };
}

export function updateProject(id, patch) {
  return withLock(id, async () => {
    const data = await readFile(id);
    if (!data?.project) return null;
    data.project = { ...data.project, ...patch, updatedAt: now() };
    await writeFile(id, data);
    return data.project;
  });
}

export async function deleteProject(id) {
  try {
    await fs.unlink(fileFor(id));
  } catch {
    /* already gone */
  }
}

// ---------------- Characters ----------------

async function readPresetsMap() {
  try {
    const raw = await fs.readFile(
      path.join(process.cwd(), "data", "presets.json"),
      "utf8"
    );
    const list = JSON.parse(raw);
    return Object.fromEntries(list.map((p) => [p.id, p]));
  } catch {
    return {};
  }
}

export async function listCharacters(pid) {
  const data = await readFile(pid);
  const chars = (data?.characters || []).sort((a, b) =>
    (a.createdAt || "").localeCompare(b.createdAt || "")
  );
  // For preset characters, always resolve imageUrl/gcsPath/appearanceDescription
  // from the current pool so re-uploads are reflected automatically.
  const presetsMap = await readPresetsMap();
  return chars.map((c) => {
    if (c.presetOrGenerated !== "preset" || !c.presetId) return c;
    const preset = presetsMap[c.presetId];
    if (!preset) return c;
    return {
      ...c,
      imageUrl: preset.imageUrl ?? c.imageUrl,
      gcsPath: preset.gcsPath ?? c.gcsPath,
      appearanceDescription: preset.appearanceDescription || c.appearanceDescription,
    };
  });
}

export async function findCharacterByName(pid, name) {
  const data = await readFile(pid);
  return (data?.characters || []).find((c) => c.name === name) || null;
}

export function createCharacter(pid, payload, id) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return null;
    const ts = now();
    const character = {
      id: id || genId(),
      name: payload.name,
      role: payload.role,
      appearanceDescription: payload.appearanceDescription || "",
      imageUrl: payload.imageUrl || null,
      gcsPath: payload.gcsPath || null,
      lockedAfterUse: payload.lockedAfterUse || false,
      presetOrGenerated: payload.presetOrGenerated || "generated",
      presetId: payload.presetId || null,
      versions: Array.isArray(payload.versions) ? payload.versions : [],
      createdAt: ts,
      updatedAt: ts,
    };
    data.characters = data.characters || [];
    data.characters.push(character);
    data.project.updatedAt = ts;
    await writeFile(pid, data);
    return character;
  });
}

export function updateCharacter(pid, cid, patch) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return null;
    const idx = (data.characters || []).findIndex((c) => c.id === cid);
    if (idx === -1) return null;
    data.characters[idx] = { ...data.characters[idx], ...patch, updatedAt: now() };
    data.project.updatedAt = now();
    await writeFile(pid, data);
    return data.characters[idx];
  });
}

export function deleteCharacter(pid, cid) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return false;
    const before = (data.characters || []).length;
    data.characters = (data.characters || []).filter((c) => c.id !== cid);
    if (data.characters.length === before) return false;
    data.project.updatedAt = now();
    await writeFile(pid, data);
    return true;
  });
}

// ---------------- Clips ----------------

export async function listClips(pid) {
  const data = await readFile(pid);
  return (data?.clips || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function getClip(pid, cid) {
  const data = await readFile(pid);
  return (data?.clips || []).find((c) => c.id === cid) || null;
}

export function createClip(pid, payload) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return null;
    data.clips = data.clips || [];
    const ts = now();
    const nextOrder = data.clips.length
      ? Math.max(...data.clips.map((c) => c.order ?? 0)) + 1
      : 0;
    const clip = {
      id: genId(),
      sceneLabel: payload.sceneLabel || `Scene ${data.clips.length + 1}`,
      order: nextOrder,
      status: CLIP_STATUS.DRAFT,
      charactersUsed: Array.isArray(payload.charactersUsed)
        ? payload.charactersUsed
        : [],
      scenario: payload.scenario || "",
      location: payload.location || null,
      customLocation: payload.customLocation || null,
      clipLength: payload.clipLength || 8,
      clipSize: payload.clipSize || null,
      promptText: payload.promptText || "",
      imageVersions: Array.isArray(payload.imageVersions) ? payload.imageVersions : [],
      videoVersions: [],
      approvedImageUrl: null,
      approvedImageGcsPath: null,
      approvedVideoUrl: null,
      approvedVideoGcsPath: null,
      createdAt: ts,
      updatedAt: ts,
    };
    data.clips.push(clip);
    data.project.clipCount = data.clips.length;
    data.project.updatedAt = ts;
    await writeFile(pid, data);
    return clip;
  });
}

export function updateClip(pid, cid, patch) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return null;
    const idx = (data.clips || []).findIndex((c) => c.id === cid);
    if (idx === -1) return null;
    const merged = { ...data.clips[idx], ...patch, updatedAt: now() };
    data.clips[idx] = merged;

    // When a clip becomes Approved, lock the appearance of its characters.
    if (patch.status === CLIP_STATUS.APPROVED) {
      const used = new Set(merged.charactersUsed || []);
      data.characters = (data.characters || []).map((c) =>
        used.has(c.id) ? { ...c, lockedAfterUse: true } : c
      );
    }

    data.project.updatedAt = now();
    await writeFile(pid, data);
    return merged;
  });
}

export function deleteClip(pid, cid) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return false;
    const before = (data.clips || []).length;
    data.clips = (data.clips || []).filter((c) => c.id !== cid);
    if (data.clips.length === before) return false;
    data.project.clipCount = data.clips.length;
    data.project.updatedAt = now();
    await writeFile(pid, data);
    return true;
  });
}

export function reorderClips(pid, orderedIds) {
  return withLock(pid, async () => {
    const data = await readFile(pid);
    if (!data?.project) return false;
    const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
    data.clips = (data.clips || []).map((c) =>
      orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id) } : c
    );
    data.project.updatedAt = now();
    await writeFile(pid, data);
    return true;
  });
}
