/**
 * Screencapture for the Everywidth workspace.
 *
 * Three honest methods, chosen by browser security rules — never faked:
 *
 * - "extension": Everywidth — Preview & Unblock v0.3.5+ captures the
 *   visible Everywidth tab with chrome.tabs.captureVisibleTab and crops
 *   to the device in the extension, so no screen-share prompt appears.
 *   Full page scrolls the target frame inside the extension and stitches.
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

export type CaptureMethod = "render" | "extension" | "tab";

export type CaptureKind = "frame" | "canvas" | "contact-sheet" | "individual" | "full-page";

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

/** everywidth-iphone-16-pro-402x5210-fullpage-20261216-065855.png */
export function fullPageFilename(
  deviceName: string,
  w: number,
  fullHeight: number,
  date: Date,
): string {
  return (
    `everywidth-${slugifyDevice(deviceName)}-${Math.round(w)}x${Math.round(fullHeight)}` +
    `-fullpage-${formatTimestamp(date)}.png`
  );
}

/* ------------------------------------------------------------------ */
/* Full-page capture planning                                          */
/* ------------------------------------------------------------------ */

/** Safety caps so a runaway/infinite page cannot hang the tab. */
export const FULLPAGE_MAX_CSS_HEIGHT = 30000;
export const FULLPAGE_MAX_SEGMENTS = 60;
/** Browsers cap canvas height/area; stay safely under both. */
export const FULLPAGE_MAX_CANVAS_HEIGHT = 16000;
export const FULLPAGE_MAX_CANVAS_AREA = 64_000_000;

export interface FullPageSegment {
  /** Scroll position (CSS px) to render this segment at. */
  scrollY: number;
  /** Offset into the rendered viewport where this segment's new rows start. */
  cropTop: number;
  /** New CSS rows this segment contributes to the stitched image. */
  height: number;
}

export interface FullPagePlan {
  segments: FullPageSegment[];
  /** CSS height that will be captured (<= fullHeight, <= cap). */
  capturedHeight: number;
  capped: boolean;
}

/**
 * Plan scroll segments for a full-page capture. Each step advances by
 * `viewportH - overlap`, so consecutive segments overlap; the overlap
 * rows are captured twice but stitched once (dedupe), which keeps
 * seams invisible even if lazy content settles between segments. The
 * final segment is anchored to the page bottom so the footer is
 * preserved exactly, contributing only its not-yet-covered rows.
 */
export function planFullPageSegments(
  fullHeight: number,
  viewportH: number,
  options: { overlap?: number; maxHeight?: number; maxSegments?: number } = {},
): FullPagePlan {
  const overlap = Math.max(0, Math.min(options.overlap ?? 64, Math.floor(viewportH / 3)));
  const maxHeight = options.maxHeight ?? FULLPAGE_MAX_CSS_HEIGHT;
  const maxSegments = options.maxSegments ?? FULLPAGE_MAX_SEGMENTS;
  const target = Math.max(1, Math.min(Math.round(fullHeight), maxHeight));
  const step = Math.max(1, viewportH - overlap);
  const segments: FullPageSegment[] = [];
  let covered = 0;
  while (covered < target && segments.length < maxSegments) {
    const remaining = target - covered;
    if (remaining <= viewportH) {
      // Final segment: anchor to the bottom, crop the already-covered rows.
      const scrollY = Math.max(0, target - viewportH);
      segments.push({
        scrollY,
        cropTop: covered - scrollY,
        height: remaining,
      });
      covered = target;
      break;
    }
    const scrollY = covered === 0 ? 0 : covered - overlap;
    const height = Math.min(step, remaining);
    segments.push({ scrollY, cropTop: covered - scrollY, height });
    covered += height;
  }
  return {
    segments,
    capturedHeight: covered,
    capped: covered < Math.round(fullHeight),
  };
}

/**
 * Output scale for a full-page image: up to 2x, but reduced so the
 * stitched canvas stays under browser height/area caps. Very tall
 * pages therefore export below 1x rather than failing — the preview
 * metadata says so.
 */
export function fullPageScale(w: number, capturedHeight: number): number {
  const scale = Math.min(
    2,
    2560 / Math.max(1, w),
    FULLPAGE_MAX_CANVAS_HEIGHT / Math.max(1, capturedHeight),
    Math.sqrt(FULLPAGE_MAX_CANVAS_AREA / Math.max(1, w * capturedHeight)),
  );
  return Math.max(0.1, scale);
}

/* ------------------------------------------------------------------ */
/* Export formats: PNG / JPEG / WebP / PDF                             */
/* ------------------------------------------------------------------ */

export type CaptureFormat = "png" | "jpeg" | "webp" | "pdf";
export type PdfMode = "single" | "a4" | "letter";

export function formatExtension(format: CaptureFormat): string {
  return format === "jpeg" ? "jpg" : format;
}

export function formatMime(format: Exclude<CaptureFormat, "pdf">): string {
  return format === "png" ? "image/png" : format === "jpeg" ? "image/jpeg" : "image/webp";
}

/** Swap a capture filename's extension for the chosen format. */
export function filenameForFormat(filename: string, format: CaptureFormat): string {
  const base = filename.replace(/\.(png|jpg|jpeg|webp|pdf)$/i, "");
  return `${base}.${formatExtension(format)}`;
}

/* ------------------------------------------------------------------ */
/* Per-device capture sheet                                            */
/* ------------------------------------------------------------------ */

/** What one device's Capture sheet can take. */
export type CaptureScope = "visible" | "full";

/**
 * Export choices shared by the per-device sheet (before capture) and
 * the result preview (after capture), so both surfaces always agree:
 * picking JPG in the sheet means the result downloads JPG unless the
 * user changes it there.
 */
export interface CaptureExportSettings {
  format: CaptureFormat;
  /** 50–100; ignored for PNG. */
  quality: number;
  /** 1x or 2x, never upscaling past the captured source. */
  scale: 1 | 2;
  pdfMode: PdfMode;
  /** Flatten colour for JPG/PDF transparency. */
  background: string;
}

export const DEFAULT_CAPTURE_EXPORT: CaptureExportSettings = {
  format: "png",
  quality: 92,
  scale: 2,
  pdfMode: "single",
  background: "#ffffff",
};

/** "JPG" for jpeg, otherwise the upper-case format name. */
export function captureFormatLabel(format: CaptureFormat): string {
  return format === "jpeg" ? "JPG" : format.toUpperCase();
}

/**
 * Default filename for one device + scope, in the chosen format. A
 * measured full-page height goes into the name when known; otherwise
 * the viewport name gains a `-fullpage` suffix rather than guessing.
 */
export function deviceCaptureFilename(input: {
  deviceName: string;
  w: number;
  h: number;
  scope: CaptureScope;
  fullHeight?: number | null;
  date: Date;
  format: CaptureFormat;
}): string {
  const base =
    input.scope === "full"
      ? input.fullHeight
        ? fullPageFilename(input.deviceName, input.w, input.fullHeight, input.date)
        : frameFilename(input.deviceName, input.w, input.h, input.date).replace(
            /-(\d{8}-\d{6})\.png$/,
            "-fullpage-$1.png",
          )
      : frameFilename(input.deviceName, input.w, input.h, input.date);
  return filenameForFormat(base, input.format);
}

export interface CaptureOutputEstimate {
  w: number;
  /** Null when the full-page height cannot be known up front. */
  h: number | null;
  label: string;
}

/**
 * Honest output-size estimate for the sheet. Export never upscales
 * past the captured source: rendered frames cap at 2560px on the long
 * edge (full-page at the canvas-safe scale), tab capture is screen
 * pixels. A labelled header adds a little height on top.
 */
export function estimateCaptureOutput(input: {
  w: number;
  h: number;
  scope: CaptureScope;
  fullHeight?: number | null;
  method: CaptureMethod;
  format: CaptureFormat;
  scale: 1 | 2;
}): CaptureOutputEstimate {
  const sourceScale =
    input.method === "render"
      ? input.scope === "full"
        ? fullPageScale(input.w, input.fullHeight ?? input.h)
        : Math.max(1, Math.min(2, 2560 / Math.max(input.w, input.h)))
      : input.scale;
  const outW = Math.max(
    2,
    Math.round(Math.min(input.w * input.scale, input.w * sourceScale)),
  );
  const cssH =
    input.scope === "full" ? (input.fullHeight ?? null) : input.h;
  const outH = cssH === null ? null : Math.round((outW / input.w) * cssH);
  const format = captureFormatLabel(input.format);
  return {
    w: outW,
    h: outH,
    label:
      outH === null
        ? `≈ ${outW} px wide · ${format}`
        : `≈ ${outW} × ${outH} px · ${format}`,
  };
}

export type CaptureSheetTone = "ok" | "warn" | "bad";
export type CaptureSheetNote =
  | "paused"
  | "proxy"
  | "screenshot"
  | "unsupported"
  | "render-visible"
  | "render-full"
  | "extension-visible"
  | "extension-full"
  | "tab-visible"
  | "tab-full"
  | "extension-update"
  | "extension-absent";

export interface CaptureSheetPlan {
  status: string;
  tone: CaptureSheetTone;
  visibleLabel: string;
  fullLabel: string;
  visibleDisabled: boolean;
  fullDisabled: boolean;
  /** Scope the sheet should recommend/focus first. */
  recommendedScope: CaptureScope;
  note: CaptureSheetNote;
}

/**
 * What pressing Capture on one device can honestly do right now,
 * given the frame state and browser capability. The sheet renders
 * this plan; it never offers a silent cross-origin screenshot, a
 * placeholder dressed as the page, or a proxy capture that cannot
 * happen.
 */
export function captureSheetPlan(input: {
  paused: boolean;
  method: CaptureMethod;
  /** Effective router mode for URL previews ("live", "screenshot", …). */
  effectiveMode: string;
  mode: "demo" | "url";
  tabSupported: boolean;
  scope: CaptureScope;
  /** Live extension handshake result, when known. */
  extensionDetected?: boolean;
  extensionVersion?: string;
  /**
   * Screen-share is never the silent default. It is available only
   * after the user explicitly chooses Chrome tab capture in the sheet.
   */
  allowTabFallback?: boolean;
}): CaptureSheetPlan {
  if (input.paused) {
    return {
      status: "Paused — placeholder only",
      tone: "warn",
      visibleLabel: "Capture placeholder",
      fullLabel: "Full-page placeholder",
      visibleDisabled: false,
      fullDisabled: false,
      recommendedScope: input.scope,
      note: "paused",
    };
  }
  if (input.mode === "url" && input.effectiveMode === "proxy") {
    return {
      status: "Proxy gated — no page to capture",
      tone: "bad",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: true,
      fullDisabled: true,
      recommendedScope: "full",
      note: "proxy",
    };
  }
  if (input.mode === "url" && input.effectiveMode === "screenshot") {
    if (!input.allowTabFallback) {
      return {
        status: input.extensionDetected
          ? "Update Everywidth extension"
          : "Everywidth extension needed",
        tone: "warn",
        visibleLabel: "Visible unavailable",
        fullLabel: "Full page",
        visibleDisabled: true,
        fullDisabled: true,
        recommendedScope: "full",
        note: input.extensionDetected ? "extension-update" : "extension-absent",
      };
    }
    return {
      status: "Placeholder frame — guided capture",
      tone: "warn",
      visibleLabel: "Visible unavailable",
      fullLabel: "Full page · Chrome prompt",
      visibleDisabled: true,
      fullDisabled: !input.tabSupported,
      recommendedScope: "full",
      note: input.tabSupported ? "screenshot" : "unsupported",
    };
  }
  if (input.method === "render") {
    return {
      status: "Ready · exact render",
      tone: "ok",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: false,
      fullDisabled: false,
      recommendedScope: input.scope,
      note: input.scope === "full" ? "render-full" : "render-visible",
    };
  }
  if (input.method === "extension") {
    return {
      status: "Ready · extension capture",
      tone: "ok",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: false,
      fullDisabled: false,
      recommendedScope: input.scope,
      note: input.scope === "full" ? "extension-full" : "extension-visible",
    };
  }
  if (!input.allowTabFallback) {
    return {
      status: input.extensionDetected
        ? "Update Everywidth extension"
        : "Everywidth extension needed",
      tone: "warn",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: true,
      fullDisabled: true,
      recommendedScope: input.scope,
      note: input.extensionDetected ? "extension-update" : "extension-absent",
    };
  }
  if (!input.tabSupported) {
    return {
      status: "Tab capture unavailable in this browser",
      tone: "bad",
      visibleLabel: "Visible",
      fullLabel: "Full page",
      visibleDisabled: true,
      fullDisabled: true,
      recommendedScope: input.scope,
      note: "unsupported",
    };
  }
  return {
    status: "Chrome tab capture chosen",
    tone: "warn",
    visibleLabel: "Visible · Chrome prompt",
    fullLabel: "Full page · Chrome prompt",
    visibleDisabled: false,
    fullDisabled: false,
    recommendedScope: input.scope,
    note: input.scope === "full" ? "tab-full" : "tab-visible",
  };
}

export interface PdfPageSlice {
  /** Source rows in the image this page shows. */
  srcY: number;
  srcH: number;
  /** Page size in PDF points. */
  pageW: number;
  pageH: number;
}

/** PDF user-space limit: 14,400pt (200in) per side. */
export const PDF_MAX_PAGE_PT = 14400;
export const PDF_PAGE_SIZES: Record<Exclude<PdfMode, "single">, { w: number; h: number }> = {
  a4: { w: 595.28, h: 841.89 },
  letter: { w: 612, h: 792 },
};

/**
 * Page plan for PDF export. "single" is one tall page at the image's
 * aspect (scaled down proportionally if it would exceed the PDF page
 * limit); "a4"/"letter" slice the image into full-bleed pages of that
 * size, preserving the final partial page (the footer).
 */
export function pdfPagePlan(
  imageW: number,
  imageH: number,
  mode: PdfMode,
): PdfPageSlice[] {
  if (mode === "single") {
    const scale = Math.min(1, PDF_MAX_PAGE_PT / Math.max(1, imageH), PDF_MAX_PAGE_PT / Math.max(1, imageW));
    return [
      {
        srcY: 0,
        srcH: imageH,
        pageW: Math.max(1, Math.round(imageW * scale * 100) / 100),
        pageH: Math.max(1, Math.round(imageH * scale * 100) / 100),
      },
    ];
  }
  const page = PDF_PAGE_SIZES[mode];
  const rowsPerPage = Math.max(1, Math.floor((page.h / page.w) * imageW));
  const slices: PdfPageSlice[] = [];
  for (let y = 0; y < imageH; y += rowsPerPage) {
    const srcH = Math.min(rowsPerPage, imageH - y);
    slices.push({
      srcY: y,
      srcH,
      pageW: page.w,
      // Last page shrinks to its content instead of padding with blank.
      pageH: Math.round(((srcH / imageW) * page.w) * 100) / 100,
    });
  }
  return slices.length ? slices : [{ srcY: 0, srcH: imageH, pageW: page.w, pageH: page.h }];
}

/**
 * Minimal, dependency-free PDF writer: each page is one JPEG image
 * (DCTDecode) drawn full-bleed. Pure byte assembly so it is
 * unit-testable outside a browser.
 */
export function buildPdf(
  pages: { jpeg: Uint8Array; imgW: number; imgH: number; pageW: number; pageH: number }[],
): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  // Object ids: 1 catalog, 2 pages, then per page: page, content, image.
  const pageIds = pages.map((_, i) => 3 + i * 3);
  const offsets: number[] = [];
  const beginObject = (id: number) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  beginObject(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  beginObject(2);
  push(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] ` +
      `/Count ${pages.length} >>\nendobj\n`,
  );
  pages.forEach((page, i) => {
    const pageId = pageIds[i];
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const w = Math.round(page.pageW * 100) / 100;
    const h = Math.round(page.pageH * 100) / 100;
    beginObject(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
        `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>\nendobj\n`,
    );
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im${i} Do Q\n`;
    beginObject(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);
    beginObject(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${page.imgW} /Height ${page.imgH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
        `/Length ${page.jpeg.length} >>\nstream\n`,
    );
    push(page.jpeg);
    push("\nendstream\nendobj\n");
  });
  const xrefAt = length;
  const objectCount = 3 + pages.length * 3;
  push(`xref\n0 ${objectCount}\n0000000000 65535 f \n`);
  for (let id = 1; id < objectCount; id += 1) {
    push(`${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objectCount} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
  );
  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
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
export const EXTENSION_CAPTURE_MIN_VERSION = "0.3.5";
/** First extension whose capture editor saves edits on close. */
export const EXTENSION_EDITOR_SAVE_MIN_VERSION = "0.3.10";
export const EXTENSION_LATEST_VERSION = "0.3.12";
export const EXTENSION_RELEASE_URL =
  "https://github.com/femisowems/everywidth/releases/tag/v0.3.12";

/** Numeric semver-ish compare; invalid versions sort below valid ones. */
export function compareExtensionVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const parts = String(v || "").split(".").map((part) => Number.parseInt(part, 10));
    return parts.length && parts.every((part) => Number.isFinite(part) && part >= 0)
      ? parts
      : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

export function extensionCaptureSupported(version: string): boolean {
  return compareExtensionVersions(version, EXTENSION_CAPTURE_MIN_VERSION) >= 0;
}

export type ExtensionUpdateAdvice =
  | "current"
  | "update-checker"
  | "save-and-close"
  | "edits-wont-save";

/**
 * What a detected extension version means for the capture editor.
 * Pre-v0.3.10 installs (e.g. v0.3.9, whose capture page shows a plain
 * "Download original / Close editor") lose editor edits from the
 * preview/download when the editor closes — that must be said out
 * loud before the user annotates, not discovered after. v0.3.10
 * already saves on close; v0.3.11 makes it explicit (Save & close,
 * ⌘S / Ctrl+S, Edits saved ✓, Download edited while editing);
 * v0.3.12 adds the update checker (banner/badge, dismiss/remind
 * later, manual install only).
 * An empty/unparseable version from a detected install sorts below
 * every release, so it gets the strongest warning.
 */
export function extensionUpdateAdvice(
  version: string,
): ExtensionUpdateAdvice {
  if (compareExtensionVersions(version, EXTENSION_LATEST_VERSION) >= 0)
    return "current";
  if (compareExtensionVersions(version, "0.3.11") >= 0)
    return "update-checker";
  if (
    compareExtensionVersions(version, EXTENSION_EDITOR_SAVE_MIN_VERSION) >= 0
  )
    return "save-and-close";
  return "edits-wont-save";
}

/** Plain-language update warning for a detected install, or null. */
export function extensionUpdateMessage(version: string): string | null {
  const advice = extensionUpdateAdvice(version);
  if (advice === "current") return null;
  const detected = version ? `detected v${version}` : "detected an old copy";
  if (advice === "edits-wont-save")
    return (
      `Update extension — ${detected}. Editor edits won't save on ` +
      `close until v${EXTENSION_EDITOR_SAVE_MIN_VERSION}+: on this ` +
      `copy, closing the extension capture editor drops annotations ` +
      `from the preview and download. Update to ` +
      `v${EXTENSION_LATEST_VERSION} for explicit Save & close ` +
      `(⌘S / Ctrl+S), an Edits saved ✓ indicator, Download ` +
      `edited while editing and the update checker.`
    );
  if (advice === "update-checker")
    return (
      `Update extension — ${detected}. Save & close already works; ` +
      `v${EXTENSION_LATEST_VERSION} adds the update checker ` +
      `(Check for updates, newer-version banner/badge, ` +
      `dismiss/remind later, manual install only).`
    );
  return (
    `Update extension — ${detected}. Edits already save on close; ` +
    `v${EXTENSION_LATEST_VERSION} includes explicit Save & close ` +
    `(⌘S / Ctrl+S), an Edits saved ✓ indicator, Download edited ` +
    `while editing and the update checker.`
  );
}

/** Highest version from a handshake burst (duplicate/orphaned copies). */
export function highestExtensionVersion(versions: string[]): string {
  return versions.reduce(
    (best, version) =>
      compareExtensionVersions(version, best) > 0 ? version : best,
    "",
  );
}

export function decideCaptureMethod(input: {
  mode: "demo" | "url";
  url: string;
  pageOrigin: string;
  extensionDetected?: boolean;
  extensionVersion?: string;
}): CaptureMethod {
  if (input.mode === "demo") return "render";
  if (isSameOrigin(input.url, input.pageOrigin)) return "render";
  return input.extensionDetected &&
    extensionCaptureSupported(input.extensionVersion ?? "")
    ? "extension"
    : "tab";
}

export function methodLabel(method: CaptureMethod): string {
  if (method === "render") return "Rendered from frame DOM (demo / same-origin)";
  if (method === "extension")
    return "Everywidth extension capture (no screen-share prompt, cropped)";
  return "Browser tab capture (your permission, cropped)";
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
  options: { hideFixedSticky?: boolean; scale?: number } = {},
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
    // Full-page segments after the first hide them instead, so a sticky
    // header appears once (segment 1) rather than repeating per segment.
    if (
      options.hideFixedSticky &&
      (computed.position === "fixed" || computed.position === "sticky")
    ) {
      css += "display:none !important;visibility:hidden !important;";
    } else if (computed.position === "fixed" || computed.position === "sticky") {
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

  const scale = options.scale ?? Math.max(1, Math.min(2, 2560 / Math.max(w, h)));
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
export interface TabCaptureSession {
  video: HTMLVideoElement;
  stream: MediaStream;
  surface: string | undefined;
  stop: () => void;
}

/**
 * Start a tab-capture session (permission picker). Guided full-page
 * capture keeps the session open across segments; single captures use
 * captureTabRegion, which starts and stops one. Cancelling the picker
 * throws CaptureCancelledError — nothing is taken.
 */
/**
 * Display-media options for guided capture. Chromium gets the
 * narrowest honest prompt: this tab only, preselected
 * (preferCurrentTab + selfBrowserSurface "include"), no switching to
 * another surface mid-capture, and no monitor/screen choices
 * (monitorTypeSurfaces "exclude"). That turns the picker into
 * Chrome's one-click "Allow <site> to see this tab?" prompt. It does
 * NOT bypass permission — cross-origin frames cannot be
 * screenshotted silently by any web page, and Chrome asks every
 * time. Other browsers ignore the Chromium hints.
 */
export function tabCaptureDisplayMediaOptions(): DisplayMediaStreamOptions {
  return {
    video: { displaySurface: "browser" } as MediaTrackConstraints,
    audio: false,
    ...({
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
      monitorTypeSurfaces: "exclude",
    } as object),
  } as DisplayMediaStreamOptions;
}

export async function startTabCapture(): Promise<TabCaptureSession> {
  if (!tabCaptureSupported()) {
    throw new Error(
      "This browser does not offer tab capture (getDisplayMedia). " +
        "Try Chrome or Edge on desktop, or capture the demo / a same-origin page, which renders directly.",
    );
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(
      tabCaptureDisplayMediaOptions(),
    );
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
  const stop = () => stream.getTracks().forEach((track) => track.stop());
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
    return { video, stream, surface: settings?.displaySurface, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

/** Grab one frame from a live session, cropped to `element` if given. */
export function grabTabRegion(
  session: TabCaptureSession,
  element: HTMLElement | null,
): TabCaptureResult {
  const notes: string[] = [];
  const { video, surface } = session;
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
}

/**
 * Ask the browser for screen/tab capture permission, grab one frame,
 * and crop it to `element` (or take the visible tab when null).
 * Throws CaptureCancelledError when the user dismisses the picker.
 */
export async function captureTabRegion(
  element: HTMLElement | null,
): Promise<TabCaptureResult> {
  const session = await startTabCapture();
  try {
    return grabTabRegion(session, element);
  } finally {
    session.stop();
  }
}

/** Append a segment below a stitched canvas, growing it (guided mode). */
export function appendSegmentCanvas(
  existing: HTMLCanvasElement | null,
  segment: HTMLCanvasElement,
): HTMLCanvasElement {
  if (!existing) return segment;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(existing.width, segment.width);
  canvas.height = existing.height + segment.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return existing;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(existing, 0, 0);
  ctx.drawImage(segment, 0, existing.height);
  return canvas;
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

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime = "image/png",
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error(`${mime} encoding failed.`)),
        mime,
        quality,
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

/* ------------------------------------------------------------------ */
/* Full-page capture (rendered: demo / same-origin)                    */
/* ------------------------------------------------------------------ */

export interface FullPageProgress {
  segment: number;
  totalSegments: number;
  percent: number;
  coveredHeight: number;
  fullHeight: number;
}

export interface FullPageResult {
  canvas: HTMLCanvasElement;
  notes: string[];
  /** Measured page height in CSS px. */
  fullHeight: number;
  /** CSS height actually captured (less when capped). */
  capturedHeight: number;
  segments: number;
  capped: boolean;
  scale: number;
}

function measurePageHeight(doc: Document, win: Window): number {
  const de = doc.documentElement;
  const body = doc.body;
  return Math.max(
    de?.scrollHeight ?? 0,
    de?.offsetHeight ?? 0,
    body?.scrollHeight ?? 0,
    body?.offsetHeight ?? 0,
    win.innerHeight,
  );
}

/**
 * Measured page height for a scriptable frame, or null when the frame
 * is cross-origin / not mounted. The capture sheet uses it to label
 * the full-page choice with a real size instead of a guess.
 */
export function accessibleFramePageHeight(
  iframe: HTMLIFrameElement | null | undefined,
): number | null {
  if (!iframe) return null;
  try {
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win || !doc.body) return null;
    return measurePageHeight(doc, win);
  } catch {
    return null;
  }
}

/**
 * Element count for a scriptable frame, or null when inaccessible.
 * The sheet skips its preview thumbnail on very large pages so
 * opening Capture stays instant; capture itself still works.
 */
export function accessibleFrameElementCount(
  iframe: HTMLIFrameElement | null | undefined,
): number | null {
  if (!iframe) return null;
  try {
    const doc = iframe.contentDocument;
    if (!doc?.body) return null;
    return doc.body.querySelectorAll("*").length;
  } catch {
    return null;
  }
}

/** Let lazy images, fonts and scroll-triggered animations settle. */
async function settleFrame(doc: Document, win: Window): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, 220));
  const deadline = Date.now() + 1400;
  for (;;) {
    const pending = Array.from(doc.images ?? []).some(
      (img) => !img.complete && img.getAttribute("src"),
    );
    if (!pending || Date.now() > deadline) break;
    await new Promise((resolve) => window.setTimeout(resolve, 120));
  }
  try {
    const fonts = (doc as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    if (fonts?.ready) {
      await Promise.race([
        fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 500)),
      ]);
    }
  } catch {
    // Font readiness is best-effort.
  }
  await new Promise<void>((resolve) =>
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
  );
}

/**
 * Full-page capture for a scriptable frame: auto-scrolls step by step
 * (with overlap), waits for lazy content per segment, renders each
 * viewport, and stitches one tall image. Fixed/sticky elements render
 * in the first segment only. The original scroll position is always
 * restored, including on cancel. Cross-origin frames cannot be
 * scrolled or read by script — callers route those to guided tab
 * capture instead; this throws for them.
 */
export async function captureFullPageRendered(
  iframe: HTMLIFrameElement,
  w: number,
  h: number,
  options: {
    onProgress?: (progress: FullPageProgress) => void;
    shouldCancel?: () => boolean;
  } = {},
): Promise<FullPageResult> {
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win || !doc.body) {
    throw new Error(
      "This frame cannot be scrolled or read by script (cross-origin). " +
        "Use guided full-page tab capture instead.",
    );
  }
  const notes: string[] = [];
  const originalScrollX = win.scrollX || 0;
  const originalScrollY = win.scrollY || 0;
  const rootStyle = doc.documentElement.style;
  const originalScrollBehavior = rootStyle.scrollBehavior;
  const checkCancel = () => {
    if (options.shouldCancel?.()) throw new CaptureCancelledError();
  };

  try {
    rootStyle.scrollBehavior = "auto";
    win.scrollTo(0, 0);
    await settleFrame(doc, win);
    checkCancel();

    let fullHeight = measurePageHeight(doc, win);
    let target = Math.min(fullHeight, FULLPAGE_MAX_CSS_HEIGHT);
    const scale = fullPageScale(w, target);
    const outW = Math.max(2, Math.round(w * scale));
    let stitch = document.createElement("canvas");
    stitch.width = outW;
    stitch.height = Math.max(2, Math.round(target * scale));
    let ctx = stitch.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, stitch.width, stitch.height);

    const overlap = Math.max(0, Math.min(64, Math.floor(h / 3)));
    const step = Math.max(1, h - overlap);
    let covered = 0;
    let segment = 0;
    const renderNotes = new Set<string>();

    while (covered < target && segment < FULLPAGE_MAX_SEGMENTS) {
      checkCancel();
      const remaining = target - covered;
      let scrollY: number;
      let cropTop: number;
      let height: number;
      if (remaining <= h) {
        scrollY = Math.max(0, target - h);
        cropTop = covered - scrollY;
        height = remaining;
      } else {
        scrollY = covered === 0 ? 0 : covered - overlap;
        cropTop = covered - scrollY;
        height = Math.min(step, remaining);
      }
      win.scrollTo(0, scrollY);
      await settleFrame(doc, win);
      checkCancel();

      // Lazy content may have grown the page; extend the target.
      const measured = measurePageHeight(doc, win);
      if (measured > fullHeight) {
        fullHeight = measured;
        target = Math.min(fullHeight, FULLPAGE_MAX_CSS_HEIGHT);
        const neededH = Math.round(target * scale);
        if (neededH > stitch.height && neededH <= FULLPAGE_MAX_CANVAS_HEIGHT) {
          const grown = document.createElement("canvas");
          grown.width = outW;
          grown.height = neededH;
          const grownCtx = grown.getContext("2d");
          if (grownCtx) {
            grownCtx.fillStyle = "#ffffff";
            grownCtx.fillRect(0, 0, grown.width, grown.height);
            grownCtx.drawImage(stitch, 0, 0);
            stitch = grown;
            ctx = grownCtx;
          }
        }
      }

      const rendered = await renderIframeToCanvas(iframe, w, h, {
        hideFixedSticky: segment > 0,
        scale,
      });
      rendered.notes.forEach((note) => renderNotes.add(note));
      checkCancel();

      const destY = Math.round(covered * scale);
      const destH = Math.max(1, Math.round((covered + height) * scale) - destY);
      ctx.drawImage(
        rendered.canvas,
        0,
        cropTop * scale,
        rendered.canvas.width,
        height * scale,
        0,
        destY,
        outW,
        destH,
      );
      covered += height;
      segment += 1;
      const totalSegments = Math.min(
        FULLPAGE_MAX_SEGMENTS,
        segment + Math.ceil(Math.max(0, target - covered) / step),
      );
      options.onProgress?.({
        segment,
        totalSegments: Math.max(segment, totalSegments),
        percent: Math.min(100, Math.round((covered / Math.max(1, target)) * 100)),
        coveredHeight: covered,
        fullHeight,
      });
    }

    const capped = covered < fullHeight;
    // Trim any preallocated rows below the captured height.
    const finalH = Math.max(2, Math.round(covered * scale));
    let canvas = stitch;
    if (stitch.height !== finalH) {
      canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = finalH;
      const finalCtx = canvas.getContext("2d");
      if (finalCtx) finalCtx.drawImage(stitch, 0, 0);
    }

    notes.push(
      `Full page: ${segment} segment${segment === 1 ? "" : "s"} auto-scrolled and stitched ` +
        `(${w} × ${covered} CSS px). Fixed/sticky headers render once, in the first segment, ` +
        "and are hidden in later segments so they do not repeat.",
    );
    if (capped) {
      notes.push(
        `Page is ${fullHeight} CSS px tall; capture stopped at the ${covered}px safety cap ` +
          `(${FULLPAGE_MAX_CSS_HEIGHT}px / ${FULLPAGE_MAX_SEGMENTS} segments). ` +
          "The bottom of the page is not in this image.",
      );
    }
    if (scale < 1) {
      notes.push(
        `Exported at ${Math.round(scale * 100)}% scale so the tall image stays within ` +
          "browser canvas limits.",
      );
    }
    renderNotes.forEach((note) => notes.push(note));
    return {
      canvas,
      notes,
      fullHeight,
      capturedHeight: covered,
      segments: segment,
      capped,
      scale,
    };
  } finally {
    try {
      win.scrollTo(originalScrollX, originalScrollY);
      rootStyle.scrollBehavior = originalScrollBehavior;
    } catch {
      // Frame may have navigated mid-capture; nothing to restore.
    }
  }
}

/* ------------------------------------------------------------------ */
/* Format export (preview modal)                                       */
/* ------------------------------------------------------------------ */

export function webpSupported(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

/** Composite onto a solid background (JPEG/PDF have no transparency). */
export function flattenCanvas(
  canvas: HTMLCanvasElement,
  background: string,
): HTMLCanvasElement {
  if (!background || background === "transparent") return canvas;
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

export function resizeCanvasToWidth(
  canvas: HTMLCanvasElement,
  targetW: number,
): HTMLCanvasElement {
  const width = Math.max(2, Math.round(targetW));
  if (width === canvas.width) return canvas;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = Math.max(2, Math.round((canvas.height * width) / canvas.width));
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

export interface FormatOptions {
  /** 0.5–1 for JPEG/WebP/PDF image quality. */
  quality: number;
  /** Background fill for formats without transparency. */
  background: string;
  pdfMode: PdfMode;
}

/** Convert a captured canvas to the chosen download format. */
export async function canvasToFormatBlob(
  canvas: HTMLCanvasElement,
  format: CaptureFormat,
  options: FormatOptions,
): Promise<Blob> {
  if (format === "png") return canvasToBlob(canvas, "image/png");
  if (format === "jpeg" || format === "webp") {
    const mime = formatMime(format);
    const blob = await canvasToBlob(
      flattenCanvas(canvas, options.background),
      mime,
      options.quality,
    );
    if (blob.type !== mime) {
      throw new Error(
        format === "webp"
          ? "This browser cannot encode WebP — choose PNG or JPG instead."
          : "JPEG encoding is not supported in this browser.",
      );
    }
    return blob;
  }
  // PDF: slice per plan, embed each slice as a JPEG page image.
  const flat = flattenCanvas(canvas, options.background);
  const slices = pdfPagePlan(flat.width, flat.height, options.pdfMode);
  const pages: { jpeg: Uint8Array; imgW: number; imgH: number; pageW: number; pageH: number }[] = [];
  for (const slice of slices) {
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = flat.width;
    pageCanvas.height = Math.max(2, slice.srcH);
    const ctx = pageCanvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.drawImage(flat, 0, slice.srcY, flat.width, slice.srcH, 0, 0, flat.width, slice.srcH);
    const jpegBlob = await canvasToBlob(pageCanvas, "image/jpeg", options.quality);
    pages.push({
      jpeg: new Uint8Array(await jpegBlob.arrayBuffer()),
      imgW: pageCanvas.width,
      imgH: pageCanvas.height,
      pageW: slice.pageW,
      pageH: slice.pageH,
    });
  }
  const bytes = buildPdf(pages);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
}
