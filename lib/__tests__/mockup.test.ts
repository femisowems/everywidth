import { describe, expect, it } from "vitest";
import {
  autoMockupTemplate,
  isMockupEligible,
  mockupFilename,
  mockupPlan,
  mockupSourceCrop,
} from "../mockup";

describe("autoMockupTemplate", () => {
  it("matches phones, laptops and tablets/desktops by device", () => {
    expect(autoMockupTemplate({ deviceName: "iPhone 16 Pro", w: 402, h: 874 })).toBe("phone");
    expect(autoMockupTemplate({ deviceName: "Galaxy S24", w: 360, h: 780 })).toBe("phone");
    expect(autoMockupTemplate({ deviceName: "MacBook Air 13″", w: 1280, h: 832 })).toBe("laptop");
    expect(autoMockupTemplate({ deviceName: "Laptop 1366", w: 1366, h: 768 })).toBe("laptop");
    expect(autoMockupTemplate({ deviceName: "iPad Air", w: 820, h: 1180 })).toBe("tablet-desktop");
    expect(autoMockupTemplate({ deviceName: "Desktop Full HD", w: 1920, h: 1080 })).toBe("tablet-desktop");
    expect(autoMockupTemplate({ deviceName: "Custom 390", w: 390, h: 844 })).toBe("phone");
  });
});

describe("isMockupEligible", () => {
  const viewport = { w: 402, h: 874 };
  it("offers mockups for visible frame captures only", () => {
    expect(isMockupEligible({ kind: "frame", viewport })).toBe(true);
    expect(isMockupEligible({ kind: "individual", viewport })).toBe(true);
  });
  it("keeps full-page captures plain", () => {
    expect(isMockupEligible({ kind: "full-page", viewport })).toBe(false);
    expect(
      isMockupEligible({ kind: "full-page", viewport: { w: 1920, h: 2780 } }),
    ).toBe(false);
  });
  it("keeps canvas and contact-sheet captures plain", () => {
    expect(isMockupEligible({ kind: "canvas", viewport })).toBe(false);
    expect(isMockupEligible({ kind: "contact-sheet", viewport })).toBe(false);
    expect(isMockupEligible({ kind: "frame", viewport: null })).toBe(false);
  });
});

describe("mockupSourceCrop", () => {
  it("keeps the whole visible capture", () => {
    expect(mockupSourceCrop({ canvasW: 804, canvasH: 1748 })).toEqual({
      sx: 0,
      sy: 0,
      sw: 804,
      sh: 1748,
    });
  });
});

describe("mockupPlan", () => {
  it("keeps the screen inside the output for every template", () => {
    for (const template of ["phone", "laptop", "tablet-desktop"] as const) {
      const plan = mockupPlan({ template, screenAspect: 402 / 874 });
      expect(plan.screen.x + plan.screen.w).toBeLessThan(plan.outW);
      expect(plan.screen.y + plan.screen.h).toBeLessThanOrEqual(plan.outH);
      expect(plan.screen.w / plan.screen.h).toBeCloseTo(402 / 874, 2);
    }
  });
  it("adds browser chrome + base for laptop, stand for landscape desktop", () => {
    expect(mockupPlan({ template: "laptop", screenAspect: 16 / 10 }).chromeH).toBeGreaterThan(0);
    expect(mockupPlan({ template: "laptop", screenAspect: 16 / 10 }).baseH).toBeGreaterThan(0);
    expect(mockupPlan({ template: "tablet-desktop", screenAspect: 16 / 9 }).baseH).toBeGreaterThan(0);
    expect(mockupPlan({ template: "tablet-desktop", screenAspect: 820 / 1180 }).baseH).toBe(0);
  });
});

describe("mockupFilename", () => {
  it("inserts -mockup before the timestamp, once", () => {
    expect(mockupFilename("everywidth-iphone-16-pro-402x874-20261220-124500.png")).toBe(
      "everywidth-iphone-16-pro-402x874-mockup-20261220-124500.png",
    );
    expect(mockupFilename("shot.jpg")).toBe("shot-mockup.jpg");
    expect(mockupFilename("shot-mockup.jpg")).toBe("shot-mockup.jpg");
  });
});
