import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/security/rateLimit";

export function ok(data, init) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(message, status = 500, extra = {}) {
  return NextResponse.json(
    { ok: false, error: message, ...extra },
    { status }
  );
}

/**
 * Wrap a route handler so thrown errors become consistent JSON.
 * Timeout errors (code === "TIMEOUT") map to HTTP 504 with code "TIMEOUT"
 * so the client can show the dedicated "taking longer than expected" state.
 *
 * Security:
 *  - Pass { rateLimit: "<bucket>" } to throttle the endpoint per client before
 *    the handler runs (buckets defined in lib/security/rateLimit.js).
 *  - SecurityError / RateLimitError carry a safe client message + status; the
 *    real reason is logged server-side only (never disclosed to the caller).
 *
 * @param {Function} fn
 * @param {{ rateLimit?: string }} [opts]
 */
export function handler(fn, opts = {}) {
  return async (req, ctx) => {
    try {
      if (opts.rateLimit) await enforceRateLimit(req, opts.rateLimit);
      return await fn(req, ctx);
    } catch (err) {
      if (err?.isSecurityError) {
        // Log the real reason; return only the generic safe message.
        console.warn("[security]", err.code, err.reason);
        return fail(err.safeMessage, err.status || 400, { code: err.code });
      }
      console.error("[api error]", err);
      if (err?.code === "TIMEOUT") {
        return fail(err.message, 504, { code: "TIMEOUT" });
      }
      return fail(err?.message || "Unexpected server error", 500);
    }
  };
}

export async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
