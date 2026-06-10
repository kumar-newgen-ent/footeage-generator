import { GENERATION_TIMEOUT_MS } from "./constants";

/**
 * Reject a promise if it doesn't settle within `ms`. The rejection carries a
 * `code: "TIMEOUT"` so callers can map it to the dedicated timeout UI state.
 */
export function withTimeout(promise, ms = GENERATION_TIMEOUT_MS, label = "operation") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`The ${label} took longer than expected.`);
      err.code = "TIMEOUT";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
