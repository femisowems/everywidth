/**
 * Screencapture for the Everywidth workspace.
 *
 * Two honest methods, chosen by browser security rules — never faked:
 *
 * - "render": the built-in demo and same-origin pages can be read by
 *   script, so the frame's DOM is serialized (computed styles inlined,
 *   same-origin images embedded) and rasterized to PNG at the frame's
 *   exact CSS viewport size. Fonts and cross-origin images inside the
 *   page may fall back, because an SVG image cannot load external
 *   resources; the preview modal labels this.
 * - "tab": cross-origin sites cannot be read or silently screenshotted
 *   by any web page. The only browser-sanctioned route is the screen
 *   capture permission flow (`getDisplayMedia`): the user picks this
 *   tab, Everywidth grabs one frame and crops it to the workspace or
 *   device frame. Cancelling the picker cancels the capture.
 *
 * Pure helpers (filenames, method choice, contact-sheet layout, crop
 * math, metadata) are unit-tested; the DOM/canvas work below them is
 * browser-only and guarded so importing this module is always safe.
 */

export type CaptureMethod = "render" | "tab";

export type CaptureKind = "frame" | "canvas" | "contact-sheet" | "individual";

export interface CaptureMetadata {
  kind: CaptureKind;
  /** Device name, or "Canvas" / "All frames". */
  device: string;
  /** CSS viewport the capture represents, when it is a single frame. */
  viewport: { w: number; h: number } | null;
  /** Previewed URL, or the demo label. */
  url: string;
  /** ISO timestamp of the capture. */
  timestamp: string;
  method: CaptureMethod;
  labelled: boolean;
  /** Pixel size of the produced PNG. */
  image: { w: number; h: number };
  /** Honest caveats (truncation, full-surface, font fallback…). */
  notes: string[];
}

export class CaptureCancelledError extends Error {
  constructor() {
    super("Capture cancelled — no image was taken.");
    this.name = "CaptureCancelledError";
  }
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** "iPhone 16 Pro" -> "iphone-16-pro"; 'iPad Pro 11″' -> "ipad-pro-11". */
export function slugifyDevice(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "frame";
}

/** Local-time stamp for filenames: 20261216-065855. */
export function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

/** everywidth-iphone-16-pro-402x874-20261216-065855.png */
export function frameFilename(deviceName: string, w: number, h: number, date: Date): string {
  return `everywidth-${slugifyDevice(deviceName)}-${Math.round(w)}x${Math.round(h)}-${formatTimestamp(date)}.png`;
}

/** Canvas and contact-sheet captures share the canvas filename shape. */
export function canvasFilename(date: Date): string {
  return `everywidth-canvas-${formatTimestamp(date)}.png`;
}

export function isSameOrigin(url: string, origin: string): boolean {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

/**
 * Which capture method browser security allows for the current preview.
 * Demo (srcdoc) and same-origin pages are scriptable -> render.
 * Everything else (including localhost on another port) -> tab capture.
 */
export function decideCaptureMethod(input: {
  mode: "demo" | "url";
  url: string;
  pageOrigin: string;
}): CaptureMethod {
  if (input.mode === "demo") return "render";
  return isSameOrigin(input.url, input.pageOrigin) ? "render" : "tab";
}

export function methodLabel(method: CaptureMethod): string {
  return method === "render"
    ? "Rendered from frame DOM (demo / same-origin)"
    : "Browser tab capture (your permission, cropped)";
}

export interface SheetCell {
  x: number;
  y: number;
  w: number;
  h: number;
  labelH: number;
}

export interface SheetLayout {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cells: SheetCell[];
}

/**
 * Contact-sheet geometry: cells in reading order, each image scaled to
 * at most `maxCellW` wide (never upscaled), row height = tallest cell
 * in the row, optional label band under each image.
 */
export function contactSheetLayout(
  sizes: { w: number; h: number }[],
  options: { maxCellW?: number; gap?: number; padding?: number; labelH?: number } = {},
): SheetLayout {
  const maxCellW = options.maxCellW ?? 520;
  const gap = options.gap ?? 24;
  const padding = options.padding ?? 28;
  const labelH = options.labelH ?? 0;
  const count = sizes.length;
  if (count === 0) return { width: padding * 2, height: padding * 2, cols: 0, rows: 0, cells: [] };
  const cols = Math.min(count, Math.max(1, Math.ceil(Math.sqrt(count))));
  const rows = Math.ceil(count / cols);
  const scaled = sizes.map((s) => {
    const scale = Math.min(1, maxCellW / Math.max(1, s.w));
    return { w: Math.max(1, Math.round(s.w * scale)), h: Math.max(1, Math.round(s.h * scale)) };
  });
  const colW: number[] = Array.from({ length: cols }, () => 0);
  const rowH: number[] = Array.from({ length: rows }, () => 0);
  scaled.forEach((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    colW[col] = Math.max(colW[col], s.w);
    rowH[row] = Math.max(rowH[row], s.h + labelH);
  });
  const colX: number[] = [];
  let x = padding;
  for (let c = 0; c < cols; c++) {
    colX.push(x);
    x += colW[c] + gap;
  }
  const rowY: number[] = [];
  let y = padding;
  for (let r = 0; r < rows; r++) {
    rowY.push(y);
    y += rowH[r] + gap;
  }
  const cells = scaled.map((s, i) => ({
    x: colX[i % cols] + Math.round((colW[i % cols] - s.w) / 2),
    y: rowY[Math.floor(i / cols)],
    w: s.w,
    h: s.h,
    labelH,
  }));
  return {
    width: x - gap + padding,
    height: y - gap + padding,
    cols,
    rows,
    cells,
  };
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** True when part of the element was outside the visible viewport. */
  truncated: boolean;
}

/**
 * Map an element's viewport rect onto captured-tab pixels. Returns null
 * when the captured surface is not this browser tab (window/screen), in
 * which case cropping coordinates would be guesswork and the full
 * surface is used instead — labelled as such in the metadata.
 */
export function cropRectForElement(
  rect: { left: number; top: number; width: number; height: number },
  viewport: { innerWidth: number; innerHeight: number },
  video: { w: number; h: number },
  surface: string | undefined,
): CropRect | null {
  if (surface && surface !== "browser") return null;
  if (video.w <= 0 || video.h <= 0 || viewport.innerWidth <= 0) return null;
  const scaleX = video.w / viewport.innerWidth;
  const scaleY = video.h / viewport.innerHeight;
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(viewport.innerWidth, rect.left + rect.width);
  const bottom = Math.min(viewport.innerHeight, rect.top + rect.height);
  if (right - left < 8 || bottom - top < 8) return null;
  return {
    sx: Math.round(left * scaleX),
    sy: Math.round(top * scaleY),
    sw: Math.round((right - left) * scaleX),
    sh: Math.round((bottom - top) * scaleY),
    truncated:
      rect.left < 0 ||
      rect.top < 0 ||
      rect.left + rect.width > viewport.innerWidth ||
      rect.top + rect.height > viewport.innerHeight,
  };
}

export function buildMetadata(input: {
  kind: CaptureKind;
  device: string;
  viewport: { w: number; h: number } | null;
  url: string;
  date: Date;
  method: CaptureMethod;
  labelled: boolean;
  image: { w: number; h: number };
  notes?: string[];
}): CaptureMetadata {
  return {
    kind: input.kind,
    device: input.device,
    viewport: input.viewport,
    url: input.url,
    timestamp: input.date.toISOString(),
    method: input.method,
    labelled: input.labelled,
    image: input.image,
    notes: input.notes ?? [],
  };
}

/* ------------------------------------------------------------------ */
/* Browser rendering (demo / same-origin)                              */
/* ------------------------------------------------------------------ */

const STYLE_PROPS = [
  "display", "position", "top", "right", "bottom", "left", "z-index",
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "box-sizing", "overflow", "overflow-x", "overflow-y", "visibility",
  "opacity", "transform", "transform-origin", "float", "clear",
  "color", "background-color", "background-image", "background-size",
  "background-position", "background-repeat",
  "font-family", "font-size", "font-weight", "font-style", "line-height",
  "letter-spacing", "text-align", "text-decoration-line", "text-transform",
  "white-space", "word-break", "overflow-wrap", "vertical-align",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-top-left-radius", "border-top-right-radius",
  "border-bottom-left-radius", "border-bottom-right-radius",
  "box-shadow", "outline", "object-fit", "object-position",
  "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis",
  "justify-content", "align-items", "align-content", "align-self", "order",
  "gap", "row-gap", "column-gap",
  "grid-template-columns", "grid-template-rows", "grid-column", "grid-row",
  "grid-auto-flow", "justify-items",
  "list-style-type", "border-collapse", "border-spacing", "table-layout",
  "cursor", "pointer-events", "user-select", "-webkit-line-clamp",
];

function stripExternalUrls(value: string): string {
  // An SVG used as an image cannot load external resources; keep data:
  // URIs (embedded images) and drop the rest so nothing silently 404s.
  return value.replace(/url\((?!["']?data:)[^)]*\)/gi, "none");
}

async function inlineImages(cloneRoot: HTMLElement, doc: Document): Promise<number> {
  const images = Array.from(cloneRoot.querySelectorAll("img")).slice(0, 24);
  let skipped = 0;
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute("src") || "";
      if (!src || src.startsWith("data:")) return;
      try {
        const absolute = new URL(src, doc.baseURI).href;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2500);
        const response = await fetch(absolute, { signal: controller.signal });
        window.clearTimeout(timer);
        if (!response.ok) throw new Error(String(response.status));
        const blob = await response.blob();
        if (blob.size > 1_500_000) throw new Error("too large");
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("read failed"));
          reader.readAsDataURL(blob);
        });
        img.setAttribute("src", dataUrl);
        img.removeAttribute("srcset");
      } catch {
        skipped += 1;
        img.removeAttribute("src");
        img.removeAttribute("srcset");
      }
    }),
  );
  return skipped;
}

/**
 * Rasterize a scriptable iframe's current viewport to a canvas at (up
 * to) 2x the CSS size. Throws for cross-origin frames — callers must
 * route those through tab capture instead.
 */
export async function renderIframeToCanvas(
  iframe: HTMLIFrameElement,
  w: number,
  h: number,
): Promise<{ canvas: HTMLCanvasElement; notes: string[] }> {
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win || !doc.body) {
    throw new Error(
      "This frame cannot be read by script (cross-origin). Use tab capture instead.",
    );
  }
  const notes: string[] = [];
  const scrollX = win.scrollX || 0;
  const scrollY = win.scrollY || 0;

  const cloneBody = doc.body.cloneNode(true) as HTMLElement;
  const originals = [doc.body, ...Array.from(doc.body.querySelectorAll("*"))];
  const clones = [cloneBody, ...Array.from(cloneBody.querySelectorAll("*"))];

  originals.forEach((original, i) => {
    const clone = clones[i] as HTMLElement | undefined;
    // Tag checks, not instanceof: iframe elements live in another realm.
    if (!clone || original.nodeType !== 1) return;
    const computed = win.getComputedStyle(original);
    let css = "";
    for (const prop of STYLE_PROPS) {
      const value = computed.getPropertyValue(prop);
      if (!value) continue;
      css += `${prop}:${prop.includes("background-image") ? stripExternalUrls(value) : value};`;
    }
    // Fixed/sticky elements are pinned to the visible viewport; place
    // them at their current visual position inside the static render.
    if (computed.position === "fixed" || computed.position === "sticky") {
      const rect = original.getBoundingClientRect();
      css += `position:absolute;top:${rect.top + scrollY}px;left:${rect.left + scrollX}px;` +
        `width:${rect.width}px;height:${rect.height}px;margin:0;`;
    }
    clone.setAttribute("style", css);
    clone.removeAttribute("class");
    clone.removeAttribute("id");
    if (original.tagName === "INPUT") {
      clone.setAttribute("value", (original as HTMLInputElement).value);
    }
    if (original.tagName === "TEXTAREA") {
      clone.textContent = (original as HTMLTextAreaElement).value;
    }
    if (original.tagName === "CANVAS") {
      try {
        const img = doc.createElement("img");
        img.src = (original as HTMLCanvasElement).toDataURL("image/png");
        img.setAttribute("style", css);
        clone.replaceWith(img);
      } catch {
        notes.push("A canvas element in the page could not be embedded.");
      }
    }
  });

  cloneBody.querySelectorAll("script, iframe, link, noscript").forEach((el) => el.remove());
  const skippedImages = await inlineImages(cloneBody, doc);
  if (skippedImages > 0) {
    notes.push(
      `${skippedImages} image${skippedImages === 1 ? "" : "s"} could not be embedded ` +
        "(cross-origin or too large) and may be blank in a rendered capture.",
    );
  }
  notes.push("Rendered capture: web fonts may fall back; tab capture is pixel-exact.");

  const htmlBg = win.getComputedStyle(doc.documentElement).backgroundColor;
  const bodyBg = win.getComputedStyle(doc.body).backgroundColor;
  const background =
    bodyBg && bodyBg !== "rgba(0, 0, 0, 0)" && bodyBg !== "transparent"
      ? bodyBg
      : htmlBg && htmlBg !== "rgba(0, 0, 0, 0)" && htmlBg !== "transparent"
        ? htmlBg
        : "#ffffff";

  cloneBody.setAttribute(
    "style",
    `${cloneBody.getAttribute("style") || ""}width:${w}px;margin:0;position:relative;`,
  );

  const scale = Math.max(1, Math.min(2, 2560 / Math.max(w, h)));
  const outW = Math.round(w * scale);
  const outH = Math.round(h * scale);
  const wrapper =
    `<div xmlns="http://www.w3.org/1999/xhtml" ` +
    `style="width:${w}px;height:${h}px;overflow:hidden;background:${background};">` +
    `<div style="transform:translate(${-scrollX}px,${-scrollY}px);width:${w}px;">` +
    new XMLSerializer().serializeToString(cloneBody) +
    `</div></div>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" ` +
    `viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${wrapper}</foreignObject></svg>`;

  // Data URI, not a blob URL: Chromium taints canvases drawn from
  // blob-URL SVGs containing foreignObject, which would block PNG
  // export. The same SVG as a data URI stays origin-clean.
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error("The frame could not be rendered to an image. Try tab capture."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(image, 0, 0, outW, outH);
    return { canvas, notes };
  } catch (error) {
    if (error instanceof Error && /taint/i.test(error.message)) {
      throw new Error(
        "This browser blocked exporting the rendered frame. Use tab capture instead.",
      );
    }
    throw error;
  }
}

/** Placeholder image for a paused (unmounted) frame. */
export function placeholderCanvas(w: number, h: number, label: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(w));
  canvas.height = Math.max(2, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#262231";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#a7a3b8";
    ctx.font = `600 ${Math.max(14, Math.min(28, w / 14))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, canvas.width / 2, canvas.height / 2);
  }
  return canvas;
}

/* ------------------------------------------------------------------ */
/* Browser tab capture (cross-origin)                                  */
/* ------------------------------------------------------------------ */

export function tabCaptureSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function"
  );
}

export interface TabCaptureResult {
  canvas: HTMLCanvasElement;
  notes: string[];
  truncated: boolean;
}

/**
 * Ask the browser for screen/tab capture permission, grab one frame,
 * and crop it to `element` (or take the visible tab when null).
 * Throws CaptureCancelledError when the user dismisses the picker.
 */
export async function captureTabRegion(
  element: HTMLElement | null,
): Promise<TabCaptureResult> {
  if (!tabCaptureSupported()) {
    throw new Error(
      "This browser does not offer tab capture (getDisplayMedia). " +
        "Try Chrome or Edge on desktop, or capture the demo / a same-origin page, which renders directly.",
    );
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser" } as MediaTrackConstraints,
      audio: false,
      // Chromium hints: preselect this tab. Ignored elsewhere.
      ...({ preferCurrentTab: true, selfBrowserSurface: "include" } as object),
    } as DisplayMediaStreamOptions);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError" || name === "AbortError") {
      throw new CaptureCancelledError();
    }
    throw new Error(
      "Tab capture was blocked by the browser or by the page embedding Everywidth. " +
        "Open Everywidth in its own tab and try again.",
    );
  }

  const notes: string[] = [];
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Capture stream could not start."));
    });
    await video.play();
    // Let the compositor deliver a settled frame (picker UI gone).
    await new Promise((resolve) => window.setTimeout(resolve, 180));

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings() as MediaTrackSettings & {
      displaySurface?: string;
    };
    const surface = settings?.displaySurface;
    const videoSize = { w: video.videoWidth, h: video.videoHeight };
    if (!videoSize.w || !videoSize.h) {
      throw new Error("The capture stream produced no frame. Try again.");
    }

    let crop: CropRect | null = null;
    if (element) {
      crop = cropRectForElement(
        element.getBoundingClientRect(),
        { innerWidth: window.innerWidth, innerHeight: window.innerHeight },
        videoSize,
        surface,
      );
      if (!crop && surface && surface !== "browser") {
        notes.push(
          "You shared a window or screen rather than this tab, so the full shared surface was captured without cropping.",
        );
      } else if (!crop) {
        notes.push("The target was not visible, so the full tab was captured.");
      }
    }
    if (crop?.truncated) {
      notes.push(
        "Part of the target was outside the visible tab area; only the visible portion is in the image. Zoom out or focus the frame and retake for the whole thing.",
      );
    }

    const canvas = document.createElement("canvas");
    canvas.width = crop ? crop.sw : videoSize.w;
    canvas.height = crop ? crop.sh : videoSize.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    if (crop) {
      ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
    } else {
      ctx.drawImage(video, 0, 0);
    }
    return { canvas, notes, truncated: Boolean(crop?.truncated) };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

/* ------------------------------------------------------------------ */
/* Composition: labels, ruler, contact sheet, workspace                */
/* ------------------------------------------------------------------ */

const PLUM = "#171225";
const VIOLET = "#8b5cf6";
const LAVENDER = "#c4b5fd";
const MUTED = "#a7a3b8";

function drawRuler(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  viewportW: number | null,
): void {
  ctx.save();
  ctx.strokeStyle = VIOLET;
  ctx.fillStyle = MUTED;
  ctx.lineWidth = 1;
  const step = viewportW && viewportW > 0 ? (100 / viewportW) * width : width / 16;
  const fontSize = Math.max(9, Math.min(13, width / 90));
  ctx.font = `${fontSize}px ui-monospace, monospace`;
  ctx.textAlign = "center";
  let tick = 0;
  for (let tx = x; tx <= x + width + 1; tx += step, tick += 1) {
    const tall = tick % 2 === 0;
    ctx.beginPath();
    ctx.moveTo(tx, y);
    ctx.lineTo(tx, y - (tall ? 10 : 6));
    ctx.stroke();
    if (viewportW && tall) {
      const label = String(tick * 100);
      const labelX = Math.min(Math.max(tx, x + 14), x + width - 14);
      ctx.fillText(label, labelX, y - 13);
    }
  }
  ctx.restore();
}

/**
 * Add the labelled header band (device, viewport, URL, timestamp) and
 * a breakpoint ruler above an image. Clean captures skip this entirely.
 */
export function composeLabelled(
  source: HTMLCanvasElement,
  input: { title: string; subtitle: string; viewportW: number | null },
): HTMLCanvasElement {
  const headerH = Math.max(76, Math.min(120, Math.round(source.width / 9)));
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height + headerH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.fillStyle = PLUM;
  ctx.fillRect(0, 0, canvas.width, headerH);
  ctx.fillStyle = VIOLET;
  ctx.fillRect(0, headerH - 3, canvas.width, 3);
  const pad = Math.max(14, Math.min(28, canvas.width / 40));
  const titleSize = Math.max(16, Math.min(30, canvas.width / 34));
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${titleSize}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(input.title, pad, pad + titleSize * 0.9, canvas.width - pad * 2);
  ctx.fillStyle = LAVENDER;
  ctx.font = `${Math.max(12, titleSize * 0.55)}px ui-monospace, monospace`;
  ctx.fillText(input.subtitle, pad, pad + titleSize * 0.9 + Math.max(17, titleSize * 0.78), canvas.width - pad * 2);
  drawRuler(ctx, pad, headerH - 8, canvas.width - pad * 2, input.viewportW);
  ctx.drawImage(source, 0, headerH);
  return canvas;
}

export interface SheetItem {
  canvas: HTMLCanvasElement;
  label: string;
  sublabel: string;
}

export function composeContactSheet(
  items: SheetItem[],
  options: { labelled: boolean; background?: string },
): HTMLCanvasElement {
  const labelH = options.labelled ? 46 : 0;
  const layout = contactSheetLayout(
    items.map((item) => ({ w: item.canvas.width, h: item.canvas.height })),
    { labelH },
  );
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = options.background ?? PLUM;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  items.forEach((item, i) => {
    const cell = layout.cells[i];
    ctx.drawImage(item.canvas, cell.x, cell.y, cell.w, cell.h);
    if (options.labelled) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 17px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(item.label, cell.x, cell.y + cell.h + 22, cell.w);
      ctx.fillStyle = MUTED;
      ctx.font = "13px ui-monospace, monospace";
      ctx.fillText(item.sublabel, cell.x, cell.y + cell.h + 40, cell.w);
    }
  });
  return canvas;
}

export interface WorkspaceItem {
  canvas: HTMLCanvasElement;
  label: string;
  /** Rect relative to the canvas shell, in CSS px. */
  rect: { left: number; top: number; width: number; height: number };
}

/**
 * Composite the workspace at its on-screen layout: each rendered frame
 * placed where it sits on the canvas, device labels above frames when
 * labelled. Used for demo/same-origin canvas captures; cross-origin
 * canvas capture is a tab-capture crop instead.
 */
export function composeWorkspace(
  items: WorkspaceItem[],
  shell: { width: number; height: number },
  options: { labelled: boolean; background?: string },
): HTMLCanvasElement {
  const scale = Math.min(1, 2400 / Math.max(1, shell.width), 4200 / Math.max(1, shell.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(shell.width * scale));
  canvas.height = Math.max(2, Math.round(shell.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = options.background ?? "#17141f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const item of items) {
    const x = item.rect.left * scale;
    const y = item.rect.top * scale;
    const w = item.rect.width * scale;
    const h = item.rect.height * scale;
    if (options.labelled) {
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.max(12, 15 * scale)}px system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(item.label, x, Math.max(14, y - 8 * scale), w);
    }
    ctx.drawImage(item.canvas, x, y, w, h);
  }
  return canvas;
}

/* ------------------------------------------------------------------ */
/* Output: download / clipboard                                        */
/* ------------------------------------------------------------------ */

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed."))),
        "image/png",
      );
    } catch {
      reject(
        new Error(
          "The browser blocked exporting this capture (tainted canvas). Retake with tab capture.",
        ),
      );
    }
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    anchor.remove();
  }, 600);
}

export function imageClipboardSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.write === "function" &&
    typeof ClipboardItem !== "undefined"
  );
}

export async function copyImageBlob(blob: Blob): Promise<void> {
  if (!imageClipboardSupported()) {
    throw new Error("Copying images is not supported in this browser — download the PNG instead.");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
