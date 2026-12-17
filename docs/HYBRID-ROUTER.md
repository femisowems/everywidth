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
(`manifest.json`, `rules.json`, `content.js`, `README.md`). Collapsed
**Help** below the workspace offers a one-click
**`everywidth-unblock.zip`** (generated in the browser from the exact
same files, `lib/zip.ts`). Desktop Chrome: download zip → unzip →
`chrome://extensions` → Developer mode → Load unpacked → choose folder
→ reload Everywidth. That is it: **Auto detects Unblock silently**
(tiny "● Unblock on" pill) and blocked sites load live on their own —
no mode to pick, no Check again, no confirmations beyond Chrome's own
install/permission prompts. Edge/Brave same flow; not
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

## Quiet by design — no automatic popup

The extension just unblocks. With Unblock detected, Auto loads blocked
sites live silently — the only signal is a tiny "● Unblock on" pill on
the one-line router. No popup, toast, or confirmation appears; modes
and detail are collapsed under **Preview options**, and the 10-site
fixes/install/test matrix lives collapsed in **Help** below the
workspace.

Why did it used to look busy? The confirmations were proving three
things: the extension was really installed (detection handshake), what
it strips and where (only Everywidth-initiated sub-frames; top-level
browsing untouched), and what still cannot work (login/cookies, bot
checks, DRM, mobile browsers). The handshake now proves the first
silently, and the rest lives in Help. The only confirmations left are
Chrome's own (installing the extension, granting its permission) and
the tab-share prompt if you choose guided capture.

Without the extension, a small **Why?** button (plus **Get Unblock**)
is the only affordance. Tapping Why? opens the plain-language
explanation — hostname, exact `X-Frame-Options` / `frame-ancestors`
values, and Screenshot / Extension / Open original / staging-localhost
alternatives — with softer "may be slow, blocked, or require login or
a bot check" copy for unknown/slow sites. It never opens on its own.

## Try it

Preview `example.com` or `starterdev.com` (live frames), then
`github.com`, `wakewater.com` or `apple.com` (live silently with
Unblock; Screenshot placeholders + Why? / Get Unblock without it,
Auto route → Screenshot mode with guided tab capture — you scroll the
real tab; or use a per-site Screenshot/Extension/Guided route card in
"10 blocked sites · fixes"; dismiss the popup and use
any frame's **Why?** to reopen). Press `M` to cycle modes explicitly.
