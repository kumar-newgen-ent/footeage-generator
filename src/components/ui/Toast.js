"use client";

import { createContext, useCallback, useContext, useState } from "react";
import clsx from "clsx";

const ToastContext = createContext(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

let idCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (message, type = "info", duration = 4000) => {
      const id = ++idCounter;
      setToasts((t) => [...t, { id, message, type }]);
      if (duration) setTimeout(() => dismiss(id), duration);
      return id;
    },
    [dismiss]
  );

  const toast = {
    show: push,
    success: (m, d) => push(m, "success", d),
    error: (m, d) => push(m, "error", d ?? 6000),
    info: (m, d) => push(m, "info", d),
    dismiss,
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[360px] max-w-[calc(100vw-2.5rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => dismiss(t.id)}
            className={clsx(
              "pointer-events-auto flex animate-fade-in cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-card backdrop-blur",
              t.type === "success" &&
                "border-teal-500/40 bg-teal-500/10 text-teal-200",
              t.type === "error" &&
                "border-red-500/40 bg-red-500/10 text-red-200",
              t.type === "info" &&
                "border-navy-700 bg-navy-850/95 text-slate-200"
            )}
          >
            <span className="mt-0.5 text-base leading-none">
              {t.type === "success" ? "✓" : t.type === "error" ? "✕" : "ℹ"}
            </span>
            <span className="flex-1">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
