import type { Density, DeviceKind, Zoom } from "./types";

/**
 * Preview-engine helpers: the framework-agnostic geometry behind the
 * canvas. Keeping these pure and unit-tested is what lets the canvas
 * stay honest about CSS viewport sizes at every zoom and orientation.
 */

/** Scale that fits a frame of w×h inside an available box, never upscaling past 1 unless allowed. */
export function fitScale(
  w: number,
  h: number,
  availableW: number,
  availableH?: number,
  allowUpscale = false,
): number {
  if (w <= 0 || h <= 0 || availableW <= 0) return 1;
  let scale = availableW / w;
  if (availableH !== undefined && availableH > 0) {
    scale = Math.min(scale, availableH / h);
  }
  if (!allowUpscale) scale = Math.min(scale, 1);
  return Math.max(0.05, scale);
}

export function aspectRatio(w: number, h: number): number {
  return h === 0 ? 1 : w / h;
}

export function scaledSize(w: number, h: number, scale: number): { w: number; h: number } {
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

/**
 * Display width (before zoom) a frame of each kind aims for in "fit"
 * mode. Phones stay readable, laptops/desktops get room to show their
 * real layout, and the iframe itself always renders at true CSS size —
 * only the transform scale changes.
 */
export function baseDisplayWidth(kind: DeviceKind, w: number, landscape: boolean): number {
  let base: number;
  switch (kind) {
    case "phone":
      base = 300;
      break;
    case "tablet":
      base = 470;
      break;
    case "laptop":
      base = 740;
      break;
    case "desktop":
      base = 880;
      break;
    default:
      base = Math.min(860, Math.max(290, w * 0.62));
  }
  if (landscape && (kind === "phone" || kind === "tablet")) base *= 1.55;
  return base;
}

/** Resolve the transform scale for a frame given zoom/density/focus. */
export function frameScale(options: {
  w: number;
  h: number;
  kind: DeviceKind;
  zoom: Zoom;
  density: Density;
  landscape: boolean;
  focused: boolean;
}): number {
  const { w, kind, zoom, density, landscape, focused } = options;
  if (focused) {
    // A focused frame fills the canvas width (capped for sanity) and may
    // upscale small phones slightly so details are inspectable.
    return fitScale(w, options.h, 1180, undefined, true);
  }
  if (zoom !== "fit") return Number.parseFloat(zoom);
  let target = baseDisplayWidth(kind, w, landscape);
  if (density === "compact") target *= 0.84;
  return fitScale(w, options.h, target);
}

/** Height cap for the breakpoint-sweep preview stage (display px). */
export const SWEEP_PREVIEW_MAX_H = 340;

/**
 * Scale for the sweep preview: fit the sidebar/stage width AND the height
 * cap, never upscale. At 320px wide this keeps the preview a compact
 * labelled stage instead of an 800px-tall phone screen.
 */
export function sweepPreviewScale(
  sweepW: number,
  availableW: number,
  previewH = 800,
  maxDisplayH = SWEEP_PREVIEW_MAX_H,
): number {
  if (sweepW <= 0 || availableW <= 0) return 0.05;
  return Math.max(0.05, Math.min(1, availableW / sweepW, maxDisplayH / previewH));
}

/**
 * Cap a frame's display scale so the frame can never be wider than the
 * canvas column it lives in — the no-overlap guarantee at any zoom.
 * The iframe still renders at true CSS size; only the transform shrinks,
 * and the frame header labels the actual shown percentage.
 */
export function capScaleToWidth(scale: number, frameW: number, availableW: number): number {
  if (frameW <= 0 || availableW <= 0) return scale;
  return Math.max(0.05, Math.min(scale, availableW / frameW));
}

export const CUSTOM_MIN = 240;
export const CUSTOM_MAX = 2560;

export function clampCustomWidth(value: number): number {
  if (!Number.isFinite(value)) return 768;
  return Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(value)));
}

export function clampCustomHeight(value: number): number {
  if (!Number.isFinite(value)) return 1024;
  return Math.min(1800, Math.max(320, Math.round(value)));
}

/**
 * Breakpoint sweep: eased width at progress t (0..1) between two widths.
 * Ease-in-out keeps the ends readable, where layouts usually break.
 */
export function sweepWidthAt(t: number, from = 320, to = 1920): number {
  const clamped = Math.min(1, Math.max(0, t));
  const eased = clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  return Math.round(from + (to - from) * eased);
}

/**
 * Live-frame budget. Each live iframe is a full browsing context; past a
 * handful, memory and CPU — not the framework — become the bottleneck.
 * The UI warns (never blocks) and suggests pausing inactive frames.
 */
export const LIVE_FRAME_SOFT_LIMIT = 8;
export const LIVE_FRAME_HARD_WARN = 14;

export interface LiveBudget {
  live: number;
  level: "ok" | "warn" | "heavy";
  message: string;
}

export function liveFrameBudget(totalFrames: number, pausedFrames: number): LiveBudget {
  const live = Math.max(0, totalFrames - pausedFrames);
  if (live > LIVE_FRAME_HARD_WARN) {
    return {
      live,
      level: "heavy",
      message: `${live} live frames is heavy — each is a full browsing context. Pause frames you are not inspecting.`,
    };
  }
  if (live > LIVE_FRAME_SOFT_LIMIT) {
    return {
      live,
      level: "warn",
      message: `${live} live frames: fine on a strong machine, but pausing inactive frames keeps scrolling smooth.`,
    };
  }
  return { live, level: "ok", message: `${live} live frame${live === 1 ? "" : "s"} — within budget.` };
}
