# Everywidth Unblock (prototype v0.2.0)

Separate companion extension — not part of the Everywidth web page.
It removes X-Frame-Options and Content-Security-Policy (plus
report-only) response headers locally in your browser for **any
http/https site** framed by Everywidth — generic header stripping, not
a 10-site allowlist (the 10 below are only the test matrix). Scope is
Everywidth-only: only `sub_frame` requests initiated by an Everywidth
origin (see `initiatorDomains` in `rules.json`); top-level browsing is
never touched and no credentials are handled.

## Load unpacked (desktop Chrome)
1. Download `everywidth-unblock.zip` from Everywidth's collapsed
   **Help** section below the workspace (or **Get Unblock** on a blocked
   site) and unzip it — one folder with `manifest.json`, `rules.json`,
   `content.js`, `background.js`, `popup.html/js`, `options.html/js`,
   `icons/`, `README.md`.
2. Open `chrome://extensions` and enable **Developer mode** (top right).
3. **Load unpacked** → choose the unzipped folder.
   Edge/Brave: same flow via their extensions page.
4. Reload Everywidth. That is it — **Auto detects Unblock silently and
   blocked sites load live on their own**, with only a tiny
   "● Unblock on" pill. No mode to pick, no confirmation screens. (The
   only prompts are Chrome's own install/permission ones.)

## Popup & options
Click the toolbar icon for status and an enable/disable toggle for the
header-stripping ruleset (no page data is read). The options page
(right-click icon → Options, or chrome://extensions → Details →
Extension options) explains scope, privacy, testing and uninstall.

## Privacy & security
- No analytics, no network calls, no storage of page content or URLs.
- The content script runs only on Everywidth pages (production,
  localhost, 127.0.0.1) and only announces the extension version for
  the detection handshake (`everywidth-unblock:ready` / `:ping`).
- Header stripping is declarative (`declarativeNetRequest` rules in
  `rules.json`): the extension never sees response bodies.
- `host_permissions: <all_urls>` is required by Chrome for
  modifyHeaders rules to apply to arbitrary framed sites; the rule
  condition narrows actual stripping to `sub_frame` requests initiated
  by Everywidth only. Review `rules.json` before installing — that is
  the whole behaviour. Narrow before any public/Web Store release.

## Disable / uninstall
- Pause: toolbar popup → Disable unblock (ruleset off, handshake stays),
  or chrome://extensions → toggle Everywidth Unblock off.
- Remove: chrome://extensions → Everywidth Unblock → Remove. Normal
  browser framing behaviour is restored immediately; nothing remains.

## Scope and limits
- Header stripping happens only on your machine, only for Everywidth
  frames, for any target site: `declarativeNetRequest` removes
  `X-Frame-Options` / `Content-Security-Policy` (+ report-only) only
  for `sub_frame` requests initiated by Everywidth
  (everywidth-xi.vercel.app, localhost, 127.0.0.1). No top-level
  browsing changes, no credential handling.
- Self-hosted / artifact-preview Everywidth origin? Add that origin to
  `initiatorDomains` in `rules.json` and to `content_scripts.matches`
  in `manifest.json`, then reload the unpacked extension. Chrome does
  not allow wildcard initiators, by design — that is what keeps the
  scope Everywidth-only.
- Removing CSP wholesale is broad: narrow `host_permissions` and
  initiatorDomains before any public release, and review per-site.
  Service workers / strict site policies can still break pages.
- Login/auth flows may still refuse framing or third-party cookies.
- Impossible cases remain impossible: login/auth and third-party
  cookies, consent/bot checks, DRM video (Netflix/YouTube playback),
  CSP beyond framing, service workers / strict site policies, and
  mobile browsers (no extension install in mobile Chrome/Safari).
- Not available in mobile Chrome/Safari. Use desktop Chrome/Edge/Brave,
  or Android Firefox/Kiwi where supported.
- Disable or remove the extension to restore normal browser behaviour.

## Test matrix — the 10 header-blocked sites (Dec 17, 2026)
For each: open Everywidth and load the site in Auto (or use its
Extension route card in collapsed Help). Expect the public page live in
frames; login, consent, bot-check and DRM flows may still refuse —
record that, do not work around credentials.
- [ ] github.com  - [ ] google.com  - [ ] wakewater.com  - [ ] youtube.com
- [ ] facebook.com  - [ ] instagram.com  - [ ] x.com  - [ ] linkedin.com
- [ ] netflix.com  - [ ] apple.com
