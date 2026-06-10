"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Projects, Characters, Clips } from "./apiClient";
import { useToast } from "@/components/ui/Toast";

const Ctx = createContext(null);

export function useProject() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useProject must be used within ProjectProvider");
  return ctx;
}

export function ProjectProvider({ projectId, children }) {
  const toast = useToast();
  const [project, setProject] = useState(null);
  const [characters, setCharacters] = useState([]);
  const [clips, setClips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeClipId, setActiveClipId] = useState(null);

  // Undo / redo command stacks. Each command is { undo, redo, label }.
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const [stackVersion, setStackVersion] = useState(0);
  const bump = () => setStackVersion((v) => v + 1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bundle = await Projects.get(projectId);
      setProject(bundle.project);
      setCharacters(bundle.characters);
      setClips(bundle.clips);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const pushCommand = useCallback((cmd) => {
    undoStack.current.push(cmd);
    redoStack.current = [];
    bump();
  }, []);

  const undo = useCallback(async () => {
    const cmd = undoStack.current.pop();
    if (!cmd) return;
    try {
      await cmd.undo();
      redoStack.current.push(cmd);
      bump();
      toast.info(`Undid: ${cmd.label}`);
    } catch (err) {
      toast.error(`Undo failed: ${err.message}`);
    }
  }, [toast]);

  const redo = useCallback(async () => {
    const cmd = redoStack.current.pop();
    if (!cmd) return;
    try {
      await cmd.redo();
      undoStack.current.push(cmd);
      bump();
      toast.info(`Redid: ${cmd.label}`);
    } catch (err) {
      toast.error(`Redo failed: ${err.message}`);
    }
  }, [toast]);

  // ---- Project ----
  const patchProject = useCallback(
    async (patch) => {
      setProject((p) => ({ ...p, ...patch }));
      const updated = await Projects.update(projectId, patch);
      setProject(updated);
      return updated;
    },
    [projectId]
  );

  // ---- Characters ----
  const addCharacter = useCallback(
    async (data) => {
      const created = await Characters.create(projectId, data);
      setCharacters((c) => [...c, created]);
      return created;
    },
    [projectId]
  );

  const updateCharacter = useCallback(
    async (characterId, patch) => {
      const updated = await Characters.update(projectId, characterId, patch);
      setCharacters((c) => c.map((x) => (x.id === characterId ? updated : x)));
      return updated;
    },
    [projectId]
  );

  const deleteCharacter = useCallback(
    async (characterId) => {
      const removed = characters.find((c) => c.id === characterId);
      await Characters.remove(projectId, characterId);
      setCharacters((c) => c.filter((x) => x.id !== characterId));
      if (removed) {
        pushCommand({
          label: `delete ${removed.name}`,
          undo: async () => {
            const restored = await Characters.create(projectId, {
              characterId: removed.id,
              ...removed,
            });
            setCharacters((c) => [...c, restored]);
          },
          redo: async () => {
            await Characters.remove(projectId, characterId);
            setCharacters((c) => c.filter((x) => x.id !== characterId));
          },
        });
      }
    },
    [projectId, characters, pushCommand]
  );

  // ---- Clips ----
  const createClip = useCallback(
    async (data = {}) => {
      const created = await Clips.create(projectId, data);
      setClips((c) => [...c, created]);
      setActiveClipId(created.id);
      return created;
    },
    [projectId]
  );

  const updateClip = useCallback(
    async (clipId, patch) => {
      setClips((c) => c.map((x) => (x.id === clipId ? { ...x, ...patch } : x)));
      const updated = await Clips.update(projectId, clipId, patch);
      setClips((c) => c.map((x) => (x.id === clipId ? updated : x)));
      return updated;
    },
    [projectId]
  );

  const deleteClip = useCallback(
    async (clipId) => {
      const removed = clips.find((c) => c.id === clipId);
      await Clips.remove(projectId, clipId);
      setClips((c) => c.filter((x) => x.id !== clipId));
      if (activeClipId === clipId) setActiveClipId(null);
      if (removed) {
        pushCommand({
          label: `delete ${removed.sceneLabel}`,
          undo: async () => {
            // Recreate then restore its saved fields and order.
            const recreated = await Clips.create(projectId, removed);
            const restored = await Clips.update(projectId, recreated.id, {
              status: removed.status,
              imageVersions: removed.imageVersions || [],
              videoVersions: removed.videoVersions || [],
              approvedImageUrl: removed.approvedImageUrl || null,
              approvedImageGcsPath: removed.approvedImageGcsPath || null,
              approvedVideoUrl: removed.approvedVideoUrl || null,
              approvedVideoGcsPath: removed.approvedVideoGcsPath || null,
              order: removed.order,
              promptText: removed.promptText || "",
            });
            setClips((c) => [...c, restored]);
          },
          redo: async () => {
            // Best-effort: remove the most recently restored matching clip.
            setClips((c) => c.filter((x) => x.sceneLabel !== removed.sceneLabel));
          },
        });
      }
    },
    [projectId, clips, activeClipId, pushCommand]
  );

  const reorderClips = useCallback(
    async (orderedIds) => {
      const prevOrder = clips
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((c) => c.id);
      // Optimistic local reorder.
      setClips((c) =>
        c
          .map((x) => ({ ...x, order: orderedIds.indexOf(x.id) }))
          .sort((a, b) => a.order - b.order)
      );
      await Clips.reorder(projectId, orderedIds);
      pushCommand({
        label: "reorder clips",
        undo: async () => {
          setClips((c) =>
            c
              .map((x) => ({ ...x, order: prevOrder.indexOf(x.id) }))
              .sort((a, b) => a.order - b.order)
          );
          await Clips.reorder(projectId, prevOrder);
        },
        redo: async () => {
          setClips((c) =>
            c
              .map((x) => ({ ...x, order: orderedIds.indexOf(x.id) }))
              .sort((a, b) => a.order - b.order)
          );
          await Clips.reorder(projectId, orderedIds);
        },
      });
    },
    [projectId, clips, pushCommand]
  );

  const value = {
    projectId,
    project,
    characters,
    clips: clips.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    loading,
    error,
    activeClipId,
    setActiveClipId,
    reload: load,
    patchProject,
    setProject,
    addCharacter,
    updateCharacter,
    deleteCharacter,
    setCharacters,
    createClip,
    updateClip,
    deleteClip,
    reorderClips,
    setClips,
    // undo/redo
    undo,
    redo,
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
    stackVersion,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
