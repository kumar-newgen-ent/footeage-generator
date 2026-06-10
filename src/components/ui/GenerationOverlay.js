"use client";

import { Spinner } from "./Spinner";
import { Button } from "./Button";

/**
 * Renders the loading / failed / timeout states for a generation action inside
 * a media frame. `gen` is the object returned by useGeneration().
 */
export function GenerationOverlay({
  gen,
  loadingLabel = "Generating…",
  onRetry,
  onCancel,
  onPlaceholder,
}) {
  if (gen.status === "loading") {
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-navy-950/70 backdrop-blur-sm">
        <Spinner size={28} className="text-teal-400" />
        <p className="text-sm font-medium text-slate-200">{loadingLabel}</p>
      </div>
    );
  }

  if (gen.status === "timeout") {
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-navy-950/85 px-6 text-center backdrop-blur-sm">
        <Spinner size={24} className="text-amber-400" />
        <div>
          <p className="text-sm font-semibold text-amber-300">
            Taking longer than expected
          </p>
          <p className="mt-1 text-xs text-slate-400">
            The model is still working. You can keep waiting, or cancel and retry.
          </p>
        </div>
        <div className="flex gap-2">
          {onCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          {onRetry && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Retry
            </Button>
          )}
          {onPlaceholder && (
            <Button size="sm" variant="ghost" onClick={onPlaceholder}>
              Use Placeholder
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (gen.status === "error") {
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-navy-950/85 px-6 text-center backdrop-blur-sm">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/15 text-lg text-red-400">
          ✕
        </div>
        <div>
          <p className="text-sm font-semibold text-red-300">Generation failed</p>
          <p className="mt-1 max-w-xs text-xs text-slate-400">{gen.error}</p>
        </div>
        <div className="flex gap-2">
          {onRetry && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Retry
            </Button>
          )}
          {onPlaceholder && (
            <Button size="sm" variant="ghost" onClick={onPlaceholder}>
              Use Placeholder
            </Button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
