"use client";

import clsx from "clsx";
import { CLIP_STATUS } from "@/lib/constants";

const STATUS_STYLES = {
  // Draft = grey, In Progress = amber/yellow, Approved = green.
  [CLIP_STATUS.DRAFT]: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  [CLIP_STATUS.IN_PROGRESS]: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  [CLIP_STATUS.APPROVED]: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  Complete: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
};

const ROLE_STYLES = {
  Manager: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  Prospect: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  Agent: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  Narrator: "bg-amber-500/15 text-amber-300 border-amber-500/30",
};

export function StatusBadge({ status, className }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
        STATUS_STYLES[status] || STATUS_STYLES[CLIP_STATUS.DRAFT],
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {status}
    </span>
  );
}

export function RoleBadge({ role, className }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        ROLE_STYLES[role] || "bg-navy-700 text-slate-300 border-navy-600",
        className
      )}
    >
      {role}
    </span>
  );
}
