/**
 * EOD blocked-sites fixes (Dec 17, 2026).
 *
 * The 10 sites below were re-verified live on Dec 17, 2026 at 18:33 UTC
 * (following redirects, reading X-Frame-Options plus the enforcing CSP
 * frame-ancestors on each final response) and all still send
 * framing-block headers. Live iframe cannot be fixed from a normal web
 * page for these sites — the browser enforces those headers before any
 * page code runs. "Working" therefore means each site has a real,
 * labelled route in Everywidth, not fake live frames.
 *
 * Two routes are easy to confuse, so they are named unambiguously
 * everywhere (UI, docs, capture notes):
 *
 * - Screenshot / headless service (#3): a server renders the page in
 *   headless Chromium at exact device widths and returns images.
 *   No user scrolling, no tab sharing. Until that service is
 *   configured, POST /api/screenshot answers `service-required` and
 *   no image is faked.
 * - Guided tab capture (#4): you open the real site in another
 *   tab/window and scroll it yourself; Everywidth stitches the
 *   segments you capture and shows/exports one image (PNG/JPG/WebP/
 *   PDF). It does NOT live-render that tab inside every device frame
 *   simultaneously — frames stay labelled placeholders and the image
 *   is at that tab's own size, not exact device viewports.
 */

export const BLOCKED_SITES_CHECKED_AT = "Dec 17, 2026 · 18:33 UTC";

export interface BlockedFix {
  n: number;
  title: string;
  body: string;
  status: string;
  statusKind: "ok" | "warn" | "later";
}

export const BLOCKED_FIXES: BlockedFix[] = [
  {
    n: 1,
    title: "Live iframe",
    body: "Default for embeddable sites, localhost and staging — exact CSS viewports, real interaction. The 10 sites below are the ones this cannot fix: their headers forbid framing and the browser enforces that before any page code runs.",
    status: "Working",
    statusKind: "ok",
  },
  {
    n: 2,
    title: "Header check + Why?",
    body: "Verdict from the verified list or the SSRF-guarded /api/embed-check. No popup: with Unblock detected the site loads live; without it, a small Why? on affected frames opens the plain-language explanation with exact headers and alternatives.",
    status: "Working",
    statusKind: "ok",
  },
  {
    n: 3,
    title: "Screenshot / headless service — server-rendered, no scrolling",
    body: "A server renders the page in headless Chromium at exact device widths (full-page included) and returns images — you do not scroll anything and you do not share a tab. That service is not configured on this deployment yet: POST /api/screenshot (SSRF guards, queue, cache, rate limit, 20s timeout, 30,000px max height, PNG/JPG/WebP/PDF) answers service-required instead of faking images.",
    status: "Service pending — never faked",
    statusKind: "warn",
  },
  {
    n: 4,
    title: "Guided tab capture — you scroll the real tab",
    body: "You open the real site in another tab/window, share that tab, and scroll it yourself one screen at a time; Everywidth stitches the segments you capture and shows/exports one image (PNG/JPG/WebP/PDF), labelled guided. It does not live-render that tab inside every device frame simultaneously — the frames stay labelled placeholders and the image is at that tab's own size, not exact device viewports.",
    status: "Working today",
    statusKind: "ok",
  },
  {
    n: 5,
    title: "Everywidth extension (standalone)",
    body: "The true live preview for blocked sites — now standalone v0.3.11: preview the current tab at every width from the popup, right-click or Alt+Shift+E, quick-check in the side panel, sweep breakpoints, sync scroll, screenshot (visible + full-page, silent in Everywidth), share/export, plus a privacy pack for same-profile sessions. Header stripping is local and scoped — session rule per open surface plus Everywidth web frames, and (opt-in, off by default) sub-frames initiated by other preview-tool origins you enable, e.g. responsivetesttool.com, with no UI injected there — generic for any http/https site (10 below are only the test matrix), top-level browsing untouched, no credentials handled. Download everywidth-unblock.zip (v0.3.11) from Help or the GitHub Release, unzip, load unpacked via chrome://extensions → Developer mode. Here, Auto detects it silently; standalone, no Everywidth tab is needed. Not in mobile Chrome/Safari — desktop Chrome/Edge/Brave; Firefox build still needed.",
    status: "Standalone v0.3.11",
    statusKind: "warn",
  },
  {
    n: 6,
    title: "Proxy · experimental",
    body: "Server-side fetch-and-rewrite stays gated off behind a per-session toggle: strict allowlist, SSRF guards, timeouts, size caps, no cookie/credential forwarding, no auth/checkout. No open public proxy, ever.",
    status: "Gated off",
    statusKind: "warn",
  },
  {
    n: 7,
    title: "Open original / staging / localhost",
    body: "Always available. For your own sites, relax the framing headers on staging or your dev server and Live iframe just works — wakewater.com below is exactly that case.",
    status: "Working",
    statusKind: "ok",
  },
  {
    n: 8,
    title: "Desktop app",
    body: "Later, only if needed: a native shell removes extension limits entirely, at install/maintenance cost. Not required for today's routes.",
    status: "Later if needed",
    statusKind: "later",
  },
];

export interface BlockedSite {
  host: string;
  url: string;
  xFrameOptions: string;
  frameAncestors: string;
  /** Per-site caveat for the screenshot/guided route. */
  screenshotNote: string;
  /** Per-site caveat for the extension route. */
  extensionNote: string;
  /** Per-site caveat for the gated proxy. */
  proxyNote: string;
}

const GUIDED_TODAY =
  "Guided tab capture ✓ today — you scroll the real tab in another tab/window, Everywidth stitches and exports PNG/JPG/WebP/PDF (not live in every frame). Exact device widths need the server-rendered headless service (#3, no user scrolling) — still service-required, never faked.";
const EXTENSION_TODAY =
  "Standalone v0.3.11 ✓ load-unpacked, session-scoped to its own surfaces + Everywidth web frames (+ opt-in preview-tool presets).";
const PROXY_GATED = "Gated experimental, off — no open public proxy.";

export const BLOCKED_SITES: BlockedSite[] = [
  {
    host: "github.com",
    url: "https://github.com/",
    xFrameOptions: "deny",
    frameAncestors: "'none'",
    screenshotNote: `${GUIDED_TODAY} Public pages capture well; private repos/login are not captured by a service and guided capture only sees your tab.`,
    extensionNote: `${EXTENSION_TODAY} Best live route. Public pages should load; sign-in may still refuse third-party framing/cookies.`,
    proxyNote: `${PROXY_GATED} Login and private content stay out of any proxy — no credential forwarding.`,
  },
  {
    host: "google.com",
    url: "https://www.google.com/",
    xFrameOptions: "SAMEORIGIN",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Search home captures; consent screens and bot checks may be what renders instead.`,
    extensionNote: `${EXTENSION_TODAY} Live framing possible once headers are stripped locally; Google sign-in may still refuse.`,
    proxyNote: `${PROXY_GATED} Bot/consent walls make proxy results unreliable.`,
  },
  {
    host: "wakewater.com",
    url: "https://wakewater.com/",
    xFrameOptions: "DENY",
    frameAncestors: "'none'",
    screenshotNote: `${GUIDED_TODAY} Public marketing pages capture cleanly — good visual-QA candidate.`,
    extensionNote: `${EXTENSION_TODAY} Live preview should work; but the real fix is yours: relax framing headers on your own server/staging and Live iframe works for everyone.`,
    proxyNote: `${PROXY_GATED} Unnecessary — you control this site's headers.`,
  },
  {
    host: "youtube.com",
    url: "https://www.youtube.com/",
    xFrameOptions: "SAMEORIGIN",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Static layout only — no playback in an image. Use a video's embed URL for live playable frames.`,
    extensionNote: `${EXTENSION_TODAY} Homepage framing possible locally; playback/DRM and sign-in may still limit it.`,
    proxyNote: `${PROXY_GATED} Playback, cookies and bot checks break under proxying.`,
  },
  {
    host: "facebook.com",
    url: "https://www.facebook.com/",
    xFrameOptions: "DENY",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Usually the login wall — that is the honest public view.`,
    extensionNote: `${EXTENSION_TODAY} Depends on your session cookies in a third-party frame; expect login prompts.`,
    proxyNote: `${PROXY_GATED} Login-walled; never forward credentials to a proxy.`,
  },
  {
    host: "instagram.com",
    url: "https://www.instagram.com/",
    xFrameOptions: "DENY",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Login wall / limited public view is what renders.`,
    extensionNote: `${EXTENSION_TODAY} Session-cookie dependent; expect login prompts in frames.`,
    proxyNote: `${PROXY_GATED} Login-walled and bot-checked.`,
  },
  {
    host: "x.com",
    url: "https://x.com/",
    xFrameOptions: "SAMEORIGIN",
    frameAncestors:
      "'self' https://x.com https://x.com:443 https://twitter.com https://twitter.com:443",
    screenshotNote: `${GUIDED_TODAY} Login/bot wall is the likely public render.`,
    extensionNote: `${EXTENSION_TODAY} Framing possible locally; login and bot checks may still intervene.`,
    proxyNote: `${PROXY_GATED} Bot checks make proxy output unreliable.`,
  },
  {
    host: "linkedin.com",
    url: "https://www.linkedin.com/",
    xFrameOptions: "sameorigin",
    frameAncestors:
      "'self' *.www.linkedin.com:* (apex linkedin.com: SAMEORIGIN bot-challenge page)",
    screenshotNote: `${GUIDED_TODAY} Bot challenge / login wall is the likely render — labelled, not hidden.`,
    extensionNote: `${EXTENSION_TODAY} Framing possible locally; challenge and login flows may still refuse.`,
    proxyNote: `${PROXY_GATED} Bot-checked; no credential forwarding.`,
  },
  {
    host: "netflix.com",
    url: "https://www.netflix.com/",
    xFrameOptions: "DENY",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Marketing/login pages capture; video itself is DRM-protected and will not appear in screenshots.`,
    extensionNote: `${EXTENSION_TODAY} Pages may frame locally; DRM playback in a frame is not expected to work.`,
    proxyNote: `${PROXY_GATED} DRM and login rule proxying out.`,
  },
  {
    host: "apple.com",
    url: "https://www.apple.com/",
    xFrameOptions: "SAMEORIGIN",
    frameAncestors: "(none)",
    screenshotNote: `${GUIDED_TODAY} Public marketing pages capture cleanly at every width — ideal Screenshot-mode QA.`,
    extensionNote: `${EXTENSION_TODAY} Live preview should work well for public pages.`,
    proxyNote: `${PROXY_GATED} Works in principle for public pages, still gated — Screenshot/Extension are safer.`,
  },
];
