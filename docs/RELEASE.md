# Release checklist — GitHub + Vercel launch

> Update 2026-12-17 (later): extension v0.3.4 (top preview-tool
> presets, opt-in/off by default) shipped via PR into `develop`,
> then `develop → main`, with GitHub Release v0.3.4 carrying
> `everywidth-unblock.zip`. No Copilot review requested.
>
> Update 2026-12-17: custom domain live — <https://everywidth.starterdev.com>
> verified with valid SSL, GitHub About homepage flipped to it, and
> extension v0.3.3 (Scroll together, redesigned popup, full-page
> capture fix) shipped via PR into `develop`, then `develop → main`,
> with GitHub Release v0.3.3 carrying `everywidth-unblock.zip`.
> The everywidth-xi.vercel.app address remains a fallback. No
> Copilot review requested.


Decided launch target: **public repository `femisowems/everywidth`** (MIT),
deployed on **Vercel** with `main` as the production branch. Everywidth is
workspace-only: the root route is the canvas, and there are no landing,
tool, research, developer, FAQ, privacy, or support pages.

- Repository description: “See your site at every width — a free responsive
  preview workspace.”
- Topics: `responsive-design`, `viewport`, `nextjs`, `react`,
  `typescript`, `accessibility`, `web-development`.

> Upload status 2026-12-15: resolved. Earlier pushes returned
> `403 Resource not accessible by integration` at tree creation even
> though the Muse GitHub App covers **All repositories** and the repo
> was readable. After Femi updated the README / write permissions, the
> detailed README landed first as commit
> `e7d3fd52c810b2118facbc9cba2928c780c6a39e`. The full 60-file push
> still returned 403 at tree creation, while the README-only push
> succeeded — the difference is `.github/workflows/ci.yml`: GitHub Apps
> need the separate **Workflows** write permission to create workflow
> files. So the source lands on `main` without `ci.yml` first (59
> files), and `ci.yml` follows once the Muse GitHub App's Workflows
> permission is approved (or the file is added manually). Remaining
> finish items are the unchecked boxes below: landing `ci.yml`, the
> first CI run, and the Settings-only items. `develop` is created and
> Vercel production is verified redeploying from `main`.
>
> Update 2026-12-15 (later): Femi reported approving the Workflows
> permission, but two retries of the `ci.yml` push to `main` still
> returned `403 Resource not accessible by integration` at tree
> creation, and `main` was unchanged (`46a7649`). So the approval did
> not make Workflows write effective for the integration — most likely
> the App has not requested Workflows write, so there was nothing to
> approve, or the approval applied elsewhere. Next routes: add
> `.github/workflows/ci.yml` manually in the GitHub web UI signed in as
> the repo owner (contents are in the preserved source), or the App
> publisher requests Workflows write and the owner approves that
> request. Until then CI cannot run on GitHub; the identical checks
> (`npm ci`, typecheck, lint, tests, build) are run locally before
> every merge and recorded in each PR.
>
> Update 2026-12-16: breakpoint-ruler edge-label clipping fix shipped.
> Fix PR #6 merged into `develop` (`f6ba6f4`); release PR #7 merged
> `develop → main` (`f075fa5`). Vercel production deployment
> `dpl_36aySR8sSBbZavabqRDzeSh3e8rW` is READY from `main` @ `f075fa5`
> with alias https://everywidth-xi.vercel.app. Live verification:
> `/`, `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` return
> 200; live screenshot shows full ruler labels; production-asset
> headless geometry at 1440/1024/768/390/320px confirms 18px track
> insets, “320”/“1920” fully inside ruler and viewport, no visible-label
> collisions, zero horizontal overflow, 8 default frames. Local checks
> before merge: `npm ci`, typecheck, lint, 30/30 tests, build. GitHub
> Actions still has not run because `ci.yml` creation returns 403
> through the Muse GitHub App.

## Branch & PR protocol (standing developer-channel standard)

- `main` is release-only; production deploys from `main` only.
- `develop` is the long-lived integration branch.
- Follow-up work happens on short-lived `feature/<slug>`, `fix/<slug>`, or
  `docs/<slug>` branches off `develop`, merged by PR into `develop`.
- Releases are PRs `develop → main`. Delete head branches after merge
  (auto-delete merged heads on); after a release merge, verify `develop`
  still exists and recreate it from `main` if auto-delete removed it.
- Conventional, scoped commits; PR commits carry the Copilot co-author
  trailer. PRs fill in the template: summary, screenshots/video, test plan,
  accessibility checks, performance/iframe-budget notes, rollback.
- **Copilot code review is off** (maintainer decision, 2026-12-17, after a
  review request hit insufficient Copilot quota): never request a Copilot
  review on a PR. No in-repo trigger exists — no `CODEOWNERS`, no
  workflow trigger, PR template clean (verified 2026-12-17). Automatic
  reviews, if enabled, live in GitHub Settings → Copilot / rulesets and
  are an owner toggle (see §2). The Copilot co-author trailer is separate
  commit attribution per the maintainer's standing instruction and does
  not consume review quota — keep it.
- CI (`.github/workflows/ci.yml`, `verify` job) must pass: `npm ci`,
  placeholder-marker check, typecheck, lint, unit tests, production build.
- Vercel: previews for PRs and `develop`; production only from `main`.

## 1. Repository

- [x] Create public repo `femisowems/everywidth` (maintainer-created; the
      Muse GitHub App cannot create repositories).
- [x] Push the verified workspace-only source to `main` as the initial
      codebase commit (conventional commit, Copilot co-author trailer),
      replacing the initial empty README. `package-lock.json` is included
      so CI's `npm ci` works.
- [x] Create `develop` from `main` after the upload. (Done 2026-12-15 at `894bba0`.)
- [ ] Set the default branch to `develop` so PRs target integration by
      default. (Production still deploys from `main` — a Vercel setting.)

## 2. Repository settings (Settings-only; exact values)

These cannot be set through the GitHub connector — apply them in
Settings, or leave this list as the record until applied:

- [ ] Description and topics as above (Settings → General / About gear).
- [ ] Enable **auto-delete head branches** (Settings → General → Pull
      Requests → “Automatically delete head branches”).
- [ ] Protect `main` and `develop` (Settings → Branches → Add branch
      protection rule, one rule per branch — or Settings → Rules →
      Rulesets targeting both):
      - Require a pull request before merging, **0 required approvals**
      - Require status checks to pass once CI exists (CI `verify` job:
        “Typecheck, lint, test, build”) — see the 2026-12-16 status note
        below; there is no check to select until `ci.yml` lands
      - Require branches to be up to date before merging
      - Block force pushes and deletions
      - Do not allow bypassing (including administrators)

> **Branch-protection status — verified 2026-12-16 18:44 UTC: NOT yet
> applied.** GitHub's branch list (public API + connector `list_branches`)
> shows `main` @ `8f20fe5` with `protected: false` and `develop` @
> `21705b6` with `protected: false`; `develop` exists. Merged feature/fix
> head branches are also still present, consistent with auto-delete head
> branches not being enabled yet. This could not be applied from the
> agent environment: the Muse GitHub connector exposes no
> branch-protection, ruleset, or repository-settings tool (its branch
> tools are `create_branch` / `list_branches` only), and the local `gh`
> CLI is not authenticated (`gh auth status`: not logged in), so there
> is no API route with admin rights available here. **Exact remaining
> step (repo owner, ~2 minutes):** GitHub → `femisowems/everywidth` →
> Settings → General → Pull Requests → tick “Automatically delete head
> branches”; then Settings → Branches → Add rule for `main`, and again
> for `develop`, with: Require a pull request before merging (required
> approvals **0**), Require branches to be up to date before merging,
> Do not allow bypassing the above settings, and leave “Allow force
> pushes” / “Allow deletions” unticked. Do **not** weaken this to make
> CI pass: the `ci.yml` Workflows-permission 403 is a separate blocker
> (above), so “Require status checks” can only name the `verify` check
> after `ci.yml` lands and has run once — add it to both rules then.
> After applying, re-check that `develop` still exists (auto-delete must
> only remove merged head branches, never `develop` itself; if a release
> merge ever removes it, recreate `develop` from `main`).
- [ ] Copilot code review **off** (2026-12-17): Settings → Copilot →
      Code review → automatic reviews disabled, and no ruleset with
      "Request Copilot review" targeting `main`/`develop`. Nothing in
      the repo requests it; agents must not request it manually either.
      (Co-author trailer is unrelated — see protocol above.)
- [ ] Enable private vulnerability reporting (Settings → Security) so
      `SECURITY.md`'s reporting path works.
- [ ] Confirm issue templates and the PR template render correctly.
- [ ] Confirm Dependabot opens PRs against `develop`.

## 3. Vercel

- [x] Project `everywidth` created and Git-linked to
      `femisowems/everywidth`; framework preset **Next.js** (pinned in
      `vercel.json`), install `npm install`, build `npm run build`.
- [x] **Production Branch** `main`; PR/`develop` previews enabled.
- [x] `NEXT_PUBLIC_SITE_URL=https://everywidth-xi.vercel.app`
      (production + preview). No secrets are required.
- [x] After the source push, confirm Vercel redeploys production from
      `main` automatically and the deployment's commit matches `main`.
      (Done 2026-12-15: production READY from `main` @ `894bba0`;
      `/`, `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` 200.)

## 4. Verify before announcing

- [ ] Production URL loads the workspace at `/`; preview URL loads too.
- [ ] Smoke test: demo preview, a public URL preview, a bare domain,
      localhost preview, each preset, landscape, zoom levels, custom width,
      breakpoint sweep, device library add/remove/duplicate/focus/reorder/
      pause/reload/rotate. No clipped frames, no mobile overflow,
      dimensions accurate.
- [ ] Share link restores the exact setup in a fresh browser profile;
      saved setup restores on reload.
- [ ] Blocked-embedding site shows honest guidance, not a fake preview.
- [ ] Metadata: title/description/OG; `/sitemap.xml` (root only) and
      `/robots.txt` return the production origin; `/manifest.webmanifest`
      (start URL `/`) and icon resolve.
- [ ] Security headers present and iframe previews still work under the
      deployed CSP (`frame-src https: http:`).
- [ ] No console errors; keyboard-only pass (⌘K palette, dialogs, focus
      visibility); light/dark/system themes; reduced-motion sweep stepping.
- [ ] Analytics/privacy stance confirmed: no URL capture, no tracking
      pixels. If analytics are added later, they must be aggregate-only.

## 5. Custom domain (after verification only)

- [ ] Verify domain availability/ownership and trademark position for the
      Everywidth name before committing to a domain.
- [ ] Add the domain in Vercel; create exactly the DNS records Vercel
      shows at the registrar; wait for certificate issuance.
- [ ] Update `NEXT_PUBLIC_SITE_URL` to the final `https://` origin and
      redeploy production.
- [ ] 301-redirect any old-domain URLs; re-check sitemap/robots/OG URLs.

## 6. Tag and publish the release

- [ ] After the production smoke test passes, tag `v1.0.0` on `main`.
- [ ] Publish GitHub release notes (draft below).
- [ ] Announce once, with the free promise intact: free, no account,
      nothing gated.

---

## Draft release notes — v1.0.0

### Everywidth v1.0.0 — See your site at every width

First public release of Everywidth, a free responsive preview workspace.
No account, no tiers, nothing gated. The workspace is the whole product.

- Live preview of any URL, bare domain, or localhost dev server across
  phones, tablets, laptops and desktops at exact CSS viewport sizes
  (23-device library, 6 presets, custom widths 240–2560px).
- Breakpoint sweep 320→1920 with pin-this-width; grid, ruler and safe-area
  overlays; landscape, zoom, density, dark canvas; per-frame focus, rotate,
  pause, reload, duplicate, reorder.
- Versioned share-state links and local persistence with migration; state
  import/export/reset.
- Screencapture (canvas / focused frame / contact sheet / individual
  images / full-page auto-scroll-and-stitch; rendered for demo +
  same-origin, tab-capture permission flow — guided for cross-origin
  full page; labelled or clean; `P` / `⇧P` / `Alt+P`; PNG/JPG/WebP/
  PDF downloads with quality, scale and PDF page modes).
- ⌘K command palette, layout undo/redo, keyboard shortcuts, light/dark/
  system themes, reduced-motion support, labelled controls and live
  regions throughout.
- Honest handling of embedding-blocked sites, sync-scroll limits, and the
  live-frame budget.
- React 19 + TypeScript + Next.js App Router; unit-tested preview engine;
  Zustand store slices; minimal dependencies; MIT licence.
- CI on every PR: typecheck, lint, tests, production build.

**Known limits** — viewport simulation in your browser's engine, not
physical hardware; embedding-blocked sites cannot be framed by any website;
no silent cross-origin screenshots (tab capture is permission-based
and cropped) or cross-origin sync scroll (browser security rules),
labelled plainly in the product.

---

## Extension release notes — v0.3.1 other preview tools (Dec 17, 2026)

Everywidth — Preview & Unblock v0.3.1 lets the standalone extension
work quietly inside other responsive-preview tools you explicitly
enable — for example https://responsivetesttool.com/ — as well as in
Everywidth itself. Everything from v0.3.0 (standalone workspace, side
panel, presets, sweep, sync scroll, screenshots, privacy pack) is
unchanged. Settings gains "Other preview tools — quiet unblock
(opt-in)": an origin list prefilled with `responsivetesttool.com` as
the example, **off by default**. When enabled, a second
`declarativeNetRequest` dynamic rule (2002) strips framing headers
(X-Frame-Options / CSP frame-ancestors) only for sub-frames initiated
by the listed origins; reload the tool's tab after enabling. Pause
unblock, the per-site allowlist and cookie-free preview frames still
apply; top-level browsing is untouched; no credentials handled; no
new permissions. No content script or UI is injected into that site —
quiet there, not hidden: listed in `chrome://extensions` with its
permissions, enabled origins in Settings, header stripping inferable
from network behaviour. Only add preview tools you trust.

Download `everywidth-unblock.zip` from the
[GitHub Release v0.3.1](https://github.com/femisowems/everywidth/releases/tag/v0.3.1)
(or from Help in the web app), unzip, load unpacked
(`chrome://extensions` → Developer mode → **Load unpacked**), then
Settings → Other preview tools → tick the toggle → Save → reload the
preview tool's tab. Chrome/Edge/Brave, Chrome 114+; not mobile
Chrome/Safari. Login/cookie walls, consent/bot checks and DRM may
still refuse inside frames.

**Tested Dec 17, 2026:** mocked-Chrome rule checks 51/51
(normalization, rule 2002 sub-frame/initiator scoping, stale-rule
removal, pause/allowlist/cookie-free, no injection, simulated blocked
github.com frame); live responsivetesttool.com baseline without
Unblock (single 1024×600 sub-frame; GitHub `X-Frame-Options: deny` +
`frame-ancestors 'none'` and Apple `SAMEORIGIN` both refused — the
request shape rule 2002 targets). Real-Chrome verification with the
opt-in enabled remains the pending check, deliberately not claimed.

**Release mechanics:** the Muse GitHub connector has no
create-release / upload-asset tool, and pushing
`.github/workflows/release-extension.yml` through the GitHub App
returns `403 Resource not accessible by integration` (Workflows
permission), so releases are published in the signed-in GitHub web UI
with the zip attached as the `everywidth-unblock.zip` asset.
**v0.3.0 is published** that way (asset attached, verified Dec 17,
2026) and the eight repo topics are live (`responsive-design`,
`viewport`, `qa`, `nextjs`, `react`, `typescript`, `accessibility`,
`web-development`). v0.3.1 follows the same route: PR into `develop`,
release PR `develop → main` (no Copilot review requested), merge,
create Release `v0.3.1` with these notes, attach
`everywidth-unblock.zip`, verify the release page and asset download
resolve. README header and Help links point at v0.3.1.

## Extension release notes — v0.3.0 standalone (Dec 17, 2026)

Everywidth — Preview & Unblock v0.3.0 is standalone: preview any tab
at every width from the toolbar popup, right-click page/link, or
`Alt+Shift+E`, with an `Alt+Shift+W` side panel — no Everywidth tab
needed. Adds presets/custom widths/breakpoint sweep, sync scroll,
visible + full-page screenshots, share/export + settings, and a
privacy pack for same-profile sessions (session badge with
cookie-presence only, cookie-free preview frames, per-site allowlist,
Incognito preview, confirmed clear-site-data, third-party-cookie
toggle). Published as
[GitHub Release v0.3.0](https://github.com/femisowems/everywidth/releases/tag/v0.3.0)
with the `everywidth-unblock.zip` asset attached (verified Dec 17,
2026); repo topics live (see v0.3.1 mechanics above).

**Before store release:** real-browser pass (Chrome/Edge/Brave,
10-site standalone matrix, side-panel scoping, sync scroll, captures)
— still pending, deliberately not claimed; Chrome Web Store listing
(single purpose, permission justifications, hosted PRIVACY.md URL,
no-collection disclosures, 1280×800 screenshots, reviewer
instructions, staged rollout); Edge Add-ons separate listing; Brave
via Chrome listing; Firefox separate build. Tag the release zip with
a checksum; never reuse a version number.

## Extension release notes — v0.3.4 top preview-tool presets (Dec 17, 2026)

Everywidth — Preview & Unblock v0.3.4 adds top presets to Other
preview tools. Fresh installs prefill `screenfly.org`,
`responsivetesttool.com`, `amiresponsive.co.uk`, `mobileviewer.io`,
`toolgrid.io` and `stylizecode.com` — still **opt-in and off by
default**; nothing changes on those sites until you tick the toggle
in Settings and reload the tool's tab. Each origin was checked live
Dec 17, 2026: the tool's preview iframe is initiated by that domain
(apex for Screenfly / responsivetesttool / Am I Responsive; `www`
for MobileViewer / ToolGrid / Stylize Code — `initiatorDomains`
matches subdomains). Screenfly and responsivetesttool.com were
confirmed live with Unblock on (use full `https://` URLs on
Screenfly). `responsivedesignchecker.com` (preview feature retired
in 2026) and `viewportresizer.com` (parked "Coming Soon") were
deliberately not preset; either can be typed in manually. Existing
saved lists are never expanded automatically — Settings gains an
explicit **Add top presets** button. No new permissions, no
rule-shape change, no content script on those sites: quiet there,
not hidden.

Download `everywidth-unblock.zip` from the
[GitHub Release v0.3.4](https://github.com/femisowems/everywidth/releases/tag/v0.3.4)
(or from Help in the web app), unzip, load unpacked
(`chrome://extensions` → Developer mode → **Load unpacked**; updating:
replace the folder and reload, settings survive), then Settings →
Other preview tools → tick the toggle → Save → reload the preview
tool's tab. Chrome/Edge/Brave, Chrome 114+; not mobile
Chrome/Safari. Login/cookie walls, consent/bot checks and DRM may
still refuse inside frames.
