import { describe, expect, it } from "vitest";
import {
  buildMetadata,
  canvasFilename,
  contactSheetLayout,
  cropRectForElement,
  compareExtensionVersions,
  decideCaptureMethod,
  extensionCaptureSupported,
  extensionUpdateAdvice,
  extensionUpdateMessage,
  EXTENSION_LATEST_VERSION,
  highestExtensionVersion,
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

  it("uses silent extension capture only for v0.3.5+", () => {
    const base = { mode: "url" as const, url: "https://github.com/", pageOrigin: "https://everywidth.starterdev.com" };
    expect(decideCaptureMethod({ ...base, extensionDetected: true, extensionVersion: "0.3.5" })).toBe("extension");
    expect(decideCaptureMethod({ ...base, extensionDetected: true, extensionVersion: "0.3.4" })).toBe("tab");
    expect(decideCaptureMethod({ ...base, extensionDetected: false, extensionVersion: "0.3.5" })).toBe("tab");
    expect(extensionCaptureSupported("0.4.0")).toBe(true);
    expect(extensionCaptureSupported("1.0.0")).toBe(true);
    expect(extensionCaptureSupported("bad")).toBe(false);
    // Duplicate/orphaned copies: highest announced version wins.
    expect(highestExtensionVersion(["0.3.4", "0.3.6", "0.3.5"])).toBe("0.3.6");
    expect(highestExtensionVersion(["0.3.6", "0.3.4"])).toBe("0.3.6");
    expect(compareExtensionVersions("0.3.4", "0.3.6")).toBeLessThan(0);
    expect(compareExtensionVersions("bad", "0.3.6")).toBeLessThan(0);
  });

  it("warns detected pre-v0.3.12 installs, esp. v0.3.9 edits won't save", () => {
    expect(EXTENSION_LATEST_VERSION).toBe("0.3.12");
    // v0.3.9 captures silently but its editor drops edits on close.
    expect(extensionUpdateAdvice("0.3.9")).toBe("edits-wont-save");
    expect(extensionUpdateAdvice("0.3.8")).toBe("edits-wont-save");
    expect(extensionUpdateAdvice("0.3.5")).toBe("edits-wont-save");
    expect(extensionUpdateAdvice("")).toBe("edits-wont-save");
    expect(extensionUpdateAdvice("bad")).toBe("edits-wont-save");
    const msg = extensionUpdateMessage("0.3.9") ?? "";
    expect(msg).toContain("Update extension — detected v0.3.9");
    expect(msg).toContain("won't save on close until v0.3.10+");
    expect(msg).toContain("Save & close");
    expect(msg).toContain("⌘S / Ctrl+S");
    // v0.3.10 already saves; only the explicit affordance is missing.
    expect(extensionUpdateAdvice("0.3.10")).toBe("save-and-close");
    expect(extensionUpdateMessage("0.3.10")).toContain(
      "Edits already save on close",
    );
    // v0.3.11 has Save & close; only the update checker is missing.
    expect(extensionUpdateAdvice("0.3.11")).toBe("update-checker");
    expect(extensionUpdateMessage("0.3.11")).toContain(
      "Save & close already works",
    );
    expect(extensionUpdateMessage("0.3.11")).toContain("update checker");
    expect(extensionUpdateAdvice("0.3.12")).toBe("current");
    expect(extensionUpdateAdvice("0.4.0")).toBe("current");
    expect(extensionUpdateMessage("0.3.12")).toBeNull();
  });

  it("labels methods honestly", () => {
    expect(methodLabel("render")).toContain("same-origin");
    expect(methodLabel("extension")).toContain("no screen-share prompt");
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

import {
  buildPdf,
  captureFormatLabel,
  captureSheetPlan,
  deviceCaptureFilename,
  estimateCaptureOutput,
  tabCaptureDisplayMediaOptions,
  filenameForFormat,
  formatExtension,
  fullPageFilename,
  fullPageScale,
  pdfPagePlan,
  planFullPageSegments,
  FULLPAGE_MAX_CSS_HEIGHT,
} from "../capture";

describe("full-page capture planning", () => {
  it("builds the documented full-page filename", () => {
    expect(fullPageFilename("iPhone 16 Pro", 402, 5210, DATE)).toBe(
      "everywidth-iphone-16-pro-402x5210-fullpage-20261216-065855.png",
    );
    expect(fullPageFilename("Desktop 1440", 1440, 9876, DATE)).toContain(
      "-1440x9876-fullpage-",
    );
  });

  it("plans overlapping segments that cover the page exactly once", () => {
    const plan = planFullPageSegments(5210, 874);
    expect(plan.capped).toBe(false);
    expect(plan.capturedHeight).toBe(5210);
    const covered = plan.segments.reduce((sum, seg) => sum + seg.height, 0);
    expect(covered).toBe(5210);
    // Segments advance monotonically; overlap rows are deduped via cropTop.
    let at = 0;
    for (const seg of plan.segments) {
      expect(seg.scrollY + seg.cropTop).toBe(at);
      at += seg.height;
    }
    expect(at).toBe(5210);
    // Final segment anchors to the bottom so the footer is exact.
    const last = plan.segments[plan.segments.length - 1];
    expect(last.scrollY).toBe(5210 - 874);
  });

  it("single segment when the page fits the viewport", () => {
    const plan = planFullPageSegments(600, 874);
    expect(plan.segments).toEqual([{ scrollY: 0, cropTop: 0, height: 600 }]);
  });

  it("caps very tall pages and says so", () => {
    const plan = planFullPageSegments(120000, 900);
    expect(plan.capped).toBe(true);
    expect(plan.capturedHeight).toBeLessThanOrEqual(FULLPAGE_MAX_CSS_HEIGHT);
    expect(plan.segments.length).toBeLessThanOrEqual(60);
  });

  it("scales tall images under canvas caps, up to 2x", () => {
    expect(fullPageScale(402, 3000)).toBe(2);
    const tall = fullPageScale(1440, 20000);
    expect(1440 * tall).toBeLessThanOrEqual(2560);
    expect(20000 * tall).toBeLessThanOrEqual(16000);
    expect(fullPageScale(402, 30000)).toBeLessThan(1);
  });
});

describe("export formats", () => {
  it("maps formats to extensions and rewrites filenames", () => {
    expect(formatExtension("jpeg")).toBe("jpg");
    const base = "everywidth-iphone-16-pro-402x5210-fullpage-20261216-065855.png";
    expect(filenameForFormat(base, "jpeg")).toBe(base.replace(".png", ".jpg"));
    expect(filenameForFormat(base, "webp")).toBe(base.replace(".png", ".webp"));
    expect(filenameForFormat(base, "pdf")).toBe(base.replace(".png", ".pdf"));
    expect(filenameForFormat(base.replace(".png", ".jpg"), "png")).toBe(base);
  });

  it("plans a single tall PDF page at image aspect", () => {
    const plan = pdfPagePlan(804, 10420, "single");
    expect(plan).toHaveLength(1);
    expect(plan[0].pageW).toBe(804);
    expect(plan[0].pageH).toBe(10420);
    expect(plan[0].srcH).toBe(10420);
  });

  it("scales single-page PDFs under the 14400pt limit", () => {
    const plan = pdfPagePlan(2880, 16000, "single");
    expect(plan[0].pageH).toBeLessThanOrEqual(14400);
    expect(plan[0].pageW / plan[0].pageH).toBeCloseTo(2880 / 16000, 2);
  });

  it("paginates A4/Letter preserving the final partial page", () => {
    const a4 = pdfPagePlan(1000, 10000, "a4");
    expect(a4.length).toBeGreaterThan(1);
    expect(a4.reduce((sum, page) => sum + page.srcH, 0)).toBe(10000);
    expect(a4[0].pageW).toBeCloseTo(595.28);
    expect(a4[a4.length - 1].pageH).toBeLessThanOrEqual(841.89);
    const letter = pdfPagePlan(1000, 10000, "letter");
    expect(letter[0].pageW).toBe(612);
    expect(letter.reduce((sum, page) => sum + page.srcH, 0)).toBe(10000);
  });

  it("builds a valid PDF with correct signature and page count", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
    const pdf = buildPdf([
      { jpeg, imgW: 100, imgH: 5000, pageW: 100, pageH: 5000 },
      { jpeg, imgW: 100, imgH: 800, pageW: 595.28, pageH: 841.89 },
    ]);
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text.match(/\/Type \/Page[^s]/g)).toHaveLength(2);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/MediaBox [0 0 100 5000]");
    expect(text).toContain("/Filter /DCTDecode");
    // xref offsets point at real objects.
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
  });
});

describe("guided tab capture prompt", () => {
  it("asks Chrome for this tab only, with no surface switching or monitors", () => {
    const options = tabCaptureDisplayMediaOptions() as unknown as Record<
      string,
      unknown
    >;
    expect(options.preferCurrentTab).toBe(true);
    expect(options.selfBrowserSurface).toBe("include");
    expect(options.surfaceSwitching).toBe("exclude");
    expect(options.monitorTypeSurfaces).toBe("exclude");
    expect(options.audio).toBe(false);
    expect(
      (options.video as MediaTrackConstraints).displaySurface,
    ).toBe("browser");
  });
});

describe("per-device capture sheet", () => {
  it("names visible and full-page captures in the chosen format", () => {
    expect(
      deviceCaptureFilename({
        deviceName: "iPhone 16 Pro",
        w: 402,
        h: 874,
        scope: "visible",
        date: DATE,
        format: "jpeg",
      }),
    ).toBe("everywidth-iphone-16-pro-402x874-20261216-065855.jpg");
    expect(
      deviceCaptureFilename({
        deviceName: "iPhone 16 Pro",
        w: 402,
        h: 874,
        scope: "full",
        fullHeight: 5210,
        date: DATE,
        format: "pdf",
      }),
    ).toBe("everywidth-iphone-16-pro-402x5210-fullpage-20261216-065855.pdf");
    // Unknown height is labelled, never guessed into the filename.
    expect(
      deviceCaptureFilename({
        deviceName: "Desktop Full HD",
        w: 1920,
        h: 1080,
        scope: "full",
        date: DATE,
        format: "png",
      }),
    ).toContain("-1920x1080-fullpage-");
    expect(captureFormatLabel("jpeg")).toBe("JPG");
    expect(captureFormatLabel("webp")).toBe("WEBP");
  });

  it("estimates output without upscaling past the source", () => {
    expect(
      estimateCaptureOutput({
        w: 402,
        h: 874,
        scope: "visible",
        method: "render",
        format: "png",
        scale: 2,
      }),
    ).toEqual({ w: 804, h: 1748, label: "≈ 804 × 1748 px · PNG" });
    // Desktop render caps at 2560 on the long edge, so 2x is ~1.33x.
    const desktop = estimateCaptureOutput({
      w: 1920,
      h: 1080,
      scope: "visible",
      method: "render",
      format: "jpeg",
      scale: 2,
    });
    expect(desktop.w).toBe(2560);
    expect(desktop.h).toBe(1440);
    expect(desktop.label).toContain("JPG");
    // Unknown full-page height stays unknown.
    const guided = estimateCaptureOutput({
      w: 402,
      h: 874,
      scope: "full",
      method: "tab",
      format: "png",
      scale: 1,
    });
    expect(guided.h).toBeNull();
    expect(guided.label).toBe("≈ 402 px wide · PNG");
  });

  it("plans honest choices for each frame state", () => {
    const base = {
      paused: false,
      method: "render" as const,
      effectiveMode: "live",
      mode: "demo" as const,
      tabSupported: true,
      scope: "visible" as const,
    };
    expect(captureSheetPlan(base)).toMatchObject({
      status: "Ready · exact render",
      visibleLabel: "Visible",
      visibleDisabled: false,
      note: "render-visible",
    });
    expect(captureSheetPlan({ ...base, scope: "full" }).note).toBe("render-full");
    expect(captureSheetPlan({ ...base, paused: true })).toMatchObject({
      tone: "warn",
      visibleLabel: "Capture placeholder",
      note: "paused",
    });
    // Old extension: update first, choices disabled — never a silent
    // fall-through to the screen-share prompt.
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "live",
        extensionDetected: true,
        extensionVersion: "0.3.4",
      }),
    ).toMatchObject({
      status: "Update Everywidth extension",
      visibleDisabled: true,
      fullDisabled: true,
      note: "extension-update",
    });
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "live",
      }),
    ).toMatchObject({
      status: "Everywidth extension needed",
      visibleDisabled: true,
      fullDisabled: true,
      note: "extension-absent",
    });
    // Only the explicit fallback choice enables Chrome tab capture.
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "live",
        extensionDetected: true,
        extensionVersion: "0.3.4",
        allowTabFallback: true,
      }),
    ).toMatchObject({
      status: "Chrome tab capture chosen",
      visibleLabel: "Visible · Chrome prompt",
      fullLabel: "Full page · Chrome prompt",
      visibleDisabled: false,
      note: "tab-visible",
    });
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "live",
        tabSupported: false,
        allowTabFallback: true,
      }),
    ).toMatchObject({ tone: "bad", visibleDisabled: true, fullDisabled: true, note: "unsupported" });
    // Screenshot placeholders are never captured as if they were the
    // page: visible is unavailable, guided full page is recommended.
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "screenshot",
        extensionDetected: true,
        extensionVersion: "0.3.4",
      }),
    ).toMatchObject({
      visibleDisabled: true,
      fullDisabled: true,
      recommendedScope: "full",
      note: "extension-update",
    });
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "screenshot",
        allowTabFallback: true,
      }),
    ).toMatchObject({
      visibleDisabled: true,
      fullDisabled: false,
      recommendedScope: "full",
      note: "screenshot",
    });
    expect(
      captureSheetPlan({
        ...base,
        method: "tab",
        mode: "url",
        effectiveMode: "proxy",
      }),
    ).toMatchObject({ tone: "bad", visibleDisabled: true, fullDisabled: true, note: "proxy" });
    expect(
      captureSheetPlan({
        ...base,
        method: "extension",
        mode: "url",
        effectiveMode: "extension",
        tabSupported: false,
      }),
    ).toMatchObject({
      status: "Ready · extension capture",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: false,
      fullDisabled: false,
      note: "extension-visible",
    });
    expect(captureSheetPlan({ ...base, method: "extension", mode: "url", effectiveMode: "extension", scope: "full" }).note).toBe("extension-full");
  });
});
