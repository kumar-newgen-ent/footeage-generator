"use client";

import clsx from "clsx";

export function Card({ children, className, hover = false, ...props }) {
  return (
    <div
      className={clsx(
        "rounded-2xl border border-navy-700/70 bg-navy-900/80 shadow-card",
        hover &&
          "cursor-pointer transition-all duration-150 hover:border-teal-500/40 hover:shadow-glow hover:-translate-y-0.5",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
