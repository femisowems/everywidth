/**
 * URL normalization for the preview bar.
 *
 * Accepts full URLs, bare domains ("example.com/pricing"), and local dev
 * servers ("localhost:5173", "127.0.0.1:3000", LAN addresses, any
 * host:port). Bare domains get https; local addresses get http, because
 * dev servers rarely serve TLS. Dangerous or unframeable schemes are
 * rejected with a plain-language explanation.
 */

export type NormalizeResult =
  | { ok: true; url: string; host: string; isLocal: boolean }
  | { ok: false; error: string };

const BLOCKED_SCHEME = /^(javascript|data|file|blob|about|chrome|view-source):/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const LOCAL_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?([/?#].*)?$/i;
const HOST_WITH_PORT = /^[^/\s]+:\d+([/?#].*)?$/;

export function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "::1" ||
    /^127\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^192\.168\.\d+\.\d+$/.test(hostname) ||
    /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname)
  );
}

export function normalizeUrl(raw: string): NormalizeResult {
  const value = String(raw ?? "").trim();
  if (!value) {
    return { ok: false, error: "Enter a URL first — or use the built-in demo page." };
  }
  if (BLOCKED_SCHEME.test(value)) {
    return {
      ok: false,
      error: "That scheme can't be previewed. Use an http(s) URL, a bare domain, or localhost.",
    };
  }

  let candidate = value;
  if (!HAS_SCHEME.test(candidate)) {
    const local = LOCAL_HOST.test(candidate) || HOST_WITH_PORT.test(candidate);
    candidate = `${local ? "http" : "https"}://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: "That doesn't parse as a URL. Try example.com, https://your-site.com/page, or localhost:5173.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http and https pages can be previewed in frames." };
  }
  const host = parsed.hostname;
  const looksLikeIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);
  if (host !== "localhost" && !host.includes(".") && !looksLikeIp) {
    return {
      ok: false,
      error: `\u201C${host}\u201D doesn't look like a domain. Try example.com or localhost:3000.`,
    };
  }

  return { ok: true, url: parsed.href, host: parsed.host, isLocal: isLocalHost(host) };
}

/** Short human label for a preview target. */
export function previewLabel(mode: "demo" | "url", url: string): string {
  return mode === "demo" ? "Built-in demo page" : url;
}
