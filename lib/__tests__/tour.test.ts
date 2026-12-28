import { describe, expect, it } from "vitest";
import {
  TOUR_STEPS,
  clampTourStep,
  parseTourStatus,
  placeTourCard,
  shouldShowTourPill,
} from "@/lib/tour";

describe("guided tour", () => {
  it("has six steps in the promised order", () => {
    expect(TOUR_STEPS.map((step) => step.id)).toEqual([
      "url",
      "devices",
      "sync",
      "capture",
      "share",
      "extension",
    ]);
    for (const step of TOUR_STEPS) {
      expect(step.target).toBeTruthy();
      expect(step.title.length).toBeGreaterThan(3);
      expect(step.body.length).toBeGreaterThan(30);
    }
  });

  it("pill shows only before dismissal/completion", () => {
    expect(parseTourStatus(null)).toBeNull();
    expect(parseTourStatus("nonsense")).toBeNull();
    expect(parseTourStatus("dismissed")).toBe("dismissed");
    expect(parseTourStatus("completed")).toBe("completed");
    expect(shouldShowTourPill(null)).toBe(true);
    expect(shouldShowTourPill("dismissed")).toBe(false);
    expect(shouldShowTourPill("completed")).toBe(false);
  });

  it("clamps step navigation", () => {
    expect(clampTourStep(-2)).toBe(0);
    expect(clampTourStep(99)).toBe(TOUR_STEPS.length - 1);
    expect(clampTourStep(Number.NaN)).toBe(0);
  });

  it("places the card below the target, clamped to the viewport", () => {
    const placed = placeTourCard(
      { left: 1200, top: 100, width: 180, height: 48 },
      { width: 1440, height: 900 },
      { width: 360, height: 230 },
    );
    expect(placed.sheet).toBe(false);
    expect(placed.top).toBe(162);
    expect(placed.left + placed.width).toBeLessThanOrEqual(1440 - 12);
    expect(placed.left).toBeGreaterThanOrEqual(12);
  });

  it("flips above a target near the bottom", () => {
    const placed = placeTourCard(
      { left: 100, top: 800, width: 300, height: 60 },
      { width: 1280, height: 900 },
      { width: 360, height: 230 },
    );
    expect(placed.top).toBe(800 - 14 - 230);
  });

  it("docks as a bottom sheet on phones, full width minus inset", () => {
    const placed = placeTourCard(
      { left: 12, top: 200, width: 366, height: 120 },
      { width: 390, height: 844 },
      { width: 360, height: 230 },
    );
    expect(placed.sheet).toBe(true);
    expect(placed.left).toBe(12);
    expect(placed.width).toBe(366);
    expect(placed.top + 230).toBe(844 - 12);
  });

  it("centres when the target is missing", () => {
    const placed = placeTourCard(null, { width: 1280, height: 800 }, { width: 360, height: 230 });
    expect(placed.left).toBe(460);
    expect(placed.top).toBe(285);
  });
});
