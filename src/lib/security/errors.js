/**
 * Security error types. Thrown by the security layer and caught centrally in
 * src/lib/http.js, which maps them to a safe HTTP response.
 *
 * The `reason` is for server logs only; `safeMessage` is what the client sees
 * (generic, so we never disclose which rule fired or how to bypass it).
 */

export class SecurityError extends Error {
  /**
   * @param {string} reason         internal reason (logged, never sent raw)
   * @param {object} [opts]
   * @param {string} [opts.code]    response code (default "BLOCKED")
   * @param {number} [opts.status]  HTTP status (default 400)
   * @param {string} [opts.safeMessage] client-facing message
   */
  constructor(reason, opts = {}) {
    super(reason);
    this.name = "SecurityError";
    this.isSecurityError = true;
    this.reason = reason;
    this.code = opts.code || "BLOCKED";
    this.status = opts.status || 400;
    this.safeMessage =
      opts.safeMessage || "Your request was blocked by a safety check.";
  }
}

export class RateLimitError extends SecurityError {
  constructor(reason, opts = {}) {
    super(reason, {
      code: "RATE_LIMIT",
      status: 429,
      safeMessage:
        opts.safeMessage ||
        "Too many requests. Please wait a moment and try again.",
    });
    this.name = "RateLimitError";
    this.retryAfterSec = opts.retryAfterSec;
  }
}
