/**
 * Guided-tour model: the six spotlight steps, the remembered
 * dismissal/completion state, and pure placement maths. Kept free of
 * React/DOM so the rules (first visit only, replay always allowed,
 * card never leaves the viewport) are unit-testable.
 */

export const TOUR_STORAGE_KEY = "everywidth-tour-v1";

export type TourStatus = "dismissed" | "completed";

export interface TourStep {
  id: "url" | "devices" | "sync" | "capture" | "share" | "extension";
  /** `data-tour` value of the element to spotlight. */
  target: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "url",
    target: "url",
    title: "Start with a site",
    body: "Paste a domain, a full URL, or localhost:5173, then press Preview. No site handy? The Demo page shows the idea instantly.",
  },
  {
    id: "devices",
    target: "devices",
    title: "Two calm screens, more when you need them",
    body: "You start with Desktop Full HD + iPhone 16 Pro at exact CSS sizes. Add phones, tablets and laptops from the device library anytime.",
  },
  {
    id: "sync",
    target: "sync",
    title: "Scroll once, compare everywhere",
    body: "With Sync scroll on, scrolling one frame moves the others to the same proportional place — demo frames directly, cross-origin frames through the extension.",
  },
  {
    id: "capture",
    target: "capture",
    title: "Capture, then edit",
    body: "Capture a device visible or full page, then use ✏️ Edit image for text, arrows, crop, blur and pins. Save & close (⌘S / Ctrl+S) keeps your edits — watch for the Edits saved ✓ pill.",
  },
  {
    id: "share",
    target: "share",
    title: "Share the exact setup",
    body: "Share setup makes a short readable link plus a QR code, both created on your device. Whoever opens it sees your screens, not a screenshot of them.",
  },
  {
    id: "extension",
    target: "extension",
    title: "Check for the Unblock extension",
    body: "Some sites refuse to load in frames. Check whether Everywidth — Preview & Unblock is already here, or continue without it — plenty works either way.",
  },
];

/** Parse the stored value; anything unrecognised means "never seen". */
export function parseTourStatus(raw: string | null | undefined): TourStatus | null {
  return raw === "dismissed" || raw === "completed" ? raw : null;
}

/**
 * The pill is a first-visit invitation only: once dismissed or
 * completed it never nags again. Replay (Guide / Help / footer /
 * palette / ?tour=1) bypasses this entirely.
 */
export function shouldShowTourPill(status: TourStatus | null): boolean {
  return status === null;
}

export function clampTourStep(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), TOUR_STEPS.length - 1);
}

export interface TourRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TourCardPlacement {
  left: number;
  top: number;
  width: number;
  /** True when the card docks to the bottom (phones). */
  sheet: boolean;
}

/**
 * Place the tour card near its spotlight without ever leaving the
 * viewport: below the target when there is room, above otherwise,
 * horizontally clamped with a 12px inset. On narrow screens the card
 * becomes a bottom sheet spanning the width.
 */
export function placeTourCard(
  target: TourRect | null,
  viewport: { width: number; height: number },
  card: { width: number; height: number },
): TourCardPlacement {
  const inset = 12;
  if (viewport.width <= 640) {
    return {
      left: inset,
      top: Math.max(inset, viewport.height - card.height - inset),
      width: Math.max(0, viewport.width - inset * 2),
      sheet: true,
    };
  }
  const width = Math.min(card.width, viewport.width - inset * 2);
  if (!target) {
    return {
      left: Math.max(inset, (viewport.width - width) / 2),
      top: Math.max(inset, (viewport.height - card.height) / 2),
      width,
      sheet: false,
    };
  }
  const gap = 14;
  const belowTop = target.top + target.height + gap;
  const fitsBelow = belowTop + card.height <= viewport.height - inset;
  const aboveTop = target.top - gap - card.height;
  const top = fitsBelow
    ? belowTop
    : Math.min(
        Math.max(inset, aboveTop),
        Math.max(inset, viewport.height - card.height - inset),
      );
  const left = Math.min(
    Math.max(inset, target.left + target.width / 2 - width / 2),
    Math.max(inset, viewport.width - width - inset),
  );
  return { left, top, width, sheet: false };
}
