"use client";

import { trackCost } from "@/lib/cost/costEngine";

/**
 * Thin fetch wrapper for our /api routes. Unwraps { ok, data, error } and
 * throws an Error carrying the server `code` (e.g. "TIMEOUT") on failure.
 */
async function request(method, url, body, signal) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON response */
  }

  if (!res.ok || (json && json.ok === false)) {
    const err = new Error(json?.error || `Request failed (${res.status})`);
    err.code = json?.code;
    err.status = res.status;
    throw err;
  }
  return json ? json.data : null;
}

export const api = {
  get: (url, signal) => request("GET", url, undefined, signal),
  post: (url, body, signal) => request("POST", url, body, signal),
  patch: (url, body, signal) => request("PATCH", url, body, signal),
  del: (url, signal) => request("DELETE", url, undefined, signal),
};

// Projects
export const Projects = {
  list: () => api.get("/api/projects"),
  create: (name, type) => api.post("/api/projects", { name, type }),
  get: (id) => api.get(`/api/projects/${id}`),
  update: (id, patch) => api.patch(`/api/projects/${id}`, patch),
  remove: (id) => api.del(`/api/projects/${id}`),
  batch: (id, payload) => api.post(`/api/projects/${id}/batch`, payload),
};

// Characters
export const Characters = {
  list: (pid) => api.get(`/api/projects/${pid}/characters`),
  create: (pid, data) => api.post(`/api/projects/${pid}/characters`, data),
  update: (pid, cid, patch) =>
    api.patch(`/api/projects/${pid}/characters/${cid}`, patch),
  remove: (pid, cid) => api.del(`/api/projects/${pid}/characters/${cid}`),
};

// Clips
export const Clips = {
  list: (pid) => api.get(`/api/projects/${pid}/clips`),
  create: (pid, data) => api.post(`/api/projects/${pid}/clips`, data),
  get: (pid, cid) => api.get(`/api/projects/${pid}/clips/${cid}`),
  update: (pid, cid, patch) =>
    api.patch(`/api/projects/${pid}/clips/${cid}`, patch),
  remove: (pid, cid) => api.del(`/api/projects/${pid}/clips/${cid}`),
  reorder: (pid, order) =>
    api.post(`/api/projects/${pid}/clips/reorder`, { order }),
};

// Generation
// Each generation call also emits a cost estimate to the decoupled costEngine
// (OneFrame cost tracker). Cost is recorded on success only; trackCost never
// throws, so it can't affect generation behaviour.
export const Generate = {
  prompt: (payload, signal) =>
    api.post("/api/generate/prompt", payload, signal).then((r) => {
      trackCost({ kind: "llm", label: "prompt" });
      return r;
    }),
  image: (payload, signal) =>
    api.post("/api/generate/image", payload, signal).then((r) => {
      trackCost({
        kind: "image",
        provider: payload?.provider,
        size: payload?.size,
        label: payload?.target?.type === "character" ? "character" : "clip image",
      });
      return r;
    }),
  character: (payload, signal) =>
    api.post("/api/generate/character", payload, signal).then((r) => {
      trackCost({
        kind: "image",
        provider: payload?.provider || "gemini",
        size: payload?.size,
        label: "character",
      });
      return r;
    }),
  placeholder: (payload, signal) =>
    api.post("/api/generate/placeholder", payload, signal).then((r) => {
      trackCost({
        kind: "image",
        size: payload?.size,
        label: "image (placeholder)",
        placeholder: true,
      });
      return r;
    }),
  videoStart: (payload, signal) =>
    api.post("/api/generate/video", payload, signal).then((r) => {
      // consistent_series video runs on Runway gen4_turbo (src/lib/runway.js).
      trackCost({
        kind: "video",
        provider: "runway",
        size: payload?.size,
        durationSeconds: payload?.durationSeconds,
        label: "video (runway)",
      });
      return r;
    }),
  videoPoll: (payload, signal) =>
    api.post("/api/generate/video/poll", payload, signal),
  videoPlaceholder: (payload, signal) =>
    api.post("/api/generate/video/placeholder", payload, signal).then((r) => {
      trackCost({
        kind: "video",
        provider: "runway",
        durationSeconds: 8,
        label: "video (placeholder)",
        placeholder: true,
      });
      return r;
    }),
  style: (payload, signal) =>
    api.post("/api/generate/style", payload, signal).then((r) => {
      trackCost({ kind: "llm", label: "style extract" });
      return r;
    }),
  quickImage: (payload, signal) => api.post("/api/generate/quick-image", payload, signal),
  uploadFootage: (payload, signal) => api.post("/api/generate/upload-footage", payload, signal),
};

// Upload (UploadThing)
export const Upload = {
  image: (payload, signal) => api.post("/api/upload", payload, signal),
};

// Preset pool
export const Pool = {
  list: () => api.get("/api/pool"),
  image: (presetId, signal) => api.post("/api/pool/image", { presetId }, signal),
  upload: (formData) =>
    fetch("/api/pool/upload", { method: "POST", body: formData })
      .then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error || "Upload failed"); return j.data; }),
  remove: (id) => api.del(`/api/pool/${id}`),
};

// Hidden admin tools (preset image-URL management)
export const Admin = {
  presets: {
    list: () => api.get("/api/admin/presets"),
    save: (urls) => api.post("/api/admin/presets", { urls }),
  },
};
