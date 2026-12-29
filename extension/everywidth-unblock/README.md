# Everywidth — Preview & Unblock (standalone v0.3.12)

Live app: https://everywidth.starterdev.com
(everywidth-xi.vercel.app remains as a fallback; detection and
unblock cover both addresses.)

Preview any page at phone, tablet, laptop and desktop widths **from the
extension itself** — no Everywidth web tab needed. Sites that forbid
embedding (`X-Frame-Options` / CSP `frame-ancestors`) are unblocked
locally, only inside Everywidth frames (or preview tools you
explicitly enable — below), only while a preview surface is open. The Everywidth web app keeps working too: Auto detects this
extension silently and blocked sites load live there. Optionally —
off by default — it can also unblock frames inside other preview
tools you explicitly enable (see below).

Generic for **any http/https site** — the 10 sites below are only the
test matrix. Top-level browsing is never touched and no credentials
are handled, read or sent.

## The standalone features (v0.3.0, Scroll together in v0.3.2, bound capture in v0.3.3)

1. **Preview current tab at every width** — toolbar popup, right-click
   page/link ("Preview this page/link at every width"), or
   `Alt+Shift+E`. Opens the standalone workspace (`preview.html`) with
   exact CSS-viewport frames for the current tab or any pasted URL
   (localhost included).
2. **Side panel quick check** — `Alt+Shift+W` or the popup button.
   One width at a time beside the real tab (360/393/768/1024/1280),
   follows tab switches, unblock scope drops when the panel closes.
   The popup itself is compact in v0.3.2: one primary Preview
   action, an icon grid for the rest, a one-line same-profile note,
   and Pause / Open web app always visible.
3. **Presets, custom widths & breakpoint sweep** — Core trio / Launch
   check / Mobile only / Tablet + desktop / Breakpoint edges, any
   custom width 240–2560, rotate, and a 320→1920 sweep slider with
   play + pin-this-width.
4. **Sync scroll** — mirrors scroll position across frames. Uses the
   `scripting` permission; best-effort
   (some sites refuse injection).
4b. **Scroll together (new in v0.3.2)** — in the side panel and the
   standalone workspace, scrolling the live preview scrolls the real
   tab too, and scrolling the real tab scrolls the preview —
   proportionally, by percent of scrollable height, so a phone frame
   and a desktop tab stay at the same place in the page. Wheel,
   touch drag, keyboard and scrollbar all count (they all end in a
   scroll event). Toggle in the popup, side panel, workspace or
   Settings; the choice is persisted, the pill always shows the
   state, and it pauses when the side panel stops following the
   active tab. A loop guard means an applied position is never
   relayed back. Uses the `scripting` permission; while on, a participant script is
   registered for the previewed origin only and removed when the
   mode turns off or the surface closes. Main-page scroll only —
   custom inner scroll containers and cross-origin navigation
   inside the preview are honest limits.
5. **Screenshots + full-page shot (bound capture, fixed in v0.3.3)** —
   visible-area capture of the tab or workspace, plus full-page
   scroll-and-stitch of the tab you clicked on.
   The click binds the capture to that exact tab/window/URL/title and
   re-verifies it before, between and after segments: switching tabs
   or navigating stops the capture instead of photographing the wrong
   website. The previous capture is invalidated the moment a new one
   starts, storage writes are checked (oversized PNGs re-encode to
   JPEG instead of silently failing and leaving the old image on
   screen), and the capture page only shows the capture named in its
   address. Stitching downscales to fit canvas limits rather than
   cropping the bottom on retina displays; inner scroll containers
   are measured and cropped to; sticky/fixed elements hide after the
   first segment; scroll position is always restored. Caps:
   100 segments / 50,000 CSS px, labelled if hit. Progress shows on
   the toolbar badge, the capture tab and the popup; cancel from the
   popup or capture tab. Downloads are named
   `everywidth-<host>-<path>-full-page-<date>-<time>.png`.
   Mocked tests: `node --test tests/fullpage-capture.test.js`.
   **In the Everywidth web app (v0.3.7):** with **Sync scroll** on, scrolling one device frame mirrors the others proportionally — cross-origin included, silently, exact direct frames only. Pressing Capture on a device
   is silent — no “Allow this site to see this tab?” prompt. The page
   sends one bound request through the Everywidth-only content bridge;
   the worker uses `chrome.tabs.captureVisibleTab`, crops to that exact
   device here, and returns only the crop. Full page finds that exact
   frame, scrolls it, stitches at Chrome's capture rate limit, restores
   scroll, and supports progress/cancel. The whole device frame must
   fit in the visible tab for full page.
5b. **Capture editor (new in v0.3.8, issue #74)** — the prominent
   **✏️ Edit image** button (second, beside Download original) on the
   capture page opens a calm local editor: text, crop (drag or
   exact px), rectangle, circle, line, arrow, highlight, blur
   (pixelated), redact (solid), numbered pins, freehand,
   select/move/delete/duplicate, undo/redo, colour/stroke/text
   sizes, zoom/pan with an overview strip for tall captures,
   keyboard shortcuts and touch (pinch zooms). Annotations are
   vectors in original image pixels, so a 2178×16384 full-page
   stitch stays responsive and flattens once at export: edited
   PNG/JPG/PDF (tall PDFs slice into pages), copy, or share where
   supported — always named `…-edited`, while **Download original**
   is untouched (blur/redact only protect the edited file, so
   share that one). **Device mockup is explicit** — phone, tablet,
   laptop or browser frame, chosen by you, and only for
   visible-area or cropped captures; full-page stays plain by
   default, so crop first, then add a mockup. **Save & close saves
   your edits** (persistence v0.3.10, explicit primary **Save &
   close** button + **⌘S / Ctrl+S** in v0.3.11 — watch for the
   **Edits saved ✓** pill by the editor title and **Download
   edited** in the header/top bar while editing; on v0.3.9 and
   older, closing the editor drops edits from preview/download):
   they autosave as a small vector doc
   in session storage keyed by capture id (never a rendered image,
   so tall captures stay quota-safe), the capture page then previews
   the edited image with **Download edited** primary and Download
   original secondary, Copy/Share use the edited image, and
   reopening restores annotations, crop and undo history — even
   after reloading the capture page. Only **Discard edits** removes
   them; a new capture clears the old doc and inherits nothing.
   No new permissions, no network. Tests:
   `node --test tests/editor.test.js` and
   `node tests/editor-browser.check.mjs` (real Chromium, unpacked,
   synthetic tall capture).
6. **Privacy pack — same-profile session controls** — session warning
   badge (known account sites + opt-in cookie-*presence* check, values
   never read), cookie-free preview frames, per-site allowlist,
   Incognito preview, clear site data (confirmed, profile-wide), and a
   profile-wide third-party-cookie toggle. See the privacy section below.
6b. **Update checker (new in v0.3.12)** — an unpacked install cannot
   update itself, so a daily `chrome.alarms` check (plus a throttled
   install/startup check) asks GitHub's latest-release API for
   femisowems/everywidth: at most one attempt a day, ETag-cached in
   local storage, 403/429 backoff, offline-silent, credentials
   omitted, no identifiers/tracking, opt-out in Settings.
   **Check for updates** in the popup, options and capture page
   checks on demand. A newer release shows a **!** toolbar badge and
   a popup/capture banner with the version, direct release + zip
   links, **Dismiss this version** and **Remind me in 7 days**
   (7-day snooze per version). Installing stays manual — download
   the zip, replace the permanent folder's contents, reload at
   `chrome://extensions` — never auto-installed. Tests:
   `node --test tests/update-check.test.js` (mocked fetch/alarms).
7. **Share/export + settings/privacy centre** — open the same setup in the web app
   with the same URL/widths, copy a Markdown QA checklist, export
   setup/settings JSON; options page controls default preset, theme,
   unblock on/off, opt-in recents (off by default), and clear-data.

## How standalone unblock is scoped

- **Workspace / side panel:** while open, a `declarativeNetRequest`
  **session rule** removes `x-frame-options`, `content-security-policy`
  and `content-security-policy-report-only` for `sub_frame` requests
  in that tab / initiated by this extension. The surface holds a port
  open; closing it removes the rule. Nothing persists.
- **Web app:** a dynamic rule managed by the background worker does the same only for
  sub-frames initiated by Everywidth (everywidth.starterdev.com,
  everywidth-xi.vercel.app fallback, localhost, 127.0.0.1), honouring the allowlist/cookie-free settings
  (`rules.json` documents its shape; no static rule bypasses them).
  Self-hosted origin? Add it to the dynamic rule's
  `initiatorDomains` in `background.js` + `content_scripts.matches`,
  reload unpacked.
- **Other preview tools (opt-in, v0.3.1; top presets v0.3.4):** a
  second dynamic rule, off by default, for sub-frames initiated by
  origins you enable in Settings (top presets prefilled:
  screenfly.org, responsivetesttool.com, amiresponsive.co.uk,
  mobileviewer.io, toolgrid.io, stylizecode.com). No content
  script or UI on those sites — quiet, not hidden (section above).
- Chrome header rules can remove a header but cannot edit one CSP
  directive out, so CSP removal is wholesale — hence the tight
  session/surface scope and the pause toggle. Narrow before any
  public release; review `rules.json` + `background.js`.

## Use it with another preview tool — quiet, not hidden (v0.3.1, presets v0.3.4)

Want blocked sites to load inside
[Screenfly](https://screenfly.org/),
[responsivetesttool.com](https://responsivetesttool.com/) or another
responsive-preview tool — without Everywidth UI appearing there?

1. Open **Settings** (popup → Everywidth settings & privacy, or
   `chrome://extensions` → Everywidth → Details → Extension options).
2. Under **Other preview tools — quiet unblock (opt-in)**, tick
   *Unblock frames initiated by these preview-tool origins*. The top
   presets are prefilled — `screenfly.org`, `responsivetesttool.com`,
   `amiresponsive.co.uk`, `mobileviewer.io`, `toolgrid.io`,
   `stylizecode.com` — each checked live Dec 17, 2026 (preview iframe
   initiated by that domain; the www-served tools are covered because
   `initiatorDomains` matches subdomains). Trim, replace or add
   origins (one per line, generic — any preview tool) and **Save**.
   Updating never expands a list you already saved: **Add top
   presets** merges them in only when you click it. Two candidates
   were deliberately not preset — `responsivedesignchecker.com`
   retired its preview feature in 2026 and `viewportresizer.com` is
   a parked "Coming Soon" page; type either in manually if it ever
   serves a preview again.
3. Reload that tool's tab, paste a header-blocked URL there (use the
   full `https://` URL — Screenfly leaves `http://` previews blank),
   and its device frames should load live.

How it works: a second `declarativeNetRequest` dynamic rule strips
the same framing headers, only for `sub_frame` requests **initiated
by** the origins you listed. Pause unblock, the per-site allowlist
and cookie-free preview frames still apply. Frames initiated by
other origins (including nested frames inside the previewed site)
are untouched, top-level browsing is untouched, and no credentials
are handled. Login/cookie, consent/bot-check and DRM refusals can
still apply inside that tool, exactly as in Everywidth.

**Quiet there, not hidden — honestly:** nothing is injected into
that site (no content script — check `manifest.json` matches — no
DOM changes, badge, popup, toast or confirmation on its pages).
But involvement cannot truly be hidden from the browser, the user
or the site, and this extension does not attempt stealth: it is
listed in `chrome://extensions` with its toolbar icon and
permissions, enabled origins are listed in Settings, and the tool
or a framed site can infer header stripping from network behaviour
(a normally-blocked page loading in a frame; headers absent in
DevTools). Only add preview tools you trust: CSP removal is
wholesale for frames that origin initiates.

## Load unpacked (desktop Chrome / Edge / Brave)

1. Download `everywidth-unblock.zip` from Everywidth's Help section
   and unzip it — one folder with `manifest.json`, `rules.json`,
   `background.js`, `devices.js`, `content.js`, `ew.css`,
   `popup.html/js`, `preview.html/js`, `sidepanel.html/js`,
   `scroll-together.js`, `update-check.js`, `options.html/js`,
   `capture.html/js`,
   `editor.js`, `editor-core.js`, `editor.css`,
   `icons/`, `README.md`,
   `PRIVACY.md`, `CHANGELOG.md`.
2. Open `chrome://extensions`, enable **Developer mode**,
   **Load unpacked** → choose the unzipped folder.
   Edge: `edge://extensions`; Brave: `brave://extensions` — same flow.
3. Click the Everywidth toolbar icon on any page →
   **Preview this page at every width**. That's standalone.
   (Reloading Everywidth online also works — Auto detects v0.3.12.)

Updating an unpacked install: from v0.3.12 the extension tells you
when a newer release exists (**!** badge + banner, or **Check for
updates**). Download the zip from the banner, replace the permanent
folder's contents (keep the same folder), then `chrome://extensions`
→ Everywidth → reload icon, and reload open Everywidth tabs.
Settings survive. Store installs update automatically (see
packaging below).

## Permissions, justified

| Permission | Why |
|---|---|
| `declarativeNetRequest` + host `<all_urls>` | Remove framing headers for any site you preview. Chrome requires host access for header modification on arbitrary framed sites; rule conditions narrow stripping to Everywidth frames and preview-tool origins you explicitly enable. |
| `activeTab` | Current tab URL on your click / menu / shortcut. |
| `contextMenus`, commands | Right-click preview + `Alt+Shift+E/W`. |
| `sidePanel` | Quick-check panel (Chrome 114+). |
| `alarms` | Daily update-check timer (v0.3.12). The GitHub latest-release request rides the existing `<all_urls>` host access — no new host permission. |
| `storage` | Settings (local) + current capture (session). |
| `scripting` | Scroll together, sync scroll, and full-page capture scrolling the exact frame/tab. |
| `cookies` (optional) | Privacy pack: cookie-presence badge only — values/names never read, shown or stored. |
| `browsingData` (optional) | Privacy pack: clear site data for a host you approve (profile-wide). |
| `privacy` (optional) | Privacy pack: profile-wide third-party-cookie toggle in Settings. |

No analytics, no accounts, no remote code, system fonts only. The
only network call of our own is the update check: a daily (opt-out
in Settings) GET to GitHub's latest-release API for this repo,
credentials omitted, no identifiers/tracking, ETag-cached locally.
URLs stored only with recents opted in. See `PRIVACY.md`.

## Limits (unchanged, honest)

Login/auth and third-party cookies, consent/bot checks, DRM video
(Netflix/YouTube playback), CSP beyond framing, service workers /
strict site policies, and mobile browsers (no install in mobile
Chrome/Safari) can still refuse. Public pages are the reliable case.
Record limits — never work around credentials.

## Test matrix — the 10 header-blocked sites (Dec 17, 2026)

For each: open the site, `Alt+Shift+E` (or right-click → Preview),
check phone + desktop frames load live; repeat in the side panel;
screenshot once. Expect the public page; login/consent/bot/DRM may
refuse.
- [ ] github.com  - [ ] google.com  - [ ] wakewater.com  - [ ] youtube.com
- [ ] facebook.com  - [ ] instagram.com  - [ ] x.com  - [ ] linkedin.com
- [ ] netflix.com  - [ ] apple.com
Also: example.com / starterdev.com (embeddable), localhost dev server,
pause-unblock restores blank frames, closing the workspace drops scope.

## What standalone still needs before a public/store release

1. **Real-browser pass:** load unpacked in Chrome + Edge + Brave,
   run the matrix above, verify side-panel scoping and captures.
   (This package was built and syntax-checked, not store-reviewed.)
2. **Chrome Web Store:** developer account, single-purpose listing
   ("responsive preview"), permission justifications (table above),
   privacy policy URL (host `PRIVACY.md`), data-use disclosures
   (no collection), 1280×800 screenshots of popup/workspace/panel,
   reviewer test instructions, staged rollout. Expect scrutiny on
   `<all_urls>` + header removal — the session/surface scoping and
   pause toggle are the answer; keep them.
3. **Edge Add-ons:** same Chromium package, separate listing/review.
   **Brave:** installs from the Chrome Web Store listing.
4. **Firefox:** separate build — MV3 with `sidebar_action` instead of
   `sidePanel`, event-page background instead of service worker,
   `browser_specific_settings.gecko.id`, AMO signing/review, and a
   `declarativeNetRequest` support check (Firefox's implementation
   differs; header removal may need a `webRequest` fallback there).
   Android Firefox/Kiwi where supported; mobile Chrome/Safari: no.
5. **Versioning/updates:** semver in `manifest.json` + `CHANGELOG.md`
   per release; store auto-update for store installs, manual reload
   for unpacked; tag the zip (`everywidth-unblock-vX.Y.Z.zip`) with a
   checksum in the GitHub release; never reuse a version number.
6. **Support surface:** support email/URL in the listing, uninstall
   + pause instructions (options page), and a feedback route that
   doesn't collect browsing data.

## Disable / uninstall

- Pause: popup → **Pause unblock** (or Settings toggle).
- Remove: `chrome://extensions` → Everywidth → Remove. Normal
  framing behaviour returns immediately; nothing remains.

## Privacy pack — same profile, not an isolated device

Frames are viewport sizes inside your Chrome profile, not a separate
device/browser/account. If the browser sends cookies in the framed
context, the site sees your existing session — e.g. Google showing
your avatar inside a "MacBook" frame is your real login. Everywidth
cannot read cross-origin frame content, cookie values or credentials.
Captures may include logged-in UI — check before sharing.

- **Session warning badge:** known account sites always warn in the
  popup/workspace/side panel. Opt-in (Settings) cookie-presence check
  (optional `cookies` permission) sharpens it for any host — presence
  only, values/names never read, shown or stored.
- **Cookie-free preview frames:** strips `Cookie`/`Set-Cookie` inside
  preview frames only (popup/workspace/Settings toggle). Normal tabs
  keep cookies. Not full isolation.
- **Per-site allowlist:** Settings → unblock only listed hosts
  (subdomains included; empty + on = unblock nothing). Applies to
  workspace, side panel, web app and any preview-tool origins you
  enabled (the web-app/extra-origin rules are dynamic now;
  `rules.json` documents their shape).
- **Incognito preview:** popup/workspace button opens the workspace
  in a separate cookie jar, after you allow the extension in
  Incognito (`chrome://extensions` → Details). Separate Chrome
  profile / Guest window is the strongest isolation.
- **Clear site data:** workspace/Settings, optional `browsingData`,
  two-tap confirm — logs the site out in the whole profile.
- **Block third-party cookies profile-wide:** Settings toggle via
  optional `privacy` permission, with override state shown; or
  `chrome://settings/cookies`. Affects every site, not just previews.
