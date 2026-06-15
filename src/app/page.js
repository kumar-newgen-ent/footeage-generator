"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Projects } from "@/lib/apiClient";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { relativeTime } from "@/lib/format";
import { PROJECT_STATUS, PROJECT_TYPE } from "@/lib/constants";

/* A subtle filmstrip used for empty thumbnails and the empty state. */
function FilmstripIcon({ className }) {
  const holes = [11, 18, 25, 32];
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect
        x="6"
        y="11"
        width="36"
        height="26"
        rx="3"
        stroke="currentColor"
        strokeWidth="2"
      />
      <line x1="6" y1="18" x2="42" y2="18" stroke="currentColor" strokeWidth="1.5" />
      <line x1="6" y1="30" x2="42" y2="30" stroke="currentColor" strokeWidth="1.5" />
      {holes.map((x) => (
        <rect key={`t${x}`} x={x} y="13" width="4" height="3" rx="1" fill="currentColor" />
      ))}
      {holes.map((x) => (
        <rect key={`b${x}`} x={x} y="32" width="4" height="3" rx="1" fill="currentColor" />
      ))}
    </svg>
  );
}

/* Three-dot menu on each project card. */
function CardMenu({ onDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="rounded-lg bg-navy-950/60 p-1.5 text-slate-300 backdrop-blur transition hover:bg-navy-950/80 hover:text-slate-100"
        aria-label="Project menu"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </button>
      {open && (
        <>
          {/* click-away backdrop */}
          <div
            className="fixed inset-0 z-20"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            className="absolute right-0 top-9 z-30 w-36 overflow-hidden rounded-xl border border-navy-700 bg-navy-900 shadow-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onDelete();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-300 transition hover:bg-red-500/10"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 7h16M9 7V5h6v2m-8 0l1 12h8l1-12"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Delete
            </button>
          </div>
        </>
      )}
    </>
  );
}

/* Small pill badge shown on each project card. */
function TypeBadge({ type }) {
  if (type === PROJECT_TYPE.UPLOAD_TO_FOOTAGE) {
    return (
      <span className="inline-flex items-center rounded-md border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-300">
        Upload
      </span>
    );
  }
  if (type === PROJECT_TYPE.QUICK_GENERATE) {
    return (
      <span className="inline-flex items-center rounded-md border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-300">
        Quick
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-300">
      Series
    </span>
  );
}

/* Project-type selection cards shown in step 2 of the create flow. */
const TYPE_CARDS = [
  {
    type: PROJECT_TYPE.UPLOAD_TO_FOOTAGE,
    title: "Upload to Footage",
    description:
      "Upload your own image and convert it into smooth video footage. Perfect when you already have the image ready.",
    badge: "Simple",
    badgeClass:
      "border-teal-500/30 bg-teal-500/10 text-teal-300",
    disabled: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 3v13M7 8l5-5 5 5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    type: PROJECT_TYPE.QUICK_GENERATE,
    title: "Quick Generate",
    description:
      "Describe a scene in plain text and generate footage instantly. No character setup needed.",
    badge: "Quick",
    badgeClass:
      "border-teal-500/30 bg-teal-500/10 text-teal-300",
    disabled: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    type: PROJECT_TYPE.CONSISTENT_SERIES,
    title: "Consistent Series",
    description:
      "Build a series of clips with the same characters and locations across all scenes. Best for structured training modules.",
    badge: "Full Featured",
    badgeClass:
      "border-teal-500/30 bg-teal-500/10 text-teal-300",
    disabled: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="2" />
        <line x1="3" y1="11" x2="21" y2="11" stroke="currentColor" strokeWidth="1.5" />
        <line x1="3" y1="16" x2="21" y2="16" stroke="currentColor" strokeWidth="1.5" />
        <rect x="5" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="9" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="13" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="17" y="8.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="5" y="17.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="9" y="17.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="13" y="17.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="17" y="17.5" width="2.5" height="1.5" rx="0.5" fill="currentColor" />
      </svg>
    ),
  },
];

export default function HomePage() {
  const router = useRouter();
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState("name"); // "name" | "type"
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("recent"); // recent | Draft | In Progress | Complete

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setProjects(await Projects.list());
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setName("");
    setCreateStep("name");
    setCreateOpen(true);
  };

  const closeCreate = () => {
    if (creating) return;
    setCreateOpen(false);
    setName("");
    setCreateStep("name");
  };

  const advanceToTypeStep = () => {
    if (!name.trim()) return;
    setCreateStep("type");
  };

  const create = async (type) => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const project = await Projects.create(name.trim(), type);
      router.push(`/project/${project.id}`);
    } catch (err) {
      toast.error(err.message);
      setCreating(false);
    }
  };

  const remove = async (project) => {
    try {
      await Projects.remove(project.id);
      setProjects((p) => p.filter((x) => x.id !== project.id));
      toast.success(`Deleted "${project.name}"`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConfirmDelete(null);
    }
  };

  // Real-time search by name + status filter. The API already returns projects
  // sorted by last edited, so "recent" needs no extra sorting.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesName = !q || (p.name || "").toLowerCase().includes(q);
      const matchesStatus = filter === "recent" || p.status === filter;
      return matchesName && matchesStatus;
    });
  }, [projects, query, filter]);

  const scrollToGrid = () =>
    document.getElementById("recent")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="min-h-screen bg-navy-950">
      {/* Top bar */}
      <header className="border-b border-navy-800/80 bg-navy-900/40 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500 text-navy-950 shadow-glow">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 5h16v14H4z M9 9l6 3-6 3z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                fill="currentColor"
                fillOpacity="0.2"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-100">
              Footage Generator
            </h1>
            <p className="text-xs text-slate-500">
              Consistent AI video clips for training modules
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {/* Page heading + primary actions */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-2xl font-semibold text-slate-100">Projects</h2>
          <div className="flex gap-3">
            <Button onClick={openCreate}>Create New Project</Button>
            <Button variant="outline" onClick={scrollToGrid}>
              Open Existing Project
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-20 text-slate-400">
            <Spinner size={20} className="text-teal-400" /> Loading projects…
          </div>
        ) : loadError ? (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="text-sm text-red-300">Couldn’t load projects.</p>
            <p className="max-w-md text-xs text-slate-500">{loadError}</p>
            <Button variant="secondary" onClick={load}>
              Retry
            </Button>
          </Card>
        ) : projects.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center gap-4 py-24 text-center">
            <FilmstripIcon className="h-16 w-16 text-slate-700" />
            <div>
              <p className="text-base font-medium text-slate-200">
                No projects yet
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Create your first project to get started
              </p>
            </div>
            <Button onClick={openCreate}>Create New Project</Button>
          </div>
        ) : (
          <>
            {/* Recent heading + sort/filter */}
            <div
              id="recent"
              className="mb-4 flex items-center justify-between gap-4"
            >
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                Recent Projects
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500">
                  {filtered.length} project{filtered.length === 1 ? "" : "s"}
                </span>
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  aria-label="Sort and filter projects"
                  className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-xs text-slate-300 transition focus:border-teal-500/50 focus:outline-none"
                >
                  <option value="recent">Last Edited</option>
                  <option value={PROJECT_STATUS.DRAFT}>Draft</option>
                  <option value={PROJECT_STATUS.IN_PROGRESS}>In Progress</option>
                  <option value={PROJECT_STATUS.COMPLETE}>Completed</option>
                </select>
              </div>
            </div>

            {/* Search bar */}
            <div className="relative mb-5">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              >
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M20 20l-3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <input
                className="input-base pl-9"
                placeholder="Search projects by name…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            {filtered.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                No projects match your search.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((p) => (
                  <Card
                    key={p.id}
                    hover
                    className="group flex flex-col overflow-hidden"
                    onClick={() => router.push(`/project/${p.id}`)}
                  >
                    {/* Thumbnail (placeholder filmstrip until clips exist) */}
                    <div className="relative aspect-video w-full border-b border-navy-800 bg-navy-850">
                      {p.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.thumbnailUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                            e.currentTarget.nextSibling.style.display = "flex";
                          }}
                        />
                      ) : null}
                      <div
                        className="flex h-full w-full items-center justify-center"
                        style={p.thumbnailUrl ? { display: "none" } : undefined}
                      >
                        <FilmstripIcon className="h-10 w-10 text-slate-700" />
                      </div>
                      <div className="absolute right-2 top-2">
                        <CardMenu onDelete={() => setConfirmDelete(p)} />
                      </div>
                    </div>

                    {/* Body */}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex flex-col gap-1.5">
                          <h4 className="line-clamp-1 text-base font-semibold text-slate-100">
                            {p.name}
                          </h4>
                          <TypeBadge type={p.type} />
                        </div>
                        <StatusBadge status={p.status} />
                      </div>
                      <div className="mt-4 flex items-end justify-between">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-semibold text-teal-300">
                            {p.clipCount ?? 0}
                          </span>
                          <span className="text-xs text-slate-500">
                            clip{(p.clipCount ?? 0) === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] uppercase tracking-wide text-slate-600">
                            Last edited
                          </p>
                          <p className="text-xs text-slate-400">
                            {relativeTime(p.updatedAt)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Create modal — step 1: name */}
      <Modal
        open={createOpen && createStep === "name"}
        onClose={closeCreate}
        title="Create New Project"
        subtitle="Give your training-footage project a name."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>
              Cancel
            </Button>
            <Button
              onClick={advanceToTypeStep}
              disabled={!name.trim()}
            >
              Continue
            </Button>
          </>
        }
      >
        <label className="label-base">Project name</label>
        <input
          autoFocus
          className="input-base"
          placeholder="e.g. Q3 Onboarding — Claims Process"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && advanceToTypeStep()}
        />
      </Modal>

      {/* Create modal — step 2: type selection */}
      <Modal
        open={createOpen && createStep === "type"}
        onClose={closeCreate}
        title="Choose Project Type"
        subtitle={`"${name}" — select how you want to create footage.`}
        size="lg"
        footer={
          <Button variant="ghost" onClick={() => setCreateStep("name")}>
            ← Back
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {TYPE_CARDS.map((card) => (
            <button
              key={card.type}
              disabled={card.disabled || creating}
              onClick={() => !card.disabled && create(card.type)}
              className={[
                "flex flex-col gap-3 rounded-xl border p-5 text-left transition",
                card.disabled
                  ? "cursor-not-allowed opacity-40 border-navy-700 bg-navy-850"
                  : "cursor-pointer border-navy-700 bg-navy-850 hover:border-teal-500/60 hover:bg-teal-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
              ].join(" ")}
            >
              <div className="text-teal-400">{card.icon}</div>
              <div>
                <p className="text-sm font-semibold text-slate-100">{card.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {card.description}
                </p>
              </div>
              <span
                className={`mt-auto inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${card.badgeClass}`}
              >
                {card.badge}
              </span>
            </button>
          ))}
        </div>
        {creating && (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
            <Spinner size={14} className="text-teal-400" /> Creating project…
          </div>
        )}
      </Modal>

      {/* Delete confirm */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete project?"
        subtitle={confirmDelete?.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => remove(confirmDelete)}>
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">
          This permanently deletes the project, its cast and all clips. This
          cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
