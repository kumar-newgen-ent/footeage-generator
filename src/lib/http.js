import { NextResponse } from "next/server";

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
 */
export function handler(fn) {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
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
