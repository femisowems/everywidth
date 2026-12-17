/**
 * Hybrid preview router.
 *
 * No single mode fixes every site: browsers enforce X-Frame-Options /
 * CSP frame-ancestors before page code runs, and no script, service
 * worker, or fetch trick in a normal web page can override that for an
 * arbitrary cross-origin site. Everywidth therefore routes instead of
 * pretending:
 *
 * - Auto route (default) starts from Live iframe — embeddable sites,
 *   localhost, staging copies and the demo load as real interactive
 *   frames. A blocked header verdict routes silently to Extension
 *   unblock when the companion is detected (just a small "Unblock on"
 *   pill — no popup, toast or confirmation), otherwise to Screenshot
 *   placeholders with a small Why? / Get Unblock affordance.
 * - Screenshot / headless service (#3): a server renders exact device
 *   widths in headless Chromium and returns images — no user
 *   scrolling, no tab sharing. Behind POST /api/screenshot, which
 *   answers `service-required` until configured; never faked. This
 *   is the route that works best on mobile (images in frames,
 *   export/share from the phone).
 * - Guided tab capture (#4): you open the real site in another
 *   tab/window and scroll it yourself; Everywidth stitches the
 *   segments and shows/exports one image. It does NOT live-render
 *   that tab inside every device frame simultaneously. Limited on
 *   mobile (tab switching / display-capture support); desktop
 *   Chrome is usually recommended.
 * - Extension unblock: the optional Everywidth Unblock companion, a
 *   separate local install that strips framing headers only for
 *   sub-frame requests initiated by Everywidth.
 * - Proxy · experimental: gated off by default behind a per-session
 *   toggle. Everywidth ships no open public proxy; the endpoint
 *   answers `endpoint-required`.
 *
 * The verdict comes from the verified embed test list below (checked
 * live Dec 16, 2026; the 10 blocked sites re-verified Dec 17, 2026
 * at 18:33 UTC — see lib/blocked-sites.ts) and is refreshed by the SSRF-guarded
 * GET /api/embed-check endpoint when the user taps Check headers — or
 * automatically when a URL outside the verified list is previewed.
 */

import type { RouterMode } from "./types";

export type { RouterMode };
export type EffectiveMode = Exclude<RouterMode, "auto">;
export type EmbedVerdict = "embeddable" | "blocked" | "unknown" | "demo";

export const ROUTER_MODES: RouterMode[] = [
  "auto",
  "live",
  "screenshot",
  "extension",
  "proxy",
];

export function isRouterMode(value: unknown): value is RouterMode {
  return (
    value === "auto" ||
    value === "live" ||
    value === "screenshot" ||
    value === "extension" ||
    value === "proxy"
  );
}

export function routerModeLabel(mode: RouterMode): string {
  return {
    auto: "Auto route",
    live: "Live iframe",
    screenshot: "Screenshot",
    extension: "Extension unblock",
    proxy: "Proxy · experimental",
  }[mode];
}

export interface RouterVerdict {
  status: EmbedVerdict;
  /** Where the verdict came from, shown next to it. */
  source: string;
  xFrameOptions: string;
  frameAncestors: string;
  detail: string;
}

/**
 * Verified embed test list — checked live Dec 16, 2026 (10 blocked
 * sites re-verified Dec 17, 2026 at 18:33 UTC), following
 * redirects and reading X-Frame-Options plus the enforcing CSP
 * frame-ancestors on each final response. Headers can change at any
 * time and are per-page, so Check headers (the live endpoint) always
 * wins over this list.
 */
export const EMBED_KNOWN: Record<
  string,
  { verdict: "embeddable" | "blocked"; xfo: string; fa: string }
> = {
  "example.com": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "starterdev.com": {
    verdict: "embeddable",
    xfo: "(none)",
    fa: "(none — CSP is upgrade-insecure-requests only)",
  },
  "everywidth.starterdev.com": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "everywidth-xi.vercel.app": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "en.wikipedia.org": {
    verdict: "embeddable",
    xfo: "(none)",
    fa: "(none enforcing; report-only only)",
  },
  "archive.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "nodejs.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "react.dev": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "rust-lang.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "www.rust-lang.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "openlibrary.org": { verdict: "embeddable", xfo: "(none)", fa: "(none enforcing)" },
  "gutenberg.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "www.gutenberg.org": { verdict: "embeddable", xfo: "(none)", fa: "(none)" },
  "github.com": { verdict: "blocked", xfo: "deny", fa: "'none'" },
  "google.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
  "www.google.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
  "wakewater.com": { verdict: "blocked", xfo: "DENY", fa: "'none'" },
  "youtube.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
  "www.youtube.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
  "facebook.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "www.facebook.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "instagram.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "www.instagram.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "x.com": {
    verdict: "blocked",
    xfo: "SAMEORIGIN",
    fa: "'self' https://x.com https://x.com:443 https://twitter.com https://twitter.com:443",
  },
  "linkedin.com": {
    verdict: "blocked",
    xfo: "sameorigin",
    fa: "'self' *.www.linkedin.com:*",
  },
  "www.linkedin.com": {
    verdict: "blocked",
    xfo: "sameorigin",
    fa: "'self' *.www.linkedin.com:*",
  },
  "netflix.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "www.netflix.com": { verdict: "blocked", xfo: "DENY", fa: "(none)" },
  "apple.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
  "www.apple.com": { verdict: "blocked", xfo: "SAMEORIGIN", fa: "(none)" },
};

/** Local / staging addresses never need a server header check. */
export function isLocalRouterHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

export function demoVerdict(): RouterVerdict {
  return {
    status: "demo",
    source: "built-in demo",
    xFrameOptions: "",
    frameAncestors: "",
    detail: "Built-in demo page — live frames, scroll sync and rendered capture all work.",
  };
}

/** Instant verdict from the verified list / local rules (no network). */
export function knownVerdict(url: string): RouterVerdict {
  if (!url) return demoVerdict();
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return {
      status: "unknown",
      source: "unparseable URL",
      xFrameOptions: "",
      frameAncestors: "",
      detail: "That URL could not be parsed for a header verdict. Auto route tries Live iframe first.",
    };
  }
  if (isLocalRouterHost(host)) {
    return {
      status: "embeddable",
      source: "local address",
      xFrameOptions: "",
      frameAncestors: "",
      detail: `${host} is a local/staging address — Live iframe is the right mode. If frames stay blank, relax framing headers on your dev server.`,
    };
  }
  const known = EMBED_KNOWN[host];
  if (known) {
    return {
      status: known.verdict,
      source: "verified embed test list · re-verified Dec 17, 2026",
      xFrameOptions: known.xfo,
      frameAncestors: known.fa,
      detail:
        known.verdict === "blocked"
          ? `${host} forbids embedding (X-Frame-Options: ${known.xfo}; frame-ancestors: ${known.fa}). Auto loads it live via Unblock when the extension is detected, otherwise Screenshot mode.`
          : `${host} allows embedding (X-Frame-Options: ${known.xfo}; frame-ancestors: ${known.fa}). Live iframe frames should load.`,
    };
  }
  return {
    status: "unknown",
    source: "not in verified list",
    xFrameOptions: "",
    frameAncestors: "",
    detail: `${host} hasn't been header-checked yet. Auto route tries Live iframe first while Check headers asks the server — switch to Screenshot or Extension unblock if frames stay blank.`,
  };
}

/**
 * The mode frames actually render in. Auto = Live, except a blocked
 * verdict: live via Extension unblock when the companion is detected
 * (silently — the extension just unblocks), Screenshot placeholders
 * when it is not.
 */
export function effectiveRouterMode(
  mode: RouterMode,
  preview: "demo" | "url",
  verdict: EmbedVerdict,
  extensionDetected = false,
): EffectiveMode {
  if (mode !== "auto") return mode;
  if (preview === "url" && verdict === "blocked") {
    return extensionDetected ? "extension" : "screenshot";
  }
  return "live";
}

export function nextRouterMode(mode: RouterMode): RouterMode {
  const index = ROUTER_MODES.indexOf(mode);
  return ROUTER_MODES[(index + 1) % ROUTER_MODES.length];
}

/** Screenshot service contract, copyable from the router panel. */
export function screenshotContract(url: string): string {
  return [
    "POST /api/screenshot",
    "Content-Type: application/json",
    "",
    JSON.stringify(
      {
        url: url || "https://wakewater.com/",
        viewports: [
          { w: 402, h: 874 },
          { w: 820, h: 1180 },
          { w: 1440, h: 900 },
        ],
        fullPage: true,
        format: "png",
      },
      null,
      2,
    ),
    "",
    "Response 200: { images:[{viewport:{w,h},url,width,height,fullHeight}], checkedAt }",
    "Server-rendered at exact device widths — no user scrolling, no tab sharing. Works best on mobile: images land in frames for export/share.",
    'Response 503: { error:"service-required" } when headless rendering is not configured — UI falls back to guided tab capture (you scroll the real tab in another tab/window; Everywidth stitches — not live in every frame), never a fake image.',
    "Guards: same SSRF rules as /api/embed-check (private/metadata IPs refused, redirects re-validated), queue with per-IP rate limit, short cache per URL+viewport+format, 20s render timeout, exact device widths, full-page scroll+stitch with 30,000px / 60-segment max-height cap, PNG/JPG/WebP/PDF output, no cookies or credentials forwarded, login/bot walls returned as labelled failures — never fake images.",
  ].join("\n");
}

/* Everywidth Unblock package lives in lib/extension.ts (MV3 manifest,
   icons, popup/options, scoped rules, handshake, zip entries). */
export {
  EXTENSION_FILES,
  EXTENSION_VERSION,
  extensionZipEntries,
} from "./extension";
