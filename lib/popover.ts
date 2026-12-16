/**
 * Viewport-clamped popover positioning.
 *
 * A menu anchored to its toolbar group clips off-screen on phones when
 * the group is narrower than the menu (the Capture menu rendered with
 * its left half cut off in Samsung Browser). This pure function places
 * a fixed-position popover instead: clamped inside the viewport with a
 * safe inset on every side, below the anchor when it fits, above it
 * when space below is short, and capped with a max-height (the menu
 * scrolls internally) when neither side can show it all.
 */

export interface PopoverAnchor {
  left: number;
  top: number;
  bottom: number;
}

export interface PopoverViewport {
  width: number;
  height: number;
}

export interface PopoverSize {
  /** Desired width; clamped to the viewport minus both insets. */
  width: number;
  /** Full content height (scrollHeight), before any max-height cap. */
  height: number;
}

export interface PopoverPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  placement: "below" | "above";
}

export const POPOVER_MARGIN = 12;
export const POPOVER_GAP = 8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function computePopoverPosition(
  anchor: PopoverAnchor,
  viewport: PopoverViewport,
  size: PopoverSize,
  margin: number = POPOVER_MARGIN,
  gap: number = POPOVER_GAP,
): PopoverPosition {
  const width = Math.min(size.width, Math.max(0, viewport.width - margin * 2));
  const left = clamp(anchor.left, margin, viewport.width - margin - width);

  const spaceBelow = viewport.height - margin - (anchor.bottom + gap);
  const spaceAbove = anchor.top - gap - margin;
  const below = size.height <= spaceBelow || spaceBelow >= spaceAbove;
  const maxHeight = Math.max(0, below ? spaceBelow : spaceAbove);
  const visibleHeight = Math.min(size.height, maxHeight);
  const top = clamp(
    below ? anchor.bottom + gap : anchor.top - gap - visibleHeight,
    margin,
    viewport.height - margin - visibleHeight,
  );

  return { left, top, width, maxHeight, placement: below ? "below" : "above" };
}
