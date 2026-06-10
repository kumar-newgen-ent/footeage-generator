"use client";

import clsx from "clsx";
import { Spinner } from "./Spinner";

const VARIANTS = {
  primary:
    "bg-teal-500 text-navy-950 hover:bg-teal-400 active:bg-teal-600 font-semibold shadow-glow disabled:bg-teal-500/40",
  secondary:
    "bg-navy-750 text-slate-100 hover:bg-navy-700 border border-navy-700 disabled:opacity-50",
  ghost:
    "bg-transparent text-slate-300 hover:bg-navy-800 hover:text-slate-100 disabled:opacity-50",
  danger:
    "bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30 disabled:opacity-50",
  outline:
    "bg-transparent text-teal-300 border border-teal-500/40 hover:bg-teal-500/10 disabled:opacity-50",
  // Outlined rose/red — signals a destructive / full-reset action.
  "outline-danger":
    "bg-transparent text-rose-300 border border-rose-500/50 hover:bg-rose-500/10 disabled:opacity-50",
  // Outlined grey/muted — signals a minor adjustment.
  "outline-muted":
    "bg-transparent text-slate-400 border border-navy-600 hover:bg-navy-800 hover:text-slate-200 disabled:opacity-50",
};

const SIZES = {
  sm: "px-3 py-1.5 text-xs rounded-lg gap-1.5",
  md: "px-4 py-2.5 text-sm rounded-lg gap-2",
  lg: "px-5 py-3 text-base rounded-xl gap-2",
};

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  className,
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center whitespace-nowrap transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 disabled:cursor-not-allowed",
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    >
      {loading && <Spinner size={size === "sm" ? 12 : 14} />}
      {children}
    </button>
  );
}
