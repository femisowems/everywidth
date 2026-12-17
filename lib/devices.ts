import type { DeviceKind, DeviceSpec, Frame, FrameSpec } from "./types";

/**
 * The open device catalogue. Viewport sizes are CSS pixels as reported by
 * the browsers on each device class. Additions and corrections are welcome
 * as pull requests — keep ids stable once shipped, because saved setups
 * and share links reference devices by id.
 */
export const DEVICES: DeviceSpec[] = [
  { id: "iphone16pro", name: "iPhone 16 Pro", w: 402, h: 874, dpr: 3, kind: "phone" },
  { id: "iphone16", name: "iPhone 16 / 15", w: 393, h: 852, dpr: 3, kind: "phone" },
  { id: "iphone14", name: "iPhone 14 / 13", w: 390, h: 844, dpr: 3, kind: "phone" },
  { id: "iphonese", name: "iPhone SE (2022)", w: 375, h: 667, dpr: 2, kind: "phone" },
  { id: "galaxys24", name: "Galaxy S24", w: 360, h: 780, dpr: 3, kind: "phone" },
  { id: "galaxys24ultra", name: "Galaxy S24 Ultra", w: 412, h: 915, dpr: 3.5, kind: "phone" },
  { id: "pixel9", name: "Pixel 9", w: 412, h: 915, dpr: 2.6, kind: "phone" },
  { id: "pixel8", name: "Pixel 8", w: 412, h: 892, dpr: 2.6, kind: "phone" },
  { id: "galaxyzfold", name: "Galaxy Z Fold (folded)", w: 344, h: 882, dpr: 3, kind: "phone" },
  { id: "smallandroid", name: "Small Android", w: 320, h: 568, dpr: 2, kind: "phone" },
  { id: "ipadpro11", name: "iPad Pro 11\u2033", w: 834, h: 1194, dpr: 2, kind: "tablet" },
  { id: "ipadair", name: "iPad Air", w: 820, h: 1180, dpr: 2, kind: "tablet" },
  { id: "ipadmini", name: "iPad mini", w: 744, h: 1133, dpr: 2, kind: "tablet" },
  { id: "galaxytab", name: "Galaxy Tab S9", w: 800, h: 1280, dpr: 2, kind: "tablet" },
  { id: "surfacepro", name: "Surface Pro", w: 912, h: 1368, dpr: 2, kind: "tablet" },
  { id: "macbookpro14", name: "MacBook Pro 14\u2033", w: 1512, h: 982, dpr: 2, kind: "laptop" },
  { id: "macbookair", name: "MacBook Air 13\u2033", w: 1280, h: 832, dpr: 2, kind: "laptop" },
  { id: "laptop1366", name: "Laptop 1366", w: 1366, h: 768, dpr: 1, kind: "laptop" },
  { id: "laptop1536", name: "Laptop 1536", w: 1536, h: 864, dpr: 1.25, kind: "laptop" },
  { id: "desktop1280", name: "Desktop 1280", w: 1280, h: 720, dpr: 1, kind: "desktop" },
  { id: "desktop1440", name: "Desktop 1440", w: 1440, h: 900, dpr: 1, kind: "desktop" },
  { id: "desktop1920", name: "Desktop Full HD", w: 1920, h: 1080, dpr: 1, kind: "desktop" },
  { id: "desktop2560", name: "Desktop QHD", w: 2560, h: 1440, dpr: 1, kind: "desktop" },
];

export function deviceById(id: string): DeviceSpec | null {
  return DEVICES.find((d) => d.id === id) ?? null;
}

export interface Preset {
  id: string;
  label: string;
  description: string;
  specs: FrameSpec[];
}

const d = (id: string): FrameSpec => ({ d: id });
const edge = (w: number, h: number): FrameSpec => ({
  c: { name: `Edge ${w}`, w, h, dpr: w < 600 ? 2 : 1, kind: "custom" },
});

/** The calm default workspace: exactly two frames, desktop + phone. */
export const DEFAULT_PRESET_ID = "start";

export const PRESETS: Preset[] = [
  {
    id: "start",
    label: "Start simple",
    description:
      "The calm default — Desktop Full HD + iPhone 16 Pro. Start simple, then add devices from the library when you need more widths.",
    specs: [d("desktop1920"), d("iphone16pro")],
  },
  {
    id: "launch",
    label: "Launch check",
    description:
      "Two per category: iPhone + Galaxy, iPad + Galaxy Tab, MacBook + Windows laptop, 1440 + Full HD desktops.",
    specs: [
      d("iphone16pro"),
      d("galaxys24"),
      d("ipadair"),
      d("galaxytab"),
      d("macbookpro14"),
      d("laptop1366"),
      d("desktop1440"),
      d("desktop1920"),
    ],
  },
  {
    id: "core",
    label: "Core three",
    description: "Phone, tablet, laptop — the minimum honest sweep.",
    specs: [d("iphone16pro"), d("ipadair"), d("macbookpro14")],
  },
  {
    id: "mobile",
    label: "Mobile deep-dive",
    description: "Four phones across iOS and Android widths.",
    specs: [d("iphone16pro"), d("galaxys24"), d("iphonese"), d("pixel9")],
  },
  {
    id: "wide",
    label: "Tablet & desktop",
    description: "Large screens where layouts stretch and cap out.",
    specs: [d("ipadair"), d("galaxytab"), d("macbookair"), d("desktop1440")],
  },
  {
    id: "edges",
    label: "Breakpoint edges",
    description: "Raw widths at the edges where layouts usually break.",
    specs: [edge(320, 568), edge(480, 800), edge(768, 1024), edge(1024, 768), edge(1280, 800)],
  },
  {
    id: "all",
    label: "Full range",
    description: "Smallest phone to desktop in one canvas.",
    specs: [
      d("smallandroid"),
      d("galaxys24"),
      d("iphonese"),
      d("iphone16pro"),
      d("ipadair"),
      d("macbookair"),
      d("desktop1440"),
    ],
  },
];

export function presetById(id: string): Preset | null {
  return PRESETS.find((p) => p.id === id) ?? null;
}

/** Common breakpoint widths offered as chips in the custom panel. */
export const BREAKPOINTS = [320, 360, 375, 390, 414, 768, 820, 1024, 1280, 1440, 1920];

export function bandFor(width: number): string {
  if (width < 360) return "small phone";
  if (width < 480) return "phone";
  if (width < 640) return "large phone / small tablet";
  if (width < 820) return "tablet breakpoint";
  if (width < 1024) return "tablet landscape";
  if (width < 1280) return "small laptop";
  if (width < 1600) return "desktop";
  return "wide desktop";
}

/** Resolve a frame spec to a concrete device, tolerating unknown ids. */
export function resolveDevice(spec: FrameSpec): DeviceSpec {
  if ("c" in spec) return spec.c;
  return (
    deviceById(spec.d) ?? {
      id: spec.d,
      name: spec.d,
      w: 390,
      h: 844,
      dpr: 2,
      kind: "phone" as DeviceKind,
    }
  );
}

/**
 * Effective CSS dimensions of a frame. Global landscape and the per-frame
 * rotation toggle both swap width/height for phones and tablets; laptops
 * and desktops keep their natural orientation.
 */
export function frameDims(
  frame: Pick<Frame, "spec" | "rotated">,
  landscape: boolean,
): { w: number; h: number; device: DeviceSpec } {
  const device = resolveDevice(frame.spec);
  const rotatable = device.kind === "phone" || device.kind === "tablet";
  const swap = rotatable && (landscape !== Boolean(frame.rotated));
  return swap ? { w: device.h, h: device.w, device } : { w: device.w, h: device.h, device };
}

/** Structural equality for frame-spec lists (order matters). */
export function frameSpecsEqual(a: FrameSpec[], b: FrameSpec[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A saved layout claiming a default preset ("start", or the previous
 * "launch" default) but not matching the current start-simple default,
 * without the customized flag, is stale state — the old 8-frame launch
 * set, or a single frame from an older default — not a choice the user
 * made. It migrates to Desktop Full HD + iPhone 16 Pro. Intentional
 * layouts are never migrated: removals/additions/reorders clear the
 * preset and set framesCustomized, and explicitly picking any preset
 * (including Launch check) sets framesCustomized too.
 */
export function isStaleDefaultLayout(
  preset: string,
  frames: FrameSpec[],
  framesCustomized: boolean,
): boolean {
  if (framesCustomized) return false;
  if (preset !== DEFAULT_PRESET_ID && preset !== "launch") return false;
  const start = presetById(DEFAULT_PRESET_ID);
  return start !== null && !frameSpecsEqual(frames, start.specs);
}

/** @deprecated Use isStaleDefaultLayout. */
export const isStaleLaunchLayout = isStaleDefaultLayout;
