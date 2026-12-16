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
 *   frames. Only a blocked header verdict routes away from it, to
 *   Screenshot mode, instead of showing blank frames.
 * - Screenshot: guided tab capture today (labelled guided, never an
 *   exact device viewport); exact-width images need the headless
 *   service behind POST /api/screenshot, which answers
 *   `service-required` until configured. Screenshots are never faked.
 * - Extension unblock: the optional Everywidth Unblock companion, a
 *   separate local install that strips framing headers only for
 *   sub-frame requests initiated by Everywidth.
 * - Proxy · experimental: gated off by default behind a per-session
 *   toggle. Everywidth ships no open public proxy; the endpoint
 *   answers `endpoint-required`.
 *
 * The verdict comes from the verified embed test list below (checked
 * live Dec 16, 2026) and is refreshed by the SSRF-guarded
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
 * Verified embed test list — checked live Dec 16, 2026, following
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
    fa: "'self' https://x.com https://twitter.com",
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
      source: "verified embed test list · Dec 16, 2026",
      xFrameOptions: known.xfo,
      frameAncestors: known.fa,
      detail:
        known.verdict === "blocked"
          ? `${host} forbids embedding (X-Frame-Options: ${known.xfo}; frame-ancestors: ${known.fa}). Auto route uses Screenshot mode; Extension unblock can preview it live locally.`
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
 * The mode frames actually render in. Auto = Live unless the verdict
 * says the site forbids framing, in which case Screenshot placeholders
 * (with guided capture) replace blank frames.
 */
export function effectiveRouterMode(
  mode: RouterMode,
  preview: "demo" | "url",
  verdict: EmbedVerdict,
): EffectiveMode {
  if (mode !== "auto") return mode;
  if (preview === "url" && verdict === "blocked") return "screenshot";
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
    'Response 503: { error:"service-required" } when headless rendering is not configured — UI falls back to guided capture, never a fake image.',
    "Guards: same SSRF rules as /api/embed-check, queue + cache + rate limit, 30,000px / 60-segment full-page cap, no cookies or credentials forwarded.",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Everywidth Unblock prototype files (downloaded from the panel).     */
/* Scoped to sub-frame requests initiated by Everywidth only.          */
/* ------------------------------------------------------------------ */

export const EXTENSION_VERSION = "0.1.0";

export const EXTENSION_FILES: { filename: string; mime: string; content: string }[] = [
  {
    filename: "manifest.json",
    mime: "application/json",
    content:
      JSON.stringify(
        {
          manifest_version: 3,
          name: "Everywidth Unblock",
          version: EXTENSION_VERSION,
          description:
            "Locally removes framing headers only for sub-frames initiated by Everywidth, so blocked sites can preview live.",
          permissions: ["declarativeNetRequest"],
          host_permissions: ["<all_urls>"],
          declarative_net_request: {
            rule_resources: [{ id: "unblock", enabled: true, path: "rules.json" }],
          },
          content_scripts: [
            {
              matches: [
                "https://everywidth-xi.vercel.app/*",
                "http://localhost/*",
                "http://127.0.0.1/*",
              ],
              js: ["content.js"],
              run_at: "document_start",
            },
          ],
        },
        null,
        2,
      ) + "\n",
  },
  {
    filename: "rules.json",
    mime: "application/json",
    content:
      JSON.stringify(
        [
          {
            id: 1,
            priority: 1,
            action: {
              type: "modifyHeaders",
              responseHeaders: [
                { header: "x-frame-options", operation: "remove" },
                { header: "content-security-policy", operation: "remove" },
              ],
            },
            condition: {
              resourceTypes: ["sub_frame"],
              initiatorDomains: ["everywidth-xi.vercel.app", "localhost", "127.0.0.1"],
            },
          },
        ],
        null,
        2,
      ) + "\n",
  },
  {
    filename: "content.js",
    mime: "text/javascript",
    content: [
      "/* Everywidth Unblock — presence handshake for the Everywidth page. */",
      "(function(){",
      `  var VERSION='${EXTENSION_VERSION}';`,
      "  function announce(){",
      "    document.documentElement.dataset.everywidthUnblock=VERSION;",
      "    window.postMessage({type:'everywidth-unblock:ready',version:VERSION},'*'); /* version only, no data */",
      "  }",
      "  window.addEventListener('message',function(e){",
      "    if(e.source===window&&e.data&&e.data.type==='everywidth-unblock:ping')announce();",
      "  });",
      "  announce();",
      "})();",
      "",
    ].join("\n"),
  },
  {
    filename: "everywidth-unblock-README.md",
    mime: "text/markdown",
    content: [
      "# Everywidth Unblock (prototype)",
      "",
      "Separate companion extension — not part of the Everywidth web page.",
      "It removes X-Frame-Options and Content-Security-Policy response headers",
      "locally in your browser, only for sub-frame requests initiated by",
      "Everywidth (see initiatorDomains in rules.json), so sites that block",
      "embedding can preview live in Everywidth frames.",
      "",
      "## Load unpacked (Chrome / Edge)",
      "1. Put manifest.json, rules.json and content.js in one folder.",
      "2. Open chrome://extensions and enable Developer mode.",
      "3. Load unpacked -> choose the folder.",
      "4. Open Everywidth, choose Extension unblock, reload frames.",
      "",
      "## Scope and limits",
      "- Header stripping happens only on your machine, only for Everywidth frames.",
      "- Removing CSP is broad: narrow host_permissions and initiatorDomains",
      "  before any public release, and review per-site.",
      "- Login/auth flows may still refuse framing or third-party cookies.",
      "- Disable or remove the extension to restore normal browser behaviour.",
      "",
    ].join("\n"),
  },
];
