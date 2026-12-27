/**
 * Capture editor model + renderer (issue #74).
 *
 * Everything is local: annotations autosave as a small vector doc
 * (closing the editor saves; see Editor-doc persistence below),
 * rendering happens on
 * canvas in the browser, and nothing is uploaded. Coordinates are always
 * source-image pixels, so zoom/pan never changes the document and a crop
 * never shifts existing annotations — the crop only chooses which window
 * of the source is exported (annotations outside it are clipped).
 *
 * Pure helpers (geometry, hit-testing, history, filenames, zoom math,
 * mockup eligibility) are unit-tested; only the draw/render functions at
 * the bottom touch canvas, and they are browser-only.
 */

import { filenameForFormat, type CaptureFormat } from "./capture";
import {
  isMockupEligible,
  type MockupBackground,
  type MockupTemplate,
} from "./mockup";

export interface EditorPoint {
  x: number;
  y: number;
}

export interface EditorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type EditorTool =
  | "select"
  | "pan"
  | "text"
  | "crop"
  | "rect"
  | "circle"
  | "line"
  | "arrow"
  | "highlight"
  | "blur"
  | "redact"
  | "pin"
  | "freehand";

interface AnnotationBase {
  id: string;
  color: string;
  strokeWidth: number;
}

export interface BoxAnnotation extends AnnotationBase {
  kind: "rect" | "circle" | "highlight" | "blur" | "redact";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LineAnnotation extends AnnotationBase {
  kind: "line" | "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TextAnnotation extends AnnotationBase {
  kind: "text";
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

export interface PinAnnotation extends AnnotationBase {
  kind: "pin";
  x: number;
  y: number;
  n: number;
  radius: number;
}

export interface FreehandAnnotation extends AnnotationBase {
  kind: "freehand";
  points: EditorPoint[];
}

export type Annotation =
  | BoxAnnotation
  | LineAnnotation
  | TextAnnotation
  | PinAnnotation
  | FreehandAnnotation;

export interface EditorState {
  /** Export window in source px, or null for the whole capture. */
  crop: EditorRect | null;
  annotations: Annotation[];
}

export const EMPTY_EDITOR_STATE: EditorState = { crop: null, annotations: [] };

export const EDITOR_COLORS: { value: string; label: string }[] = [
  { value: "#e03131", label: "Red" },
  { value: "#6d28d9", label: "Violet" },
  { value: "#1d4ed8", label: "Blue" },
  { value: "#067647", label: "Green" },
  { value: "#f59e0b", label: "Amber" },
  { value: "#facc15", label: "Yellow" },
  { value: "#111827", label: "Black" },
  { value: "#ffffff", label: "White" },
];

/** Sensible starting colour when a tool is picked. */
export function defaultColorForTool(tool: EditorTool, current: string): string {
  if (tool === "highlight") return "#facc15";
  if (tool === "redact") return "#111827";
  return current;
}

/** Stroke widths scale with the capture so marks stay visible at 2x. */
export function defaultStrokeWidth(imageW: number): number {
  return Math.max(3, Math.round(imageW / 220));
}

export function defaultFontSize(imageW: number): number {
  return Math.max(18, Math.round(imageW * 0.038));
}

export function defaultPinRadius(imageW: number): number {
  return Math.max(18, Math.round(imageW * 0.032));
}

let annotationSeq = 0;
export function nextAnnotationId(): string {
  annotationSeq += 1;
  return `ann-${Date.now().toString(36)}-${annotationSeq}`;
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

export function normalizeRect(a: EditorPoint, b: EditorPoint): EditorRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/** Clamp a rect inside the image; null when nothing usable remains. */
export function clampRectToImage(
  rect: EditorRect,
  imageW: number,
  imageH: number,
  minSize = 8,
): EditorRect | null {
  const x = Math.max(0, Math.min(rect.x, imageW));
  const y = Math.max(0, Math.min(rect.y, imageH));
  const right = Math.max(0, Math.min(rect.x + rect.w, imageW));
  const bottom = Math.max(0, Math.min(rect.y + rect.h, imageH));
  const w = right - x;
  const h = bottom - y;
  if (w < minSize || h < minSize) return null;
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

export function isFullImageCrop(
  crop: EditorRect | null,
  imageW: number,
  imageH: number,
): boolean {
  if (!crop) return true;
  return crop.x <= 0 && crop.y <= 0 && crop.w >= imageW && crop.h >= imageH;
}

/** The exported window: the crop, or the whole source. */
export function effectiveRect(
  state: EditorState,
  imageW: number,
  imageH: number,
): EditorRect {
  return state.crop ?? { x: 0, y: 0, w: imageW, h: imageH };
}

export function textBounds(ann: TextAnnotation): EditorRect {
  const lines = ann.text.split("\n");
  const longest = Math.max(1, ...lines.map((line) => line.length));
  const padX = ann.fontSize * 0.45;
  const padY = ann.fontSize * 0.32;
  return {
    x: ann.x,
    y: ann.y,
    w: longest * ann.fontSize * 0.58 + padX * 2,
    h: lines.length * ann.fontSize * 1.25 + padY * 2,
  };
}

export function annotationBounds(ann: Annotation): EditorRect {
  switch (ann.kind) {
    case "rect":
    case "circle":
    case "highlight":
    case "blur":
    case "redact":
      return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
    case "line":
    case "arrow":
      return normalizeRect({ x: ann.x1, y: ann.y1 }, { x: ann.x2, y: ann.y2 });
    case "text":
      return textBounds(ann);
    case "pin":
      return {
        x: ann.x - ann.radius,
        y: ann.y - ann.radius,
        w: ann.radius * 2,
        h: ann.radius * 2,
      };
    case "freehand": {
      if (!ann.points.length) return { x: 0, y: 0, w: 0, h: 0 };
      const xs = ann.points.map((p) => p.x);
      const ys = ann.points.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
  }
}

function distanceToSegment(
  p: EditorPoint,
  a: EditorPoint,
  b: EditorPoint,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  const t =
    lenSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return Math.hypot(p.x - cx, p.y - cy);
}

function pointInRect(p: EditorPoint, rect: EditorRect, pad = 0): boolean {
  return (
    p.x >= rect.x - pad &&
    p.x <= rect.x + rect.w + pad &&
    p.y >= rect.y - pad &&
    p.y <= rect.y + rect.h + pad
  );
}

/**
 * Does a tap at `point` (source px) land on this annotation?
 * `tolerance` is in source px — callers pass ~10 display px / zoom so
 * thin lines stay tappable on touch screens at any zoom.
 */
export function hitTestAnnotation(
  ann: Annotation,
  point: EditorPoint,
  tolerance: number,
): boolean {
  const tol = Math.max(tolerance, ann.strokeWidth / 2);
  switch (ann.kind) {
    case "rect":
    case "highlight":
    case "blur":
    case "redact":
      return pointInRect(point, annotationBounds(ann), tol);
    case "circle": {
      const cx = ann.x + ann.w / 2;
      const cy = ann.y + ann.h / 2;
      const rx = Math.max(1, ann.w / 2);
      const ry = Math.max(1, ann.h / 2);
      const norm = ((point.x - cx) / (rx + tol)) ** 2 + ((point.y - cy) / (ry + tol)) ** 2;
      return norm <= 1;
    }
    case "line":
    case "arrow":
      return (
        distanceToSegment(point, { x: ann.x1, y: ann.y1 }, { x: ann.x2, y: ann.y2 }) <=
        tol
      );
    case "text":
      return pointInRect(point, textBounds(ann), tol);
    case "pin":
      return Math.hypot(point.x - ann.x, point.y - ann.y) <= ann.radius + tol;
    case "freehand": {
      if (ann.points.length === 1) {
        return Math.hypot(point.x - ann.points[0].x, point.y - ann.points[0].y) <= tol;
      }
      for (let i = 1; i < ann.points.length; i += 1) {
        if (distanceToSegment(point, ann.points[i - 1], ann.points[i]) <= tol) {
          return true;
        }
      }
      return false;
    }
  }
}

/** Topmost annotation under the point, or null. */
export function pickAnnotation(
  annotations: Annotation[],
  point: EditorPoint,
  tolerance: number,
): Annotation | null {
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    if (hitTestAnnotation(annotations[i], point, tolerance)) return annotations[i];
  }
  return null;
}

export function moveAnnotation(ann: Annotation, dx: number, dy: number): Annotation {
  switch (ann.kind) {
    case "rect":
    case "circle":
    case "highlight":
    case "blur":
    case "redact":
    case "text":
    case "pin":
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case "line":
    case "arrow":
      return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
    case "freehand":
      return { ...ann, points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  }
}

/**
 * Resize by mapping the annotation's bounds onto `next` bounds (the
 * south-east handle drag). Lines/freehand scale their points, text
 * scales its font, pins scale their radius — so one handle works for
 * every kind.
 */
export function resizeAnnotation(ann: Annotation, next: EditorRect): Annotation {
  const bounds = annotationBounds(ann);
  const minSize = 6;
  const w = Math.max(minSize, next.w);
  const h = Math.max(minSize, next.h);
  const sx = bounds.w > 0 ? w / bounds.w : 1;
  const sy = bounds.h > 0 ? h / bounds.h : 1;
  const mapX = (x: number) => next.x + (x - bounds.x) * sx;
  const mapY = (y: number) => next.y + (y - bounds.y) * sy;
  switch (ann.kind) {
    case "rect":
    case "circle":
    case "highlight":
    case "blur":
    case "redact":
      return { ...ann, x: next.x, y: next.y, w, h };
    case "line":
    case "arrow":
      return {
        ...ann,
        x1: mapX(ann.x1),
        y1: mapY(ann.y1),
        x2: mapX(ann.x2),
        y2: mapY(ann.y2),
      };
    case "text": {
      const scale = Math.max(0.2, Math.min(6, (sx + sy) / 2));
      return {
        ...ann,
        x: next.x,
        y: next.y,
        fontSize: Math.max(10, Math.round(ann.fontSize * scale)),
      };
    }
    case "pin": {
      const radius = Math.max(10, Math.min(w, h) / 2);
      return { ...ann, x: next.x + w / 2, y: next.y + h / 2, radius };
    }
    case "freehand":
      return {
        ...ann,
        points: ann.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y) })),
      };
  }
}

export function nextPinNumber(annotations: Annotation[]): number {
  const used = new Set(
    annotations.filter((a) => a.kind === "pin").map((a) => (a as PinAnnotation).n),
  );
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

/** Build the annotation a drag from `start` to `end` creates, if any. */
export function makeDragAnnotation(input: {
  tool: EditorTool;
  start: EditorPoint;
  end: EditorPoint;
  color: string;
  strokeWidth: number;
  minSize?: number;
}): Annotation | null {
  const { tool, start, end, color, strokeWidth } = input;
  const min = input.minSize ?? 4;
  const id = nextAnnotationId();
  if (
    tool === "rect" ||
    tool === "circle" ||
    tool === "highlight" ||
    tool === "blur" ||
    tool === "redact"
  ) {
    const rect = normalizeRect(start, end);
    if (rect.w < min || rect.h < min) return null;
    return { id, kind: tool, ...rect, color, strokeWidth };
  }
  if (tool === "line" || tool === "arrow") {
    if (Math.hypot(end.x - start.x, end.y - start.y) < min) return null;
    return {
      id,
      kind: tool,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      color,
      strokeWidth,
    };
  }
  return null;
}

export function annotationLabel(ann: Annotation): string {
  switch (ann.kind) {
    case "text":
      return `Text “${ann.text.split("\n")[0].slice(0, 40)}”`;
    case "pin":
      return `Pin ${ann.n}`;
    case "rect":
      return "Rectangle";
    case "circle":
      return "Circle";
    case "line":
      return "Line";
    case "arrow":
      return "Arrow";
    case "highlight":
      return "Highlight";
    case "blur":
      return "Blur";
    case "redact":
      return "Redaction";
    case "freehand":
      return "Freehand";
  }
}

/** Arrowhead wing points for an arrow from a to b. */
export function arrowHeadPoints(
  a: EditorPoint,
  b: EditorPoint,
  strokeWidth: number,
): [EditorPoint, EditorPoint] {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const headLen = Math.max(14, strokeWidth * 4);
  const spread = Math.PI / 7;
  return [
    {
      x: b.x - headLen * Math.cos(angle - spread),
      y: b.y - headLen * Math.sin(angle - spread),
    },
    {
      x: b.x - headLen * Math.cos(angle + spread),
      y: b.y - headLen * Math.sin(angle + spread),
    },
  ];
}

/** Pixelation block for blur: big enough that text is unreadable. */
export function blurBlockSize(w: number, h: number): number {
  return Math.max(8, Math.round(Math.min(w, h) / 6));
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

export interface EditorHistory {
  past: EditorState[];
  present: EditorState;
  future: EditorState[];
}

const HISTORY_LIMIT = 80;

export function createHistory(initial: EditorState = EMPTY_EDITOR_STATE): EditorHistory {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(history: EditorHistory, next: EditorState): EditorHistory {
  if (next === history.present) return history;
  return {
    past: [...history.past.slice(-(HISTORY_LIMIT - 1)), history.present],
    present: next,
    future: [],
  };
}

export function undoHistory(history: EditorHistory): EditorHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history: EditorHistory): EditorHistory {
  const [next, ...rest] = history.future;
  if (!next) return history;
  return { past: [...history.past, history.present], present: next, future: rest };
}

/* ------------------------------------------------------------------ */
/* View (zoom / pan)                                                   */
/* ------------------------------------------------------------------ */

export interface EditorView {
  /** Display px per effective-image px. */
  scale: number;
  /** Display offset of the effective image's top-left corner. */
  panX: number;
  panY: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 8;

/** Scale that fits the whole image in the container (tall = tiny). */
export function fitScale(
  containerW: number,
  containerH: number,
  imageW: number,
  imageH: number,
): number {
  if (containerW <= 0 || containerH <= 0 || imageW <= 0 || imageH <= 0) return 1;
  return Math.min(containerW / imageW, containerH / imageH);
}

/** Scale that fills the container width — the tall-capture default. */
export function fitWidthScale(containerW: number, imageW: number): number {
  if (containerW <= 0 || imageW <= 0) return 1;
  return containerW / imageW;
}

export function clampView(
  view: EditorView,
  containerW: number,
  containerH: number,
  imageW: number,
  imageH: number,
): EditorView {
  const scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.scale));
  const shownW = imageW * scale;
  const shownH = imageH * scale;
  // Centre when smaller than the container; otherwise keep an edge
  // reachable so the image can never be panned fully out of sight.
  const panX =
    shownW <= containerW
      ? (containerW - shownW) / 2
      : Math.max(containerW - shownW, Math.min(0, view.panX));
  const panY =
    shownH <= containerH
      ? (containerH - shownH) / 2
      : Math.max(containerH - shownH, Math.min(0, view.panY));
  return { scale, panX, panY };
}

/** Zoom keeping the image point under `anchor` (display px) stationary. */
export function zoomAtPoint(
  view: EditorView,
  factor: number,
  anchor: EditorPoint,
  containerW: number,
  containerH: number,
  imageW: number,
  imageH: number,
): EditorView {
  const scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.scale * factor));
  const ratio = scale / view.scale;
  return clampView(
    {
      scale,
      panX: anchor.x - (anchor.x - view.panX) * ratio,
      panY: anchor.y - (anchor.y - view.panY) * ratio,
    },
    containerW,
    containerH,
    imageW,
    imageH,
  );
}

/* ------------------------------------------------------------------ */
/* Filenames + mockup eligibility                                      */
/* ------------------------------------------------------------------ */

/**
 * Edited exports carry `-edited` before the timestamp (or extension),
 * so they never overwrite/confuse the original capture's name:
 * everywidth-…-402x874-20261216-065855.png
 *   -> everywidth-…-402x874-edited-20261216-065855.png
 */
export function editedFilename(filename: string, format?: CaptureFormat): string {
  let name = filename;
  if (!/-edited(-\d{8}-\d{6})?\.[a-z]+$/i.test(name)) {
    name = /-\d{8}-\d{6}\.[a-z]+$/i.test(name)
      ? name.replace(/(-\d{8}-\d{6})(\.[a-z]+)$/i, "-edited$1$2")
      : name.replace(/(\.[a-z]+)$/i, "-edited$1");
    if (!/\.[a-z]+$/i.test(name)) name = `${name}-edited.png`;
  }
  return format ? filenameForFormat(name, format) : name;
}

/**
 * Device mockup in the editor is explicit-only and off by default.
 * Visible captures may opt in (as in the result preview); full-page
 * captures stay plain — no mockup control at all — until the user
 * applies an explicit crop, after which the cropped image may opt in.
 * Resetting the crop on a full-page capture withdraws the option.
 */
export function editorMockupAllowed(input: {
  kind: string;
  viewport: { w: number; h: number } | null;
  crop: EditorRect | null;
  imageW: number;
  imageH: number;
}): boolean {
  if (isMockupEligible({ kind: input.kind, viewport: input.viewport })) return true;
  return !isFullImageCrop(input.crop, input.imageW, input.imageH);
}


/* ------------------------------------------------------------------ */
/* Editor-doc persistence (v0.3.10)                                    */
/*                                                                     */
/* Closing the editor SAVES. The persisted unit is the vector doc     */
/* (annotations + crop + mockup choice + undo history), never a       */
/* rendered image: a 2606x16384 full-page capture's doc is a few KB   */
/* of JSON, while a flattened data URL would blow sessionStorage /    */
/* chrome.storage.session quotas. The composite is rendered on        */
/* demand from the doc. Docs are bound to one capture identity — a    */
/* new/replaced capture has a different identity and inherits         */
/* nothing. Explicit Discard edits is the only way to remove a doc.   */
/* ------------------------------------------------------------------ */

export interface EditorMockupChoice {
  on: boolean;
  template: MockupTemplate | null;
  background: MockupBackground;
}

export interface EditorDocBundle {
  v: 1;
  captureId: string;
  state: EditorState;
  past: EditorState[];
  future: EditorState[];
  mockup: EditorMockupChoice;
  updatedAt: number;
}

/** True when the doc changes the exported image at all. */
export function hasEditorEdits(
  state: EditorState | null | undefined,
  mockupOn = false,
): boolean {
  return Boolean(
    state && (state.crop || state.annotations.length > 0 || mockupOn),
  );
}

export function bundleHasEdits(bundle: EditorDocBundle | null | undefined): boolean {
  return Boolean(bundle && hasEditorEdits(bundle.state, bundle.mockup.on));
}

/**
 * Stable identity for one capture result item. The timestamp makes a
 * retake/replacement a different capture even for the same site,
 * device and size; the hash keeps the URL out of storage keys.
 */
export function captureIdentityFor(parts: {
  url: string;
  device: string;
  kind: string;
  timestamp: number;
  imageW: number;
  imageH: number;
  filename: string;
}): string {
  const raw = [
    parts.url, parts.device, parts.kind, parts.filename,
    parts.imageW, parts.imageH,
  ].join("|");
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `cap-${Math.round(parts.timestamp)}-${parts.imageW}x${parts.imageH}-${hash.toString(36)}`;
}

export function editorDocStorageKey(captureId: string): string {
  return `ew-editor-doc:${captureId}`;
}

const MAX_ANNOTATIONS = 500;
const MAX_POINTS = 5000;
const MAX_TEXT = 2000;
const MAX_COORD = 200000;
/** Session-storage budget for one doc; history is trimmed to fit. */
export const EDITOR_DOC_MAX_BYTES = 450_000;

function finiteIn(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-MAX_COORD, Math.min(MAX_COORD, n));
}

function sanitizeAnnotation(raw: unknown): Annotation | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const id = typeof a.id === "string" && a.id ? a.id.slice(0, 64) : null;
  if (!id) return null;
  const color =
    typeof a.color === "string" && a.color.length <= 32 ? a.color : "#e03131";
  const strokeWidth = Math.max(1, Math.min(200, finiteIn(a.strokeWidth, 4)));
  const base = { id, color, strokeWidth };
  switch (a.kind) {
    case "rect": case "circle": case "highlight": case "blur": case "redact":
      return {
        ...base, kind: a.kind,
        x: finiteIn(a.x), y: finiteIn(a.y),
        w: finiteIn(a.w), h: finiteIn(a.h),
      };
    case "line": case "arrow":
      return {
        ...base, kind: a.kind,
        x1: finiteIn(a.x1), y1: finiteIn(a.y1),
        x2: finiteIn(a.x2), y2: finiteIn(a.y2),
      };
    case "text":
      return {
        ...base, kind: "text",
        x: finiteIn(a.x), y: finiteIn(a.y),
        text: String(a.text ?? "").slice(0, MAX_TEXT),
        fontSize: Math.max(8, Math.min(400, finiteIn(a.fontSize, 32))),
      };
    case "pin":
      return {
        ...base, kind: "pin",
        x: finiteIn(a.x), y: finiteIn(a.y),
        n: Math.max(1, Math.min(999, Math.round(finiteIn(a.n, 1)))),
        radius: Math.max(6, Math.min(200, finiteIn(a.radius, 24))),
      };
    case "freehand": {
      if (!Array.isArray(a.points)) return null;
      const points = a.points.slice(0, MAX_POINTS).flatMap((pt) => {
        if (!pt || typeof pt !== "object") return [];
        const q = pt as Record<string, unknown>;
        return [{ x: finiteIn(q.x), y: finiteIn(q.y) }];
      });
      return points.length ? { ...base, kind: "freehand", points } : null;
    }
    default:
      return null;
  }
}

function sanitizeState(raw: unknown): EditorState | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  if (!Array.isArray(s.annotations)) return null;
  const annotations = s.annotations
    .slice(0, MAX_ANNOTATIONS)
    .flatMap((ann) => {
      const clean = sanitizeAnnotation(ann);
      return clean ? [clean] : [];
    });
  let crop: EditorRect | null = null;
  if (s.crop && typeof s.crop === "object") {
    const c = s.crop as Record<string, unknown>;
    const rect = {
      x: finiteIn(c.x), y: finiteIn(c.y),
      w: finiteIn(c.w), h: finiteIn(c.h),
    };
    if (rect.w >= 8 && rect.h >= 8) crop = rect;
  }
  return { crop, annotations };
}

const MOCKUP_TEMPLATES_OK: MockupTemplate[] = ["phone", "laptop", "tablet-desktop"];
const MOCKUP_BGS_OK: MockupBackground[] = ["transparent", "plum", "light"];

/**
 * Validate a stored doc against the capture it claims to belong to.
 * Anything malformed, or bound to a different capture, is refused —
 * edits must never ride onto a replaced capture.
 */
export function parseEditorDocBundle(
  raw: unknown,
  expectedCaptureId: string,
): EditorDocBundle | null {
  let value = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (!value || typeof value !== "object") return null;
  const b = value as Record<string, unknown>;
  if (b.v !== 1 || b.captureId !== expectedCaptureId) return null;
  const state = sanitizeState(b.state);
  if (!state) return null;
  const past = Array.isArray(b.past)
    ? b.past.slice(-20).flatMap((s) => {
        const clean = sanitizeState(s);
        return clean ? [clean] : [];
      })
    : [];
  const future = Array.isArray(b.future)
    ? b.future.slice(0, 20).flatMap((s) => {
        const clean = sanitizeState(s);
        return clean ? [clean] : [];
      })
    : [];
  const m = (b.mockup && typeof b.mockup === "object"
    ? b.mockup
    : {}) as Record<string, unknown>;
  return {
    v: 1,
    captureId: expectedCaptureId,
    state,
    past,
    future,
    mockup: {
      on: m.on === true,
      template: MOCKUP_TEMPLATES_OK.includes(m.template as MockupTemplate)
        ? (m.template as MockupTemplate)
        : null,
      background: MOCKUP_BGS_OK.includes(m.background as MockupBackground)
        ? (m.background as MockupBackground)
        : "transparent",
    },
    updatedAt: finiteIn(b.updatedAt, 0),
  };
}

/**
 * Trim undo history (oldest first) until the doc fits the storage
 * budget. The present doc is never trimmed — a tall capture's marks
 * survive even when its history cannot.
 */
export function fitEditorDocBundle(
  bundle: EditorDocBundle,
  maxBytes = EDITOR_DOC_MAX_BYTES,
): EditorDocBundle {
  let fitted: EditorDocBundle = {
    ...bundle,
    past: bundle.past.slice(-20),
    future: bundle.future.slice(0, 20),
  };
  while (
    JSON.stringify(fitted).length > maxBytes &&
    (fitted.past.length > 0 || fitted.future.length > 0)
  ) {
    fitted = fitted.past.length
      ? { ...fitted, past: fitted.past.slice(1) }
      : { ...fitted, future: fitted.future.slice(0, -1) };
  }
  return fitted;
}

export interface EditorDocStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function sessionStorageOrNull(): EditorDocStorage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

export function loadEditorDoc(
  captureId: string,
  storage: EditorDocStorage | null = sessionStorageOrNull(),
): EditorDocBundle | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(editorDocStorageKey(captureId));
    return raw ? parseEditorDocBundle(raw, captureId) : null;
  } catch {
    return null;
  }
}

/**
 * Autosave one doc. Quota-safe: on a quota error the history is
 * dropped and the save retried once, so the marks themselves are
 * the last thing ever lost. Returns false only if even the bare
 * doc could not be stored (the in-memory doc still lives).
 */
export function saveEditorDoc(
  bundle: EditorDocBundle,
  storage: EditorDocStorage | null = sessionStorageOrNull(),
): boolean {
  if (!storage) return false;
  const key = editorDocStorageKey(bundle.captureId);
  try {
    storage.setItem(key, JSON.stringify(fitEditorDocBundle(bundle)));
    return true;
  } catch {
    try {
      storage.setItem(
        key,
        JSON.stringify({ ...bundle, past: [], future: [] }),
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function clearEditorDoc(
  captureId: string,
  storage: EditorDocStorage | null = sessionStorageOrNull(),
): void {
  try {
    storage?.removeItem(editorDocStorageKey(captureId));
  } catch {
    /* in-memory state is cleared by the caller regardless */
  }
}

/* ------------------------------------------------------------------ */
/* Rendering (browser canvas)                                          */
/* ------------------------------------------------------------------ */

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function isLightColor(color: string): boolean {
  const hex = color.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

/**
 * Draw one annotation. Coordinates are source px; the caller sets the
 * transform (export: translate by -crop; preview: zoom/pan). `source`
 * is needed only for blur pixelation.
 */
export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  source?: HTMLCanvasElement | null,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (ann.kind) {
    case "rect": {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.strokeWidth;
      roundRectPath(ctx, ann.x, ann.y, ann.w, ann.h, Math.min(10, ann.strokeWidth * 2));
      ctx.stroke();
      break;
    }
    case "circle": {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.strokeWidth;
      ctx.beginPath();
      ctx.ellipse(
        ann.x + ann.w / 2,
        ann.y + ann.h / 2,
        Math.max(1, ann.w / 2),
        Math.max(1, ann.h / 2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      break;
    }
    case "highlight": {
      ctx.globalAlpha = 0.42;
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = ann.color;
      roundRectPath(ctx, ann.x, ann.y, ann.w, ann.h, 6);
      ctx.fill();
      break;
    }
    case "redact": {
      ctx.fillStyle = ann.color;
      ctx.fillRect(ann.x, ann.y, ann.w, ann.h);
      break;
    }
    case "blur": {
      // Pixelate from the source: shrink the region, blow it back up
      // with smoothing off. Deterministic across browsers (ctx.filter
      // is not) and text underneath is genuinely unreadable.
      const block = blurBlockSize(ann.w, ann.h);
      const smallW = Math.max(1, Math.round(ann.w / block));
      const smallH = Math.max(1, Math.round(ann.h / block));
      if (source) {
        const small = document.createElement("canvas");
        small.width = smallW;
        small.height = smallH;
        const sctx = small.getContext("2d");
        if (sctx) {
          sctx.drawImage(source, ann.x, ann.y, ann.w, ann.h, 0, 0, smallW, smallH);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(small, 0, 0, smallW, smallH, ann.x, ann.y, ann.w, ann.h);
          break;
        }
      }
      ctx.fillStyle = "rgba(90, 90, 110, 0.85)";
      ctx.fillRect(ann.x, ann.y, ann.w, ann.h);
      break;
    }
    case "line":
    case "arrow": {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.strokeWidth;
      ctx.beginPath();
      ctx.moveTo(ann.x1, ann.y1);
      ctx.lineTo(ann.x2, ann.y2);
      ctx.stroke();
      if (ann.kind === "arrow") {
        const [w1, w2] = arrowHeadPoints(
          { x: ann.x1, y: ann.y1 },
          { x: ann.x2, y: ann.y2 },
          ann.strokeWidth,
        );
        ctx.beginPath();
        ctx.moveTo(w1.x, w1.y);
        ctx.lineTo(ann.x2, ann.y2);
        ctx.lineTo(w2.x, w2.y);
        ctx.stroke();
      }
      break;
    }
    case "text": {
      const bounds = textBounds(ann);
      ctx.fillStyle = ann.color;
      roundRectPath(ctx, bounds.x, bounds.y, bounds.w, bounds.h, ann.fontSize * 0.28);
      ctx.fill();
      ctx.fillStyle = isLightColor(ann.color) ? "#111827" : "#ffffff";
      ctx.font = `700 ${ann.fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textBaseline = "top";
      const padX = ann.fontSize * 0.45;
      const padY = ann.fontSize * 0.32;
      ann.text.split("\n").forEach((line, i) => {
        ctx.fillText(line, ann.x + padX, ann.y + padY + i * ann.fontSize * 1.25);
      });
      break;
    }
    case "pin": {
      ctx.fillStyle = ann.color;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, ann.radius * 0.12);
      ctx.beginPath();
      ctx.arc(ann.x, ann.y, ann.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isLightColor(ann.color) ? "#111827" : "#ffffff";
      ctx.font = `800 ${Math.round(ann.radius * 1.05)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(ann.n), ann.x, ann.y + 1);
      break;
    }
    case "freehand": {
      if (!ann.points.length) break;
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.strokeWidth;
      ctx.beginPath();
      ctx.moveTo(ann.points[0].x, ann.points[0].y);
      for (const point of ann.points.slice(1)) ctx.lineTo(point.x, point.y);
      if (ann.points.length === 1) ctx.lineTo(ann.points[0].x + 0.01, ann.points[0].y);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/**
 * Flatten the edited capture at full source resolution: crop window
 * first, then every annotation in order, clipped to the crop.
 */
export function renderEditedCanvas(
  source: HTMLCanvasElement,
  state: EditorState,
): HTMLCanvasElement {
  const rect = effectiveRect(state, source.width, source.height);
  const out = document.createElement("canvas");
  out.width = Math.max(2, Math.round(rect.w));
  out.height = Math.max(2, Math.round(rect.h));
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, out.width, out.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, out.width, out.height);
  ctx.clip();
  ctx.translate(-rect.x, -rect.y);
  for (const ann of state.annotations) drawAnnotation(ctx, ann, source);
  ctx.restore();
  return out;
}
