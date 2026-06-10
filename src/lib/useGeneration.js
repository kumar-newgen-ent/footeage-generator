"use client";

import { useCallback, useRef, useState } from "react";
import { GENERATION_TIMEOUT_MS } from "./constants";

/**
 * Drives a single generation action through the required states:
 *   idle → loading → (success | error | timeout)
 *
 * - Shows "timeout" after 30s but lets the underlying request keep running so
 *   it can still succeed; the user can also cancel or retry.
 * - `run(taskFn)` where taskFn receives an AbortSignal and returns the result.
 */
export function useGeneration() {
  const [status, setStatus] = useState("idle"); // idle|loading|timeout|error|success
  const [error, setError] = useState(null);
  const abortRef = useRef(null);
  const timerRef = useRef(null);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const reset = useCallback(() => {
    clearTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("idle");
    setError(null);
  }, []);

  const cancel = useCallback(() => {
    clearTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("idle");
  }, []);

  const run = useCallback(async (taskFn) => {
    clearTimer();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setStatus("loading");

    // Flip to the "taking longer than expected" state at 30s, but keep waiting.
    timerRef.current = setTimeout(() => {
      setStatus((s) => (s === "loading" ? "timeout" : s));
    }, GENERATION_TIMEOUT_MS);

    try {
      const result = await taskFn(controller.signal);
      if (controller.signal.aborted) return undefined;
      clearTimer();
      setStatus("success");
      return result;
    } catch (err) {
      if (controller.signal.aborted) return undefined;
      clearTimer();
      if (err?.code === "TIMEOUT") {
        setStatus("timeout");
      } else {
        setError(err?.message || "Something went wrong");
        setStatus("error");
      }
      return undefined;
    }
  }, []);

  return {
    status,
    error,
    isLoading: status === "loading",
    isTimeout: status === "timeout",
    isError: status === "error",
    run,
    cancel,
    reset,
    setStatus,
  };
}
