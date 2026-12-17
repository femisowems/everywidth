/**
 * Shared types for Everywidth.
 *
 * Everything in this file is serializable on purpose: the same shapes are
 * used by the Zustand store, localStorage persistence, share-state links,
 * and state import/export.
 */

export type DeviceKind = "phone" | "tablet" | "laptop" | "desktop" | "custom";

export interface DeviceSpec {
  /** Stable catalogue id; absent for custom viewports. */
  id?: string;
  name: string;
  /** CSS viewport width in px. */
  w: number;
  /** CSS viewport height in px. */
  h: number;
  /** Device pixel ratio label shown in the frame header. */
  dpr: number;
  kind: DeviceKind;
}

/**
 * A frame is either a catalogue device (by id, so catalogue corrections
 * propagate to saved setups) or an inline custom viewport.
 */
export type FrameSpec = { d: string } | { c: DeviceSpec };

export interface Frame {
  uid: number;
  spec: FrameSpec;
  /** Per-frame rotation override (phones/tablets swap w/h). */
  rotated?: boolean;
  /** Paused frames render a placeholder instead of a live iframe. */
  paused?: boolean;
  /** Bumped to force the iframe to reload. */
  reloadKey?: number;
}

/** Per-frame state persisted alongside the frame spec (same order). */
export interface FrameState {
  rotated?: boolean;
  paused?: boolean;
}

export type PreviewMode = "demo" | "url";
/**
 * Hybrid preview router mode (see lib/router.ts). Auto routes by the
 * header verdict; the rest are explicit overrides. The experimental
 * proxy *gate* is deliberately not part of this persisted shape — it
 * is per-session only and always starts off.
 */
export type RouterMode = "auto" | "live" | "screenshot" | "extension" | "proxy";
export type Zoom = "fit" | "0.25" | "0.5" | "0.75" | "1";
export type Density = "comfortable" | "compact";
export type ThemePref = "system" | "light" | "dark";
/** The full serializable workspace state (persistence + share + import). */
export interface WorkspaceData {
  mode: PreviewMode;
  url: string;
  preset: string;
  frames: FrameSpec[];
  /**
   * True once the user intentionally adds/removes/duplicates/reorders
   * frames (or picks a non-default preset). A saved default layout
   * ("start", or the previous "launch" default) that does not match the
   * current start-simple default WITHOUT this flag is stale state and
   * migrates to Desktop Full HD + iPhone 16 Pro; a customized layout is
   * always respected exactly as saved.
   */
  framesCustomized: boolean;
  landscape: boolean;
  zoom: Zoom;
  density: Density;
  grid: boolean;
  ruler: boolean;
  safe: boolean;
  sync: boolean;
  darkCanvas: boolean;
  theme: ThemePref;
  reduceMotion: boolean;
  recent: string[];
  customW: number;
  customH: number;
  /**
   * Opt-in visibility for the Custom width & sweep section. Hidden by
   * default; only an explicit `true` (user enabled it, or a share link
   * created while it was enabled) shows the section. Payloads saved
   * before this field existed sanitize to `false`, so stale state never
   * forces the section open. Disabling hides the section and stops the
   * sweep; custom frames already on the canvas are kept.
   */
  customEnabled: boolean;
  /** Hybrid preview router mode; payloads without it sanitize to "auto". */
  routerMode: RouterMode;
  /**
   * Exact session restore: which screens are open (frames, in order),
   * their per-frame rotate/pause state, which one is focused, and the
   * capture labelled/clean preference. Focus is an index because frame
   * uids are session-local. Payloads without these fields sanitize to
   * no focus / labelled / no per-frame state.
   */
  frameStates: FrameState[];
  focusedIndex: number | null;
  captureLabelled: boolean;
}

export const DEFAULT_WORKSPACE_DATA: WorkspaceData = {
  mode: "demo",
  url: "",
  preset: "start",
  frames: [],
  framesCustomized: false,
  landscape: false,
  zoom: "fit",
  density: "comfortable",
  grid: false,
  ruler: true,
  safe: false,
  sync: true,
  darkCanvas: false,
  theme: "system",
  reduceMotion: false,
  recent: [],
  customW: 768,
  customH: 1024,
  customEnabled: false,
  routerMode: "auto",
  frameStates: [],
  focusedIndex: null,
  captureLabelled: true,
};
