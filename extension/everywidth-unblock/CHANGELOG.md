# Changelog

## v0.3.12 — Dec 29, 2026 (update checker: never silently stale again)

- **Daily update check**: a `chrome.alarms` timer (24h period) plus a
  throttled check on install/startup ask GitHub's latest-release API
  for femisowems/everywidth — at most one attempt a day, ETag-cached
  in `chrome.storage.local` (304s after the first), 403/429 backoff
  honouring Retry-After/rate-limit reset, offline checks silent.
  **Check for updates** in the popup, options and capture page checks
  on demand. The only network call of our own: credentials omitted,
  no identifiers, no tracking; opt out in Settings (manual button
  still works).
- **Newer release = "!" toolbar badge + banner** in the popup and
  capture page: version, direct release-notes and zip links,
  **Dismiss this version**, **Remind me in 7 days** (7-day snooze per
  version; a still-newer release re-shows). Installing stays manual —
  download the zip, replace the permanent folder's contents, reload
  at `chrome://extensions`, reload open Everywidth tabs. Nothing
  auto-installs, and the banner says so.
- Editor Save & close (v0.3.11), autosave persistence, confirmed
  Discard and full-page-plain unchanged. New permission: `alarms`
  only — the existing `<all_urls>` host access already covers
  `api.github.com`, so no new host permission.

## v0.3.11 — Dec 29, 2026 (Save & close you can see)

- **Explicit primary Save & close** in the editor's sticky header
  and in the capture top bar while the editor is open, replacing the
  plain ghost "Close editor — edits saved". **⌘S / Ctrl+S** saves &
  closes too — never the browser Save dialog, works while typing a
  label (the label is committed first), and a shortcut hint sits by
  both buttons.
- **Edits saved ✓ pill** by the editor title while editing
  (Autosave on → Saving edits… → Edits saved ✓), mirrored in the
  capture top-bar note.
- **Download edited while editing**: in the editor header, and the
  capture top-bar download flips from Download original to
  Download edited the moment an annotation exists (live dirty
  signal, not the autosave debounce). Top-bar Download/Copy/Share
  flush the autosave first so the last mark is never missed. The
  hidden edited preview no longer re-flattens on every autosave
  while editing — it regenerates once on Save & close.
- Capture page header shows the installed version as a prominent
  pill. Reminder: editor edits only save on close from v0.3.10+ —
  v0.3.9 and older drop them from preview/download on close, which
  the web app now warns about when it detects an old install.
- Autosave persistence, confirmed Discard edits and
  full-page-plain-by-default unchanged. No new permissions, no
  network.

## v0.3.10 — Dec 27, 2026 (closing the editor saves your edits)

- **Closing the editor saves**: annotations, crop, mockup choice and
  undo history autosave as a small vector doc in
  `chrome.storage.session`, keyed by capture id (never a rendered
  image — tall 2606×16384 full-page captures stay quota-safe).
  The closed capture page previews the edited composite, **Download
  edited PNG** is primary (Download original secondary), Copy/Share
  use the edited image, and reopening ✏️ Edit image restores
  everything, even after reloading the capture page.
- Only explicit **Discard edits** (confirmed) removes edits. A
  new/replaced capture clears the old doc and inherits nothing.
  Full-page stays plain unless cropped/framed explicitly. No new
  permissions, no network.

## v0.3.9 — Dec 27, 2026 (find the editor)

- **✏️ Edit image** is now a prominent second button beside
  **Download original** on the capture page (was a small ghost
  "Edit" that was easy to miss — and absent entirely on pre-v0.3.8
  installs, whose capture page still shows the old
  Download JPG / Copy image labels).
- The capture page header and the toolbar popup now show the
  installed extension version (read from the manifest) with a
  **Check for updates** link to the GitHub releases page, so an
  old install is obvious at a glance.
- Side-panel capture-done status and the standalone workspace
  capture button now point at ✏️ Edit image. No new permissions,
  no network calls.

## v0.3.8 — Dec 25, 2026 (capture editor, issue #74)

- **Edit button on the capture page** opens a calm, local editor:
  text, crop (drag or exact px), rectangle, circle, line, arrow,
  highlight, blur (pixelated), redact (solid), numbered pins,
  freehand, select/move/delete/duplicate, undo/redo, colour +
  stroke + text/pin sizes. Keyboard shortcuts, touch (one finger
  draws, pinch zooms) and an overview strip for tall captures;
  zoom/pan/fit/100% throughout. Annotations are vectors in
  original image pixels, so a 2178×16384 full-page stitch edits
  without a second full-size canvas and flattens once at export.
- **Exports are `…-edited` files**: PNG, JPG, PDF (tall captures
  slice into pages), copy, and share where the browser supports
  it. **Download original / Copy original are unchanged** — blur
  and redact only affect edited exports, so share those.
- **Device mockup is explicit** (phone/tablet/laptop/browser
  frame) and only for visible-area or cropped captures.
  Full-page stays plain by default: crop first, then add a
  mockup. Resetting the crop on a full-page capture removes the
  mockup again.
- Edits live only on the capture page until exported; a new or
  replaced capture drops them rather than carrying annotations
  onto a different website. No new permissions, no network calls.
- Tests: `node --test tests/editor.test.js` (core + guards) and
  `node tests/editor-browser.check.mjs` (real Chromium, unpacked,
  synthetic 2178×16384 capture driven with mouse/keyboard).

## v0.3.7 — Dec 25, 2026 (web Preview Sync scroll)

- **Sync scroll in Everywidth web Preview**: when Sync scroll is on,
  the extension joins the exact direct device frames of that
  Everywidth tab — cross-origin included — and mirrors scroll
  proportionally (percent of scrollable height), loop-guarded, with
  no prompt. Nested site frames and other tabs are refused; the
  session is bound to the sender tab by the worker and dies with it.
  Participant count is reported back for one quiet status note.
  Paused during web full-page capture so segment scrolling is never
  mirrored. No new permissions; silent capture from v0.3.5 and the
  v0.3.6 capture gate / open-tab bridge carry over.

## v0.3.6 — Dec 20, 2026 (capture gate + open-tab bridge)

- Re-injects the Everywidth bridge into already-open Everywidth tabs on
  install/update/startup. Chrome only runs manifest content scripts on
  new navigations, so an open tab kept reporting the old version after
  updating and Capture fell back to the Chrome tab-share prompt.
- Content bridge is idempotent; orphaned old copies stand down and the
  page takes the highest announced version.
- Web Capture sheet now shows **Update Everywidth extension** when the
  detected copy is older than v0.3.5 (or absent) and only uses Chrome
  tab capture after an explicit "Use Chrome tab capture instead" choice.

# Everywidth — Preview & Unblock extension changelog

## v0.3.5 — Dec 20, 2026 (silent Everywidth device capture)

- **No screen-share prompt in Everywidth.** The content bridge on
  Everywidth origins relays one bound Capture request to the worker.
  Visible capture uses `chrome.tabs.captureVisibleTab`, crops to the
  exact device in the worker, and returns only that crop to the page.
- **Full page auto-scrolls the exact frame.** The worker identifies the
  frame, measures/scrolls it (inner scrollers included), captures at
  Chrome's rate limit, hides sticky/fixed chrome after segment 1,
  stitches/downscales rather than crops, restores scroll, and reports
  progress/cancel. Tab/frame navigation aborts instead of capturing
  the wrong site. The whole device must fit in the visible tab.
- **Permission change:** `scripting` moves from optional to required
  for full-page frame scrolling and Scroll together. `cookies`,
  `browsingData` and `privacy` remain optional/click-only. No debugger
  permission, no screen-share API, no analytics or network calls.

## v0.3.4 — Dec 17, 2026 (top preview-tool presets)

- **Other preview tools gets top presets, still opt-in and off by
  default.** Fresh installs prefill `screenfly.org`,
  `responsivetesttool.com`, `amiresponsive.co.uk`, `mobileviewer.io`,
  `toolgrid.io` and `stylizecode.com` instead of the single
  responsivetesttool.com example. Each was checked live Dec 17, 2026:
  the tool's preview iframe is initiated by that domain (apex for
  Screenfly / responsivetesttool / Am I Responsive; `www` for
  MobileViewer / ToolGrid's responsive tester / Stylize Code's
  responsive tester — `initiatorDomains` matches subdomains, so the
  bare domain covers both). Screenfly + responsivetesttool were also
  confirmed live with Unblock on (use full `https://` URLs on
  Screenfly; `http://` previews stay blank there).
- **Not preset, deliberately:** `responsivedesignchecker.com` retired
  its preview feature in 2026 (no iframe to unblock) and
  `viewportresizer.com` is a parked "Coming Soon" page — presetting a
  parked domain would hand wholesale CSP removal to whoever owns it
  next. Either can still be typed in manually.
- **Existing lists are never expanded automatically.** If you already
  saved origins (especially with the toggle on), updating changes
  nothing; Settings gains an explicit **Add top presets** button that
  merges the presets into your list when you click it.
- No new permissions, no rule-shape change (still dynamic rule 2002,
  `sub_frame` only, initiator-scoped), no content script on those
  sites — quiet there, not hidden, exactly as v0.3.1.

## v0.3.3 — Dec 17, 2026 (full-page shot: wrong/previous website + partial image)

- **Root cause:** capture requests carried no tab identity, so the
  worker photographed whatever was active in the "current window"
  when it ran; and the capture page rendered whatever was in
  `chrome.storage.session`, ignoring storage-write failures. A large
  PNG data URL exceeds the ~10MB session quota, the write failed
  silently, and the previous capture (e.g. a Stripe visible-area
  slice while the user was on PayPal) was shown as the new result.
  Separately, the stitch capped canvas height in device pixels
  while drawing at `y × devicePixelRatio`, cropping the bottom of
  tall pages on retina displays — "only a portion".
- **Bound capture:** popup/side-panel clicks send a snapshot
  (tabId/windowId/URL/title), re-read at click time and re-verified
  after the permission prompt, before the first shot, between
  segments and after the last (title drift = warning, everything
  else aborts). Switching tabs/windows or navigating stops the
  capture with an explanation instead of photographing another site.
  Side-panel Following races are generation-guarded and stale
  bindings cleared; a paused preview that isn't the active tab is
  refused by name. Scroll together is paused for the captured tab.
- **No stale images:** the stored capture is invalidated
  synchronously when a capture starts, the capture page is bound to
  the capture id in its URL, and storage writes are checked —
  oversized images re-encode (JPEG/scale) to fit the quota, and any
  failure replaces the record with an error, never the old image.
- **Full height:** segment plan in `capture-core.js` (100 segments /
  50,000 CSS px caps, labelled truncation), output downscaled to fit
  canvas caps instead of cropped, instant (non-smooth) scrolling
  with actual-position verification and one retry, lazy-growth
  re-measure, inner-scroll-container detection + crop, sticky/fixed
  hidden after segment 1, scroll restored on success/cancel/error.
- **Progress + cancel:** toolbar badge %, inactive capture tab with
  progress in its title (clicking it cancels), popup status + cancel
  button, side-panel status line. Filenames now carry host, path,
  kind and timestamp. Capture page shows dimensions, page vs
  captured height, warnings, fit/actual-size.
- **Tests:** `tests/fullpage-capture.test.js` — mocked chrome APIs
  reproducing the PayPal/Stripe stale-capture report, tab switch,
  quota, scroll-lock, cancel and DPR-crop cases
  (`node --test tests/fullpage-capture.test.js`, 14 tests).
- No new permissions; `scripting` stays optional and click-only.

## v0.3.2 — Dec 17, 2026 (Scroll together + calmer popup)

- **Scroll together:** in the side panel and standalone workspace,
  scrolling the live preview scrolls the real tab, and scrolling
  the real tab scrolls the preview — proportionally, by percent of
  scrollable height. Wheel, touch, keyboard and scrollbar all work.
  Toggle in the popup, side panel, workspace or Settings; persisted,
  with a clear on/off/paused pill, and it pauses when the side
  panel stops following the active tab. Loop guard + rAF throttle +
  trailing debounce, so applied positions never echo back.
- **How:** the optional `scripting` permission (asked on the toggle
  click). The real tab and workspace frames are injected directly;
  the side-panel frame (not a tab, so unreachable by executeScript)
  gets a dynamically registered participant script scoped to the
  previewed origin only, removed on toggle-off/panel close. Nested
  site frames and unrelated tabs hello the background, are refused,
  and stay dormant. No page content is read — scroll percent only.
  Main-page scroll only; cross-origin navigation inside the
  side-panel preview drops the pairing until the next follow/reload.
- **Calmer popup:** one primary Preview action, compact icon grid
  (Side panel / Screenshot / Full page / Scroll together /
  Cookie-free / Incognito), Settings as a header icon, one-line
  same-profile note, full-width URL field, and Pause unblock /
  Open web app always visible within Chrome's popup height.
- No new permissions; `scripting` stays optional and click-only.

## v0.3.1 — Dec 17, 2026 (other preview tools, opt-in)

- **Quiet unblock in other preview tools:** Settings gains an opt-in
  *Other preview tools* origin list (prefilled example:
  `responsivetesttool.com`, generic — any origin you type). When
  enabled, a second dynamic `declarativeNetRequest` rule strips
  framing headers only for sub-frames initiated by those origins, so
  header-blocked sites load in that tool's device frames. Off by
  default; Pause unblock, per-site allowlist and cookie-free preview
  frames still apply.
- **Quiet, not hidden:** no content script, DOM or UI is injected
  into those sites, but involvement cannot truly be hidden — the
  extension is visible in `chrome://extensions`/toolbar/permissions,
  enabled origins are listed in Settings, and header stripping is
  inferable from network behaviour. No stealth, no credentials.
- No new permissions.
- **Domain move (Dec 17, 2026):** the web app moved to
  `everywidth.starterdev.com`. Content-script matches,
  `homepage_url`, static/dynamic unblock `initiatorDomains`,
  popup/workspace web-app links and the share-link target now use
  the new domain and keep `everywidth-xi.vercel.app` as a fallback,
  so detection and unblock work on both.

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
