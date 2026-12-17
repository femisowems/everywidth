# Hybrid preview router

No single mode fixes every site. Browsers enforce `X-Frame-Options` and
CSP `frame-ancestors` before page code runs, and no script, service
worker, or fetch trick in a normal web page can override that for an
arbitrary cross-origin site. Everywidth therefore routes instead of
pretending one trick beats browser security.

## Modes

| Mode | What happens | Best for |
| --- | --- | --- |
| **Auto route** (default) | Live iframe unless the header verdict says the site forbids framing, in which case Screenshot mode. | Everyone; the honest default. |
| **Live iframe** | Real interactive frames at exact CSS viewports. Blocked sites stay blank — that is the browser enforcing the site's headers. | Embeddable sites, localhost, staging, demo. |
| **Screenshot** | Two routes, kept unambiguous. **#3 Screenshot/headless service:** server-rendered exact device widths, **no user scrolling**, no tab sharing — works best on mobile (images in frames, export/share); `service-required` until configured, never faked. **#4 Guided tab capture:** you open the real site in another tab/window and **scroll it yourself**; Everywidth stitches segments and shows/exports one image — it does **not** live-render that tab inside every device frame simultaneously. Frames hold labelled placeholders meanwhile. Guided is limited on mobile (tab switching/display-capture support); desktop Chrome recommended. | Blocked public sites, visual QA, full-page capture. |
| **Extension unblock** | The optional **Everywidth Unblock** companion (separate install, downloadable `everywidth-unblock.zip` v0.2.0) removes framing headers locally for any http/https site framed by Everywidth (generic — 10 sites are only the test matrix), only for sub-frame requests initiated by Everywidth; top-level browsing untouched, no credentials handled. Desktop Chrome/Edge/Brave (Android Firefox/Kiwi where supported); not mobile Chrome/Safari. | True live preview of blocked sites in your own browser. |
| **Proxy · experimental** | Gated off by default behind a per-session toggle. No open public proxy is run; frames show the gate / endpoint-required state. | Reviewing the trade-offs; not a working preview route today. |

`M` cycles modes; the command palette lists them too. The chosen mode
persists locally and in share links. The proxy gate is per-session only:
it never persists, never travels in a share link, and always starts off.

## Verdict

The verdict pill starts from a verified embed test list (checked live
Dec 16, 2026 (10 blocked sites re-verified Dec 17, 2026 at 18:33 UTC;
per-site status + one-click routes in the workspace's
"10 blocked sites · fixes" section and `lib/blocked-sites.ts`) —
e.g. example.com and starterdev.com embeddable;
github.com and wakewater.com blocked) and is refreshed by the server
header check: automatically for hosts outside the list, or any time via
**Check headers**. Localhost/LAN addresses are always Live and are never
sent to the server.

### `GET /api/embed-check?url=<encoded>`

```json
{
  "url": "https://github.com/",
  "finalUrl": "https://github.com/",
  "status": 200,
  "xFrameOptions": "deny",
  "frameAncestors": "'none'",
  "verdict": "blocked",
  "recommendedMode": "screenshot",
  "checkedAt": "2026-12-16T18:12:00Z"
}
```

`verdict` is `embeddable | blocked | unknown`. DENY/SAMEORIGIN or a
`frame-ancestors` list excluding Everywidth → blocked; neither header
forbidding framing → embeddable; fetch failure, bot wall, or ambiguous
headers → unknown (try Live, label honestly). Enforcing CSP
`frame-ancestors` wins over `X-Frame-Options`; report-only CSP never
blocks and is ignored.

SSRF guards (this endpoint fetches a user-supplied URL, so it is built
like an SSRF surface):

- http/https only, no embedded credentials, default ports only (80/443)
  so it cannot double as a port scanner.
- DNS is resolved first and **every** returned address must be public —
  private, loopback, link-local, CGNAT, benchmarking, documentation,
  multicast, reserved, and cloud-metadata ranges are rejected, IPv4 and
  IPv6 alike (including IPv4-mapped IPv6 and NAT64/6to4/Teredo).
- The request **pins the validated IP** through a custom DNS `lookup`,
  so a rebinding resolver cannot swap in a private address between
  validation and connect. TLS SNI and Host stay the hostname.
- Redirects are followed manually (max 5) and every hop is
  re-validated and re-resolved the same way.
- Headers only: the body is never read or returned, the socket is
  destroyed once headers arrive, header size is capped (64 KB), each hop
  times out (5 s), no cookies or credentials are forwarded, results are
  cached briefly per URL, and requests are rate-limited per client.

## Screenshot service contract

Route #3 is **server-rendered exact device widths with no user
scrolling** and no tab sharing — the mobile-friendly route (images land
in frames for export/share from the phone). It is not guided tab
capture (#4: you scroll the real tab in another tab/window, Everywidth
stitches; not live in every frame; limited on mobile).

Exact-width screenshots require rendering outside a frame, in headless
Chromium. That cannot run free inside this Vercel deployment (binary
size, memory, per-request cost), so the route implements the contract
and answers `service-required` until a service is configured
deliberately. Screenshots are never faked.

```http
POST /api/screenshot
Content-Type: application/json

{
  "url": "https://wakewater.com/",
  "viewports": [{ "w": 402, "h": 874 }, { "w": 1440, "h": 900 }],
  "fullPage": true,
  "format": "png"
}
```

- `200 { images: [{ viewport: {w,h}, url, width, height, fullHeight }], checkedAt }`
  once a service is wired (scroll + stitch for full page, 30,000px /
  60-segment cap).
- `503 { error: "service-required" }` until then; the UI falls back to
  guided tab capture (#4) and says so — never a fake image.
- The route already validates the payload (≤8 viewports, sane sizes,
  png/jpeg/webp, ≤16 KB body) and the target URL with the same SSRF
  guards as `/api/embed-check`. A future worker must re-run those guards
  at render time, redirects included, and add queueing, caching, rate
  limits, and storage/abuse controls. No cookies or credentials are
  forwarded, so auth/private pages stay out of scope by default.

## Extension unblock

Prototype v0.2.0 source lives in `extension/everywidth-unblock/`
(`manifest.json`, `rules.json`, `content.js`, `README.md`). The router
panel offers a one-click **`everywidth-unblock.zip`** (generated in the
browser from the exact same files, `lib/zip.ts`) plus the four files
individually. Desktop Chrome: download zip → unzip →
`chrome://extensions` → Developer mode → Load unpacked → choose folder
→ back in Everywidth tap **Check again** (detection handshake should
read detected · v0.2.0) → Reload frames. Edge/Brave same flow; not
available in mobile Chrome/Safari (Android Firefox/Kiwi where
supported). Test instructions + 10-site matrix (github, google,
wakewater, youtube, facebook, instagram, x, linkedin, netflix, apple)
are in the extension README and the per-site Extension route cards;
expected limits: login/third-party cookies, consent/bot checks, DRM
playback, broad CSP removal, service workers/strict site policies,
mobile unavailability.

- `declarativeNetRequest` removes `X-Frame-Options` and
  `Content-Security-Policy` response headers **only** for `sub_frame`
  requests whose initiator is Everywidth (production, localhost,
  127.0.0.1). Nothing is stripped for other sites or other people.
- The content script announces presence on Everywidth pages only
  (`everywidth-unblock:ready`, version only) and answers
  `everywidth-unblock:ping`; the panel shows detected / not detected.
- Removing CSP wholesale is broad: narrow `host_permissions` and
  initiator domains before any public release, and review per-site.
  Login/auth flows may still refuse framing or third-party cookies.

## Proxy (experimental, gated)

A server proxy could fetch a public page, strip framing headers, and
rewrite asset URLs — and would break on auth, cookies, checkout, forms,
WebSockets, service workers, strict CSP, and bot checks, while creating
an open-proxy abuse and SSRF surface (and terms/security risk). It is
therefore **not** shipped as a working route:

- UI gate is off by default, per-session only, with explicit warnings.
- `GET|POST /api/proxy` answers `403 proxy-disabled` (or
  `503 endpoint-required` if the operator sets
  `EVERYWIDTH_PROXY_ENABLED=1`); it never fetches anything.
- A future implementation may only run behind a strict allowlist, the
  same SSRF guards as `/api/embed-check`, timeouts and size caps, no
  cookie/credential forwarding, and no auth/checkout flows.

## Blocked-site explanation popup

Every website that can't be shown live explains why in a plain-language
popup, once per site per session: hostname, the exact
`X-Frame-Options` / `frame-ancestors` values and verdict source, and
the honest alternatives — **Screenshot mode**, **Extension unblock**,
**Open original**, **Try staging / localhost**, **Dismiss**. It opens
when a blocked verdict lands (verified list, restore, or a live header
check) or a frame stays slow/blank. Unknown/slow sites get softer
copy — "may be slow, blocked, or require login or a bot check" — with
a **Check headers** action for a definite answer, never a false
certainty. Embeddable sites (example.com, starterdev.com) load live
with no popup, and a detected extension companion previewing live
stays quiet too. Dismissing never removes the **Why?** buttons on
affected frames, the router panel, the blank-frames notice, the
breakpoint sweep, or the "Why can't this site be shown?" palette
entry, which reopen the explanation on demand. The dialog is a native
modal: focus trapped, title focused, Escape/backdrop dismiss, focus
returned to the trigger, and width clamped to the viewport with
internal scrolling on phones. Shown-host state is session-only — it
never persists or travels in share links, so a restored blocked site
explains itself once again.

## Try it

Preview `example.com` or `starterdev.com` (Live frames, no popup),
then `github.com`, `wakewater.com` or `apple.com` (explanation popup,
Auto route → Screenshot mode with guided tab capture — you scroll the
real tab; or use a per-site Screenshot/Extension/Guided route card in
"10 blocked sites · fixes"; dismiss the popup and use
any frame's **Why?** to reopen). Press `M` to cycle modes explicitly.
