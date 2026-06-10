"use client";

import { useEffect, useRef, useState } from "react";
import { useProject } from "@/lib/ProjectContext";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

export function PreviewAllModal({ open, onClose, onProceedToExport }) {
  const { clips, project } = useProject();
  const playable = clips.filter((c) => c.approvedVideoUrl || c.approvedImageUrl);
  const [index, setIndex] = useState(0);
  const imageTimer = useRef(null);
  const onLastClip = playable.length > 0 && index + 1 >= playable.length;

  useEffect(() => {
    if (open) setIndex(0);
    return () => clearTimeout(imageTimer.current);
  }, [open]);

  const current = playable[index];

  // Advance through image-only clips on a timer.
  useEffect(() => {
    clearTimeout(imageTimer.current);
    if (!open || !current) return;
    if (!current.approvedVideoUrl && current.approvedImageUrl) {
      imageTimer.current = setTimeout(() => advance(), 3000);
    }
    return () => clearTimeout(imageTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, open]);

  const advance = () => {
    setIndex((i) => (i + 1 < playable.length ? i + 1 : i));
  };

  const size = project?.clipSize || "16:9";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preview All"
      subtitle={`Playing the full sequence (${playable.length} clips) in order`}
      size="lg"
    >
      {playable.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">
          No approved clips to preview yet.
        </p>
      ) : (
        <div>
          <div
            className={`relative mx-auto overflow-hidden rounded-xl border border-navy-700 bg-black ${
              size === "9:16"
                ? "aspect-[9/16] max-h-[60vh]"
                : size === "1:1"
                ? "aspect-square max-h-[60vh]"
                : "aspect-video"
            }`}
          >
            {current?.approvedVideoUrl ? (
              <video
                key={current.id}
                src={current.approvedVideoUrl}
                autoPlay
                muted
                controls
                playsInline
                onEnded={advance}
                className="h-full w-full object-contain"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={current?.id}
                src={current?.approvedImageUrl}
                alt=""
                className="h-full w-full object-contain"
              />
            )}
            <div className="absolute left-3 top-3 rounded-md bg-navy-950/80 px-2 py-1 text-xs text-slate-200">
              {String(index + 1).padStart(2, "0")} · {current?.sceneLabel}
            </div>
          </div>

          {/* timeline */}
          <div className="mt-4 flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
            >
              ← Prev
            </Button>
            <div className="flex flex-1 gap-1">
              {playable.map((c, i) => (
                <button
                  key={c.id}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 flex-1 rounded-full transition ${
                    i === index
                      ? "bg-teal-400"
                      : i < index
                      ? "bg-teal-700"
                      : "bg-navy-700"
                  }`}
                  title={c.sceneLabel}
                />
              ))}
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={advance}
              disabled={index + 1 >= playable.length}
            >
              Next →
            </Button>
          </div>

          {/* After the last clip, point the user to the next step. */}
          {onLastClip && (
            <div className="mt-5 flex flex-col items-center gap-2 border-t border-navy-800 pt-4">
              <p className="text-xs text-slate-400">
                That’s the end of the sequence.
              </p>
              <Button
                onClick={() => {
                  onClose();
                  onProceedToExport?.();
                }}
              >
                Proceed to Export →
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
