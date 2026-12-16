import { describe, expect, it } from "vitest";
import {
  buildMetadata,
  canvasFilename,
  contactSheetLayout,
  cropRectForElement,
  decideCaptureMethod,
  formatTimestamp,
  frameFilename,
  isSameOrigin,
  methodLabel,
  slugifyDevice,
} from "../capture";

const DATE = new Date(2026, 11, 16, 6, 58, 55);

describe("capture filenames", () => {
  it("slugifies device names, including quotes and slashes", () => {
    expect(slugifyDevice("iPhone 16 Pro")).toBe("iphone-16-pro");
    expect(slugifyDevice("iPad Pro 11″")).toBe("ipad-pro-11");
    expect(slugifyDevice("iPhone 16 / 15")).toBe("iphone-16-15");
    expect(slugifyDevice("Galaxy Z Fold (folded)")).toBe("galaxy-z-fold-folded");
    expect(slugifyDevice("")).toBe("frame");
  });

  it("formats local timestamps zero-padded", () => {
    expect(formatTimestamp(DATE)).toBe("20261216-065855");
    expect(formatTimestamp(new Date(2026, 0, 2, 3, 4, 5))).toBe("20260102-030405");
  });

  it("builds frame and canvas filenames in the documented shape", () => {
    expect(frameFilename("iPhone 16 Pro", 402, 874, DATE)).toBe(
      "everywidth-iphone-16-pro-402x874-20261216-065855.png",
    );
    expect(frameFilename("Desktop Full HD", 1920, 1080, DATE)).toBe(
      "everywidth-desktop-full-hd-1920x1080-20261216-065855.png",
    );
    expect(canvasFilename(DATE)).toBe("everywidth-canvas-20261216-065855.png");
  });
});

describe("capture method choice (browser security, honestly)", () => {
  it("renders the demo and same-origin pages", () => {
    expect(
      decideCaptureMethod({ mode: "demo", url: "", pageOrigin: "https://everywidth-xi.vercel.app" }),
    ).toBe("render");
    expect(
      decideCaptureMethod({
        mode: "url",
        url: "https://everywidth-xi.vercel.app/pricing",
        pageOrigin: "https://everywidth-xi.vercel.app",
      }),
    ).toBe("render");
  });

  it("uses tab capture for cross-origin, including localhost on another port", () => {
    expect(
      decideCaptureMethod({
        mode: "url",
        url: "https://example.com/",
        pageOrigin: "https://everywidth-xi.vercel.app",
      }),
    ).toBe("tab");
    expect(
      decideCaptureMethod({
        mode: "url",
        url: "http://localhost:5173/",
        pageOrigin: "http://localhost:3000",
      }),
    ).toBe("tab");
  });

  it("isSameOrigin rejects unparseable URLs", () => {
    expect(isSameOrigin("not a url", "https://example.com")).toBe(false);
    expect(isSameOrigin("https://example.com/a", "https://example.com")).toBe(true);
  });

  it("labels both methods without claiming silent cross-origin capture", () => {
    expect(methodLabel("render")).toContain("same-origin");
    expect(methodLabel("tab")).toContain("permission");
  });
});

describe("contact-sheet layout", () => {
  it("lays out 8 frames in a 3x3 grid without overlap", () => {
    const sizes = Array.from({ length: 8 }, () => ({ w: 402, h: 874 }));
    const layout = contactSheetLayout(sizes, { labelH: 46 });
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.cells).toHaveLength(8);
    for (const cell of layout.cells) {
      expect(cell.x + cell.w).toBeLessThanOrEqual(layout.width);
      expect(cell.y + cell.h + cell.labelH).toBeLessThanOrEqual(layout.height);
    }
    // Reading order: second cell is right of the first, fourth below it.
    expect(layout.cells[1].x).toBeGreaterThan(layout.cells[0].x);
    expect(layout.cells[3].y).toBeGreaterThan(layout.cells[0].y);
  });

  it("never upscales and caps cell width", () => {
    const layout = contactSheetLayout([{ w: 1920, h: 1080 }, { w: 320, h: 568 }]);
    expect(layout.cells[0].w).toBe(520);
    expect(layout.cells[1].w).toBe(320);
  });

  it("handles empty and single inputs", () => {
    expect(contactSheetLayout([]).cells).toEqual([]);
    const single = contactSheetLayout([{ w: 800, h: 600 }]);
    expect(single.cols).toBe(1);
    expect(single.rows).toBe(1);
  });
});

describe("tab-capture crop math", () => {
  const viewport = { innerWidth: 1440, innerHeight: 900 };
  const video = { w: 2880, h: 1800 }; // retina tab capture

  it("scales element rects into captured pixels", () => {
    const crop = cropRectForElement(
      { left: 100, top: 50, width: 400, height: 800 },
      viewport,
      video,
      "browser",
    );
    expect(crop).toEqual({ sx: 200, sy: 100, sw: 800, sh: 1600, truncated: false });
  });

  it("clamps to the visible viewport and flags truncation", () => {
    const crop = cropRectForElement(
      { left: 0, top: 700, width: 1440, height: 600 },
      viewport,
      video,
      "browser",
    );
    expect(crop?.truncated).toBe(true);
    expect(crop?.sh).toBe(400); // only 200 CSS px visible, at 2x
  });

  it("refuses to guess coordinates for window/screen shares", () => {
    expect(
      cropRectForElement({ left: 0, top: 0, width: 400, height: 400 }, viewport, video, "window"),
    ).toBeNull();
    expect(
      cropRectForElement({ left: 0, top: 0, width: 400, height: 400 }, viewport, video, "monitor"),
    ).toBeNull();
  });

  it("returns null for off-screen targets", () => {
    expect(
      cropRectForElement({ left: 0, top: 2000, width: 400, height: 400 }, viewport, video, "browser"),
    ).toBeNull();
  });
});

describe("capture metadata", () => {
  it("carries device, viewport, URL, timestamp, method and notes", () => {
    const meta = buildMetadata({
      kind: "frame",
      device: "iPhone 16 Pro",
      viewport: { w: 402, h: 874 },
      url: "https://example.com/",
      date: DATE,
      method: "tab",
      labelled: true,
      image: { w: 804, h: 1748 },
      notes: ["example note"],
    });
    expect(meta.device).toBe("iPhone 16 Pro");
    expect(meta.viewport).toEqual({ w: 402, h: 874 });
    expect(meta.url).toBe("https://example.com/");
    expect(meta.timestamp).toBe(DATE.toISOString());
    expect(meta.method).toBe("tab");
    expect(meta.labelled).toBe(true);
    expect(meta.image).toEqual({ w: 804, h: 1748 });
    expect(meta.notes).toEqual(["example note"]);
  });
});
