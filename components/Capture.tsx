"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  CaptureCancelledError,
  appendSegmentCanvas,
  canvasFilename,
  canvasToBlob,
  canvasToFormatBlob,
  captureFullPageRendered,
  captureTabRegion,
  composeContactSheet,
  composeLabelled,
  composeWorkspace,
  copyImageBlob,
  decideCaptureMethod,
  downloadBlob,
  filenameForFormat,
  frameFilename,
  fullPageFilename,
  grabTabRegion,
  imageClipboardSupported,
  methodLabel,
  placeholderCanvas,
  renderIframeToCanvas,
  resizeCanvasToWidth,
  startTabCapture,
  tabCaptureSupported,
  webpSupported,
  FULLPAGE_MAX_SEGMENTS,
  type CaptureFormat,
  type CaptureMetadata,
  type PdfMode,
} from "@/lib/capture";
import { frameDims } from "@/lib/devices";
import { computePopoverPosition } from "@/lib/popover";
import { effectiveRouterMode } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { previewLabel } from "@/lib/url";
import { useToasts } from "./Toasts";

/**
 * Screencapture provider: owns the frame registry, the capture menu
 * state, and the preview modal.
 *
 * Method honesty (see lib/capture.ts): demo/same-origin frames render
 * directly; cross-origin sites go through the browser's tab-capture
 * permission picker and are cropped — a web page cannot silently
 * screenshot another site, and this UI never claims otherwise.
 */

export interface CaptureTarget {
  iframe: HTMLIFrameElement | null;
  viewportEl: HTMLElement | null;
}

interface CaptureItem {
  blob: Blob;
  url: string;
  filename: string;
  metadata: CaptureMetadata;
  /** Source canvas, kept for PNG/JPG/WebP/PDF format conversion. */
  canvas: HTMLCanvasElement;
}

interface CaptureProgress {
  title: string;
  segment: number;
  totalSegments: number;
  percent: number;
  message: string;
  guided: boolean;
}

interface CaptureResult {
  title: string;
  items: CaptureItem[];
  retake: () => void;
}

interface CaptureApi {
  registerFrame: (uid: number, target: CaptureTarget | null) => void;
  registerCanvasShell: (element: HTMLElement | null) => void;
  focusedUid: number | null;
  setFocusedUid: (uid: number | null) => void;
  labelled: boolean;
  setLabelled: (value: boolean) => void;
  busy: string | null;
  captureFrame: (uid: number) => void;
  captureFocused: () => void;
  captureFullPage: (uid: number) => void;
  captureFullPageFocused: () => void;
  captureFullPageAll: () => void;
  captureCanvas: () => void;
  captureContactSheet: () => void;
  captureIndividual: () => void;
  captureCustom: (input: {
    name: string;
    w: number;
    h: number;
    iframe: HTMLIFrameElement | null;
    viewportEl: HTMLElement | null;
  }) => void;
}

const CaptureContext = createContext<CaptureApi | null>(null);

export function useCapture(): CaptureApi {
  const api = useContext(CaptureContext);
  if (!api) throw new Error("useCapture must be used inside CaptureProvider");
  return api;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

export function CaptureProvider({ children }: { children: ReactNode }) {
  const { toast } = useToasts();
  const targetsRef = useRef(new Map<number, CaptureTarget>());
  const shellRef = useRef<HTMLElement | null>(null);
  // Focused frame + labelled/clean live in the store so they persist
  // and restore exactly across reload/reopen (see lib/store.ts).
  const focusedUid = useEverywidthStore((s) => s.focusedUid);
  const setFocusedUid = useEverywidthStore((s) => s.setFocusedUid);
  const labelled = useEverywidthStore((s) => s.captureLabelled);
  const setLabelled = useEverywidthStore((s) => s.setCaptureLabelled);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<CaptureProgress | null>(null);
  const cancelRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  const guidedRef = useRef<((action: "next" | "finish" | "cancel") => void) | null>(null);
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [status, setStatus] = useState("");
  const invokerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resultRef = useRef<CaptureResult | null>(null);
  resultRef.current = result;

  const registerFrame = useCallback((uid: number, target: CaptureTarget | null) => {
    if (target) targetsRef.current.set(uid, target);
    else targetsRef.current.delete(uid);
  }, []);

  const registerCanvasShell = useCallback((element: HTMLElement | null) => {
    shellRef.current = element;
  }, []);

  const closeResult = useCallback(() => {
    resultRef.current?.items.forEach((item) => URL.revokeObjectURL(item.url));
    setResult(null);
    dialogRef.current?.close();
    invokerRef.current?.focus?.();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (result && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => {
        dialog.querySelector<HTMLElement>("[data-capture-download]")?.focus({ preventScroll: true });
      });
    } else if (!result && dialog.open) {
      dialog.close();
    }
  }, [result]);

  /** Run a capture producer with busy/status/cancel handling. */
  const run = useCallback(
    async (
      label: string,
      producer: () => Promise<{ title: string; items: CaptureItem[] }>,
      retake: () => void,
    ) => {
      if (busy) return;
      cancelRef.current = { cancelled: false };
      invokerRef.current = document.activeElement as HTMLElement | null;
      setBusy(label);
      setStatus(`Capturing ${label}…`);
      document.body.classList.add("capturing");
      try {
        await nextPaint();
        const produced = await producer();
        resultRef.current?.items.forEach((item) => URL.revokeObjectURL(item.url));
        setResult({ ...produced, retake });
        setStatus(
          `Capture ready: ${produced.items.map((item) => item.filename).join(", ")}`,
        );
        toast("Capture ready — preview, download, or copy it.");
      } catch (error) {
        if (error instanceof CaptureCancelledError) {
          setStatus("Capture cancelled — no image was taken.");
          toast("Capture cancelled — no image was taken.");
        } else {
          const message =
            error instanceof Error ? error.message : "Capture failed unexpectedly.";
          setStatus(`Capture failed: ${message}`);
          toast(message);
        }
      } finally {
        document.body.classList.remove("capturing");
        document.body.classList.remove("grabbing");
        setProgress(null);
        guidedRef.current = null;
        setBusy(null);
      }
    },
    [busy, toast],
  );

  const method = () => {
    const store = useEverywidthStore.getState();
    return decideCaptureMethod({
      mode: store.mode,
      url: store.url,
      pageOrigin: window.location.origin,
    });
  };

  const makeItem = async (
    canvas: HTMLCanvasElement,
    filename: string,
    metadata: Omit<CaptureMetadata, "image">,
  ): Promise<CaptureItem> => {
    const blob = await canvasToBlob(canvas);
    return {
      blob,
      url: URL.createObjectURL(blob),
      filename,
      canvas,
      metadata: {
        ...metadata,
        notes: [...new Set(metadata.notes)],
        image: { w: canvas.width, h: canvas.height },
      },
    };
  };

  const subtitle = (date: Date, methodKind: "render" | "tab") => {
    const store = useEverywidthStore.getState();
    return `${previewLabel(store.mode, store.url)} · ${date.toLocaleString()} · ${methodLabel(methodKind)}`;
  };

  /** One frame (or the sweep viewport) as a PNG item. */
  const produceFrameItem = async (input: {
    name: string;
    w: number;
    h: number;
    paused: boolean;
    target: CaptureTarget | undefined;
    date: Date;
  }): Promise<CaptureItem> => {
    const store = useEverywidthStore.getState();
    const methodKind = method();
    let canvas: HTMLCanvasElement;
    let notes: string[] = [];
    const effectiveMode = effectiveRouterMode(
      store.routerMode,
      store.mode,
      store.routerVerdict.status,
      store.extensionDetected,
    );
    if (input.paused) {
      canvas = placeholderCanvas(input.w, input.h, `${input.name} — paused`);
      notes = ["Frame was paused (unmounted), so the capture is a labelled placeholder. Resume it and retake for the page itself."];
    } else if (store.mode === "url" && effectiveMode === "screenshot") {
      // Screenshot mode frames are placeholders by design; capturing one
      // would photograph the placeholder. Point at guided capture.
      throw new Error(
        "Screenshot mode frames are placeholders — use Guided tab capture (you scroll the real site in another tab/window; Everywidth stitches — it does not live-render that tab in every frame), or switch to Live iframe / Extension unblock first. Server-rendered exact widths need the headless service (service-required).",
      );
    } else if (store.mode === "url" && effectiveMode === "proxy") {
      throw new Error(
        "Proxy mode is gated and no proxy endpoint is run here, so there is no page to capture. Use Screenshot mode's guided capture instead.",
      );
    } else if (methodKind === "render") {
      if (!input.target?.iframe) throw new Error("That frame is not mounted yet — wait for it to load and retake.");
      const rendered = await renderIframeToCanvas(input.target.iframe, input.w, input.h);
      canvas = rendered.canvas;
      notes = rendered.notes;
    } else {
      const element = input.target?.viewportEl;
      if (!element) throw new Error("That frame is not on the canvas.");
      element.scrollIntoView({ block: "start", behavior: "auto" });
      await nextPaint();
      await new Promise((resolve) => window.setTimeout(resolve, 90));
      const captured = await captureTabRegion(element);
      canvas = captured.canvas;
      notes = captured.notes;
    }
    if (labelled) {
      canvas = composeLabelled(canvas, {
        title: `${input.name} — ${input.w} × ${input.h} CSS px`,
        subtitle: subtitle(input.date, methodKind),
        viewportW: input.w,
      });
    }
    return makeItem(canvas, frameFilename(input.name, input.w, input.h, input.date), {
      kind: "frame",
      device: input.name,
      viewport: { w: input.w, h: input.h },
      url: previewLabel(store.mode, store.url),
      timestamp: input.date.toISOString(),
      method: methodKind,
      labelled,
      notes,
    });
  };

  const captureFrame = useCallback(
    (uid: number) => {
      const store = useEverywidthStore.getState();
      const frame = store.frames.find((f) => f.uid === uid);
      if (!frame) return;
      const { w, h, device } = frameDims(frame, store.landscape);
      setFocusedUid(uid);
      void run(
        device.name,
        async () => ({
          title: `Capture — ${device.name}`,
          items: [
            await produceFrameItem({
              name: device.name,
              w,
              h,
              paused: Boolean(frame.paused),
              target: targetsRef.current.get(uid),
              date: new Date(),
            }),
          ],
        }),
        () => captureFrame(uid),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, labelled],
  );

  const captureFocused = useCallback(() => {
    const store = useEverywidthStore.getState();
    const uid =
      focusedUid !== null && store.frames.some((f) => f.uid === focusedUid)
        ? focusedUid
        : store.frames[0]?.uid;
    if (uid === undefined) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    captureFrame(uid);
  }, [captureFrame, focusedUid, toast]);

  const captureCustom: CaptureApi["captureCustom"] = useCallback(
    (input) => {
      void run(
        input.name,
        async () => ({
          title: `Capture — ${input.name}`,
          items: [
            await produceFrameItem({
              name: input.name,
              w: input.w,
              h: input.h,
              paused: false,
              target: { iframe: input.iframe, viewportEl: input.viewportEl },
              date: new Date(),
            }),
          ],
        }),
        () => captureCustom(input),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, labelled],
  );

  /** Render every frame (demo/same-origin) for sheet/workspace/individual. */
  const renderAllFrames = async (date: Date) => {
    const store = useEverywidthStore.getState();
    const rendered: {
      name: string;
      w: number;
      h: number;
      canvas: HTMLCanvasElement;
      notes: string[];
      target: CaptureTarget | undefined;
    }[] = [];
    for (const frame of store.frames) {
      const { w, h, device } = frameDims(frame, store.landscape);
      const target = targetsRef.current.get(frame.uid);
      if (frame.paused || !target?.iframe) {
        const storeNow = useEverywidthStore.getState();
        const eff = effectiveRouterMode(
          storeNow.routerMode,
          storeNow.mode,
          storeNow.routerVerdict.status,
          storeNow.extensionDetected,
        );
        const reason = frame.paused
          ? "paused"
          : eff === "screenshot"
            ? "screenshot mode placeholder"
            : eff === "proxy"
              ? "proxy gated placeholder"
              : "not mounted";
        rendered.push({
          name: device.name, w, h, target,
          canvas: placeholderCanvas(w, h, `${device.name} — ${reason}`),
          notes: [`${device.name} was ${reason}; labelled placeholder used, never a fake preview.`],
        });
      } else {
        const result = await renderIframeToCanvas(target.iframe, w, h);
        rendered.push({ name: device.name, w, h, target, canvas: result.canvas, notes: result.notes });
      }
    }
    void date;
    return rendered;
  };

  /**
   * One full-page item. Rendered frames auto-scroll and stitch;
   * cross-origin frames use guided tab capture: the browser cannot
   * scroll or read another site, so the user scrolls the frame one
   * screen at a time and Everywidth grabs + stitches each segment.
   */
  const produceFullPageItem = async (input: {
    name: string;
    w: number;
    h: number;
    paused: boolean;
    target: CaptureTarget | undefined;
    date: Date;
  }): Promise<CaptureItem> => {
    const store = useEverywidthStore.getState();
    const methodKind = method();
    let canvas: HTMLCanvasElement;
    let notes: string[] = [];
    let capturedHeight = input.h;
    if (input.paused) {
      canvas = placeholderCanvas(input.w, input.h, `${input.name} — paused`);
      notes = ["Frame was paused (unmounted), so the full-page capture is a labelled placeholder. Resume it and retake for the page itself."];
    } else if (methodKind === "render") {
      if (!input.target?.iframe) throw new Error("That frame is not mounted yet — wait for it to load and retake.");
      const result = await captureFullPageRendered(input.target.iframe, input.w, input.h, {
        shouldCancel: () => cancelRef.current.cancelled,
        onProgress: (p) =>
          setProgress({
            title: `Full page — ${input.name}`,
            segment: p.segment,
            totalSegments: p.totalSegments,
            percent: p.percent,
            message:
              `Segment ${p.segment} of ~${p.totalSegments} · ${p.percent}% · ` +
              `${p.coveredHeight} of ${p.fullHeight} CSS px. Auto-scrolling the frame; ` +
              "your scroll position is restored when done.",
            guided: false,
          }),
      });
      canvas = result.canvas;
      notes = result.notes;
      capturedHeight = result.capturedHeight;
    } else {
      const effectiveMode = effectiveRouterMode(
        store.routerMode,
        store.mode,
        store.routerVerdict.status,
      );
      if (store.mode === "url" && effectiveMode === "proxy") {
        throw new Error(
          "Proxy mode is gated and no proxy endpoint is run here. Switch to Screenshot mode for guided capture.",
        );
      }
      // Screenshot mode: frames are placeholders, so guided capture
      // grabs the original site's own tab (full shared surface, you
      // scroll it) instead of cropping a placeholder. Labelled guided,
      // never an exact device viewport.
      const guidedExternal = store.mode === "url" && effectiveMode === "screenshot";
      const element = guidedExternal ? null : (input.target?.viewportEl ?? null);
      if (!guidedExternal && !element) throw new Error("That frame is not on the canvas.");
      if (element) {
        element.scrollIntoView({ block: "start", behavior: "auto" });
        await nextPaint();
        await new Promise((resolve) => window.setTimeout(resolve, 90));
      }
      const session = await startTabCapture();
      try {
        const grab = async () => {
          // Keep the progress panel and toasts out of the crop.
          document.body.classList.add("grabbing");
          await new Promise((resolve) => window.setTimeout(resolve, 140));
          try {
            return grabTabRegion(session, element);
          } finally {
            document.body.classList.remove("grabbing");
          }
        };
        const first = await grab();
        notes = [...first.notes];
        let stitch: HTMLCanvasElement | null = first.canvas;
        const pxPerCssPx = first.canvas.height / Math.max(1, input.h);
        let segments = 1;
        for (;;) {
          setProgress({
            title: `Full page (guided) — ${input.name}`,
            segment: segments,
            totalSegments: segments,
            percent: 0,
            message: guidedExternal
              ? `${segments} segment${segments === 1 ? "" : "s"} captured from the shared tab. ` +
                "Switch to the original site's tab/window, scroll it yourself down about " +
                "one screen, switch back here and capture the next segment — or finish to " +
                "stitch what you have. Guided capture does not live-render that tab inside " +
                "every device frame simultaneously; the stitched image shows that tab at " +
                "its own size, not an exact device viewport, and sticky headers repeat " +
                "per segment. On mobile this is limited by tab switching/display-capture " +
                "support — desktop Chrome is usually recommended; server-rendered " +
                "Screenshot/headless (no scrolling) is the mobile-friendly route once " +
                "configured."
              : `${segments} segment${segments === 1 ? "" : "s"} captured. Browsers cannot scroll ` +
                "a cross-origin frame for you: scroll inside the frame down about one screen " +
                "(click it, then PageDown), then capture the next segment — or finish to stitch " +
                "what you have. Sticky headers repeat in guided mode; they cannot be hidden " +
                "cross-origin.",
            guided: true,
          });
          setStatus(`Guided full-page capture: ${segments} segment(s) captured. Scroll the frame, then capture the next segment or finish.`);
          const action = await new Promise<"next" | "finish" | "cancel">((resolve) => {
            guidedRef.current = resolve;
          });
          guidedRef.current = null;
          if (action === "cancel") throw new CaptureCancelledError();
          if (action === "finish") break;
          if (segments >= FULLPAGE_MAX_SEGMENTS || (stitch?.height ?? 0) >= 16000) {
            notes.push(
              `Guided capture stopped at the safety cap (${FULLPAGE_MAX_SEGMENTS} segments / 16000px tall).`,
            );
            break;
          }
          const next = await grab();
          notes.push(...next.notes);
          stitch = appendSegmentCanvas(stitch, next.canvas);
          segments += 1;
        }
        if (!stitch) throw new Error("No segments were captured.");
        canvas = stitch;
        capturedHeight = guidedExternal
          ? stitch.height
          : Math.round(stitch.height / Math.max(0.01, pxPerCssPx));
        if (guidedExternal) {
          notes.push(
            "Guided tab capture (#4): you scrolled the real site in another tab/window " +
              "and Everywidth stitched the segments — it did not live-render that tab " +
              "inside every device frame simultaneously. Image is at that tab's own " +
              "size, labelled guided, not an exact device viewport. Exact-width images " +
              "need the server-rendered headless screenshot service (#3, no user " +
              "scrolling; POST /api/screenshot, currently service-required).",
          );
        }
        notes.push(
          `Guided full page: ${segments} segment${segments === 1 ? "" : "s"} you scrolled through, ` +
            "stitched in order. Seams depend on your scroll step (one screen per segment is " +
            "seamless), and sticky headers repeat per segment because cross-origin frames " +
            "cannot be scripted. Height in the filename is estimated from the on-screen frame size.",
        );
      } finally {
        session.stop();
      }
    }
    if (labelled) {
      canvas = composeLabelled(canvas, {
        title: `${input.name} — full page ${input.w} × ${capturedHeight} CSS px`,
        subtitle: subtitle(input.date, methodKind),
        viewportW: input.w,
      });
    }
    return makeItem(
      canvas,
      fullPageFilename(input.name, input.w, capturedHeight, input.date),
      {
        kind: "full-page",
        device: input.name,
        viewport: { w: input.w, h: capturedHeight },
        url: previewLabel(store.mode, store.url),
        timestamp: input.date.toISOString(),
        method: methodKind,
        labelled,
        notes,
      },
    );
  };

  const captureFullPage = useCallback(
    (uid: number) => {
      const store = useEverywidthStore.getState();
      const frame = store.frames.find((f) => f.uid === uid);
      if (!frame) return;
      const { w, h, device } = frameDims(frame, store.landscape);
      setFocusedUid(uid);
      void run(
        `full page ${device.name}`,
        async () => ({
          title: `Full-page capture — ${device.name}`,
          items: [
            await produceFullPageItem({
              name: device.name,
              w,
              h,
              paused: Boolean(frame.paused),
              target: targetsRef.current.get(uid),
              date: new Date(),
            }),
          ],
        }),
        () => captureFullPage(uid),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, labelled],
  );

  const captureFullPageFocused = useCallback(() => {
    const store = useEverywidthStore.getState();
    const uid =
      focusedUid !== null && store.frames.some((f) => f.uid === focusedUid)
        ? focusedUid
        : store.frames[0]?.uid;
    if (uid === undefined) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    captureFullPage(uid);
  }, [captureFullPage, focusedUid, toast]);

  const captureFullPageAll = useCallback(() => {
    const store = useEverywidthStore.getState();
    if (store.frames.length === 0) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    if (method() === "tab") {
      toast(
        "Full-page capture for every frame needs rendered frames (demo / same-origin). For a cross-origin site, use guided full-page capture one frame at a time.",
      );
      setStatus("Full-page all-frames unavailable for cross-origin sites; guided per-frame capture is available.");
      return;
    }
    void run(
      "full page, all frames",
      async () => {
        const date = new Date();
        const items: CaptureItem[] = [];
        for (const frame of store.frames) {
          const { w, h, device } = frameDims(frame, store.landscape);
          items.push(
            await produceFullPageItem({
              name: device.name,
              w,
              h,
              paused: Boolean(frame.paused),
              target: targetsRef.current.get(frame.uid),
              date,
            }),
          );
        }
        return { title: `Full-page capture — ${items.length} frames`, items };
      },
      () => captureFullPageAll(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, labelled, toast]);

  const captureCanvas = useCallback(() => {
    const store = useEverywidthStore.getState();
    if (store.frames.length === 0) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    void run(
      "canvas",
      async () => {
        const date = new Date();
        const methodKind = method();
        let canvas: HTMLCanvasElement;
        let notes: string[] = [];
        if (methodKind === "render") {
          const shell = shellRef.current;
          if (!shell) throw new Error("Canvas is not mounted.");
          const shellRect = shell.getBoundingClientRect();
          const rendered = await renderAllFrames(date);
          notes = rendered.flatMap((item) => item.notes);
          const items = rendered.map((item) => {
            const rect = item.target?.viewportEl?.getBoundingClientRect();
            return {
              canvas: item.canvas,
              label: `${item.name} · ${item.w}×${item.h}`,
              rect: rect
                ? {
                    left: rect.left - shellRect.left,
                    top: rect.top - shellRect.top,
                    width: rect.width,
                    height: rect.height,
                  }
                : { left: 0, top: 0, width: item.w / 2, height: item.h / 2 },
            };
          });
          canvas = composeWorkspace(
            items,
            { width: shellRect.width, height: shellRect.height },
            { labelled },
          );
        } else {
          const shell = shellRef.current;
          if (!shell) throw new Error("Canvas is not mounted.");
          shell.scrollIntoView({ block: "start", behavior: "auto" });
          await nextPaint();
          await new Promise((resolve) => window.setTimeout(resolve, 90));
          const captured = await captureTabRegion(shell);
          canvas = captured.canvas;
          notes = [
            ...captured.notes,
            "Cross-origin canvas capture is the visible tab area cropped to the canvas — frames below the fold are not in the image. Zoom out, or capture frames individually.",
          ];
        }
        if (labelled) {
          canvas = composeLabelled(canvas, {
            title: `Everywidth canvas — ${store.frames.length} frames`,
            subtitle: subtitle(date, methodKind),
            viewportW: null,
          });
        }
        const item = await makeItem(canvas, canvasFilename(date), {
          kind: "canvas",
          device: `Canvas (${store.frames.length} frames)`,
          viewport: null,
          url: previewLabel(store.mode, store.url),
          timestamp: date.toISOString(),
          method: methodKind,
          labelled,
          notes,
        });
        return { title: "Capture — canvas", items: [item] };
      },
      () => captureCanvas(),
    );
  }, [run, labelled, toast]);

  const captureContactSheet = useCallback(() => {
    const store = useEverywidthStore.getState();
    if (store.frames.length === 0) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    if (method() === "tab") {
      toast(
        "A contact sheet needs each frame rendered, which browsers only allow for the demo / same-origin pages. Capturing the visible canvas instead — or capture cross-origin frames one by one.",
      );
      captureCanvas();
      return;
    }
    void run(
      "contact sheet",
      async () => {
        const date = new Date();
        const rendered = await renderAllFrames(date);
        let canvas = composeContactSheet(
          rendered.map((item) => ({
            canvas: item.canvas,
            label: item.name,
            sublabel: `${item.w} × ${item.h} CSS px`,
          })),
          { labelled },
        );
        if (labelled) {
          canvas = composeLabelled(canvas, {
            title: `Everywidth — all ${rendered.length} frames`,
            subtitle: subtitle(date, "render"),
            viewportW: null,
          });
        }
        const item = await makeItem(canvas, canvasFilename(date), {
          kind: "contact-sheet",
          device: `All frames (${rendered.length})`,
          viewport: null,
          url: previewLabel(store.mode, store.url),
          timestamp: date.toISOString(),
          method: "render",
          labelled,
          notes: rendered.flatMap((entry) => entry.notes),
        });
        return { title: "Capture — contact sheet", items: [item] };
      },
      () => captureContactSheet(),
    );
  }, [run, labelled, toast, captureCanvas]);

  const captureIndividual = useCallback(() => {
    const store = useEverywidthStore.getState();
    if (store.frames.length === 0) {
      toast("No frames on the canvas to capture — add a device first.");
      return;
    }
    if (method() === "tab") {
      toast(
        "Individual PNGs for a cross-origin site need one tab-capture permission per frame — use each frame's Capture button. The demo / same-origin pages capture all at once.",
      );
      setStatus("Individual capture unavailable for cross-origin sites without per-frame permission.");
      return;
    }
    void run(
      "all frames individually",
      async () => {
        const date = new Date();
        const items: CaptureItem[] = [];
        for (const frame of store.frames) {
          const { w, h, device } = frameDims(frame, store.landscape);
          items.push(
            await produceFrameItem({
              name: device.name,
              w,
              h,
              paused: Boolean(frame.paused),
              target: targetsRef.current.get(frame.uid),
              date,
            }),
          );
        }
        return { title: `Capture — ${items.length} individual PNGs`, items };
      },
      () => captureIndividual(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, labelled, toast]);

  const api: CaptureApi = {
    registerFrame,
    registerCanvasShell,
    focusedUid,
    setFocusedUid,
    labelled,
    setLabelled,
    busy,
    captureFrame,
    captureFocused,
    captureFullPage,
    captureFullPageFocused,
    captureFullPageAll,
    captureCanvas,
    captureContactSheet,
    captureIndividual,
    captureCustom,
  };

  return (
    <CaptureContext.Provider value={api}>
      {children}
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {progress && (
        <div className="capture-progress" role="status" aria-live="polite">
          <strong>{progress.title}</strong>
          {!progress.guided && (
            <div
              className="capture-progress-bar"
              role="progressbar"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Full-page capture progress"
            >
              <span style={{ width: `${progress.percent}%` }} />
            </div>
          )}
          <p>{progress.message}</p>
          <div className="btnrow">
            {progress.guided && (
              <>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => guidedRef.current?.("next")}
                >
                  Capture next segment
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => guidedRef.current?.("finish")}
                >
                  Finish &amp; stitch
                </button>
              </>
            )}
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                cancelRef.current.cancelled = true;
                guidedRef.current?.("cancel");
                setStatus("Cancelling capture…");
              }}
            >
              Cancel capture
            </button>
          </div>
        </div>
      )}
      <dialog
        ref={dialogRef}
        className="app-dialog capture-dialog"
        aria-labelledby="capture-title"
        onCancel={(event) => {
          event.preventDefault();
          closeResult();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeResult();
        }}
      >
        {result && (
          <CapturePreview
            result={result}
            onClose={closeResult}
            onRetake={() => {
              const retake = result.retake;
              closeResult();
              window.setTimeout(retake, 60);
            }}
          />
        )}
      </dialog>
    </CaptureContext.Provider>
  );
}

function CapturePreview({
  result,
  onClose,
  onRetake,
}: {
  result: CaptureResult;
  onClose: () => void;
  onRetake: () => void;
}) {
  const { toast } = useToasts();
  const [filenames, setFilenames] = useState(() =>
    Object.fromEntries(result.items.map((item, i) => [i, item.filename])),
  );
  const [copied, setCopied] = useState<number | null>(null);
  const [format, setFormat] = useState<CaptureFormat>("png");
  const [quality, setQuality] = useState(92);
  const [scaleChoice, setScaleChoice] = useState<1 | 2>(2);
  const [pdfMode, setPdfMode] = useState<PdfMode>("single");
  const [background, setBackground] = useState("#ffffff");
  const [converting, setConverting] = useState(false);
  const canCopy = imageClipboardSupported();
  const canWebp = webpSupported();

  const exportName = (i: number) =>
    filenameForFormat(filenames[i] || result.items[i].filename, format);

  /** Resize to the chosen scale (never upscale past the source). */
  const exportCanvas = (item: CaptureItem) => {
    const cssW = item.metadata.viewport?.w;
    const targetW = cssW
      ? Math.min(item.canvas.width, cssW * scaleChoice)
      : scaleChoice === 2
        ? item.canvas.width
        : Math.round(item.canvas.width / 2);
    return resizeCanvasToWidth(item.canvas, targetW);
  };

  const downloadItem = async (i: number) => {
    const item = result.items[i];
    setConverting(true);
    try {
      const blob = await canvasToFormatBlob(exportCanvas(item), format, {
        quality: quality / 100,
        background,
        pdfMode,
      });
      downloadBlob(blob, exportName(i));
      toast(`Downloading ${exportName(i)}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setConverting(false);
    }
  };

  const downloadAll = async () => {
    setConverting(true);
    try {
      for (let i = 0; i < result.items.length; i += 1) {
        const blob = await canvasToFormatBlob(exportCanvas(result.items[i]), format, {
          quality: quality / 100,
          background,
          pdfMode,
        });
        downloadBlob(blob, exportName(i));
        await new Promise((resolve) => window.setTimeout(resolve, 350));
      }
      toast(
        `Downloading ${result.items.length} files — your browser may ask to allow multiple downloads.`,
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setConverting(false);
    }
  };

  return (
    <div>
      <div className="capture-head">
        <h2 id="capture-title">{result.title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Close ✕
        </button>
      </div>
      <fieldset className="capture-export">
        <legend>Download format</legend>
        <label>
          Format
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value as CaptureFormat)}
          >
            <option value="png">PNG</option>
            <option value="jpeg">JPG</option>
            <option value="webp" disabled={!canWebp}>
              WebP{canWebp ? "" : " (not supported here)"}
            </option>
            <option value="pdf">PDF</option>
          </select>
        </label>
        <label>
          Quality {quality}%
          <input
            type="range"
            min={50}
            max={100}
            step={1}
            value={quality}
            disabled={format === "png"}
            aria-label="JPEG, WebP and PDF image quality"
            onChange={(event) => setQuality(Number(event.target.value))}
          />
        </label>
        <label>
          Scale
          <select
            value={scaleChoice}
            onChange={(event) => setScaleChoice(Number(event.target.value) as 1 | 2)}
          >
            <option value={2}>2× (source max)</option>
            <option value={1}>1×</option>
          </select>
        </label>
        <label>
          PDF pages
          <select
            value={pdfMode}
            disabled={format !== "pdf"}
            onChange={(event) => setPdfMode(event.target.value as PdfMode)}
          >
            <option value="single">Single tall page</option>
            <option value="a4">Paginated A4</option>
            <option value="letter">Paginated Letter</option>
          </select>
        </label>
        <label>
          Background
          <select
            value={background}
            disabled={format === "png" || format === "webp"}
            onChange={(event) => setBackground(event.target.value)}
          >
            <option value="#ffffff">White</option>
            <option value="#171225">Deep plum</option>
            <option value="#000000">Black</option>
          </select>
        </label>
        <p className="capture-export-note">
          Copy image always copies PNG (clipboard limit). JPG/PDF flatten
          transparency onto the chosen background.
        </p>
      </fieldset>
      <div className="capture-items">
        {result.items.map((item, i) => {
          const meta = item.metadata;
          const tall = meta.kind === "full-page";
          return (
            <figure className="capture-item" key={`${item.filename}-${i}`}>
              <div className={`capture-scroll${tall ? " tall" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt={`Capture preview: ${meta.device}`} />
              </div>
              <figcaption>
                <label className="lbl" htmlFor={`capture-name-${i}`}>
                  Filename
                </label>
                <input
                  id={`capture-name-${i}`}
                  type="text"
                  value={exportName(i)}
                  onChange={(event) =>
                    setFilenames((current) => ({ ...current, [i]: event.target.value }))
                  }
                />
                <dl className="capture-meta">
                  <div><dt>Device</dt><dd>{meta.device}</dd></div>
                  {meta.viewport && (
                    <div><dt>{tall ? "Page" : "Viewport"}</dt><dd>{meta.viewport.w} × {meta.viewport.h} CSS px</dd></div>
                  )}
                  <div><dt>Image</dt><dd>{meta.image.w} × {meta.image.h} px</dd></div>
                  <div><dt>URL</dt><dd>{meta.url}</dd></div>
                  <div><dt>Captured</dt><dd>{new Date(meta.timestamp).toLocaleString()}</dd></div>
                  <div><dt>Method</dt><dd>{methodLabel(meta.method)}</dd></div>
                  <div><dt>Labels</dt><dd>{meta.labelled ? "Labelled (header + ruler)" : "Clean"}</dd></div>
                </dl>
                {meta.notes.length > 0 && (
                  <ul className="capture-notes">
                    {meta.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                )}
                <div className="btnrow">
                  <button
                    type="button"
                    className="btn small"
                    data-capture-download={i === 0 ? "" : undefined}
                    disabled={converting}
                    onClick={() => void downloadItem(i)}
                  >
                    {converting ? "Preparing…" : `Download ${format === "jpeg" ? "JPG" : format.toUpperCase()}`}
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    disabled={!canCopy}
                    title={
                      canCopy
                        ? "Copy the PNG to your clipboard"
                        : "Image clipboard is not supported in this browser"
                    }
                    onClick={async () => {
                      try {
                        await copyImageBlob(item.blob);
                        setCopied(i);
                        toast("Capture copied as PNG — paste it anywhere images go.");
                      } catch (error) {
                        toast(
                          error instanceof Error
                            ? error.message
                            : "Copy failed — download instead.",
                        );
                      }
                    }}
                  >
                    {copied === i ? "Copied ✓" : "Copy image (PNG)"}
                  </button>
                </div>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <div className="btnrow capture-foot">
        {result.items.length > 1 && (
          <button
            type="button"
            className="btn small"
            disabled={converting}
            onClick={() => void downloadAll()}
          >
            Download all {result.items.length} files
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={onRetake}>
          Retake
        </button>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Toolbar capture menu. The method hint is explicit about what the
 * browser will do: render directly, or ask permission to capture this
 * tab (choose "This tab" in the picker) and crop.
 *
 * The menu is fixed-position and clamped inside the viewport
 * (lib/popover.ts): anchoring it to this narrow toolbar group clipped
 * its left half off-screen on phones. It flips above the button when
 * space below is short and scrolls internally when neither side fits.
 */
export function CaptureMenu() {
  const capture = useCapture();
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const frameCount = useEverywidthStore((s) => s.frames.length);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({
    visibility: "hidden",
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const methodKind =
    typeof window === "undefined"
      ? "render"
      : decideCaptureMethod({ mode, url, pageOrigin: window.location.origin });

  const positionMenu = useCallback(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const anchor = button.getBoundingClientRect();
    // clientWidth/Height exclude classic scrollbars, unlike innerWidth.
    const viewport = {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: document.documentElement.clientHeight || window.innerHeight,
    };
    // Set the clamped width first so scrollHeight reflects text wrapping
    // at the width the menu will actually render.
    menu.style.width = `${Math.min(370, Math.max(0, viewport.width - 24))}px`;
    const pos = computePopoverPosition(
      anchor,
      viewport,
      // Outer height: scrollHeight excludes the menu's own borders.
      { width: 370, height: menu.scrollHeight + (menu.offsetHeight - menu.clientHeight) },
    );
    setMenuStyle({
      left: pos.left,
      top: pos.top,
      width: pos.width,
      maxHeight: pos.maxHeight,
    });
  }, []);

  // Position before paint so the menu never flashes at the wrong place,
  // then move focus to the first item. The menu starts visibility:hidden
  // until positioned, and a hidden element cannot take focus, so reveal
  // it explicitly first (the state update lands on the next render).
  useLayoutEffect(() => {
    if (!open) return;
    positionMenu();
    const menu = menuRef.current;
    if (!menu) return;
    menu.style.visibility = "visible";
    menu
      .querySelector<HTMLButtonElement>("[role='menuitem']")
      ?.focus({ preventScroll: true });
  }, [open, positionMenu]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus({ preventScroll: true });
      }
    };
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      const anchor = buttonRef.current?.getBoundingClientRect();
      if (!anchor || anchor.bottom < 0 || anchor.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      positionMenu();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", positionMenu);
    window.addEventListener("orientationchange", positionMenu);
    window.visualViewport?.addEventListener("resize", positionMenu);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("orientationchange", positionMenu);
      window.visualViewport?.removeEventListener("resize", positionMenu);
    };
  }, [open, positionMenu]);

  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ??
        [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next =
        event.key === "ArrowDown"
          ? (index + 1) % items.length
          : (index - 1 + items.length) % items.length;
      items[next]?.focus({ preventScroll: true });
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus({ preventScroll: true });
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus({ preventScroll: true });
    }
  };

  return (
    <div
      className="ctl-group capture-menu"
      ref={rootRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span className="lbl">Screencapture</span>
      <div className="toggle-row">
        <button
          type="button"
          ref={buttonRef}
          className="chip capture-button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="capture-menu"
          disabled={capture.busy !== null}
          onClick={() => setOpen((value) => !value)}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          {capture.busy ? `Capturing ${capture.busy}…` : "Capture"}
          <span aria-hidden="true">▾</span>
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={capture.labelled}
          title="Labelled captures add a device/viewport/URL header and breakpoint ruler; clean captures are the image only"
          onClick={() => capture.setLabelled(!capture.labelled)}
        >
          {capture.labelled ? "Labelled" : "Clean"}
        </button>
      </div>
      {open && (
        <div
          className="capture-pop"
          id="capture-menu"
          ref={menuRef}
          style={menuStyle}
          role="menu"
          aria-label="Capture options"
          onKeyDown={onMenuKeyDown}
        >
          <button type="button" role="menuitem" onClick={() => choose(capture.captureCanvas)}>
            Capture canvas
            <small>Whole workspace as one PNG · P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFocused)}>
            Capture focused frame
            <small>{capture.focusedUid ? "The focused device frame" : "First frame (focus one to choose)"}</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFullPageFocused)}>
            Capture full page — focused frame
            <small>Auto-scrolls and stitches one tall image · Alt+P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFullPageAll)}>
            Capture full page — all frames
            <small>One tall image per device (demo / same-origin)</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureContactSheet)}>
            Capture all frames — contact sheet
            <small>{frameCount} frames in one labelled PNG</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureIndividual)}>
            Capture all frames — individual PNGs
            <small>One PNG per device, download together or singly</small>
          </button>
          <p className="capture-hint">
            {methodKind === "render"
              ? "Demo / same-origin page: frames render directly at exact CSS viewport size, and full-page capture auto-scrolls, waits for lazy content, and stitches one tall image (sticky headers once, scroll restored). Web fonts may fall back in rendered captures. Downloads: PNG, JPG, WebP or PDF."
              : tabCaptureSupported()
                ? "Cross-origin site: browsers cannot silently screenshot or scroll another site. Your browser will ask permission — choose “This tab” — and Everywidth crops the capture to the frame or canvas. Full page is guided: you scroll the frame one screen at a time and Everywidth stitches each segment. Cancelling the picker cancels the capture."
                : "Cross-origin site, and this browser has no tab-capture API. Try Chrome/Edge on desktop, or capture the demo / a same-origin page, which renders directly."}
          </p>
        </div>
      )}
    </div>
  );
}
