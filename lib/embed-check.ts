import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

/**
 * Server-side embed header check (GET /api/embed-check).
 *
 * This is the one place Everywidth's server fetches a user-supplied
 * URL, so it is built like an SSRF surface, because it is one:
 *
 * - http/https only, no credentials in the URL, default ports only
 *   (80/443) so the endpoint can't be used to port-scan.
 * - Hostnames are DNS-resolved first and EVERY returned address must
 *   be a public IP — private, loopback, link-local, CGNAT,
 *   benchmarking, documentation, multicast, reserved and
 *   cloud-metadata ranges are rejected, IPv4 and IPv6 alike
 *   (including IPv4-mapped IPv6).
 * - The actual request pins the validated address via a custom DNS
 *   `lookup`, so a rebinding resolver can't swap in a private address
 *   between validation and connect (TLS SNI / Host stay the hostname).
 * - Redirects are followed manually (max 5) and every hop is
 *   re-validated and re-resolved the same way.
 * - Headers only: the response body is never read or returned; the
 *   socket is destroyed as soon as headers arrive. Header size is
 *   capped, each hop times out, and no cookies or credentials are
 *   forwarded.
 *
 * Verdict: DENY/SAMEORIGIN or a frame-ancestors list that excludes
 * Everywidth → blocked; neither header forbidding framing →
 * embeddable; fetch failure, bot wall, or ambiguous headers →
 * unknown. Report-only CSP never blocks and is ignored.
 */

export type EmbedCheckVerdict = "embeddable" | "blocked" | "unknown";

export interface EmbedCheckResult {
  url: string;
  finalUrl: string;
  status: number;
  xFrameOptions: string | null;
  frameAncestors: string | null;
  verdict: EmbedCheckVerdict;
  recommendedMode: "live" | "screenshot";
  checkedAt: string;
}

export class EmbedCheckError extends Error {
  code: string;
  httpStatus: number;
  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export const EMBED_CHECK_TIMEOUT_MS = 5000;
export const EMBED_CHECK_MAX_REDIRECTS = 5;
export const EMBED_CHECK_MAX_HEADER_BYTES = 64 * 1024;
export const DEFAULT_ANCESTOR_ORIGIN = "https://everywidth.starterdev.com";

/* ------------------------------------------------------------------ */
/* IP classification                                                   */
/* ------------------------------------------------------------------ */

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (octets.some((octet) => Number.isNaN(octet) || octet > 255)) return null;
  // Reject leading-zero forms ("0177.0.0.1") — some resolvers read octal.
  if (parts.some((part) => part.length > 1 && part.startsWith("0"))) return null;
  return octets;
}

export function isPublicIpv4(ip: string): boolean {
  const octets = parseIpv4(ip);
  if (!octets) return false;
  const [a, b, c] = octets;
  if (a === 0) return false; // "this host" / software
  if (a === 10) return false; // private
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64/10
  if (a === 127) return false; // loopback
  if (a === 169 && b === 254) return false; // link-local (incl. cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 0 && c === 0) return false; // IETF special registry
  if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return false; // 6to4 relay (deprecated)
  if (a === 192 && b === 168) return false; // private
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // multicast + reserved + broadcast
  return true;
}

/** Expand an IPv6 address to 8 groups, or null if unparseable. */
function expandIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase();
  // IPv4-mapped / compatible tail: ::ffff:1.2.3.4
  const v4Tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (v4Tail) {
    const octets = parseIpv4(v4Tail[1]);
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    value = `${value.slice(0, v4Tail.index)}${hi}:${lo}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parseSide = (side: string): number[] | null => {
    if (side === "") return [];
    const groups = side.split(":").map((group) =>
      /^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN,
    );
    return groups.some((group) => Number.isNaN(group)) ? null : groups;
  };
  const left = parseSide(halves[0]);
  const right = halves.length === 2 ? parseSide(halves[1]) : [];
  if (left === null || right === null) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

export function isPublicIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return false;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  // IPv4-mapped ::ffff:a.b.c.d — judge the embedded IPv4.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return isPublicIpv4(`${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`);
  }
  if (groups.every((group) => group === 0)) return false; // :: unspecified
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) {
    return false; // ::1 loopback
  }
  if ((g0 & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((g0 & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((g0 & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  if (g0 === 0x2001 && g1 === 0x0db8) return false; // documentation
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return false; // 100::/64 discard
  if (g0 === 0x0064 && g1 === 0xff9b) return false; // NAT64 well-known prefix
  if (g0 === 0x2002) return false; // 6to4 — embedded IPv4 could be private
  if (g0 === 0x2001 && g1 === 0x0000) return false; // Teredo
  // Only global unicast 2000::/3 is public.
  if ((g0 & 0xe000) !== 0x2000) return false;
  return true;
}

export function isPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return isPublicIpv4(ip);
  if (kind === 6) return isPublicIpv6(ip);
  return false;
}

/* ------------------------------------------------------------------ */
/* URL validation                                                      */
/* ------------------------------------------------------------------ */

/**
 * Syntactic validation (no DNS). Throws EmbedCheckError with a stable
 * code; returns the parsed URL.
 */
export function validateEmbedUrl(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new EmbedCheckError("invalid-url", "That doesn't parse as a URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new EmbedCheckError("unsupported-scheme", "Only http and https URLs can be checked.");
  }
  if (parsed.username || parsed.password) {
    throw new EmbedCheckError("credentials-not-allowed", "URLs with embedded credentials are not checked.");
  }
  const defaultPort = parsed.protocol === "https:" ? "443" : "80";
  if (parsed.port && parsed.port !== defaultPort) {
    throw new EmbedCheckError(
      "nonstandard-port",
      "Only default ports (80/443) are checked — the header check must not double as a port scanner.",
    );
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    throw new EmbedCheckError("private-host", "Local and internal hosts are not checked server-side.");
  }
  if (isIP(host)) {
    if (!isPublicIp(host)) {
      throw new EmbedCheckError("private-address", "That address is not a public IP.");
    }
  } else if (!host.includes(".")) {
    throw new EmbedCheckError("invalid-host", "That hostname doesn't look like a public domain.");
  }
  parsed.hash = "";
  return parsed;
}

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

export const defaultResolver: Resolver = async (hostname) => {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => ({ address: record.address, family: record.family }));
};

/**
 * Validate + resolve; every address must be public. Returns the
 * validated addresses so the request can pin one (anti-rebinding).
 */
export async function assertPublicUrl(
  raw: string,
  resolve: Resolver = defaultResolver,
): Promise<{ url: URL; addresses: ResolvedAddress[] }> {
  const url = validateEmbedUrl(raw);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    return { url, addresses: [{ address: host, family: isIP(host) }] };
  }
  let addresses: ResolvedAddress[];
  try {
    addresses = await resolve(host);
  } catch {
    throw new EmbedCheckError("dns-failed", `Could not resolve ${host}.`, 502);
  }
  if (addresses.length === 0) {
    throw new EmbedCheckError("dns-failed", `Could not resolve ${host}.`, 502);
  }
  if (addresses.some((entry) => !isPublicIp(entry.address))) {
    throw new EmbedCheckError(
      "private-address",
      `${host} resolves to a non-public address, so it is not checked server-side.`,
    );
  }
  return { url, addresses };
}

/* ------------------------------------------------------------------ */
/* Verdict from headers                                                */
/* ------------------------------------------------------------------ */

/** Extract frame-ancestors source lists, one per enforcing CSP policy. */
export function parseFrameAncestors(cspValues: string[]): string[][] {
  const policies: string[][] = [];
  for (const value of cspValues) {
    for (const directive of value.split(";")) {
      const tokens = directive.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 0 && tokens[0].toLowerCase() === "frame-ancestors") {
        policies.push(tokens.slice(1));
      }
    }
  }
  return policies;
}

function hostMatches(pattern: string, host: string): boolean {
  const wanted = pattern.toLowerCase();
  const actual = host.toLowerCase();
  if (wanted.startsWith("*.")) {
    const suffix = wanted.slice(1); // ".example.com"
    return actual.length > suffix.length && actual.endsWith(suffix);
  }
  return wanted === actual;
}

/** Does one frame-ancestors source list allow `ancestor` to embed `target`? */
function sourceListAllows(
  sources: string[],
  ancestor: URL,
  target: URL,
): "allow" | "deny" | "unknown" {
  const meaningful = sources.filter((source) => source.toLowerCase() !== "'none'");
  if (meaningful.length === 0) return "deny"; // 'none' alone (or empty)
  let sawUnknown = false;
  for (const rawSource of meaningful) {
    const source = rawSource.trim();
    const lower = source.toLowerCase();
    if (source === "*") return "allow";
    if (lower === "'self'") {
      if (ancestor.origin === target.origin) return "allow";
      continue;
    }
    if (lower.startsWith("'")) {
      // 'unsafe-inline' etc. are meaningless here; ignore.
      continue;
    }
    // Scheme source: "https:"
    if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) {
      if (ancestor.protocol === lower) return "allow";
      continue;
    }
    // Host source: [scheme://]host[:port][/path]
    const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/:]+)(?::(\d+|\*))?(?:\/.*)?$/i.exec(source);
    if (!match) {
      sawUnknown = true;
      continue;
    }
    const [, scheme, hostPattern, port] = match;
    if (scheme && ancestor.protocol !== `${scheme.toLowerCase()}:`) continue;
    if (!scheme && target.protocol === "https:" && ancestor.protocol !== "https:") {
      // A schemeless host source on an https page only matches https
      // ancestors (scheme upgrade rules); http ancestor is denied.
      continue;
    }
    if (!hostMatches(hostPattern, ancestor.hostname)) continue;
    if (port && port !== "*") {
      const ancestorPort =
        ancestor.port || (ancestor.protocol === "https:" ? "443" : "80");
      if (ancestorPort !== port) continue;
    }
    return "allow";
  }
  return sawUnknown ? "unknown" : "deny";
}

export function verdictFromHeaders(input: {
  xFrameOptions: string | null;
  contentSecurityPolicy: string[];
  ancestorOrigin: string;
  targetUrl: string;
}): EmbedCheckVerdict {
  let ancestor: URL;
  let target: URL;
  try {
    ancestor = new URL(input.ancestorOrigin);
    target = new URL(input.targetUrl);
  } catch {
    return "unknown";
  }

  // Enforcing CSP frame-ancestors wins over X-Frame-Options in modern
  // browsers; with several policies, every one must allow framing.
  const policies = parseFrameAncestors(input.contentSecurityPolicy);
  if (policies.length > 0) {
    let sawUnknown = false;
    for (const sources of policies) {
      const result = sourceListAllows(sources, ancestor, target);
      if (result === "deny") return "blocked";
      if (result === "unknown") sawUnknown = true;
    }
    return sawUnknown ? "unknown" : "embeddable";
  }

  const xfo = (input.xFrameOptions ?? "").trim().toLowerCase();
  if (!xfo) return "embeddable";
  const values = xfo.split(",").map((value) => value.trim()).filter(Boolean);
  for (const value of values) {
    if (value === "deny") return "blocked";
    if (value === "sameorigin") {
      return ancestor.origin === target.origin ? "embeddable" : "blocked";
    }
    if (value.startsWith("allow-from")) {
      const allowed = value.slice("allow-from".length).trim();
      try {
        return new URL(allowed).origin === ancestor.origin ? "embeddable" : "blocked";
      } catch {
        return "unknown";
      }
    }
  }
  return "unknown";
}

/* ------------------------------------------------------------------ */
/* Header fetch (pinned address, headers only)                         */
/* ------------------------------------------------------------------ */

export interface HeaderResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
}

export type HeaderFetcher = (
  url: URL,
  addresses: ResolvedAddress[],
  timeoutMs: number,
) => Promise<HeaderResponse>;

/**
 * GET with the validated IP pinned through a custom `lookup`, so DNS
 * rebinding between validation and connect cannot redirect the
 * request to a private address. Resolves on headers; the body is
 * never read.
 */
export const pinnedHeaderFetcher: HeaderFetcher = (url, addresses, timeoutMs) =>
  new Promise((resolve, reject) => {
    const pinned = addresses[0];
    const isHttps = url.protocol === "https:";
    const requestFn = isHttps ? httpsRequest : httpRequest;
    const req = requestFn(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        servername: isHttps && !isIP(url.hostname) ? url.hostname : undefined,
        lookup: (_hostname, options, callback) => {
          if ((options as { all?: boolean })?.all) {
            callback(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            callback(null, pinned.address, pinned.family);
          }
        },
        headers: {
          "user-agent": "Everywidth embed-check (+https://everywidth.starterdev.com)",
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "identity",
          connection: "close",
        },
      },
      (res) => {
        const headers = res.headers as Record<string, string | string[] | undefined>;
        const status = res.statusCode ?? 0;
        // Headers only: destroy before any body is read.
        res.destroy();
        req.destroy();
        resolve({ status, headers });
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new EmbedCheckError("timeout", "The site took too long to answer.", 504));
    });
    req.on("error", (error) => reject(error));
    req.end();
  });

function headerValues(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string[] {
  const value = headers[name];
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function headerBytes(headers: Record<string, string | string[] | undefined>): number {
  let total = 0;
  for (const [name, value] of Object.entries(headers)) {
    total += name.length + 2;
    if (Array.isArray(value)) total += value.reduce((sum, item) => sum + item.length + 2, 0);
    else if (value) total += value.length;
  }
  return total;
}

export interface EmbedCheckDeps {
  resolve?: Resolver;
  fetchHeaders?: HeaderFetcher;
  ancestorOrigin?: string;
  timeoutMs?: number;
  maxRedirects?: number;
}

/**
 * Full check: validate, resolve, fetch headers, follow redirects
 * (re-validating every hop), and compute the verdict. Throws
 * EmbedCheckError for refused URLs; network/bot-wall outcomes return
 * an `unknown` verdict instead of throwing, so the UI can label them.
 */
export async function checkEmbed(
  rawUrl: string,
  deps: EmbedCheckDeps = {},
): Promise<EmbedCheckResult> {
  const resolve = deps.resolve ?? defaultResolver;
  const fetchHeaders = deps.fetchHeaders ?? pinnedHeaderFetcher;
  const ancestorOrigin = deps.ancestorOrigin ?? DEFAULT_ANCESTOR_ORIGIN;
  const timeoutMs = deps.timeoutMs ?? EMBED_CHECK_TIMEOUT_MS;
  const maxRedirects = deps.maxRedirects ?? EMBED_CHECK_MAX_REDIRECTS;
  const checkedAt = new Date().toISOString();
  const deadline = Date.now() + timeoutMs * (maxRedirects + 1);

  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const { url, addresses } = await assertPublicUrl(current, resolve);
    const remaining = Math.max(250, Math.min(timeoutMs, deadline - Date.now()));
    let response: HeaderResponse;
    try {
      response = await fetchHeaders(url, addresses, remaining);
    } catch (error) {
      if (error instanceof EmbedCheckError && error.code === "timeout") {
        return unknownResult(rawUrl, url.href, 0, checkedAt);
      }
      return unknownResult(rawUrl, url.href, 0, checkedAt);
    }

    if (headerBytes(response.headers) > EMBED_CHECK_MAX_HEADER_BYTES) {
      return unknownResult(rawUrl, url.href, response.status, checkedAt);
    }

    const location = headerValues(response.headers, "location")[0];
    if ([301, 302, 303, 307, 308].includes(response.status) && location) {
      if (hop === maxRedirects) {
        return unknownResult(rawUrl, url.href, response.status, checkedAt);
      }
      try {
        current = new URL(location, url).href;
      } catch {
        return unknownResult(rawUrl, url.href, response.status, checkedAt);
      }
      continue;
    }

    const xfoValues = headerValues(response.headers, "x-frame-options");
    const cspValues = headerValues(response.headers, "content-security-policy");
    const frameAncestors = parseFrameAncestors(cspValues)
      .map((sources) => sources.join(" "))
      .join(" | ");
    // Bot walls / auth / server errors don't prove framing policy.
    const verdict =
      response.status >= 200 && response.status < 400
        ? verdictFromHeaders({
            xFrameOptions: xfoValues.join(", ") || null,
            contentSecurityPolicy: cspValues,
            ancestorOrigin,
            targetUrl: url.href,
          })
        : "unknown";
    return {
      url: rawUrl,
      finalUrl: url.href,
      status: response.status,
      xFrameOptions: xfoValues.join(", ") || null,
      frameAncestors: frameAncestors || null,
      verdict,
      recommendedMode: verdict === "blocked" ? "screenshot" : "live",
      checkedAt,
    };
  }
  return unknownResult(rawUrl, current, 0, checkedAt);
}

function unknownResult(
  url: string,
  finalUrl: string,
  status: number,
  checkedAt: string,
): EmbedCheckResult {
  return {
    url,
    finalUrl,
    status,
    xFrameOptions: null,
    frameAncestors: null,
    verdict: "unknown",
    recommendedMode: "live",
    checkedAt,
  };
}

/* ------------------------------------------------------------------ */
/* Brief per-instance cache (headers change rarely; be polite).        */
/* ------------------------------------------------------------------ */

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map<string, { expires: number; result: EmbedCheckResult }>();

export function cachedEmbedCheck(key: string): EmbedCheckResult | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.result;
}

export function storeEmbedCheck(key: string, result: EmbedCheckResult): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, result });
}
