"use client";

import clsx from "clsx";

const RATIO = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "1:1": "aspect-square",
};

export function AspectFrame({ size = "16:9", className, children }) {
  return (
    <div
      className={clsx(
        "relative w-full overflow-hidden rounded-xl border border-navy-700 bg-navy-850",
        RATIO[size] || RATIO["16:9"],
        className
      )}
    >
      {children}
    </div>
  );
}
