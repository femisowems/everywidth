# Everywidth Unblock (prototype)

Separate companion extension — not part of the Everywidth web page.
It removes X-Frame-Options and Content-Security-Policy response headers
locally in your browser, only for sub-frame requests initiated by
Everywidth (see initiatorDomains in rules.json), so sites that block
embedding can preview live in Everywidth frames.

## Load unpacked (Chrome / Edge)
1. Put manifest.json, rules.json and content.js in one folder.
2. Open chrome://extensions and enable Developer mode.
3. Load unpacked -> choose the folder.
4. Open Everywidth, choose Extension unblock, reload frames.

## Scope and limits
- Header stripping happens only on your machine, only for Everywidth frames.
- Removing CSP is broad: narrow host_permissions and initiatorDomains
  before any public release, and review per-site.
- Login/auth flows may still refuse framing or third-party cookies.
- Disable or remove the extension to restore normal browser behaviour.
