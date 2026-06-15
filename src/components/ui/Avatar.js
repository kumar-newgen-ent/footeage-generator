"use client";

import { useState } from "react";
import clsx from "clsx";
import { initials } from "@/lib/format";

// `fallback` controls what shows when there is no image:
//   "initials" (default) — name initials
//   "neutral"            — a plain grey circle with a generic person silhouette
export function Avatar({ src, name, size = 40, className, fallback = "initials" }) {
  const [imgError, setImgError] = useState(false);
  return (
    <div
      className={clsx(
        "relative shrink-0 overflow-hidden rounded-full border border-navy-700 bg-navy-750",
        className
      )}
      style={{ width: size, height: size }}
    >
      {src && !imgError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name || ""} className="h-full w-full object-cover" onError={() => setImgError(true)} />
      ) : fallback === "neutral" ? (
        <div className="flex h-full w-full items-center justify-center bg-navy-700 text-slate-500">
          <svg
            width={size * 0.55}
            height={size * 0.55}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.42 0-8 2.69-8 6v2h16v-2c0-3.31-3.58-6-8-6Z" />
          </svg>
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-slate-300">
          {initials(name) || "?"}
        </div>
      )}
    </div>
  );
}
