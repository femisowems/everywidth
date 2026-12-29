# Changelog

All notable changes to Everywidth are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Extension update checker + extension v0.3.12**: an unpacked
  install can't update itself, so the extension now checks GitHub's
  latest-release API for femisowems/everywidth once a day
  (`chrome.alarms`, plus a throttled install/startup check; ETag-cached,
  403/429 backoff, offline-silent, no identifiers/tracking, opt-out in
  Settings) and also on demand via **Check for updates** in the popup,
  options and capture page. A newer release sets a **!** toolbar badge
  and a popup/capture banner with the version, direct release + zip
  links, **Dismiss this version** and **Remind me in 7 days** (7-day
  snooze per version). Installing stays manual — download the zip,
  replace the permanent folder's contents, reload at
  `chrome://extensions` — and is never claimed to auto-install.
  Editor Save & close from v0.3.11 is unchanged; the web app now
  distinguishes a detected v0.3.11 (Save & close works, no checker)
  from older installs. New permission: `alarms` only (the existing
  `<all_urls>` host access already covers `api.github.com`).

### Changed

- **Save & close you can see + extension v0.3.11**: the capture
  editor (web results and the extension capture page) now has an
  explicit primary **Save & close** button in its sticky header —
  and, on the extension capture page, in the capture top bar while
  the editor is open — instead of a plain ghost "Close editor".
  **⌘S / Ctrl+S** saves & closes (never the browser Save dialog,
  works while typing a label, and the label is committed into the
  saved doc). A visible **Edits saved ✓** pill sits by the editor
  title while editing (Autosave on → Saving edits… → Edits saved ✓),
  and **Download edited** is in the header while editing — the
  extension top-bar download flips from Download original to
  Download edited the moment an annotation exists, and top-bar
  Download/Copy/Share flush the autosave first so the last mark is
  never missed. Autosave persistence, confirmed Discard edits and
  full-page-plain-by-default are unchanged; the hidden edited
  preview no longer re-flattens on every autosave while editing.
- **Old-extension warning (detected < v0.3.11)**: a v0.3.9 install
  still captures silently, but its editor edits **won't save on
  close until v0.3.10+** — the web capture sheet, Help and the
  guided-tour extension check now say so plainly (detected version
  named, v0.3.10 distinguished from pre-v0.3.10) with Update links
  to Help and the GitHub Release. The extension capture page header
  shows its installed version as a prominent pill.

### Added

- **30-second guided tour**: first-time visitors get a slim
  "New here? 30-second tour" pill (Take tour / Maybe later / ×);
  dismissal and completion are remembered in this browser, so it
  never nags twice. Six spotlight steps — enter a site, the calm
  Desktop + iPhone start and device library, Sync scroll, Capture +
  ✏️ Edit image, Share link + QR, and quiet Unblock for blocked
  sites — with Back / Next / Skip, progress dots, ←/→/Esc keyboard
  control, and a bottom-sheet card on phones. Replay anytime from
  the footer **Tour** link, Guide, Help, or ⌘K ("Take the 30-second
  tour").

### Added

- **Settings & Shortcuts shortcuts (⌘/Ctrl+, and ? / ⌘/Ctrl+/)**:
  Settings now toggles with the platform convention **⌘,** (macOS) /
  **Ctrl+,** (Windows/Linux), and the shortcut reference opens with
  **?** (kept) or **⌘/Ctrl+/**, landing focused on the list. Both work
  while typing (URL bar included) without altering text, never fire
  during IME composition, and holding the keys doesn't flicker the
  dialog. Dialogs switch instead of stacking, focus returns to the
  invoking button, and the Settings/Shortcuts/palette buttons advertise
  their shortcuts (`aria-keyshortcuts` + tooltips, platform-correct).
  The palette gains matching Settings/Keyboard shortcuts rows. Guide's
  shortcut card now lists the real bindings. Honest limit, documented
  in Settings/Guide/Help: shortcuts can't fire while focus is inside a
  preview frame (especially cross-origin).

### Changed

- **Calmer command palette (⌘K)**: compact one-line rows (more
  commands per screen, 52px touch targets kept on phones), quieter
  badges (only Current/On keep a pill; the noisy "Nothing" badges are
  gone), count moved to the footer, and a calmer first-glance order —
  Presets (Start simple first), then Recent sites and Frequent
  commands before Actions/Devices/Export/Settings/Pages. Search ranks
  exact label prefixes first and highlights every query token; recent
  rows are terse with the full explanation for screen readers. Every
  command is preserved, including recent-site × / Delete / Clear all.

### Fixed

- **Closing the editor saves your edits + extension v0.3.10**: closing
  the capture editor used to remove annotations/crop from the preview
  and download (web results discarded the doc on unmount; the
  extension capture page kept showing/downloading the original).
  Now every edit autosaves a small vector doc bound to that capture
  (web: result state + sessionStorage; extension:
  `chrome.storage.session` keyed by capture id — never a rendered
  image, so a 2606×16384 full-page capture stays quota-safe).
  Closing keeps the edits: the closed preview shows the edited
  composite (flattened on demand), **Download edited** is primary
  with Download original secondary, Copy/Share use the edited image,
  mockups frame the edited/crop image, and reopening restores
  annotations, crop, mockup choice and undo history. Only explicit
  **Discard edits** (confirmed) removes them; a new/replaced capture
  inherits nothing. Full-page captures stay plain unless cropped /
  framed explicitly, as before.

- **✏️ Edit image you can actually find + extension v0.3.9**: the capture
  editor button is a prominent **✏️ Edit image**, second beside Download,
  on the extension capture page and in web capture results (was a small
  ghost "Edit", and absent on pre-v0.3.8 installs). Capture header and
  popup show the installed extension version with a **Check for
  updates** link; web update prompts name the editor, and Help flags
  older-but-working installs. GitHub Release v0.3.9 carries the zip.


- **Preview → Demo page crash fixed**: switching from a cross-origin
  preview to the **Demo page** could take the whole workspace into the
  "Something hiccuped" error boundary. The frame scroll-sync effect
  reran while the iframe still held the cross-origin document;
  `contentDocument` is null (no throw) cross-origin, so the later
  `addEventListener` threw a SecurityError. Attaching is now fully
  guarded (`attachFrameScrollListener`), rebinds on frame load so demo
  sync still works, and regression tests cover cross-origin attach plus
  corrupt/stale persisted state. Saved setups are untouched.

- **Dropdowns look like dropdowns**: the collapsed **Device library**
  banner on phones read as plain text (its disclosure marker was hidden
  with nothing in its place). It is now a proper button — plus icon,
  "23 devices · N open · tap to add", and a chevron that rotates when
  open, with `aria-expanded`/`aria-controls` and a 60px tap target.
  The same treatment applies class-wide to every collapsible row whose
  flex summary dropped the browser triangle: **Preview options**,
  **Export options**, **Why permission?**, **Download format**, capture
  **Details**, editor **Marks** and the Share dialog's "Could it be even
  shorter?" — rotating chevron, 44px target, hover/active/focus states,
  light and dark. The Capture menu chevron rotates too, frame **More**
  menus gain `aria-controls`, and **Why?** buttons grow to a 44px tap
  target. Extension preview/editor summaries get the same chevron in
  source (ships with the next extension release).

### Added

- **Capture image editor + extension v0.3.8** (issue #74): every capture
  result — web app and extension capture page — gains an **Edit** step:
  text, crop, rectangle/circle/line/arrow, highlight, blur/redact,
  numbered pins and freehand; select/move/delete, undo/redo, zoom/pan
  for tall full-page captures; edited PNG/JPG/PDF download, copy and
  share with an `-edited` filename, original always still downloadable.
  Device mockups in the editor are explicit-only for visible/cropped
  captures — full-page stays plain by default, crop first to frame a
  section. Everything is processed locally; blur/redact are burned into
  the edited export. GitHub Release v0.3.8 carries the zip.

### Fixed

- **Sync scroll in Preview at every width + extension v0.3.7**: web
  Sync scroll only ever scripted demo/same-origin frames, and the
  extension's Scroll together relay only joined standalone/side-panel
  surfaces — cross-origin device frames in the web app never scrolled
  together. The extension now joins the exact direct frames of the
  Everywidth tab (nested frames/other tabs refused) and relays scroll
  proportionally with a loop guard, silently. The canvas note is
  honest when the extension is absent/old. GitHub Release v0.3.7
  carries the zip.

### Changed

- **Full-page captures stay plain**: the **Device mockup** option now
  belongs to **visible** captures only. A full-page result shows just
  the plain tall screenshot — Download, Copy, Share and Retake, with
  download-format options collapsed below — no Plain/Device mockup
  tabs, templates, backgrounds or Download both. Visible captures
  keep the mockup exactly as before.

### Fixed

- **Extension v0.3.6 — Capture never silently falls back to screen
  sharing**: an open Everywidth tab could keep reporting v0.3.4 after
  updating (Chrome only injects manifest content scripts on new
  navigations), so Capture used the Chrome tab-share prompt. The
  extension now re-injects its bridge into open Everywidth tabs on
  install/update/startup, the page probes live and takes the highest
  announced version, and the Capture sheet shows **Update Everywidth
  extension** when the copy is old/absent. Chrome tab capture runs
  only after an explicit "Use Chrome tab capture instead" choice.
  GitHub Release v0.3.6 carries the zip.

### Added

- **Extension v0.3.5 — silent device capture, no screen-share prompt**:
  when Everywidth — Preview & Unblock v0.3.5+ is detected, per-device
  Capture no longer uses `getDisplayMedia`. The web app sends one bound
  request through the Everywidth-only content bridge; the extension
  photographs the sender tab with `chrome.tabs.captureVisibleTab`,
  crops to the exact device in the service worker, and returns only
  that crop. Full page identifies the exact frame, scrolls it inside
  the extension at Chrome's capture rate limit, stitches segments,
  restores scroll, and reports progress/cancel. The calm sheet stays
  Visible / Full page with one line. Without the extension (or with an
  older one), the existing one-line Chrome-asks-once tab-share fallback
  remains. `scripting` moves from optional to required for full-page
  frame scrolling and Scroll together; cookies/browsingData/privacy
  stay optional. GitHub Release v0.3.5 carries the zip.

- **Device mockup capture downloads**: the capture result now offers
  **Plain screenshot | Device mockup** — three templates (Phone with
  Dynamic Island, Laptop/browser with chrome + base, Tablet/desktop),
  auto-matched to the captured device and switchable, on transparent,
  deep-plum or light backgrounds. Download the mockup, the plain
  screenshot, or both (PNG/JPG/WebP/PDF), copy or share either.
  (Full-page captures were included at first; they now stay plain —
  see Changed above.)

- **Guided capture, explained before the prompt**: cross-origin
  capture now asks Chrome for this tab only
  (`preferCurrentTab`, `selfBrowserSurface: "include"`,
  `surfaceSwitching: "exclude"`, `monitorTypeSurfaces: "exclude"`),
  so the picker is Chrome's one-click "Allow this site to see this
  tab?" — the sheet explains that first (full explanation once, one
  line after), honestly: permission cannot be bypassed for
  cross-origin sites and Chrome asks every time. Visible capture is
  one click + Allow, auto-cropped exactly to the device frame with
  sharing stopped immediately; guided full page gives numbered
  scroll steps with segment-count buttons; cancel/picker-dismiss
  returns to the same sheet ready to retry with alternatives (Open
  original, demo/same-origin render). Export settings, last scope
  and the explained-prompt flag are remembered locally. Extension
  name is **Everywidth — Preview & Unblock** everywhere (manifest
  name/short_name/toolbar title, popup, side panel, preview,
  options, capture page, docs).
- **Per-device capture sheet**: pressing **Capture** on a device now
  opens a sheet for that device (anchored to its Capture button; a
  bottom sheet on phones) instead of capturing blind — one decision,
  **Capture visible** or **Capture full page**, each labelled with its
  CSS size, estimated output pixels and the honest method for that
  frame (exact render, tab permission, guided, paused placeholder, or
  unavailable, with Resume / Open original / Use Screenshot instead
  where those help). A preview thumbnail keeps the device's real
  aspect ratio (honest schematic cross-origin / paused / placeholder /
  very large pages). Format (PNG/JPG/WebP/PDF), scale, quality,
  filename and labelled/clean sit collapsed under Export options and
  are shared with the result preview; the device card itself shows
  Capturing… with progress and cancel, failures reopen the same sheet
  with the reason ready to retry, and the result puts Download /
  Copy / Share first with filename and collapsed details. ⌘K lists
  **Capture <device>…** for each open device; the toolbar menu names
  the selected device. `V` / `F` / `Esc` work inside the sheet.

- **Guide / Help / Changelog / Contact / Privacy pages + footer**: the
  busy Help section moved off the workspace into its own routes —
  `/guide` (short tour), `/help` (Unblock install, standalone
  features, blocked-sites fixes and the 10-site test list, with
  per-site routes back into the workspace), `/changelog`, `/contact`
  and `/privacy` — linked from the header (Guide / Help), a compact
  footer on every page, the ⌘K Pages group, and the sitemap. The
  workspace is devices-first again, especially on phones. Install
  steps now say to unzip into a permanent folder (deleting the
  load-unpacked folder from Downloads breaks the extension).

- **Compact share links + QR code**: Share now opens a dialog with a
  short readable link that carries only what differs from the
  defaults (`?u=google.com&p=start` instead of a ~600-character
  base64 `#s=…` fragment), a QR code drawn on-device (vendored
  encoder, no network, no shortener), copy, native share where
  available, and QR PNG download. The dialog shows the before/after
  length and explains why there is no `/s/abc123` shortener (it would
  need server storage, expiry and abuse handling, and would break
  the "uploads nothing" promise). Old `#s=…` links keep restoring
  exactly; re-sharing one produces the compact form. ⌘K and the `C`
  shortcut open the same dialog.
- **Enter Site Url:** the URL field is now labelled "Enter Site Url:"
  with placeholder `example.com, https://example.com/page,
  localhost:5173` (label stays visible on phones, placeholder sized
  to fit).

### Changed

- **Calm default workspace + phone-first layout**: fresh workspaces now
  start with exactly two frames — **Desktop Full HD + iPhone 16 Pro**
  ("Start simple") — instead of the overwhelming 8-frame Launch check
  set, which stays available as an opt-in preset. Stale uncustomized
  default layouts (including the old 8-frame launch set) migrate to the
  calm default; customized layouts and explicitly picked presets
  restore exactly. **Reset screens · Desktop + iPhone** returns to the
  two-frame default. On phones, the hero shrinks, URL + devices land in
  the first viewport, the toolbar sticks compactly below the canvas,
  the device library collapses below the frames, and per-frame actions
  become one icon row with an overflow menu. The dark what-is
  animation source lands in `docs/animation/` (README GIF embed
  follows once the binary is uploaded to the repo root).
- **Schema-v4 one-time reset + phone header fixes**: saved layouts from
  before schema v4 with more than 2 frames (e.g. a phone still
  restoring 7 devices, even if older code marked it customized) reset
  once to Desktop Full HD + iPhone 16 Pro, keeping URL, mode and
  preferences; layouts saved after the reset restore exactly. The
  share button is icon + "Share" on phones (one line, equal height
  with Preview/Demo, flips to "Copied ✓"), and frame headers stack
  device name over truncated dimensions with the Live pill pinned
  right, so name and dimensions can no longer overlap.


### Added

- **Command palette (⌘K) grouped + fuzzy, removable recents**: the
  palette now opens grouped — Presets (Start simple first), Frequent,
  Actions, Recent, Devices, Export, Settings — with icons,
  descriptions, live state badges (Current / On / On canvas) and
  shortcut hints, and fuzzy multi-token search ("iph16", "shr lnk")
  over labels, descriptions and keywords. Recent websites can be
  removed one by one (× on the recent chips and in ⌘K, or Delete on
  the selected Recent row) or cleared all at once; removal persists
  immediately, never touches the current preview, and recent sites
  are never usage-tracked.

- **Extension v0.3.4 — top preview-tool presets**: Other preview
  tools (opt-in, off by default) now prefills the verified top
  presets — `screenfly.org`, `responsivetesttool.com`,
  `amiresponsive.co.uk`, `mobileviewer.io`, `toolgrid.io`,
  `stylizecode.com` — instead of the single responsivetesttool.com
  example. Each origin was checked live Dec 17, 2026 (preview iframe
  initiated by that domain; `www`-served tools covered via subdomain
  matching); Screenfly + responsivetesttool confirmed live with
  Unblock on. `responsivedesignchecker.com` (preview retired in
  2026) and `viewportresizer.com` (parked) were deliberately not
  preset. Existing saved lists are never expanded automatically —
  Settings gains an explicit **Add top presets** merge button. No
  new permissions; rule 2002 unchanged. GitHub Release v0.3.4
  carries the `everywidth-unblock.zip` asset; README/Help links
  point at it.

### Added

- **Extension v0.3.3 — Scroll together, redesigned popup, full-page
  capture fix; site moves to everywidth.starterdev.com**: scrolling
  the side-panel/workspace preview scrolls the real tab and vice
  versa, proportionally by percent of page height, loop-guarded and
  persisted. The toolbar popup is redesigned around one primary
  Preview action with a compact icon grid, a one-line same-profile
  note, and Pause / Open web app always visible. Full-page capture
  is bound to the exact tab/URL/title at click (a tab switch aborts,
  stale captures are invalidated) and tall pages downscale instead
  of cropping — fixing captures that showed a previous site. The
  live site is now <https://everywidth.starterdev.com> (valid SSL;
  GitHub About flipped); extension detection/unblock cover the new
  domain with the everywidth-xi.vercel.app fallback kept. README
  redesigned with plain-language badges (Free forever · No sign-up ·
  Phones → desktops · Live preview · Chrome extension · Open
  source). No new permissions. GitHub Release v0.3.3 carries the
  `everywidth-unblock.zip` asset; README/Help links point at it.

### Added

- **Extension v0.3.1 — other preview tools (opt-in)**: Everywidth —
  Preview & Unblock can now work quietly inside other
  responsive-preview tools you explicitly enable — e.g.
  responsivetesttool.com — as well as in Everywidth itself. Settings
  gains an origin list prefilled with `responsivetesttool.com` as the
  example, **off by default**; when enabled, a second
  `declarativeNetRequest` dynamic rule (2002) strips framing headers
  only for sub-frames initiated by the listed origins. No content
  script or UI is injected there (quiet, not hidden — visible in
  `chrome://extensions`, origins listed in Settings, header stripping
  inferable from network behaviour); pause, per-site allowlist and
  cookie-free preview still apply; no new permissions. Help gains the
  enable steps, honesty notes and test report: mocked-Chrome rule
  checks 51/51 (normalization, rule 2002 scoping, no injection,
  simulated blocked frame) and a live responsivetesttool.com baseline
  (single 1024×600 sub-frame; GitHub/Apple refused without Unblock).
  Real-Chrome verification still pending — not faked. GitHub Release
  v0.3.1 carries the `everywidth-unblock.zip` asset; README/Help links
  point at it.


### Added

- **Standalone extension v0.3.0 + privacy pack**: Everywidth —
  Preview & Unblock no longer needs an Everywidth tab. Toolbar popup,
  right-click page/link and `Alt+Shift+E` preview the current tab (or
  any pasted URL) at every width in the extension's own workspace;
  `Alt+Shift+W` opens the side panel. Seven features: current-tab
  preview, side panel, presets/custom widths/breakpoint sweep, sync
  scroll (optional `scripting`), visible + full-page screenshots,
  privacy pack, share/export + settings. Unblock scope is now a
  session rule per open surface (removed on close) plus a dynamic
  web-app rule, both honouring the per-site allowlist and cookie-free
  preview; minimum Chrome 114. **Same-profile honesty:** frames are
  viewport sizes in your Chrome profile, not an isolated device, so a
  site may show you logged in — the workspace shows a small
  "⚠ Same profile · may be logged in" pill on account sites, and the
  extension adds a session badge (cookie presence only, values never
  read), cookie-free preview frames, per-site allowlist, Incognito
  preview, confirmed clear-site-data, and a third-party-cookie
  toggle (optional `cookies`/`browsingData`/`privacy` permissions,
  click-only). Help carries the standalone plan, surface mockups,
  architecture/permissions, and the Chrome Web Store / Edge / Brave /
  Firefox checklist; zip now includes README + PRIVACY + CHANGELOG.
  Real-browser load test still pending — not faked.


### Changed

- **Copilot code review off**: PRs no longer request Copilot review
  (quota); no in-repo trigger existed (no CODEOWNERS/workflow/template
  mention). Copilot co-author trailer kept — separate from review quota.
  See README / docs/RELEASE.md.
- **Quiet workspace / silent Unblock**: the extension now just unblocks.
  Auto routes blocked sites live via Unblock when detected with only a
  tiny "● Unblock on" pill — automatic popup, toasts and confirmations
  removed; one-line router with modes collapsed under Preview options;
  10-site fixes/install/test matrix collapsed into Help below the
  workspace (including why the confirmations existed); Why? / Get
  Unblock only when the extension is absent.

### Added

- **10 blocked sites · EOD fixes** (re-verified Dec 17, 2026 18:33 UTC):
  github, google, wakewater, youtube, facebook, instagram, x, linkedin,
  netflix and apple with exact framing headers, the 8 fixes in order,
  per-site Live/Screenshot/Extension/Proxy status, and one-click
  Screenshot route / Extension route / Guided capture / Open original
  per site. Copy keeps #3 Screenshot/headless (**server-rendered exact
  widths, no user scrolling**; best on mobile; `service-required`,
  never faked) unambiguous from #4 guided tab capture (**you scroll the
  real tab in another tab/window; Everywidth stitches/exports; not live
  in every frame**; limited on mobile, desktop Chrome recommended),
  with mobile guidance throughout (extension not in mobile
  Chrome/Safari; live iframe still blocked; open original/staging
  works). Everywidth Unblock bumped to **v0.2.0** with a one-click
  downloadable **`everywidth-unblock.zip`** (browser-generated from the
  exact prototype files), desktop-Chrome load-unpacked steps, detection
  handshake check, scoped header stripping (Everywidth sub-frames
  only), 10-site test matrix, and login/cookie/DRM/bot/CSP/
  service-worker/mobile limits in UI, README and docs.

- Blocked-site explanation popup: every website that can't be shown
  live explains why in a plain-language, accessible dialog once per
  site per session — hostname, exact `X-Frame-Options` /
  `frame-ancestors` values and verdict source, with Screenshot mode /
  Extension unblock / Open original / Try staging-localhost / Dismiss
  actions. Unknown or slow sites get softer "may be slow, blocked, or
  require login/bot check" copy with a Check headers action instead of
  a false certainty; embeddable sites load with no popup, and the
  extension-detected live route stays quiet too. **Why?** buttons on
  affected frames (head + placeholder), the router panel, the
  blank-frames notice, the breakpoint sweep, and a "Why can't this
  site be shown?" command-palette entry reopen it on demand. The
  dialog is viewport-clamped on phones, traps focus, and returns focus
  to its trigger. Session-only state — never persisted or shared.

- Exact session restore across reload/reopen: last preview/router mode,
  URL/demo, which screens are open and how many (order, custom
  frames/sizes, per-frame rotate/pause), focused frame, orientation,
  zoom/density, overlays, custom width & sweep enabled state, and
  capture labelled/clean preference all persist (flushed on
  pagehide/visibilitychange as well as debounced) and restore exactly.
  Intentional customized layouts are respected — 1/4/8/11 screens, even
  an empty canvas — while stale uncustomized "launch" state still
  migrates to the two-per-category default. New **Reset screens · 8
  default** action (toolbar, Settings, command palette; undoable, keeps
  URL/mode/preferences). Share links carry screens/focus/mode too.
  Reload-restore tests cover 1/4/8/11 screens, mode changes, custom
  frames, focused frame, stale state, and reset.

- Hybrid preview router: **Auto route** (default; Live iframe for
  embeddable/localhost/staging/demo, Screenshot mode for header-blocked
  sites), explicit **Live / Screenshot / Extension unblock / Proxy
  experimental** modes (`M` cycles, command-palette entries), verdict
  pill from the verified Dec 16, 2026 embed test list refreshed by the
  new SSRF-guarded `GET /api/embed-check` endpoint (Check headers button
  + automatic check for unlisted hosts; http/https and default ports
  only, every resolved address must be public, pinned-IP connect against
  DNS rebinding, per-hop redirect re-validation, headers-only, timeout,
  rate limit, brief cache). Screenshot mode wires guided tab capture of
  the original site's tab plus PNG/JPG/WebP/PDF export, with labelled
  placeholders and a `service-required` `POST /api/screenshot` contract
  for exact-width headless rendering — screenshots are never faked.
  Extension mode adds the Everywidth Unblock detection handshake and
  downloadable prototype files (also in `extension/everywidth-unblock/`),
  scoped to Everywidth-initiated sub-frames. Proxy is gated off by
  default behind a per-session toggle with an `endpoint-required`
  `/api/proxy` — no open public proxy. Mode persists locally and in
  share links; the proxy gate never persists. Unit tests cover verdict
  logic, SSRF classification/validation, redirect handling, and router
  state. See `docs/HYBRID-ROUTER.md`.

### Fixed

- Wordmark spacing tightened: “Every” and “width” now render as one text
  unit with zero flex gap between the halves, `-0.04em` tracking and a
  `-0.02em` kern into the violet “w” (`#8B5CF6` on dark), in the header,
  footer and Open Graph image. Previously the header's flex `gap` landed
  between the two halves, making the logo read as “Every width”.

### Changed

- Custom width & sweep is now an opt-in section: hidden by default on
  fresh load (cleaner sidebar/workspace), revealed by the
  **Custom width & sweep** toolbar toggle (`aria-pressed` /
  `aria-expanded`, keyboard accessible), `S`, or the command palette.
  Enabling shows custom width/height, add-as-frame, breakpoint chips,
  sweep preview, play/pause, −40/+40px steppers, pin-this-width and the
  readout, moves focus to the section heading, and announces via the
  live region. Disabling hides the section, stops the sweep animation,
  returns focus to the toggle, and keeps custom frames already added.
  The preference persists in local storage and share links; stale saved
  state and older share links without the flag keep the section hidden.

### Added

- Full-page capture: auto-scrolls the focused frame (or every frame)
  step by step with overlap, waits for lazy content per segment, and
  stitches one tall image — sticky/fixed headers once, footer exact,
  scroll position restored, progress with segment/percent and cancel,
  30,000px / 60-segment safety cap. Cross-origin sites use guided
  tab capture (you scroll, Everywidth stitches), labelled honestly.
  `Alt+P`, per-frame Full page button, tall scrollable preview,
  `everywidth-<device>-<width>x<fullHeight>-fullpage-<timestamp>.png`.
- Capture download formats: PNG, JPG, WebP (where supported) and PDF
  (single tall page or paginated A4/Letter), with quality slider,
  1×/2× scale, background fill for JPG/PDF, and filename preview per
  format. Copy image remains PNG. Unit tests cover segment planning,
  caps, scale, format filenames, PDF page plans and PDF bytes.
- Screencapture: PNG capture of the canvas, focused/selected frame,
  all frames as a contact sheet, or all frames as individual PNGs —
  toolbar Capture menu, per-frame Capture button, sweep capture, and
  `P` / `⇧P` shortcuts. Labelled (device/viewport/URL/timestamp header
  + breakpoint ruler) or clean output, preview modal with metadata,
  Download PNG, Copy image where supported, Retake/Cancel, and
  `everywidth-<device>-<width>x<height>-<timestamp>.png` /
  `everywidth-canvas-<timestamp>.png` filenames. Demo and same-origin
  frames render directly; cross-origin sites use the browser's
  tab-capture permission flow (`getDisplayMedia`, choose "This tab"),
  cropped to the frame or canvas — silent cross-origin screenshots
  are not possible and are never claimed. Unit tests cover filenames,
  method choice, contact-sheet layout, crop math, and metadata.

### Fixed

- Mobile Capture menu clipping: the menu was anchored to its narrow
  toolbar group, so on phones its left half rendered off-screen with
  the item text cut off. It is now a viewport-clamped popover
  (`lib/popover.ts`, unit-tested at 320/360/390/430/768px, portrait and
  landscape): 12px safe inset on every side, flips above the button
  when space below is short, scrolls internally when neither side
  fits, closes on outside tap / Escape / focus-out, arrow-key
  navigation, and focus returns to the Capture button on Escape. The
  same audit hardened every other overlay — command palette, settings,
  capture preview, progress panel and toasts all fit within
  `calc(100vw - 24px)` / `calc(100dvh - 24px)` with wrapping text.
- Breakpoint-ruler edge labels: the ruler track is inset 18px on both
  sides and the first/last labels are explicitly left/right-aligned
  inside it, so “320” and “1920” render in full instead of clipping at
  the canvas edge.
- Overlapping workspace layout: the sidebar/canvas grid, panels, toolbar,
  device library and frame cards are now fully contained
  (`min-width: 0` / `max-width: 100%` throughout, wrapping frame toolbars
  and library items), frame display scale is capped to the canvas column
  at any zoom, and breakpoint-ruler labels thin out instead of colliding.
- Breakpoint sweep preview is now a compact, height-capped stage labelled
  "one resizable viewport — not a device frame", with play/pause,
  −40/+40px steppers, pin-this-width and a width/breakpoint readout,
  instead of a full-height phone-looking screen in the sidebar.
- Stale saved "launch" layouts (schema v3): a saved layout still claiming
  the Launch check preset but no longer matching it — and never
  intentionally customized — migrates back to the current
  two-per-category / 8-frame default. Intentional removals, additions and
  reorders are marked customized and respected exactly as saved.

### Changed

- Default workspace (Launch check preset) now opens with two devices per
  category — 2 phones, 2 tablets, 2 laptops, 2 desktops (8 frames).


## [1.0.0] — 2026-12-15

### Added

- Live multi-device responsive preview workspace — the whole product, at
  the root route: URL, bare-domain and localhost previews across a
  23-device library, 6 presets and custom viewports (240–2560px), with
  orientation, zoom, density, grid/ruler and safe-area overlays.
- Animated breakpoint sweep (320→1920) with pin-this-width and
  reduced-motion manual stepping.
- Versioned share-state links and schema-versioned local persistence;
  older payloads restore with retired fields ignored.
- Command palette (⌘K), layout undo/redo, settings with state
  import/export/reset, light/dark/system themes, keyboard shortcuts.
- Honest limits labelling: embedding-blocked sites, cross-origin
  sync-scroll and screenshot restrictions, live-frame budget warnings.
- CI (typecheck, lint, unit tests, production build) and Vercel deployment
  with production from `main` and previews for pull requests.

[Unreleased]: https://github.com/femisowems/everywidth/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/femisowems/everywidth/releases/tag/v1.0.0
