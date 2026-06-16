import "server-only";
import { lookup } from "dns/promises";
import net from "net";
import { SecurityError } from "./errors";

/**
 * SSRF guard for outbound fetches of URLs that may be user-influenced
 * (character.imageUrl, video request imageUrl, any remote asset download).
 *
 * Policy:
 *   - Only http/https.
 *   - Host must be in ALLOWED_OUTBOUND_HOSTS (known provider/CDN hosts).
 *   - The host's resolved IP(s) must not be private/loopback/link-local/reserved
 *     — blocks DNS-rebinding to internal targets and cloud metadata endpoints.
 *
 * Local/relative storage paths (no scheme) bypass this — they never hit fetch().
 */

export const ALLOWED_OUTBOUND_HOSTS = new Set([
  "api.evolink.ai",
  "files-api.evolink.ai",
  "api.imgbb.com",
  "i.ibb.co",
  "ibb.co",
  "api.dev.runwayml.com",
  "api.runwayml.com",
  "api.klingai.com",
  "generativelanguage.googleapis.com",
  "storage.googleapis.com",
]);

function fail(reason) {
  throw new SecurityError(reason, {
    code: "SSRF_BLOCKED",
    safeMessage: "That image source isn't allowed.",
  });
}

// IPv4/IPv6 ranges that must never be fetched from a user-influenced URL.
function isBlockedIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10) return true; // 10/8 private
    if (a === 127) return true; // loopback
    if (a === 0) return true; // "this" network
    if (a === 169 && b === 254) return true; // link-local + cloud metadata (169.254.169.254)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12 private
    if (a === 192 && b === 168) return true; // 192.168/16 private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::") return true; // loopback / unspecified
    if (v.startsWith("fe80")) return true; // link-local
    if (v.startsWith("fc") || v.startsWith("fd")) return true; // unique-local fc00::/7
    if (v.startsWith("::ffff:")) {
      // IPv4-mapped — re-check the embedded v4
      const v4 = v.split(":").pop();
      if (net.isIPv4(v4)) return isBlockedIp(v4);
    }
    return false;
  }
  return true; // not a recognisable IP → reject
}

/**
 * Throw unless `url` is a safe, allowlisted outbound target.
 * @param {string} url
 * @param {object} [opts]
 * @param {Set<string>|string[]} [opts.allowHosts] override the default allowlist
 */
export async function assertSafeOutboundUrl(url, opts = {}) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail(`unparseable url: ${url}`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    fail(`disallowed protocol: ${parsed.protocol}`);
  }

  const allow = opts.allowHosts
    ? opts.allowHosts instanceof Set
      ? opts.allowHosts
      : new Set(opts.allowHosts)
    : ALLOWED_OUTBOUND_HOSTS;

  const host = parsed.hostname.toLowerCase();
  if (!allow.has(host)) fail(`host not in allowlist: ${host}`);

  // If the host is a literal IP, check it directly; else resolve and check all.
  if (net.isIP(host)) {
    if (isBlockedIp(host)) fail(`blocked ip literal: ${host}`);
    return true;
  }

  let records;
  try {
    records = await lookup(host, { all: true });
  } catch {
    fail(`dns resolution failed: ${host}`);
  }
  for (const r of records) {
    if (isBlockedIp(r.address)) fail(`host ${host} resolves to blocked ip ${r.address}`);
  }
  return true;
}

/** True if the value is a remote URL (has http/https scheme). */
export function isRemoteUrl(pathOrUrl) {
  return typeof pathOrUrl === "string" && /^https?:\/\//i.test(pathOrUrl);
}
