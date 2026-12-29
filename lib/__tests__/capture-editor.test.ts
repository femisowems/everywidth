import { describe, expect, it } from "vitest";
import {
  annotationBounds,
  arrowHeadPoints,
  blurBlockSize,
  clampRectToImage,
  clampView,
  createHistory,
  defaultColorForTool,
  editedFilename,
  editorMockupAllowed,
  effectiveRect,
  fitScale,
  fitWidthScale,
  hitTestAnnotation,
  isFullImageCrop,
  makeDragAnnotation,
  moveAnnotation,
  nextPinNumber,
  normalizeRect,
  pickAnnotation,
  pushHistory,
  redoHistory,
  resizeAnnotation,
  undoHistory,
  zoomAtPoint,
  type Annotation,
  type EditorState,
} from "../capture-editor";

const rect = (over: Partial<Annotation> = {}): Annotation =>
  ({
    id: "a",
    kind: "rect",
    x: 10,
    y: 20,
    w: 100,
    h: 50,
    color: "#e03131",
    strokeWidth: 4,
    ...over,
  }) as Annotation;

describe("geometry", () => {
  it("normalizes drags in any direction", () => {
    expect(normalizeRect({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      w: 40,
      h: 60,
    });
  });

  it("clamps crops to the image and rejects slivers", () => {
    expect(clampRectToImage({ x: -20, y: 10, w: 200, h: 90 }, 150, 100)).toEqual({
      x: 0,
      y: 10,
      w: 150,
      h: 90,
    });
    expect(clampRectToImage({ x: 10, y: 10, w: 4, h: 40 }, 150, 100)).toBeNull();
    expect(clampRectToImage({ x: 500, y: 10, w: 40, h: 40 }, 150, 100)).toBeNull();
  });

  it("knows full-image crops and the effective export window", () => {
    expect(isFullImageCrop(null, 800, 6000)).toBe(true);
    expect(isFullImageCrop({ x: 0, y: 0, w: 800, h: 6000 }, 800, 6000)).toBe(true);
    expect(isFullImageCrop({ x: 0, y: 100, w: 800, h: 900 }, 800, 6000)).toBe(false);
    expect(effectiveRect({ crop: null, annotations: [] }, 800, 6000)).toEqual({
      x: 0,
      y: 0,
      w: 800,
      h: 6000,
    });
    expect(
      effectiveRect({ crop: { x: 5, y: 6, w: 70, h: 80 }, annotations: [] }, 800, 6000),
    ).toEqual({ x: 5, y: 6, w: 70, h: 80 });
  });
});

describe("annotations", () => {
  it("builds drag annotations and ignores accidental taps", () => {
    const made = makeDragAnnotation({
      tool: "arrow",
      start: { x: 0, y: 0 },
      end: { x: 90, y: 40 },
      color: "#e03131",
      strokeWidth: 4,
    });
    expect(made?.kind).toBe("arrow");
    expect(
      makeDragAnnotation({
        tool: "rect",
        start: { x: 5, y: 5 },
        end: { x: 6, y: 40 },
        color: "#e03131",
        strokeWidth: 4,
      }),
    ).toBeNull();
    expect(
      makeDragAnnotation({
        tool: "select",
        start: { x: 0, y: 0 },
        end: { x: 90, y: 40 },
        color: "#e03131",
        strokeWidth: 4,
      }),
    ).toBeNull();
  });

  it("hit-tests boxes, lines, pins, text and freehand with tolerance", () => {
    expect(hitTestAnnotation(rect(), { x: 60, y: 45 }, 2)).toBe(true);
    expect(hitTestAnnotation(rect(), { x: 200, y: 45 }, 2)).toBe(false);
    const line: Annotation = {
      id: "l", kind: "line", x1: 0, y1: 0, x2: 100, y2: 0,
      color: "#000", strokeWidth: 2,
    };
    expect(hitTestAnnotation(line, { x: 50, y: 9 }, 10)).toBe(true);
    expect(hitTestAnnotation(line, { x: 50, y: 30 }, 10)).toBe(false);
    const pin: Annotation = {
      id: "p", kind: "pin", x: 50, y: 50, n: 1, radius: 20,
      color: "#000", strokeWidth: 2,
    };
    expect(hitTestAnnotation(pin, { x: 65, y: 50 }, 2)).toBe(true);
    expect(hitTestAnnotation(pin, { x: 90, y: 50 }, 2)).toBe(false);
    const free: Annotation = {
      id: "f", kind: "freehand",
      points: [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }],
      color: "#000", strokeWidth: 3,
    };
    expect(hitTestAnnotation(free, { x: 25, y: 28 }, 6)).toBe(true);
    expect(hitTestAnnotation(free, { x: 25, y: 80 }, 6)).toBe(false);
  });

  it("picks the topmost annotation", () => {
    const under = rect({ id: "under" });
    const over = rect({ id: "over", x: 20 });
    expect(pickAnnotation([under, over], { x: 60, y: 45 }, 2)?.id).toBe("over");
    expect(pickAnnotation([under], { x: 500, y: 45 }, 2)).toBeNull();
  });

  it("moves every kind without mutating the original", () => {
    const line: Annotation = {
      id: "l", kind: "arrow", x1: 0, y1: 0, x2: 10, y2: 10,
      color: "#000", strokeWidth: 2,
    };
    expect(moveAnnotation(line, 5, -3)).toMatchObject({ x1: 5, y1: -3, x2: 15, y2: 7 });
    expect(line).toMatchObject({ x1: 0, y1: 0 });
    const free: Annotation = {
      id: "f", kind: "freehand", points: [{ x: 1, y: 2 }],
      color: "#000", strokeWidth: 2,
    };
    expect(moveAnnotation(free, 10, 10)).toMatchObject({ points: [{ x: 11, y: 12 }] });
  });

  it("resizes boxes, scales text/pins, and maps line endpoints", () => {
    expect(resizeAnnotation(rect(), { x: 10, y: 20, w: 200, h: 25 })).toMatchObject({
      w: 200, h: 25,
    });
    const text: Annotation = {
      id: "t", kind: "text", x: 0, y: 0, text: "Hi", fontSize: 20,
      color: "#000", strokeWidth: 2,
    };
    const bounds = annotationBounds(text);
    const bigger = resizeAnnotation(text, {
      x: 0, y: 0, w: bounds.w * 2, h: bounds.h * 2,
    });
    expect(bigger.kind === "text" && bigger.fontSize).toBe(40);
    const pin: Annotation = {
      id: "p", kind: "pin", x: 50, y: 50, n: 2, radius: 20,
      color: "#000", strokeWidth: 2,
    };
    expect(resizeAnnotation(pin, { x: 30, y: 30, w: 80, h: 80 })).toMatchObject({
      x: 70, y: 70, radius: 40,
    });
    const line: Annotation = {
      id: "l", kind: "line", x1: 0, y1: 0, x2: 100, y2: 50,
      color: "#000", strokeWidth: 2,
    };
    expect(resizeAnnotation(line, { x: 0, y: 0, w: 50, h: 100 })).toMatchObject({
      x2: 50, y2: 100,
    });
  });

  it("numbers pins with the smallest free number", () => {
    const pins: Annotation[] = [1, 3].map((n) => ({
      id: `p${n}`, kind: "pin" as const, x: 0, y: 0, n, radius: 18,
      color: "#000", strokeWidth: 2,
    }));
    expect(nextPinNumber(pins)).toBe(2);
    expect(nextPinNumber([])).toBe(1);
  });

  it("computes arrowheads and blur blocks", () => {
    const [w1, w2] = arrowHeadPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, 4);
    expect(w1.x).toBeLessThan(100);
    expect(w1.y).toBeGreaterThan(0);
    expect(w2.y).toBeLessThan(0);
    expect(blurBlockSize(600, 60)).toBe(10);
    expect(blurBlockSize(30, 30)).toBe(8);
  });

  it("suggests tool colours without overriding others", () => {
    expect(defaultColorForTool("highlight", "#e03131")).toBe("#facc15");
    expect(defaultColorForTool("redact", "#e03131")).toBe("#111827");
    expect(defaultColorForTool("rect", "#e03131")).toBe("#e03131");
  });
});

describe("history", () => {
  const state = (n: number): EditorState => ({
    crop: null,
    annotations: Array.from({ length: n }, (_, i) => rect({ id: `a${i}` })),
  });

  it("undoes and redoes, clearing redo on a new edit", () => {
    let history = createHistory(state(0));
    history = pushHistory(history, state(1));
    history = pushHistory(history, state(2));
    history = undoHistory(history);
    expect(history.present.annotations).toHaveLength(1);
    history = undoHistory(history);
    expect(history.present.annotations).toHaveLength(0);
    history = undoHistory(history); // at the start: no-op
    expect(history.present.annotations).toHaveLength(0);
    history = redoHistory(history);
    expect(history.present.annotations).toHaveLength(1);
    history = pushHistory(history, state(5));
    expect(history.future).toHaveLength(0);
    expect(redoHistory(history).present.annotations).toHaveLength(5);
  });
});

describe("view math (tall captures)", () => {
  it("fits whole vs fit-width for a tall image", () => {
    // 800 x 12000 full page in an 800x600 stage.
    expect(fitWidthScale(800, 800)).toBe(1);
    expect(fitScale(800, 600, 800, 12000)).toBeCloseTo(0.05);
  });

  it("clamps pan so the image never leaves the stage", () => {
    const view = clampView({ scale: 1, panX: 500, panY: 500 }, 800, 600, 800, 12000);
    expect(view.panX).toBe(0); // exact width: centred at 0
    expect(view.panY).toBe(0);
    const bottom = clampView({ scale: 1, panX: 0, panY: -99999 }, 800, 600, 800, 12000);
    expect(bottom.panY).toBe(600 - 12000);
    const small = clampView({ scale: 0.5, panX: 999, panY: 999 }, 800, 600, 800, 400);
    expect(small.panX).toBe(200); // centred
    expect(small.panY).toBe(200);
  });

  it("zooms around the anchor point", () => {
    const view = { scale: 1, panX: 0, panY: -2000 };
    const zoomed = zoomAtPoint(view, 2, { x: 400, y: 300 }, 800, 600, 800, 12000);
    expect(zoomed.scale).toBe(2);
    // Image point under the anchor stays under the anchor.
    const before = (300 - view.panY) / view.scale;
    const after = (300 - zoomed.panY) / zoomed.scale;
    expect(after).toBeCloseTo(before);
    const capped = zoomAtPoint(view, 100, { x: 0, y: 0 }, 800, 600, 800, 12000);
    expect(capped.scale).toBeLessThanOrEqual(8);
  });
});

describe("edited filenames", () => {
  it("inserts -edited before the timestamp and swaps format", () => {
    expect(
      editedFilename("everywidth-iphone-16-pro-402x874-20261216-065855.png"),
    ).toBe("everywidth-iphone-16-pro-402x874-edited-20261216-065855.png");
    expect(editedFilename("shot.png", "jpeg")).toBe("shot-edited.jpg");
    expect(editedFilename("shot-edited.png", "pdf")).toBe("shot-edited.pdf");
    expect(editedFilename("shot")).toBe("shot-edited.png");
  });
});

describe("editor mockup eligibility", () => {
  const viewport = { w: 402, h: 874 };

  it("visible captures may explicitly opt in", () => {
    expect(
      editorMockupAllowed({
        kind: "frame", viewport, crop: null, imageW: 804, imageH: 1748,
      }),
    ).toBe(true);
  });

  it("full-page stays plain with no crop (or a full-image crop)", () => {
    expect(
      editorMockupAllowed({
        kind: "full-page", viewport, crop: null, imageW: 804, imageH: 12000,
      }),
    ).toBe(false);
    expect(
      editorMockupAllowed({
        kind: "full-page",
        viewport,
        crop: { x: 0, y: 0, w: 804, h: 12000 },
        imageW: 804,
        imageH: 12000,
      }),
    ).toBe(false);
  });

  it("an explicit crop of a full-page capture allows opting in", () => {
    expect(
      editorMockupAllowed({
        kind: "full-page",
        viewport,
        crop: { x: 0, y: 2000, w: 804, h: 1748 },
        imageW: 804,
        imageH: 12000,
      }),
    ).toBe(true);
  });

  it("canvas/contact-sheet need a crop too", () => {
    expect(
      editorMockupAllowed({
        kind: "canvas", viewport: null, crop: null, imageW: 1600, imageH: 900,
      }),
    ).toBe(false);
    expect(
      editorMockupAllowed({
        kind: "contact-sheet",
        viewport: null,
        crop: { x: 10, y: 10, w: 700, h: 900 },
        imageW: 1600,
        imageH: 1200,
      }),
    ).toBe(true);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bundleHasEdits,
  captureIdentityFor,
  clearEditorDoc,
  fitEditorDocBundle,
  hasEditorEdits,
  loadEditorDoc,
  parseEditorDocBundle,
  saveEditorDoc,
  type EditorDocBundle,
  type EditorDocStorage,
} from "../capture-editor";

describe("editor-doc persistence (v0.3.10: closing saves)", () => {
  const tallDoc = (captureId: string): EditorDocBundle => ({
    v: 1,
    captureId,
    state: {
      crop: null,
      annotations: [
        {
          id: "draw1",
          kind: "freehand",
          color: "#e03131",
          strokeWidth: 8,
          points: [
            { x: 100, y: 200 },
            { x: 900, y: 400 },
            { x: 1800, y: 9000 },
            { x: 2400, y: 16000 },
          ],
        },
      ],
    },
    past: [{ crop: null, annotations: [] }],
    future: [],
    mockup: { on: false, template: null, background: "transparent" },
    updatedAt: 123,
  });

  it("a 2606x16384 capture's doc is small vector JSON, never an image", () => {
    const bundle = tallDoc("cap-wavelette");
    const json = JSON.stringify(bundle);
    expect(json.length).toBeLessThan(5000);
    expect(json).not.toContain("data:image");
    const parsed = parseEditorDocBundle(json, "cap-wavelette");
    expect(bundleHasEdits(parsed)).toBe(true);
    expect(parsed?.state.annotations[0]).toMatchObject({ kind: "freehand" });
    expect(parsed?.past).toHaveLength(1); // undo history restores
  });

  it("identity separates a replaced capture from the original", () => {
    const base = {
      url: "https://wavelette.io/",
      device: "Desktop Full HD",
      kind: "full-page",
      imageW: 2606,
      imageH: 16384,
      filename: "everywidth-wavelette-full-page.png",
    };
    const first = captureIdentityFor({ ...base, timestamp: 1000 });
    const retake = captureIdentityFor({ ...base, timestamp: 2000 });
    expect(first).not.toBe(retake);
    expect(parseEditorDocBundle(tallDoc(first), retake)).toBeNull();
  });

  it("refuses malformed docs and sanitizes unknown annotations", () => {
    expect(parseEditorDocBundle("{nope", "cap-1")).toBeNull();
    expect(parseEditorDocBundle({ v: 2, captureId: "cap-1" }, "cap-1")).toBeNull();
    const parsed = parseEditorDocBundle(
      {
        v: 1,
        captureId: "cap-1",
        state: {
          crop: { x: 0, y: 0, w: 4, h: 4 },
          annotations: [
            { id: "a", kind: "rect", x: 1, y: 2, w: 30, h: 40, color: "#e03131", strokeWidth: 4 },
            { id: "b", kind: "evil", x: 0, y: 0 },
            { kind: "rect", x: 0, y: 0, w: 9, h: 9 },
          ],
        },
        past: [],
        future: [],
        mockup: { on: true, template: "bogus", background: "bogus" },
        updatedAt: 1,
      },
      "cap-1",
    );
    expect(parsed?.state.annotations).toHaveLength(1);
    expect(parsed?.state.crop).toBeNull(); // sliver crop refused
    expect(parsed?.mockup).toEqual({
      on: true,
      template: null,
      background: "transparent",
    });
  });

  it("hasEditorEdits covers annotations, crop and mockup", () => {
    expect(hasEditorEdits({ crop: null, annotations: [] })).toBe(false);
    expect(hasEditorEdits({ crop: { x: 0, y: 0, w: 100, h: 100 }, annotations: [] })).toBe(true);
    expect(hasEditorEdits({ crop: null, annotations: [] }, true)).toBe(true);
  });

  it("fit trims undo history before ever touching the present doc", () => {
    const bundle = tallDoc("cap-1");
    bundle.past = Array.from({ length: 20 }, () => ({
      crop: null,
      annotations: [
        {
          id: "t",
          kind: "text" as const,
          x: 1,
          y: 2,
          text: "x".repeat(2000),
          fontSize: 40,
          color: "#e03131",
          strokeWidth: 4,
        },
      ],
    }));
    const fitted = fitEditorDocBundle(bundle, 10_000);
    expect(fitted.state.annotations).toHaveLength(1);
    expect(
      JSON.stringify(fitted).length <= 10_000 || fitted.past.length === 0,
    ).toBe(true);
  });

  it("save/load/clear round-trips, quota drops history not marks", () => {
    const store = new Map<string, string>();
    const storage: EditorDocStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    };
    expect(saveEditorDoc(tallDoc("cap-1"), storage)).toBe(true);
    expect(loadEditorDoc("cap-1", storage)?.state.annotations).toHaveLength(1);
    expect(loadEditorDoc("cap-other", storage)).toBeNull();
    clearEditorDoc("cap-1", storage);
    expect(loadEditorDoc("cap-1", storage)).toBeNull();

    let calls = 0;
    const quota: EditorDocStorage = {
      getItem: () => null,
      setItem: (_k, v) => {
        calls += 1;
        if (calls === 1) throw new Error("QuotaExceededError");
        store.set("quota", v);
      },
      removeItem: () => undefined,
    };
    expect(saveEditorDoc(tallDoc("cap-1"), quota)).toBe(true);
    const saved = JSON.parse(store.get("quota") ?? "{}") as EditorDocBundle;
    expect(saved.past).toEqual([]);
    expect(saved.state.annotations).toHaveLength(1);
  });

  it("wiring: close saves, edited is primary, discard is explicit", () => {
    const capture = readFileSync(
      join(process.cwd(), "components/Capture.tsx"),
      "utf8",
    );
    const editor = readFileSync(
      join(process.cwd(), "components/CaptureEditor.tsx"),
      "utf8",
    );
    expect(editor).toContain("Save &amp; close");
    expect(editor).toContain("✓ Edits saved");
    expect(editor).toContain("Edits save automatically");
    expect(editor).toContain("⌘S / Ctrl+S saves &amp; closes");
    expect(editor).toContain('aria-keyshortcuts="Meta+S Control+S"');
    expect(editor).toContain("event.preventDefault()");
    expect(editor).toContain("editor-saved-pill");
    expect(editor).toContain("Download edited");
    expect(editor).toContain("Discard edits");
    expect(editor).not.toContain('title: "Discard edits?",\n        body: "Your annotations and crop will be lost.');
    expect(capture).toContain("Download edited");
    expect(capture).toContain("Download original");
    expect(capture).toContain("Copy edited");
    expect(capture).toContain("Edits saved ✓");
    expect(capture).toContain("editedPreview");
    expect(capture).toContain("saveEditorDoc");
    expect(capture).toContain("clearEditorDoc");
  });
});

describe("extension update warning (v0.3.11 save UX)", () => {
  it("warns pre-v0.3.10 installs edits won't save on close", async () => {
    const { extensionUpdateWarning, EXTENSION_LATEST_VERSION } =
      await import("../capture");
    expect(EXTENSION_LATEST_VERSION).toBe("0.3.11");
    const warn = extensionUpdateWarning("0.3.9");
    expect(warn).toContain("Update the extension to v0.3.11");
    expect(warn).toContain("won't save when you close");
    expect(warn).toContain("v0.3.9");
    expect(extensionUpdateWarning("0.3.10")).toContain("Save & close");
    expect(extensionUpdateWarning("0.3.10")).toContain(
      "already saves edits",
    );
    expect(extensionUpdateWarning("0.3.11")).toBeNull();
    expect(extensionUpdateWarning("")).toBeNull();
  });

  it("tour and help surface the warning", () => {
    const tour = readFileSync(
      join(process.cwd(), "components/GuidedTour.tsx"),
      "utf8",
    );
    const help = readFileSync(
      join(process.cwd(), "components/UnblockHelp.tsx"),
      "utf8",
    );
    expect(tour).toContain("extensionUpdateWarning(extensionVersion)");
    expect(tour).toContain("Update extension");
    expect(help).toContain("extensionUpdateWarning(extensionVersion)");
  });
});
