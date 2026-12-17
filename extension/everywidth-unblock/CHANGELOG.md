# Everywidth extension changelog

## v0.3.0 — Dec 17, 2026 (standalone)

The plugin no longer needs the Everywidth web app. Seven new features:

1. Preview current tab at every width — popup, right-click page/link,
   `Alt+Shift+E`, standalone workspace (`preview.html`).
2. Side panel quick check (`Alt+Shift+W`), follows the active tab.
3. Device presets, custom widths, rotate, breakpoint sweep 320→1920
   with play + pin.
4. Sync scroll across frames (optional `scripting` permission).
5. Screenshots: visible area + full-page scroll-and-stitch of the
   current tab, PNG download / copy.
6. Privacy pack (same-profile session honesty): session warning badge
   (known account sites + opt-in cookie-presence, values never read),
   cookie-free preview frames, per-site allowlist, Incognito preview,
   clear site data (confirm, profile-wide), profile-wide third-party
   cookie toggle. Optional permissions only: `cookies`, `browsingData`,
   `privacy`, `scripting`.
7. Share/export (web-app link, Markdown QA checklist, setup JSON)
   and a settings/privacy centre (preset, theme, unblock toggle,
   opt-in recents, clear data).

Unblock scope: session rule per open surface (removed on close) plus
a dynamic rule for the web app (allowlist/cookie-free aware). Minimum Chrome 114
(side panel). New permissions: `contextMenus`, `storage`, `sidePanel`,
`activeTab`; `scripting` is optional and click-requested only.

## v0.2.0 — Dec 17, 2026 (companion)

Generic MV3 unblock for any http/https site framed by Everywidth:
scoped `declarativeNetRequest`, detection handshake, popup ruleset
toggle, options scope/privacy page, downloadable zip with icons.
Quiet by default in the web app: detected = blocked sites load live,
tiny pill only, no confirmations.
