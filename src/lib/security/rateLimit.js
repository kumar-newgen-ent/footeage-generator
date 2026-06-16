import { RateLimitError } from "./errors";

/**
 * Rate limiting for the paid generation endpoints — bounds abuse and runaway
 * API cost. Fixed-window counter, keyed per client + bucket.
 *
 * Backing store is pluggable behind a tiny interface so a multi-instance
 * production deploy can swap the in-memory store for Redis/Upstash without
 * touching call sites:
 *
 *   interface RateLimitStore {
 *     // returns the new count in the current window for `key`
 *     hit(key: string, windowMs: number): Promise<number> | number
 *   }
 *
 * A Redis implementation would be roughly:
 *   hit(key, windowMs) {
 *     const n = await redis.incr(key);
 *     if (n === 1) await redis.pexpire(key, windowMs);
 *     return n;
 *   }
 */

export class InMemoryRateLimitStore {
  constructor() {
    this.map = new Map(); // key -> { count, resetAt }
    this._lastSweep = 0;
  }
  hit(key, windowMs) {
    const now = Date.now();
    // opportunistic cleanup so the map can't grow unbounded
    if (now - this._lastSweep > 60_000) {
      for (const [k, v] of this.map) if (v.resetAt <= now) this.map.delete(k);
      this._lastSweep = now;
    }
    const cur = this.map.get(key);
    if (!cur || cur.resetAt <= now) {
      this.map.set(key, { count: 1, resetAt: now + windowMs });
      return 1;
    }
    cur.count += 1;
    return cur.count;
  }
}

// Default process-local store. Replace with a Redis-backed store in production.
let store = new InMemoryRateLimitStore();
export function setRateLimitStore(s) {
  store = s;
}

// Per-bucket policy. Generation is paid + slow, so keep limits modest.
export const RATE_BUCKETS = {
  generate: { limit: 40, windowMs: 60_000 }, // prompts/images: 40/min/client
  video: { limit: 12, windowMs: 60_000 }, // video starts: 12/min/client (pricier)
  upload: { limit: 30, windowMs: 60_000 }, // image uploads: 30/min/client
};

/** Best-effort client identity from proxy headers (no auth in this app). */
export function clientKey(req) {
  try {
    const h = req.headers;
    const fwd = h.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim();
    return h.get("x-real-ip") || "local";
  } catch {
    return "local";
  }
}

/**
 * Enforce a bucket's limit for the request's client. Throws RateLimitError when
 * exceeded. Fail-open on unexpected internal errors (never block legit traffic
 * because the limiter itself broke).
 */
export async function enforceRateLimit(req, bucketName = "generate") {
  const bucket = RATE_BUCKETS[bucketName] || RATE_BUCKETS.generate;
  let count;
  try {
    const key = `${bucketName}:${clientKey(req)}`;
    count = await store.hit(key, bucket.windowMs);
  } catch {
    return; // fail open
  }
  if (count > bucket.limit) {
    throw new RateLimitError(`rate limit exceeded for bucket "${bucketName}" (${count}/${bucket.limit})`, {
      retryAfterSec: Math.ceil(bucket.windowMs / 1000),
    });
  }
}
