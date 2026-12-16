# Changelog

All notable changes to Everywidth are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
