# Changelog

All notable changes to Everywidth are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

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
