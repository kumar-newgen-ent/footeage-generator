"use client";

import { useProject } from "@/lib/ProjectContext";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { RoleBadge } from "@/components/ui/Badge";

export function CastPanel({ onAddCharacter }) {
  const { project, characters, clips, deleteCharacter, patchProject } =
    useProject();
  const toast = useToast();

  const anyApproved = clips.some((c) => c.status === "Approved");
  const showStyleLock = anyApproved || project?.styleLocked;

  // Clip numbers (1-based, in storyboard order) a character appears in.
  const clipNumbersForCharacter = (cid) =>
    clips.reduce((acc, clip, i) => {
      if ((clip.charactersUsed || []).includes(cid)) acc.push(i + 1);
      return acc;
    }, []);

  const toggleStyleLock = async () => {
    try {
      await patchProject({ styleLocked: !project.styleLocked });
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <aside className="flex min-h-0 flex-col border-r border-navy-800 bg-navy-900/40">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Cast
        </h2>
        <span className="text-[11px] text-slate-500">{characters.length}</span>
      </div>

      {/* Style auto-lock indicator */}
      {showStyleLock && (
        <div className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-lg border border-teal-500/30 bg-teal-500/5 px-3 py-2">
          <div className="flex items-center gap-2">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              className={project?.styleLocked ? "text-teal-400" : "text-slate-500"}
            >
              <path
                d="M6 10V8a6 6 0 1 1 12 0v2M5 10h14v10H5z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[11px] font-medium text-slate-300">
              Auto Style {project?.styleLocked ? "Locked" : "Off"}
            </span>
          </div>
          <button
            role="switch"
            aria-checked={!!project?.styleLocked}
            onClick={toggleStyleLock}
            className={`relative h-4 w-7 rounded-full transition ${
              project?.styleLocked ? "bg-teal-500" : "bg-navy-700"
            }`}
          >
            <span
              className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
                project?.styleLocked ? "left-3.5" : "left-0.5"
              }`}
            />
          </button>
        </div>
      )}

      {/* Character cards */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        {characters.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-navy-700 px-4 py-8 text-center">
            <p className="text-sm text-slate-400">No characters yet</p>
            <p className="mt-1 text-xs text-slate-600">
              Add cast from the preset pool or generate your own.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {characters.map((c) => {
              const clipNums = clipNumbersForCharacter(c.id);
              const clipsText = clipNums.length
                ? `${clipNums.length === 1 ? "Clip" : "Clips"} ${clipNums.join(", ")}`
                : "No clips yet";
              return (
                <div
                  key={c.id}
                  className="group relative flex flex-col items-center rounded-xl border border-transparent bg-navy-850/60 px-2 py-3 text-center transition hover:border-navy-700 hover:bg-navy-800"
                  title={c.appearanceDescription || c.name}
                >
                  <button
                    onClick={() => deleteCharacter(c.id)}
                    className="absolute right-1.5 top-1.5 rounded-md p-1 text-slate-600 opacity-0 transition hover:bg-red-500/10 hover:text-red-400 group-hover:opacity-100"
                    aria-label="Remove character"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M4 7h16M9 7V5h6v2m-8 0l1 12h8l1-12"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  {/* Circular face image */}
                  <Avatar src={c.imageUrl} name={c.name} size={56} />

                  {/* Name (+ lock when used in a clip) */}
                  <div className="mt-2 flex items-center justify-center gap-1">
                    <p className="max-w-full truncate text-xs font-medium text-slate-100">
                      {c.name}
                    </p>
                    {c.lockedAfterUse && (
                      <span title="Appearance locked (used in a clip)">
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          className="text-amber-400"
                        >
                          <path
                            d="M6 10V8a6 6 0 1 1 12 0v2M5 10h14v10H5z"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    )}
                  </div>

                  {/* Role badge */}
                  <div className="mt-1.5">
                    <RoleBadge role={c.role} />
                  </div>

                  {/* Clips they appear in */}
                  <p className="mt-1.5 text-[10px] text-slate-500">{clipsText}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-navy-800 p-3">
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={onAddCharacter}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            className="mr-1"
          >
            <path
              d="M12 5v14M5 12h14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          Add Character
        </Button>
      </div>
    </aside>
  );
}
