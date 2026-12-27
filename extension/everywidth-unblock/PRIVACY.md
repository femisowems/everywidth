# Everywidth — Preview & Unblock: Privacy Policy (v0.3.10 draft)

_Last updated: Dec 25, 2026. Host this file at a public URL before a
Chrome Web Store / Edge Add-ons submission and link it in the listing._

## What the extension does

Everywidth previews web pages at multiple viewport widths inside
extension surfaces (popup, side panel, preview workspace) and,
optionally, inside the Everywidth web app. To do that it locally
removes framing response headers (`X-Frame-Options`,
`Content-Security-Policy`) for sub-frame requests inside those
surfaces only, while they are open. Optionally — off by default, only
for origins you explicitly enable in Settings (e.g.
the top presets — screenfly.org, responsivetesttool.com,
amiresponsive.co.uk, mobileviewer.io, toolgrid.io,
stylizecode.com — prefilled but off by default) — the same
header removal applies to
sub-frames initiated by those preview-tool origins. No content
script or UI is injected into those sites; that is quiet, not
hidden: the extension remains visible in `chrome://extensions`, its
toolbar icon and permissions, enabled origins are listed in
Settings, and header stripping is inferable from network behaviour.
No stealth is attempted.

## Data collection: none

- No analytics, telemetry, accounts, ads or tracking.
- No network calls of our own and no remote code. The only requests
  are the pages you choose to preview, loaded by your browser.
- Header modification is declarative (`declarativeNetRequest`); the
  extension never sees response bodies, page content, form data or
  credentials, and never handles sign-in.
- The current tab's URL is read only when you invoke the extension
  (toolbar, menu, shortcut) so it can be previewed.

## Data stored on your machine

- Settings (default preset, theme, unblock on/off, Scroll together
  on/off, and any preview-tool origins you enable) in local
  extension storage.
- Recent preview URLs **only if you opt in** in Settings (off by
  default, last 8, local only, clearable anytime).
- The most recent screenshot in session storage, cleared when the
  browser closes, until you download or copy it.
- Editor annotations (text, shapes, crop, blur/redact, mockup
  choice, undo history) autosave as a small vector doc in session
  storage, keyed by capture id, so closing/reloading the editor
  keeps your edits on that capture. The doc is cleared when the
  browser closes, when a new capture replaces it, or when you
  choose Discard edits. No rendered edited image is stored.
  Nothing is uploaded by the editor;
  sharing sends the edited file only where you choose. Blur and
  redact are baked into edited exports — the original download
  still shows everything.
- Nothing is synced to us or any third party. Uninstalling removes
  stored settings.

## Permissions

See the justified table in `README.md` / the options page. The
`scripting` permission lets Scroll together/sync scroll mirror scroll
position and lets full-page capture scroll the exact frame or tab you
chose. Web-workspace capture requests are accepted only from
Everywidth origins, bound to that tab, cropped in the extension, and
only the requested device crop returns to the page. While Scroll
together is on, a participant script registered for the previewed
origin only reports scroll position as a percent of page height so
the preview and the real tab can mirror each other; it reads no
page content, and it is unregistered when the mode turns off or
the surface closes.

## Contact

Via the Everywidth web app / GitHub repository listed in the store
listing. This policy changes only with a version bump recorded in
`CHANGELOG.md`.

## Same-profile sessions

Preview frames run in your browser profile at simulated viewport
sizes; they are not an isolated device. A framed site may see your
existing logged-in session if the browser sends cookies in that
context. The extension never reads cookie values, page content or
credentials. Optional, click-only privacy controls: cookie-free
preview frames, per-site allowlist, cookie-presence warning badge
(presence only), clear site data for a named host, profile-wide
third-party-cookie toggle, and Incognito preview guidance. Each
optional permission (`cookies`, `browsingData`, `privacy`) is requested only when you use that feature.
