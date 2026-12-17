# Contributing to Everywidth

Thanks for helping people see their sites at every width. Everywidth is free,
open source (MIT), and deliberately small: contributions that keep it fast,
accessible, and honest about browser limits are the most valuable.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run lint
npm test
npm run build
```

Node 20.9+ is required (CI uses Node 22). No environment variables or secrets
are needed for local development; copy `.env.example` to `.env.local` only if
you want to test canonical URLs.

## Branch model

- `main` — release-only. Production deploys from here. Never commit directly.
- `develop` — long-lived integration branch. All work lands here first.
- `feature/<slug>`, `fix/<slug>`, `docs/<slug>` — short-lived branches off
  `develop`, merged back into `develop` by pull request.
- Releases are pull requests from `develop` into `main`.
- Head branches are deleted after merge (auto-delete is enabled). After a
  release merge, verify `develop` still exists; if auto-delete removed it,
  recreate it from `main` immediately.
- `main` and `develop` are protected: pull request required, CI must pass,
  branch must be up to date, no force-push, no deletion, no bypass.

## Commits and pull requests

- Conventional, scoped commits: `feat(canvas): add frame focus mode`,
  `fix(share-state): restore v1 links`, `docs(readme): clarify deploy steps`.
- PR commits carry the Copilot co-author trailer, per the maintainer's
  standing instruction:

  ```
  
  ```

- Copilot code review is off for this repo (2026-12-17): do not request
  a Copilot review on PRs. The co-author trailer above is separate
  attribution and does not use review quota.
- Fill in the PR template: summary, screenshots/video for UI changes, test
  plan, accessibility checks, performance/iframe-budget notes, rollback
  notes.
- Keep PRs focused. Device-catalogue corrections are perfect small PRs —
  cite the source of the corrected viewport size.

## Ground rules

- **Honesty over magic.** Viewport simulation is labelled as simulation.
  Embedding blocks, cross-origin scroll/screenshot limits, and local-only
  data are stated plainly in the UI. Never fake a preview, a backend, an
  account system, or a device claim.
- **Free means free.** No feature gates, tiers, watermarks, or sign-up walls.
- **Privacy by default.** Previewed URLs never leave the visitor's browser.
  No URL logging, no tracking pixels, no analytics that capture URLs.
- **Accessibility is a feature.** Keyboard reachable, visible focus, labelled
  controls, live regions, reduced-motion paths, WCAG-conscious contrast in
  both themes.
- **Performance budget.** Each live iframe is a full browsing context. Warn
  past eight live frames, pause inactive frames, and keep pointer-frequency
  work (drag, sweep, scroll sync) out of React state — refs +
  `requestAnimationFrame`, commit on settle.
- **Compatibility.** Share-state links and saved setups must keep restoring
  across versions. Schema changes need a migration and a test.
- **No placeholder core code.** CI fails on `TODO`/`FIXME`/`XXX`/`HACK`
  markers in `app/`, `components/`, and `lib/`. Finish it or leave it out.

## Tests

Unit tests live in `lib/__tests__/` (Vitest) and cover URL normalization,
share-state round-trips and migration, device presets, and engine geometry. Add tests with any change to those modules. UI changes need
the manual checks listed in the PR template.

## Licence

By contributing, you agree your contributions are licensed under the MIT
Licence (see `LICENSE`).
