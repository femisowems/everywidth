<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme-header-dark.svg">
  <img alt="Everywidth" src="assets/readme-header-light.svg" width="372">
</picture>

**See your site at every width.**

Phones, tablets, laptops and desktops at exact CSS viewport sizes, side by side.

![price: free](https://img.shields.io/badge/price-free-2e7d46)
![account: none](https://img.shields.io/badge/account-none-6d28d9)
![viewports: 320–2560px](https://img.shields.io/badge/viewports-320%E2%80%932560px-6d28d9)
![stack: Next.js · TypeScript](https://img.shields.io/badge/stack-Next.js_%C2%B7_TypeScript-6d28d9)

[Live workspace](https://everywidth-xi.vercel.app) ·
[Download Everywidth Unblock v0.3.1 extension (.zip)](https://github.com/femisowems/everywidth/releases/tag/v0.3.1)

</div>

> **Wordmark:** one word, one text unit — “Every” (white on dark / ink on
> light) tight against “width” in violet `#8B5CF6`, zero gap between the
> halves, `-0.04em` tracking plus a `-0.02em` kern into the “w”. Never
> “Every Width” / “EveryWidth”, and never separate flex items (a flex gap
> between the halves is what made it read as two words). Applied in the
> site header, footer, Open Graph image and the README header lockup
> above (`assets/readme-header-light.svg` / `-dark.svg`, switched by
> `prefers-color-scheme` so it reads on both GitHub themes).

A free responsive preview workspace: the workspace is the whole
product — no landing pages, tool pages, or separate modes.

- **Repository:** public
  [`femisowems/everywidth`](https://github.com/femisowems/everywidth)
  (MIT licence), deployed on Vercel with `main` as the production branch.
- **Live:** <https://everywidth-xi.vercel.app> · **Version:** 1.0.0
  (see [`CHANGELOG.md`](CHANGELOG.md)).
  Repository description: “See your site at every width — a free responsive
  preview workspace.”
  Topics: `responsive-design`, `viewport`, `qa`, `nextjs`, `react`,
  `typescript`, `accessibility`, `web-development`.
- **Free, completely.** No tiers, no gates, no watermark, no sign-up wall.
- **Honest about limits.** Viewport simulation, labelled as such. Sites that
  block embedding say so plainly, with a path forward instead of a fake
  preview.

## Features

- **Live multi-device canvas** — demo page, entered URLs, bare domains, and
  localhost/LAN dev servers in real device-sized frames (23-device library,
  6 presets, custom widths).
- **Hybrid preview router** — no single mode fixes every site, because
  browsers enforce `X-Frame-Options` / CSP `frame-ancestors` before page
  code runs. **Auto route** (default) starts from **Live iframe** for
  embeddable sites, localhost, staging and the demo, and routes
  header-blocked sites to **Screenshot** mode instead of blank frames.
  Screenshot means two unambiguous routes: **#3 server-rendered
  headless exact widths, no user scrolling** (best on mobile;
  `service-required` until configured, never faked) and **#4 guided tab
  capture — you scroll the real tab in another tab/window, Everywidth
  stitches/exports** (not live in every frame; limited on mobile,
  desktop Chrome recommended). **Extension unblock** is the optional
  **Everywidth — Preview & Unblock v0.3.1 standalone extension**
  (separate local install in `extension/everywidth-unblock/`, one-click
  `everywidth-unblock.zip` from Help, detection handshake included):
  it previews **any tab at every width without an Everywidth tab**
  (toolbar popup, right-click page/link, `Alt+Shift+E` workspace,
  `Alt+Shift+W` side panel) and strips framing headers locally,
  session-scoped to its own surfaces plus Everywidth web frames.
  New in v0.3.1: **other preview tools (opt-in, off by default)** —
  Settings carries a user-enabled origin list (prefilled with
  `responsivetesttool.com` as the example, inert until ticked); when
  enabled, a second dynamic rule strips framing headers only for
  sub-frames initiated by those origins, with no content script or UI
  injected there. Quiet on that site, not hidden: the extension stays
  listed in `chrome://extensions`, enabled origins show in Settings,
  and header stripping is inferable from network behaviour. Tested
  Dec 17, 2026: mocked-Chrome rule checks 51/51 plus a live
  responsivetesttool.com baseline (GitHub/Apple refused without
  Unblock); real-Chrome verification steps are in Help and the
  extension README.
  Seven features: current-tab preview, side panel, presets/custom
  widths/breakpoint sweep, sync scroll, visible + full-page
  screenshots, a **privacy pack** (same-profile session badge,
  cookie-free preview frames, per-site allowlist, Incognito preview,
  clear site data, third-party-cookie toggle), and share/export +
  settings. Frames share your Chrome profile — viewport sizes, not an
  isolated device — so account sites carry a small
  "⚠ Same profile · may be logged in" pill. The workspace's **10 blocked sites ·
  fixes** section lists the Dec 17, 2026 re-verified sites (github,
  google, wakewater, youtube, facebook, instagram, x, linkedin,
  netflix, apple) with exact headers, per-site Live/Screenshot/
  Extension/Proxy status, one-click Screenshot/Extension/Guided
  routes, the 8 fixes, and mobile guidance.
  **Proxy · experimental** is gated off by default behind a per-session
  toggle — Everywidth ships no open public proxy. The verdict pill comes
  from a verified embed test list (Dec 16, 2026; 10 blocked sites
  re-verified Dec 17, 2026 18:33 UTC) refreshed by the
  SSRF-guarded `GET /api/embed-check` endpoint (Check headers button, and
  automatically for unlisted hosts). The workspace is quiet by design:
  one-line router, modes collapsed under **Preview options**, 10-site
  fixes/install/test matrix collapsed in **Help** below the workspace.
  With Unblock detected, Auto loads blocked sites live silently (tiny
  "● Unblock on" pill) — no popup, toast or confirmation. Without it, a
  small **Why?** / **Get Unblock** is the only affordance; Why? opens
  the plain-language explanation (hostname, exact headers, alternatives)
  on tap. `M` cycles modes; the mode persists
  and shares, the proxy gate never does. See
  [`docs/HYBRID-ROUTER.md`](docs/HYBRID-ROUTER.md).
- **Frame controls** — add, duplicate, focus, reorder, pause (unmounts the
  iframe), reload, per-frame rotate, global landscape, zoom (fit/25–100%),
  density, grid/ruler/safe-area overlays, dark canvas.
- **Custom width & sweep (opt-in)** — hidden by default so the sidebar
  stays clean; enable it from the **Custom width & sweep** toolbar toggle
  (or `S` / the command palette). The section holds custom width/height,
  add-as-frame, breakpoint chips, and the animated 320→1920 breakpoint
  sweep in a compact, height-capped preview stage (one resizable
  viewport, not a device frame) with play/pause, −40/+40px steppers,
  pin-this-width, readout, and reduced-motion manual stepping. Disabling
  hides the section and stops the sweep; custom frames already on the
  canvas are kept. The enabled/disabled choice persists locally and in
  share links — older saved setups and share links without the flag keep
  the section hidden rather than forcing it open.
- **Screencapture** — capture the canvas, the focused/selected frame,
  every frame as a contact sheet or individual images, or a **full
  page**: auto-scroll through the whole page and stitch one tall image
  (hero through footer, sticky headers once) for the focused frame or
  every frame. Toolbar Capture menu, per-frame Capture / Full page
  buttons, sweep capture, `P` / `⇧P` / `Alt+P`. Labelled captures add
  a device/viewport/URL/timestamp header and breakpoint ruler; clean
  captures are image-only. Preview modal (tall scrollable preview for
  full pages) with metadata and **download format options: PNG, JPG,
  WebP (where supported) or PDF** — quality slider for JPG/WebP/PDF,
  1×/2× scale, PDF as a single tall page or paginated A4/Letter,
  background fill for JPG/PDF transparency, filename preview updating
  per format. Copy image stays PNG (clipboard limit). Filenames:
  `everywidth-<device>-<width>x<height>-<timestamp>.png`,
  `everywidth-<device>-<width>x<fullHeight>-fullpage-<timestamp>.png`
  and `everywidth-canvas-<timestamp>.png` (extension follows the
  chosen format). See "Screencapture, honestly" below.
- **Exact session restore** — reload or reopen and your last setup is
  back exactly: preview/router mode, URL or demo, which screens are open
  and how many (order, custom frames/sizes, per-frame rotate/pause),
  the focused frame, orientation, zoom/density, overlays, custom
  width & sweep enabled state, and the capture labelled/clean
  preference. Intentional layouts are always respected (1, 4, 11 — even
  0 screens); only stale uncustomized "launch" state from older defaults
  migrates to the current default. **Reset screens · 8 default**
  (toolbar, Settings, or ⌘K) returns to two devices per category
  without touching URL, mode, or preferences, and undo brings your
  screens back.
- **Share state** — versioned `#s=…` fragment links restore the exact
  setup (screens, focus, mode included); v1 links still restore, and
  retired fields in older payloads are ignored. Schema-versioned
  localStorage persistence with migration; state export/import/reset.
- **Productivity** — ⌘K command palette, layout undo/redo, keyboard
  shortcuts, settings with theme (system/light/dark) and motion preference.
- **Accessible by default** — labelled native controls, visible focus,
  managed dialog focus, live regions, reduced-motion support, responsive
  shell with no mobile overflow.

## Device & preset catalogue

CSS viewport sizes as reported by the browsers on each device class.
Corrections are welcome as PRs — cite the source; ids stay stable once
shipped because saved setups and share links reference devices by id.

| Device | CSS viewport | DPR | Kind |
| --- | --- | --- | --- |
| iPhone 16 Pro | 402 × 874 | 3 | phone |
| iPhone 16 / 15 | 393 × 852 | 3 | phone |
| iPhone 14 / 13 | 390 × 844 | 3 | phone |
| iPhone SE (2022) | 375 × 667 | 2 | phone |
| Galaxy S24 | 360 × 780 | 3 | phone |
| Galaxy S24 Ultra | 412 × 915 | 3.5 | phone |
| Pixel 9 | 412 × 915 | 2.6 | phone |
| Pixel 8 | 412 × 892 | 2.6 | phone |
| Galaxy Z Fold (folded) | 344 × 882 | 3 | phone |
| Small Android | 320 × 568 | 2 | phone |
| iPad Pro 11″ | 834 × 1194 | 2 | tablet |
| iPad Air | 820 × 1180 | 2 | tablet |
| iPad mini | 744 × 1133 | 2 | tablet |
| Galaxy Tab S9 | 800 × 1280 | 2 | tablet |
| Surface Pro | 912 × 1368 | 2 | tablet |
| MacBook Pro 14″ | 1512 × 982 | 2 | laptop |
| MacBook Air 13″ | 1280 × 832 | 2 | laptop |
| Laptop 1366 | 1366 × 768 | 1 | laptop |
| Laptop 1536 | 1536 × 864 | 1.25 | laptop |
| Desktop 1280 | 1280 × 720 | 1 | desktop |
| Desktop 1440 | 1440 × 900 | 1 | desktop |
| Desktop Full HD | 1920 × 1080 | 1 | desktop |
| Desktop QHD | 2560 × 1440 | 1 | desktop |

Presets: **Launch check** — the default workspace, two devices per
category (iPhone 16 Pro + Galaxy S24, iPad Air + Galaxy Tab S9, MacBook
Pro 14″ + Laptop 1366, Desktop 1440 + Desktop Full HD; 8 frames, exactly
at the live-frame soft budget, so no budget warning until you add more),
**Core three** (phone/tablet/laptop), **Mobile deep-dive** (four
phones), **Tablet & desktop**, **Breakpoint edges** (raw 320/480/768/1024/
1280 widths), **Full range** (smallest phone to desktop). Custom viewports
run 240–2560px wide; breakpoint chips cover 320–1920.

## Keyboard shortcuts

Shortcuts pause while typing in form fields (palette and undo/redo work
everywhere); every action is also reachable by pointer.

| Keys | Action |
| --- | --- |
| `⌘K` / `Ctrl+K` | Command palette |
| `⌘Z` / `Ctrl+Z` | Undo layout change |
| `⇧⌘Z` / `Ctrl+Shift+Z` | Redo layout change |
| `]` / `[` | Zoom in / out |
| `R` | Rotate phones & tablets (landscape) |
| `S` | Enable custom width & sweep, then play / pause the sweep |
| `M` | Cycle preview mode (Auto → Live → Screenshot → Extension → Proxy) |
| `C` | Copy share link |
| `P` | Capture canvas as PNG |
| `⇧P` | Capture all frames as a contact sheet |
| `Alt+P` | Capture full page of focused frame |
| `?` | Show keyboard shortcuts |
| `Esc` | Close dialog / clear focus |

## Share state & persistence

- Share links carry the setup in a versioned `#s=…` URL fragment — the
  fragment never reaches a server, so sharing needs no account or upload.
  Recent URLs and theme stay private to the sender.
- The setup persists in schema-versioned `localStorage` (schema v3) with
  migration from earlier versions; unparseable data falls back to defaults
  without destroying the stored value. A stale saved "launch" layout that
  no longer matches the Launch check preset and was never intentionally
  customized migrates back to the two-per-category / 8-frame default,
  while intentional frame removals/additions/reorders are marked
  customized and restored exactly as saved.
- Settings can export/import the full setup as JSON, or reset everything
  back to the demo page and Launch check preset.

## Accessibility & performance

- Labelled native controls, visible focus rings, managed dialog focus
  (return-focus on close), live regions for status changes, and
  reduced-motion support (system setting and an in-app toggle; the sweep
  steps manually instead of autoplaying).
- Light, dark, and system themes via CSS custom properties.
- Iframes always render at true CSS viewport size; zoom and sweep only
  transform them, so media queries inside previews respond to the real
  width. Pointer-frequency work uses refs + `requestAnimationFrame` and
  commits settled state only.
- Live-frame budget: each iframe is a full browsing context, so the canvas
  warns past 8 live frames and paused frames unmount entirely.

## Quick start

Requirements: Node.js 20.9+ (CI uses 22) and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000> — the root route is the workspace. The demo
page loads with no URL and no network dependency. Deep links may carry
`?preset=`, `?add=`, or `?url=`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (URL, share-state, devices, engine, capture) |
| `npm run test:watch` | Vitest in watch mode |

## Environment variables

Copy `.env.example` to `.env.local` for local overrides. **No secrets are
required for the core free product.**

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | At deploy | Canonical public URL (no trailing slash) for metadata, Open Graph, `sitemap.xml`, `robots.txt`. |
| `EVERYWIDTH_SCREENSHOT_SERVICE_URL` | No | Reserved for a future headless screenshot service. Setting it alone does not enable rendering; `/api/screenshot` stays `service-required` until the integration is built deliberately. |
| `EVERYWIDTH_PROXY_ENABLED` | No | `1` only changes `/api/proxy` from `proxy-disabled` to `endpoint-required`. No proxy implementation ships in this build. |

## Architecture

React 19 + TypeScript + Next.js App Router. The root route is the
workspace; the only other routes are the hybrid-router APIs
(`/api/embed-check`, `/api/screenshot`, `/api/proxy`). Dependencies are deliberately
minimal: `next`, `react`, `react-dom`, `zustand`. Styling is accessible
native controls + CSS custom properties — no CSS framework to configure.

```
app/                  # App Router: the workspace at /
  page.tsx            #   root route (deep-linkable canvas)
  api/embed-check/    #   SSRF-guarded framing-header verdict (headers only)
  api/screenshot/     #   exact-width screenshot contract (service-required)
  api/proxy/          #   experimental proxy gate state (never an open proxy)
  layout.tsx loading.tsx error.tsx not-found.tsx
  sitemap.ts robots.ts opengraph-image.tsx
components/           # WorkspaceApp/AppShell/TopBar, UrlBar, PreviewRouter,
                      # PresetBar,
                      # CanvasControls, DeviceLibrary, Canvas, DeviceFrame,
                      # FrameToolbar, BreakpointRuler, CustomViewportPanel,
                      # Capture (menu + preview modal), CommandPalette,
                      # SettingsPanel, Toasts
lib/                  # framework-agnostic core, unit-tested
  types.ts            #   shared workspace/frame/canvas types
  devices.ts          #   catalogue (23) + presets (6) + breakpoints
  url.ts              #   normalization/validation (domains, localhost)
  share-state.ts      #   versioned encode/decode + sanitizer + migration
  persistence.ts      #   schema-versioned localStorage + migration
  store.ts            #   Zustand slices: session/frames/canvas/
                      #   preferences/history
  engine.ts           #   fit scale, aspect, sweep easing, live-frame budget
  demo.ts             #   built-in responsive demo page (srcdoc)
  shortcuts.ts        #   keyboard shortcut map
  router.ts           #   hybrid preview router modes + verified embed list
  embed-check.ts      #   server header check: SSRF guards, verdict logic
  capture.ts          #   screencapture: rendered + tab-capture methods,
                      #   full-page scroll/stitch, PNG/JPG/WebP/PDF export
  __tests__/          #   Vitest specs for the modules above
extension/            # Everywidth — Preview & Unblock v0.3.1 standalone (load unpacked)
public/               # manifest.webmanifest, icon.svg
.github/              # CI, PR template, issue templates, Dependabot
docs/RELEASE.md       # GitHub + Vercel launch checklist and release notes
vercel.json           # Vercel framework/build settings
```

Key rules:

- **The framework owns the chrome; the engine owns the geometry.** Iframes
  always render at true CSS viewport size; only a transform scales them.
- **Pointer-frequency work never goes through React state.** Sweep and
  scroll-sync use refs + `requestAnimationFrame` and commit settled state.
- **Live-frame budget.** Each iframe is a full browsing context. The canvas
  warns past 8 live frames; paused frames unmount entirely.
- **The URL is the sharing layer.** Share state is a versioned fragment;
  there is no database or account system in this codebase. The only
  server routes are the hybrid-router APIs, and they store nothing.

## Privacy & security stance

- Recent URLs and preferences live in localStorage on the visitor's
  device. One honest exception: the hybrid router's header check sends
  the previewed URL to Everywidth's own `/api/embed-check` (automatically
  for hosts outside the verified list, or when you tap Check headers) so
  the server can read that site's framing headers. The endpoint returns
  headers/verdict only, stores nothing, and forwards no cookies or
  credentials. Localhost/LAN previews are never sent — they are always
  Live iframe.
- No accounts, no tracking pixels, no sale of data. Analytics, if ever
  added: privacy-respecting, aggregate-only, no URL capture.
- Preview iframes are sandboxed
  (`allow-scripts allow-same-origin allow-forms allow-popups`) with
  `referrerpolicy="no-referrer"`. Deploy-time headers in `next.config.ts`
  restrict scripts to self while deliberately allowing
  `frame-src https: http:` — previewing arbitrary sites is the product, and
  that allowance must not be "tightened" in a way that breaks previews.
  `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and a
  restrictive `Permissions-Policy` ship with every deployment.
- URL input rejects dangerous schemes (`javascript:`, `data:`, `file:`, …).
  Imported/shared state passes through a sanitizer before hydration.
- See `SECURITY.md` for the reporting process and threat model.

## Known browser limitations (by design, labelled in the UI)

- **Embedding blocks.** Sites sending `X-Frame-Options` or CSP
  `frame-ancestors` cannot be embedded by any normal web page — no
  script, service worker, or fetch trick overrides that cross-origin.
  The hybrid preview router routes around it honestly: Auto route sends
  blocked sites to Screenshot mode — #3 server-rendered headless exact
  widths with **no user scrolling** (`service-required` until a
  screenshot service is configured; best on mobile) or #4 **guided tab
  capture, where you scroll the real tab in another tab/window and
  Everywidth stitches** (not live in every frame; limited on mobile,
  desktop Chrome recommended). The standalone extension (downloadable
  `everywidth-unblock.zip` v0.3.1, load-unpacked on desktop
  Chrome/Edge/Brave, Chrome 114+; not mobile Chrome/Safari, Firefox
  build still needed) previews them live via a separate local install
  — in this workspace or standalone from any tab — session-scoped to
  its own surfaces + Everywidth web frames (plus opt-in preview-tool
  origins you enable, e.g. responsivetesttool.com, quiet there with no
  UI injected), with
  login/cookie/DRM/bot/CSP/service-worker limits. Because frames share
  your Chrome profile, a framed site may show you logged in; use the
  extension's cookie-free preview / Incognito preview / separate
  profile for a clean view, and check captures before sharing. Proxy stays
  experimental/gated with no open public proxy. Open-original /
  staging / localhost paths remain available. Per-site status and
  one-click routes: "10 blocked sites · fixes" in the workspace.
- **Sync scroll** works only where the browser allows scripting a frame
  (demo and same-origin pages). Cross-origin frames scroll independently.
- **Screencapture, honestly.** A web page cannot silently screenshot
  another site, so Everywidth uses the two methods browsers actually
  allow, and labels which one produced each PNG:
  - *Rendered* (built-in demo and same-origin pages): the frame DOM is
    serialized with computed styles inlined and rasterized at the exact
    CSS viewport size (up to 2×). Web fonts may fall back and
    cross-origin images inside the page may be blank — an SVG image
    cannot load external resources. The preview modal notes this.
  - *Tab capture* (cross-origin sites, including localhost on another
    port): the browser's screen-capture permission picker
    (`getDisplayMedia`) — choose "This tab" — grabs one frame, cropped
    to the device frame or canvas. Cancelling the picker cancels the
    capture; nothing is taken. Only the visible tab area is captured,
    so frames below the fold need a scroll, a zoom-out, or an
    individual capture; truncation is flagged in the metadata.
    Contact sheets and all-frames individual PNGs need rendered frames,
    so for cross-origin sites Everywidth captures the visible canvas
    instead and says so, or captures frames one permission at a time.
  - *Full page* (rendered): auto-scrolls with overlap, waits for lazy
    images/fonts/animations per segment, stitches one tall image,
    renders fixed/sticky headers once (hidden in later segments),
    restores your scroll position, and stops at a safety cap
    (30,000 CSS px / 60 segments) with a clear note. Very tall images
    scale down to stay within browser canvas limits, also noted.
    Cross-origin full page is *guided tab capture (#4)*: browsers cannot
    scroll another site, so you open the real site in another
    tab/window, scroll it yourself one screen at a time, and Everywidth
    stitches each segment into one shown/exported image — it does not
    live-render that tab inside every device frame simultaneously.
    Seams follow your scroll step and sticky headers repeat, both
    labelled in the preview. Limited on mobile (tab
    switching/display-capture support); desktop Chrome recommended.
    Contrast #3 Screenshot/headless: server-rendered exact widths, no
    user scrolling.
    Some browsers (notably iOS Safari) and some embedding pages block
    tab capture entirely; rendered capture still works there for the
    demo. Paused frames capture as labelled placeholders, never as
    fake page content.
- **Simulation ≠ hardware.** Accurate CSS sizes in your browser's engine
  catch layout/breakpoint/overflow bugs, not Safari-on-iOS quirks, real
  touch behaviour, or device performance. Keep a real-device pass for
  critical flows.

## GitHub workflow

- `main` is release-only (production); `develop` is the long-lived
  integration branch. Work on `feature/<slug>`, `fix/<slug>`, or
  `docs/<slug>` branches off `develop`; PR into `develop`; releases are PRs
  `develop → main`. Delete head branches after merge (auto-delete on), and
  after a release merge verify `develop` still exists — recreate it from
  `main` if auto-delete removed it.
- Protect `main` and `develop`: PR required (0 approvals), CI must pass
  once it exists, branch up to date, no force-push/deletion/bypass, plus
  auto-delete head branches after merge. **Status verified 2026-12-16:
  not yet applied** — GitHub lists both `main` (`8f20fe5`) and `develop`
  (`21705b6`) as `protected: false` (`develop` exists), and merged head
  branches are still present. The Muse GitHub connector has no
  branch-protection/settings tool and the local `gh` CLI is
  unauthenticated, so this is an owner Settings step; exact clicks are
  recorded in [`docs/RELEASE.md`](docs/RELEASE.md) §2. The required
  status check is added to both rules only after `ci.yml` lands (below)
  — protection is not weakened to work around that blocker.
- Conventional, scoped commits; PR commits carry the Copilot co-author
  trailer. The PR template covers summary, screenshots/video, test plan,
  accessibility checks, performance/iframe-budget notes, and rollback.
- **Copilot code review is off for this repo** (maintainer decision,
  2026-12-17): do not request a Copilot review on PRs, manually or
  automatically. There is no in-repo trigger to remove — no
  `CODEOWNERS`, no workflow, and the PR template never mentions it
  (verified 2026-12-17); if automatic Copilot reviews are enabled in
  GitHub Settings → Copilot or a ruleset's "Request Copilot review"
  option, the repo owner disables them there (the connector has no
  settings/ruleset tool). The Copilot **co-author trailer** above is
  separate and stays, per the maintainer's standing instruction — it
  is commit attribution, not a review, and does not consume Copilot
  review quota.
- CI (`.github/workflows/ci.yml`) is defined to run install,
  placeholder-marker check, typecheck, lint, tests, and production build
  on PRs to `develop`/`main` and pushes to both, with npm caching.
  Status 2026-12-16: the workflow file is not on GitHub yet — creating it
  through the Muse GitHub App still returns
  `403 Resource not accessible by integration` at tree creation even after
  the Workflows permission approval, so the App's Workflows write access
  is not yet effective. Until it lands (App permission fix, or adding the
  file manually in GitHub), the same checks are run locally before merge:
  `npm ci`, typecheck, lint, tests, production build. See
  `docs/RELEASE.md`.
- Latest release 2026-12-16: breakpoint-ruler edge-label fix shipped via
  fix PR #6 into `develop` (`f6ba6f4`) and release PR #7 into `main`
  (`f075fa5`); Vercel production is READY from `main` at
  https://everywidth-xi.vercel.app. Live verification: home, sitemap,
  robots and manifest return 200; production-asset geometry at
  1440/1024/768/390/320px shows the ruler track inset 18px both sides,
  “320” and “1920” fully visible, no intermediate-label collisions, zero
  horizontal overflow, and 8 default frames.
- See `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and `SECURITY.md`.

## Deployment (Vercel)

Zero-config Next.js on Vercel works; `vercel.json` pins the framework
preset (`nextjs`), install command (`npm install`), and build command
(`npm run build`), and enables Git deployments for `main` and `develop`.
Output settings are the Next.js defaults (no custom output directory).

1. Connect the GitHub repository in Vercel (Git integration).
2. Set **Production Branch** to `main`. Pull requests get preview
   deployments automatically; `develop` gets its own preview/staging URL —
   use it as the staging environment and never promote it to production
   directly.
3. Set `NEXT_PUBLIC_SITE_URL` (production domain; preview deployments may
   use their preview URL). No secrets are required.
4. Deploy, then verify production and preview URLs, metadata, sitemap and
   robots (full smoke test in `docs/RELEASE.md`).
5. Custom domain: only after registrar and trademark verification for the
   Everywidth name. Add the domain in Vercel, create the DNS records Vercel
   shows at the registrar, wait for certificate issuance, set
   `NEXT_PUBLIC_SITE_URL` to the final `https://` origin, redeploy, and
   301 any old-domain URLs.

## Roadmap (workspace only)

Improvements stay inside the workspace: more catalogue devices, smoother
sweep/zoom performance, a configured headless screenshot service behind
the existing `/api/screenshot` contract, a Chrome Web Store release of
the standalone extension (v0.3.1 ships load-unpacked today; store
listing, hosted privacy policy and real-browser matrix still needed),
and accessibility polish.

## Support & credit

Everywidth is free and stays free: no tiers, gates, or watermarks, and
support never buys features. Built and maintained by Femi Sowemimo
([StarterDev](https://starterdev.io)); contributions are credited through
the GitHub history and release notes. Found a bug or a wrong viewport
size? Open an issue — device-catalogue corrections with a cited source
are perfect small PRs.

## Quality checks

Every release clears: typecheck, lint, unit tests, production build, plus
manual verification of demo/URL/localhost previews, presets × orientations
× zoom, sweep, share-state restore, keyboard navigation, themes,
reduced motion, and no console errors or mobile overflow. CI enforces the
automated half and fails on placeholder markers in core code.

## Licence

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Femi Sowemimo.
