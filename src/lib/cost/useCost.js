"use client";

import { useSyncExternalStore } from "react";
import { subscribe, getState } from "./costEngine";

/**
 * React bridge for the costEngine singleton. Re-renders consumers whenever a
 * cost event is recorded. Server snapshot returns the same in-memory state
 * (zeroed on the server), avoiding hydration mismatches.
 */
export function useCost() {
  return useSyncExternalStore(subscribe, getState, getState);
}
