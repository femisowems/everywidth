<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme-header-dark.svg">
  <img alt="Everywidth" src="assets/readme-header-light.svg" width="372">
</picture>

**See your site at every width.**

Start simple — Desktop Full HD + iPhone 16 Pro side by side at exact CSS
viewport sizes. Add devices when you need more widths.

[![Free forever](https://img.shields.io/badge/Free_forever-2e7d46)](https://everywidth.starterdev.com)
[![Account optional](https://img.shields.io/badge/Account_optional-6d28d9)](https://everywidth.starterdev.com)
[![Phones to desktops](https://img.shields.io/badge/Phones_%E2%86%92_desktops-6d28d9)](https://everywidth.starterdev.com)
[![Live preview](https://img.shields.io/badge/Live_preview-6d28d9)](https://everywidth.starterdev.com)
[![Chrome extension](https://img.shields.io/badge/Chrome_extension-171225)](https://github.com/femisowems/everywidth/releases/tag/v0.3.12)
[![Open source](https://img.shields.io/badge/Open_source-171225)](https://github.com/femisowems/everywidth)

**[Open the live workspace →](https://everywidth.starterdev.com)** ·
[Guide](https://everywidth.starterdev.com/guide) ·
[History](https://everywidth.starterdev.com/history) ·
[Help](https://everywidth.starterdev.com/help) ·
[Changelog](https://everywidth.starterdev.com/changelog) ·
[Contact](https://everywidth.starterdev.com/contact) ·
[Privacy](https://everywidth.starterdev.com/privacy) ·
[Download the Chrome extension (.zip)](https://github.com/femisowems/everywidth/releases/tag/v0.3.12)

<p align="center">
  <img src="everywidth-what-is.gif" width="960"
       alt="Animation of Everywidth resizing one browser window from 1920px down to 390px through the breakpoints, then showing the same page side by side in Desktop Full HD and iPhone 16 Pro viewports, scrolling in sync.">
  <br>
  <sub><em>Resize one live page through the breakpoints, then compare Desktop Full HD (1920 × 1080) and iPhone 16 Pro (402 × 874) side by side — with synced scrolling, extension unblocking, and full-page capture.</em></sub>
</p>

</div>

## Why Everywidth?

Responsive checks usually mean dragging a browser corner, opening
DevTools device mode one size at a time, or paying for a preview
tool. Everywidth puts the same live page at phone, tablet, laptop
and desktop widths **side by side**, at exact CSS viewport sizes —
free, with an optional account and nothing gated.

Everywidth starts calm: exactly two frames, **Desktop Full HD +
iPhone 16 Pro**. Paste a URL, watch it reflow, then add devices from
the library — or pick a preset like Launch check — when you need
more widths. Find the exact pixel where it breaks.

## Features

| | |
|---|---|
| **Every width, side by side** | Starts calm with Desktop Full HD + iPhone 16 Pro; add phones, tablets, laptops and desktops at exact CSS viewport sizes from the library, with presets (Start simple, Core trio, Launch check, Mobile only, Tablet + desktop, Breakpoint edges), custom widths 240–2560px, rotate, and a 320 → 1920 breakpoint sweep with play + pin. |
| **Live preview** | Real, interactive pages in every frame — not screenshots of your site. Demo and same-origin pages work instantly; blocked sites load live with the extension (below). |
| **Scroll together** | In the extension side panel and workspace, scrolling the preview scrolls the real tab — and scrolling the real tab scrolls the preview — proportionally, by percent of page height. Wheel, touch and keyboard all count. |
| **Sync scroll** | In Preview at every width, scrolling one frame mirrors the others proportionally — demo/same-origin directly, cross-origin through Everywidth — Preview & Unblock v0.3.7+ (quiet, no prompt). Without it, cross-origin frames scroll independently and the canvas says so. |
| **Screenshots** | Press Capture on a device for visible or full-page (auto-scroll + stitch) with size, format and method shown first — or capture the canvas or a contact sheet. PNG, JPG, WebP or PDF, labelled with device, viewport and URL; download, copy or share the result. Visible captures offer a plain screenshot, a device mockup (phone / laptop-browser / tablet-desktop templates, transparent/plum/light), or both; full-page captures stay plain — just the tall screenshot. Every result can open the **capture editor**: text, crop, shapes/arrows, highlight, blur/redact, numbered pins, freehand, undo/redo, zoom/pan tall shots, edited PNG/JPG/PDF/copy/share (original kept); **closing the editor saves edits** onto the capture — preview, Download edited, Copy and Share use them, reopening restores them, only Discard edits removes them; mockups explicit-only for visible/cropped. |
| **Share setup** | A short readable link — `?u=google.com&p=start` — plus a scannable QR code, both made on your device. Nothing is uploaded, no shortener sees your URL, and the link cannot expire. Old long `#s=…` links still restore. |
| **Local history** | Previews, setups and captures (images included) recorded in this browser's IndexedDB — search/filter, restore a setup, re-download a capture, pause recording instantly, retention days/size/item caps, metadata JSON export. Local only; see `/history`. |
| **Optional account & sync** | Google sign-in (Better Auth + Neon Postgres) when the deployment configures it — otherwise the UI says setup pending and nothing changes. Sync is opt-in per section (setups / preferences / history metadata), preview URLs need explicit consent, localhost/tokenised URLs are excluded by default, and **capture images never sync**. Setup: `docs/ACCOUNTS.md`. |
| **Honest by design** | Exact CSS sizes, labelled limits, no fake previews. If a site refuses to embed, Everywidth says why instead of showing a blank frame. |

## Quick start (web)

1. Open **[everywidth.starterdev.com](https://everywidth.starterdev.com)**.
2. At **Enter Site Url:** paste `example.com`, `https://example.com/page`, or `localhost:5173`.
3. Start with desktop + phone, add devices from the library, sweep the
   breakpoints, capture what you find.

No install, no sign-up required. That is the whole flow.

## Chrome extension — preview any tab, unblock blocked sites

Some sites forbid embedding (`X-Frame-Options` / CSP
`frame-ancestors`), so no web page can frame them. The companion
extension fixes that locally and works **standalone** — no
Everywidth tab needed:

- **Preview this page at every width** from the toolbar popup,
  right-click menu, or `Alt+Shift+E`.
- **Side panel** (`Alt+Shift+W`): one width at a time beside the
  real tab, following tab switches, with **Scroll together**.
- **Unblock, scoped**: framing headers are stripped locally only
  inside Everywidth frames (or preview tools you explicitly
  enable), only while a preview surface is open. Top-level
  browsing is never touched.
- **Other preview tools (opt-in)**: use Unblock quietly inside
  Screenfly, responsivetesttool.com, Am I Responsive, MobileViewer,
  ToolGrid or Stylize Code — top presets prefilled in Settings, off
  by default, no Everywidth UI injected there.
- **Privacy pack**: cookie-free preview frames, per-site
  allowlist, session warning badge, Incognito preview.
- Visible + full-page screenshots, share/export, settings.
- **30-second guided tour**: a slim first-visit pill offers six
  spotlight steps (URL, devices, sync scroll, capture/edit, share
  QR, Unblock); dismissal/completion are remembered, and it replays
  from the footer, Guide, Help or ⌘K.
- **Keyboard-first**: `⌘K`/`Ctrl+K` command palette (calm grouped
  list — presets, recents, frequent, actions, devices, export,
  settings, pages), `⌘,`/`Ctrl+,` Settings, `?` or `⌘/`/`Ctrl+/`
  shortcut list. Modifier shortcuts work while typing and never alter
  text; single keys pause while typing; shortcuts can't fire while
  focus is inside a cross-origin preview frame.
- **Silent device capture in Everywidth**: with v0.3.7+, Capture uses
  the extension and crops to the device — no “Allow this site to see
  this tab?” screen-share prompt. Full page auto-scrolls and stitches.

### Install (desktop Chrome / Edge / Brave)

1. Download `everywidth-unblock.zip` from the
   [latest release](https://github.com/femisowems/everywidth/releases/tag/v0.3.12)
   and unzip it.
2. Open `chrome://extensions`, enable **Developer mode**, choose
   **Load unpacked**, and pick the unzipped folder.
3. Click the Everywidth toolbar icon on any page. Done.

Updating: replace the folder contents and reload the extension —
settings survive, and v0.3.6+ re-injects into already-open Everywidth
tabs (reload the tab too if it still reports the old version). Not available in mobile Chrome/Safari.
From **v0.3.12** the extension checks for updates itself (**Check for
updates** in popup/capture/Settings, at most one daily check on open,
opt-out in Settings): a newer release shows a banner + ↑ toolbar badge
with Get update / Remind me later / Dismiss — **manual install only,
never auto-installed**.

## Privacy

- No analytics and no required account. Local history stays in your
  browser; optional Google sign-in syncs only what you switch on
  (metadata only — never capture images, preview URLs only with
  explicit consent). Otherwise the only requests are
  the pages you preview — plus the extension's update check (GitHub
  latest-release version, at most daily, credentials omitted, no tab
  data, opt-out in Settings; manual install only).
- Frames are viewport sizes **inside your Chrome profile**, not an
  isolated device — a framed site may see your existing session.
  Cookie-free frames and Incognito preview are there for clean
  checks; captures may include logged-in UI, so check before
  sharing.
- `scripting` is required so full-page capture and Scroll together
  can scroll the exact frame/tab; `cookies`, `browsingData` and
  `privacy` stay optional and click-requested.
  Scroll together reports scroll position as a percent and reads
  no page content.
- Recent URLs in the extension are stored only if you opt in.
  Web-app history is local by default and syncs nothing unless you
  sign in and enable it.

## Honest limits

- Login and third-party-cookie refusals, consent/bot checks, DRM
  video, service workers and strict site policies can still break
  framed pages. Public pages are the reliable case.
- Viewports are exact CSS sizes in your browser — not physical
  hardware, touch, or a real device GPU.
- Scroll together mirrors main-page scroll; custom inner scroll
  containers stay put.
- A web page alone cannot silently screenshot a cross-origin frame.
  Without a current extension, Capture asks you to update first and
  only uses Chrome tab sharing after an explicit choice in the sheet.
  With Everywidth — Preview & Unblock v0.3.7+, the extension
  captures and crops locally with no prompt. The device frame must
  fit in the visible tab for full-page stitching.

## Screenshots


- **Workspace** — phone, tablet and desktop frames side by side.
- **Side panel** — one width beside the real tab, Scroll together on.
- **Popup** — one primary Preview action, everything else one tap away.

## Architecture

- **Web app** — Next.js + React + TypeScript, deployed on Vercel.
  Frames are exact-viewport iframes, scaled to fit; a preview-mode
  router chooses live iframe, extension unblock, screenshot or
  guided capture per site. Local history is IndexedDB
  (`lib/history.ts`); optional accounts are Better Auth + Neon
  Postgres behind env gating (`lib/server/auth.ts`,
  `docs/ACCOUNTS.md`), with sync sanitization shared client/server
  in `lib/sync.ts`.
- **Extension** — Manifest V3, no build step, system fonts, no
  remote code. A background service worker holds session-scoped
  `declarativeNetRequest` unblock rules per open surface, relays
  sync scroll / Scroll together between participants, and owns
  captures. Surfaces: popup, side panel, standalone workspace,
  options, capture page.
- **Scroll together** — participants (real tab + preview frames)
  report scroll as a ratio of scrollable height over ports; the
  background relays it, and a loop guard stops applied positions
  echoing back.

## Contributing

Issues and pull requests are welcome.

1. Fork, branch from `develop`, and keep changes focused.
2. Web app: `npm install`, then run the dev script in `package.json`.
3. Extension: load the `extension/everywidth-unblock/` folder unpacked (above) and
   reload it after edits; bump `manifest.json` + `CHANGELOG.md`
   for any release.
4. Please include the site/widths you tested — responsive bugs
   love specifics.

## Licence

Open source — see `LICENSE` in this repository.

---

<div align="center">

**Everywidth** — see your site at every width.
[everywidth.starterdev.com](https://everywidth.starterdev.com)

</div>
