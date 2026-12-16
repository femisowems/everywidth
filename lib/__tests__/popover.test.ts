import { describe, expect, it } from "vitest";
import { computePopoverPosition, POPOVER_MARGIN } from "../popover";

/**
 * Regression coverage for the mobile Capture-menu clipping: the menu
 * was anchored to its narrow toolbar group (`right: 0` under 640px),
 * so on a phone its left half rendered off-screen. The popover must
 * now fit inside the viewport at every phone/tablet width, portrait
 * and landscape, wherever the button sits.
 */

const MENU = { width: 370, height: 560 };
const WIDTHS = [320, 360, 390, 430, 768];

describe("computePopoverPosition", () => {
  it("fits inside the viewport at phone/tablet widths, portrait and landscape", () => {
    for (const width of WIDTHS) {
      for (const height of [568, 740, 844, 932, 1024, 360, 390, 430]) {
        // Button near the left edge, mid-screen, and near the right edge.
        for (const anchorLeft of [12, width / 2 - 60, width - 140]) {
          const pos = computePopoverPosition(
            { left: anchorLeft, top: 180, bottom: 220 },
            { width, height },
            MENU,
          );
          expect(pos.left).toBeGreaterThanOrEqual(POPOVER_MARGIN);
          expect(pos.left + pos.width).toBeLessThanOrEqual(width - POPOVER_MARGIN);
          expect(pos.width).toBe(Math.min(MENU.width, width - POPOVER_MARGIN * 2));
          expect(pos.top).toBeGreaterThanOrEqual(POPOVER_MARGIN);
          expect(pos.top + Math.min(MENU.height, pos.maxHeight)).toBeLessThanOrEqual(
            height - POPOVER_MARGIN,
          );
        }
      }
    }
  });

  it("reproduces the reported Samsung Browser case without clipping", () => {
    // ~412px-wide phone; Capture group ends around x=235, so the old
    // right-anchored 370px menu started near x=-135 (text cut off).
    const pos = computePopoverPosition(
      { left: 26, top: 300, bottom: 344 },
      { width: 412, height: 915 },
      MENU,
    );
    expect(pos.left).toBe(26);
    expect(pos.left + pos.width).toBeLessThanOrEqual(400);
    expect(pos.placement).toBe("below");
    expect(pos.top).toBe(352);
  });

  it("clamps a right-edge anchor back inside the viewport", () => {
    const pos = computePopoverPosition(
      { left: 700, top: 100, bottom: 140 },
      { width: 768, height: 1024 },
      MENU,
    );
    expect(pos.left).toBe(768 - POPOVER_MARGIN - MENU.width);
  });

  it("flips above the anchor when space below is short", () => {
    const pos = computePopoverPosition(
      { left: 12, top: 700, bottom: 740 },
      { width: 390, height: 844 },
      MENU,
    );
    expect(pos.placement).toBe("above");
    expect(pos.top + Math.min(MENU.height, pos.maxHeight)).toBeLessThanOrEqual(700 - 8);
    expect(pos.top).toBeGreaterThanOrEqual(POPOVER_MARGIN);
  });

  it("caps max-height so a tall menu scrolls instead of overflowing (landscape phone)", () => {
    const pos = computePopoverPosition(
      { left: 12, top: 120, bottom: 160 },
      { width: 844, height: 390 },
      MENU,
    );
    expect(pos.maxHeight).toBeLessThan(MENU.height);
    expect(pos.top).toBeGreaterThanOrEqual(POPOVER_MARGIN);
    expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(390 - POPOVER_MARGIN);
  });

  it("never exceeds a tiny viewport", () => {
    const pos = computePopoverPosition(
      { left: 0, top: 0, bottom: 40 },
      { width: 240, height: 320 },
      MENU,
    );
    expect(pos.width).toBe(240 - POPOVER_MARGIN * 2);
    expect(pos.left).toBe(POPOVER_MARGIN);
    expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(320 - POPOVER_MARGIN);
  });
});
