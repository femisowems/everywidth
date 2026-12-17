import { describe, expect, it } from "vitest";
import { bandFor, DEVICES, deviceById, frameDims, PRESETS, presetById } from "../devices";
import {
  aspectRatio,
  capScaleToWidth,
  clampCustomWidth,
  fitScale,
  frameScale,
  liveFrameBudget,
  scaledSize,
  sweepPreviewScale,
  sweepWidthAt,
} from "../engine";

describe("device catalogue and presets", () => {
  it("has unique ids and positive dimensions", () => {
    const ids = DEVICES.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const device of DEVICES) {
      expect(device.w).toBeGreaterThan(0);
      expect(device.h).toBeGreaterThan(0);
      expect(device.dpr).toBeGreaterThan(0);
    }
  });

  it("every preset references real devices", () => {
    for (const preset of PRESETS) {
      expect(preset.specs.length).toBeGreaterThan(0);
      for (const spec of preset.specs) {
        if ("d" in spec) expect(deviceById(spec.d)).not.toBeNull();
      }
    }
    // Calm default workspace: exactly Desktop Full HD + iPhone 16 Pro.
    const start = presetById("start");
    expect(start?.specs).toEqual([{ d: "desktop1920" }, { d: "iphone16pro" }]);
    expect(PRESETS[0].id).toBe("start");
    // Launch check stays available as an opt-in preset: two per category.
    const launch = presetById("launch");
    expect(launch?.specs).toHaveLength(8);
    const kinds = (launch?.specs ?? []).map((spec) =>
      "d" in spec ? deviceById(spec.d)?.kind : "custom",
    );
    for (const kind of ["phone", "tablet", "laptop", "desktop"]) {
      expect(kinds.filter((k) => k === kind)).toHaveLength(2);
    }
    expect(presetById("nope")).toBeNull();
  });

  it("rotates phones/tablets in landscape but not laptops", () => {
    const phone = frameDims({ spec: { d: "iphone16pro" } }, true);
    expect(phone.w).toBe(874);
    expect(phone.h).toBe(402);
    const laptop = frameDims({ spec: { d: "macbookpro14" } }, true);
    expect(laptop.w).toBe(1512);
    // Per-frame rotation cancels global landscape.
    const cancelled = frameDims({ spec: { d: "iphone16pro" }, rotated: true }, true);
    expect(cancelled.w).toBe(402);
  });

  it("labels width bands", () => {
    expect(bandFor(320)).toBe("small phone");
    expect(bandFor(390)).toBe("phone");
    expect(bandFor(768)).toBe("tablet breakpoint");
    expect(bandFor(1440)).toBe("desktop");
  });
});

describe("preview engine geometry", () => {
  it("fitScale fits width and height without upscaling by default", () => {
    expect(fitScale(1000, 500, 500)).toBe(0.5);
    expect(fitScale(1000, 500, 2000)).toBe(1);
    expect(fitScale(1000, 500, 2000, undefined, true)).toBe(2);
    expect(fitScale(400, 800, 400, 400)).toBe(0.5);
    expect(fitScale(0, 0, 100)).toBe(1);
  });

  it("aspect ratio and scaled size agree", () => {
    expect(aspectRatio(1600, 900)).toBeCloseTo(16 / 9);
    expect(scaledSize(1512, 982, 0.5)).toEqual({ w: 756, h: 491 });
  });

  it("frameScale honours explicit zoom and fit targets", () => {
    expect(
      frameScale({ w: 1920, h: 1080, kind: "desktop", zoom: "0.5", density: "comfortable", landscape: false, focused: false }),
    ).toBe(0.5);
    const fit = frameScale({ w: 402, h: 874, kind: "phone", zoom: "fit", density: "comfortable", landscape: false, focused: false });
    expect(Math.round(402 * fit)).toBe(300);
    const compact = frameScale({ w: 402, h: 874, kind: "phone", zoom: "fit", density: "compact", landscape: false, focused: false });
    expect(compact).toBeLessThan(fit);
  });

  it("sweep eases between 320 and 1920", () => {
    expect(sweepWidthAt(0)).toBe(320);
    expect(sweepWidthAt(1)).toBe(1920);
    expect(sweepWidthAt(0.5)).toBe(1120);
    expect(sweepWidthAt(-1)).toBe(320);
    expect(sweepWidthAt(2)).toBe(1920);
  });

  it("caps frame display scale to the canvas column (no overlap at any zoom)", () => {
    // Desktop at 100% zoom in a ~1064px canvas column shrinks to fit.
    expect(capScaleToWidth(1, 1920, 1052)).toBeCloseTo(1052 / 1920);
    // Frames that already fit keep their scale.
    expect(capScaleToWidth(0.49, 1512, 1052)).toBe(0.49);
    expect(capScaleToWidth(1, 402, 1052)).toBe(1);
    // Unmeasured canvas leaves the scale alone.
    expect(capScaleToWidth(1, 1920, 0)).toBe(1);
  });

  it("keeps the sweep preview compact and height-capped in the sidebar", () => {
    // 320px sweep in a ~254px sidebar stage: capped by height, not 800px tall.
    const scale = sweepPreviewScale(320, 218, 800);
    expect(Math.round(800 * scale)).toBeLessThanOrEqual(380);
    expect(Math.round(320 * scale)).toBeLessThanOrEqual(218);
    // Wide sweep widths shrink to the stage width.
    expect(Math.round(1920 * sweepPreviewScale(1920, 218, 800))).toBeLessThanOrEqual(218);
    // Never upscales.
    expect(sweepPreviewScale(320, 2000, 800)).toBeLessThanOrEqual(1);
  });

  it("clamps custom widths and reports the live-frame budget", () => {
    expect(clampCustomWidth(100)).toBe(240);
    expect(clampCustomWidth(9999)).toBe(2560);
    expect(liveFrameBudget(4, 0).level).toBe("ok");
    expect(liveFrameBudget(10, 0).level).toBe("warn");
    expect(liveFrameBudget(20, 2).level).toBe("heavy");
    expect(liveFrameBudget(20, 15).live).toBe(5);
  });
});
