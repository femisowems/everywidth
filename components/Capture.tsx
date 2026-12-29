"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  CaptureCancelledError,
  accessibleFramePageHeight,
  appendSegmentCanvas,
  canvasFilename,
  canvasToBlob,
  canvasToFormatBlob,
  captureFormatLabel,
  captureFullPageRendered,
  captureSheetPlan,
  captureTabRegion,
  composeContactSheet,
  composeLabelled,
  composeWorkspace,
  copyImageBlob,
  decideCaptureMethod,
  DEFAULT_CAPTURE_EXPORT,
  deviceCaptureFilename,
  downloadBlob,
  estimateCaptureOutput,
  extensionUpdateAdvice,
  extensionUpdateMessage,
  EXTENSION_RELEASE_URL,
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
  type CaptureExportSettings,
  type CaptureFormat,
  type CaptureMetadata,
  type CaptureScope,
  type CaptureMethod,
  type PdfMode,
} from "@/lib/capture";
import { captureWithExtension, probeExtensionVersion } from "@/lib/extension-capture";
import { frameDims } from "@/lib/devices";
import {
  autoMockupTemplate,
  composeMockup,
  isMockupEligible,
  mockupFilename,
  MOCKUP_BACKGROUNDS,
  MOCKUP_TEMPLATES,
  type MockupBackground,
  type MockupTemplate,
} from "@/lib/mockup";
import { computePopoverPosition } from "@/lib/popover";
import { effectiveRouterMode } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import type { Frame } from "@/lib/types";
import { previewLabel } from "@/lib/url";
import {
  bundleHasEdits,
  captureIdentityFor,
  clearEditorDoc,
  editedFilename,
  editorMockupAllowed,
  loadEditorDoc,
  renderEditedCanvas,
  saveEditorDoc,
  type EditorDocBundle,
} from "@/lib/capture-editor";
import { useToasts } from "./Toasts";
import { CaptureEditor } from "./CaptureEditor";

/**
 * Screencapture provider: owns the frame registry, the per-device
 * capture sheet, the toolbar capture menu, progress, and the result
 * preview.
 *
 * Pressing Capture on a device opens a sheet for that device (a
 * bottom sheet on phones) built around one decision — Capture visible
 * or Capture full page — each labelled with its size, output estimate
 * and the honest method for that frame. Format/scale/quality/
 * filename/labels sit collapsed under Export options and are shared
 * with the result preview, so both surfaces always agree.
 *
 * Method honesty (see lib/capture.ts): demo/same-origin frames render
 * directly; with Everywidth — Preview & Unblock v0.3.12 the extension
 * captures silently and crops in the worker. Without it the sheet
 * says Update/Get the extension first — Chrome tab capture (the
 * screen-share prompt) runs only after an explicit fallback choice,
 * never as the silent default.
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

/** Open per-device sheet: which device, which scope, anchored where. */
interface DeviceCaptureSheetState {
  uid: number;
  scope: CaptureScope;
  anchor: HTMLElement | null;
  filename: string;
  filenameDirty: boolean;
  error: string | null;
  /** Explicit opt-in to Chrome tab capture for this sheet only. */
  allowTabFallback?: boolean;
  /** Increments on open/reopen so the sheet focuses its main choice. */
  focusToken: number;
}

interface RunOptions {
  invoker?: HTMLElement | null;
  deviceUid?: number;
  progress?: CaptureProgress;
  onError?: (message: string) => void;
  onCancel?: () => void;
}

interface CaptureApi {
  registerFrame: (uid: number, target: CaptureTarget | null) => void;
  registerCanvasShell: (element: HTMLElement | null) => void;
  focusedUid: number | null;
  setFocusedUid: (uid: number | null) => void;
  labelled: boolean;
  setLabelled: (value: boolean) => void;
  busy: string | null;
  /** Device currently capturing, for its card/button busy state. */
  busyUid: number | null;
  /** Device whose capture sheet is open, for aria-expanded. */
  sheetUid: number | null;
  /** Opens the per-device sheet (visible scope) — never captures blind. */
  captureFrame: (uid: number, anchor?: HTMLElement | null) => void;
  captureFocused: () => void;
  /** Opens the per-device sheet with full page recommended. */
  captureFullPage: (uid: number, anchor?: HTMLElement | null) => void;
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
  const togglePause = useEverywidthStore((s) => s.togglePause);
  const setRouterMode = useEverywidthStore((s) => s.setRouterMode);
  const [busy, setBusy] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<number | null>(null);
  const [sheet, setSheet] = useState<DeviceCaptureSheetState | null>(null);
  const sheetRef = useRef<DeviceCaptureSheetState | null>(null);
  sheetRef.current = sheet;
  const [exportSettings, setExportSettings] =
    useState<CaptureExportSettings>(DEFAULT_CAPTURE_EXPORT);
  // Remembered capture preferences: export settings, the last scope
  // chosen, and whether the Chrome tab-permission prompt has been
  // explained (full explanation once, one line after that).
  const [lastScope, setLastScope] = useState<CaptureScope>("visible");
  const [tabPromptSeen, setTabPromptSeen] = useState(false);
  const prefsLoadedRef = useRef(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("ew-capture-prefs-v1");
      if (raw) {
        const prefs = JSON.parse(raw) as {
          exportSettings?: Partial<CaptureExportSettings>;
          lastScope?: CaptureScope;
          tabPromptSeen?: boolean;
        };
        if (prefs.exportSettings) {
          setExportSettings({ ...DEFAULT_CAPTURE_EXPORT, ...prefs.exportSettings });
        }
        if (prefs.lastScope === "full" || prefs.lastScope === "visible") {
          setLastScope(prefs.lastScope);
        }
        if (prefs.tabPromptSeen) setTabPromptSeen(true);
      }
    } catch {
      // Private mode etc. — preferences just won't persist.
    }
    prefsLoadedRef.current = true;
  }, []);
  useEffect(() => {
    if (!prefsLoadedRef.current) return;
    try {
      window.localStorage.setItem(
        "ew-capture-prefs-v1",
        JSON.stringify({ exportSettings, lastScope, tabPromptSeen }),
      );
    } catch {
      // See above.
    }
  }, [exportSettings, lastScope, tabPromptSeen]);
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
      options: RunOptions = {},
    ) => {
      if (busy) return;
      cancelRef.current = { cancelled: false };
      invokerRef.current =
        options.invoker ?? (document.activeElement as HTMLElement | null);
      setBusy(label);
      setBusyUid(options.deviceUid ?? null);
      setStatus(`Capturing ${label}…`);
      document.body.classList.add("capturing");
      if (options.progress) setProgress(options.progress);
      try {
        await nextPaint();
        if (cancelRef.current.cancelled) throw new CaptureCancelledError();
        const produced = await producer();
        if (cancelRef.current.cancelled) throw new CaptureCancelledError();
        resultRef.current?.items.forEach((item) => URL.revokeObjectURL(item.url));
        setResult({ ...produced, retake });
        setStatus(
          `Capture ready: ${produced.items.map((item) => item.filename).join(", ")}`,
        );
        toast(
          typeof navigator !== "undefined" && "share" in navigator
            ? "Capture ready — download, copy, or share it."
            : "Capture ready — preview, download, or copy it.",
        );
      } catch (error) {
        if (error instanceof CaptureCancelledError) {
          setStatus("Capture cancelled — no image was taken.");
          toast("Capture cancelled — no image was taken.");
          options.onCancel?.();
        } else {
          const message =
            error instanceof Error ? error.message : "Capture failed unexpectedly.";
          setStatus(`Capture failed: ${message}`);
          if (options.onError) options.onError(message);
          else toast(message);
        }
      } finally {
        document.body.classList.remove("capturing");
        document.body.classList.remove("grabbing");
        setProgress(null);
        guidedRef.current = null;
        setBusy(null);
        setBusyUid(null);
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
      extensionDetected: store.extensionDetected,
      extensionVersion: store.extensionVersion,
    });
  };

  /** Live handshake before deciding: stale stamps never route capture. */
  const refreshExtension = async (): Promise<string> => {
    const version = await probeExtensionVersion(300);
    useEverywidthStore
      .getState()
      .setExtensionDetected(Boolean(version), version);
    return version;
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

  const subtitle = (date: Date, methodKind: CaptureMethod) => {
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
    filename?: string;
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
    } else if (methodKind === "extension") {
      const element = input.target?.viewportEl;
      if (!element) throw new Error("That frame is not on the canvas.");
      element.scrollIntoView({ block: "center", behavior: "instant" });
      await nextPaint();
      await new Promise((resolve) => window.setTimeout(resolve, 90));
      document.body.classList.add("grabbing");
      try {
        const captured = await captureWithExtension({
          scope: "visible",
          element,
          iframe: input.target?.iframe ?? null,
          targetUrl: store.url,
          deviceWidth: input.w,
          deviceHeight: input.h,
          shouldCancel: () => cancelRef.current.cancelled,
        });
        canvas = captured.canvas;
        notes = captured.notes;
      } finally {
        document.body.classList.remove("grabbing");
      }
    } else {
      const element = input.target?.viewportEl;
      if (!element) throw new Error("That frame is not on the canvas.");
      element.scrollIntoView({ block: "start", behavior: "instant" });
      await nextPaint();
      await new Promise((resolve) => window.setTimeout(resolve, 90));
      document.body.classList.add("grabbing");
      try {
        const captured = await captureTabRegion(element);
        canvas = captured.canvas;
        notes = captured.notes;
      } finally {
        document.body.classList.remove("grabbing");
      }
    }
    if (labelled) {
      canvas = composeLabelled(canvas, {
        title: `${input.name} — ${input.w} × ${input.h} CSS px`,
        subtitle: subtitle(input.date, methodKind),
        viewportW: input.w,
      });
    }
    return makeItem(
      canvas,
      input.filename ?? frameFilename(input.name, input.w, input.h, input.date),
      {
        kind: "frame",
        device: input.name,
        viewport: { w: input.w, h: input.h },
        url: previewLabel(store.mode, store.url),
        timestamp: input.date.toISOString(),
        method: methodKind,
        labelled,
        notes,
      },
    );
  };

  /** Honest plan for one frame right now (see lib/capture.ts). */
  const capturePlanFor = (
    frame: Pick<Frame, "uid" | "paused">,
    scope: CaptureScope,
  ) => {
    const store = useEverywidthStore.getState();
    return captureSheetPlan({
      paused: Boolean(frame.paused),
      method: method(),
      effectiveMode: effectiveRouterMode(
        store.routerMode,
        store.mode,
        store.routerVerdict.status,
        store.extensionDetected,
      ),
      mode: store.mode,
      tabSupported: tabCaptureSupported(),
      scope,
      extensionDetected: store.extensionDetected,
      extensionVersion: store.extensionVersion,
      allowTabFallback: Boolean(sheetRef.current?.allowTabFallback),
    });
  };

  const defaultSheetFilename = (
    frame: Pick<Frame, "uid" | "spec" | "rotated">,
    scope: CaptureScope,
    format: CaptureFormat = exportSettings.format,
  ) => {
    const store = useEverywidthStore.getState();
    const { w, h, device } = frameDims(frame, store.landscape);
    return deviceCaptureFilename({
      deviceName: device.name,
      w,
      h,
      scope,
      fullHeight: accessibleFramePageHeight(targetsRef.current.get(frame.uid)?.iframe),
      date: new Date(),
      format,
    });
  };

  const closeDeviceCapture = useCallback((returnFocus = true) => {
    const anchor = sheetRef.current?.anchor;
    setSheet(null);
    if (returnFocus) anchor?.focus?.({ preventScroll: true });
  }, []);

  /**
   * Pressing Capture on a device opens its sheet — anchored to that
   * device's Capture button (bottom sheet on phones) — instead of
   * capturing blind. Pressing it again closes the sheet; asking for
   * the other scope switches the recommendation in place.
   */
  const openDeviceCapture = useCallback(
    (
      uid: number,
      requestedScope: CaptureScope = "visible",
      anchor?: HTMLElement | null,
      error: string | null = null,
    ) => {
      if (busy) {
        toast("A capture is already running — cancel it or let it finish.");
        return;
      }
      const store = useEverywidthStore.getState();
      const frame = store.frames.find((f) => f.uid === uid);
      if (!frame) {
        toast("That frame is no longer on the canvas.");
        return;
      }
      const current = sheetRef.current;
      if (current && current.uid === uid && !error) {
        if (current.scope === requestedScope) {
          closeDeviceCapture(true);
          return;
        }
        setSheet({
          ...current,
          scope: requestedScope,
          filename: current.filenameDirty
            ? current.filename
            : defaultSheetFilename(frame, requestedScope),
          focusToken: current.focusToken + 1,
        });
        return;
      }
      setFocusedUid(uid);
      void refreshExtension();
      const resolvedAnchor =
        anchor ??
        document.querySelector<HTMLElement>(`[data-capture-button="${uid}"]`) ??
        (document.activeElement as HTMLElement | null);
      if (resolvedAnchor) {
        const rect = resolvedAnchor.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
          resolvedAnchor.scrollIntoView({ block: "center", behavior: "instant" });
        }
      }
      const plan = capturePlanFor(frame, requestedScope);
      const requestedDisabled =
        requestedScope === "full" ? plan.fullDisabled : plan.visibleDisabled;
      const scope = requestedDisabled ? plan.recommendedScope : requestedScope;
      const { device } = frameDims(frame, store.landscape);
      setSheet({
        uid,
        scope,
        anchor: resolvedAnchor,
        filename: defaultSheetFilename(frame, scope),
        filenameDirty: false,
        error,
        focusToken: (current?.focusToken ?? 0) + 1,
      });
      setStatus(
        error
          ? `Capture ${device.name} didn't finish. Choose visible area or full page to try again.`
          : `Capture ${device.name}: choose visible area or full page.`,
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, closeDeviceCapture, exportSettings.format, setFocusedUid, toast],
  );

  const setSheetScope = (scope: CaptureScope) => {
    setSheet((current) => {
      if (!current || current.scope === scope) return current;
      const frame = useEverywidthStore
        .getState()
        .frames.find((f) => f.uid === current.uid);
      return {
        ...current,
        scope,
        filename:
          frame && !current.filenameDirty
            ? defaultSheetFilename(frame, scope)
            : current.filename,
      };
    });
  };

  const updateExportSettings = (patch: Partial<CaptureExportSettings>) => {
    setExportSettings((current) => ({ ...current, ...patch }));
    if (patch.format) {
      setSheet((current) =>
        current
          ? { ...current, filename: filenameForFormat(current.filename, patch.format!) }
          : current,
      );
    }
  };

  const captureFrame = useCallback(
    (uid: number, anchor?: HTMLElement | null) =>
      openDeviceCapture(uid, lastScope, anchor),
    [openDeviceCapture, lastScope],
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
      if (method() === "tab") {
        toast(
          "Update Everywidth — Preview & Unblock to v0.3.12 for silent capture and the ✏️ Edit image editor (editor edits won't save on close until v0.3.10+; v0.3.12 includes Save & close + the update checker), or use a device Capture button and explicitly choose Chrome tab capture there.",
        );
        return;
      }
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
    filename?: string;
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
    } else if (
      methodKind === "extension" &&
      !(store.mode === "url" && effectiveRouterMode(
        store.routerMode, store.mode, store.routerVerdict.status,
        store.extensionDetected) === "screenshot")
    ) {
      const element = input.target?.viewportEl;
      if (!element) throw new Error("That frame is not on the canvas.");
      element.scrollIntoView({ block: "center", behavior: "instant" });
      await nextPaint();
      await new Promise((resolve) => window.setTimeout(resolve, 90));
      document.body.classList.add("grabbing");
      try {
        const captured = await captureWithExtension({
          scope: "full",
          element,
          iframe: input.target?.iframe ?? null,
          targetUrl: store.url,
          deviceWidth: input.w,
          deviceHeight: input.h,
          shouldCancel: () => cancelRef.current.cancelled,
          onProgress: (p) => setProgress({
            title: `Full page — ${input.name}`,
            segment: p.segment,
            totalSegments: p.totalSegments,
            percent: p.percent,
            message: p.message,
            guided: false,
          }),
        });
        canvas = captured.canvas;
        notes = captured.notes;
        capturedHeight = captured.capturedHeight;
      } finally {
        document.body.classList.remove("grabbing");
      }
    } else {
      const effectiveMode = effectiveRouterMode(
        store.routerMode,
        store.mode,
        store.routerVerdict.status,
        store.extensionDetected,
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
        element.scrollIntoView({ block: "start", behavior: "instant" });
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
              : `Segment ${segments} captured ✓ Next: 1) click inside the frame, ` +
                "2) scroll down about one screen (PageDown), 3) capture the next " +
                "segment. Repeat until the bottom, then Finish & stitch. Browsers " +
                "cannot scroll a cross-origin frame for you, and sticky headers " +
                "repeat per segment. Cancel discards everything and stops sharing.",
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
      input.filename ??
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

  /**
   * Start the capture chosen in the sheet. Progress is anchored to
   * the device (its card/button show Capturing…), cancel discards the
   * image, and failure reopens the same sheet with the reason and the
   * same choice ready to retry — nothing is downloaded on failure.
   */
  const startDeviceCapture = (scope: CaptureScope) => {
    const current = sheetRef.current;
    if (!current) return;
    const store = useEverywidthStore.getState();
    const frame = store.frames.find((f) => f.uid === current.uid);
    if (!frame) {
      closeDeviceCapture(false);
      toast("That frame is no longer on the canvas.");
      return;
    }
    const { w, h, device } = frameDims(frame, store.landscape);
    const anchor = current.anchor;
    // Recompute an untouched default for the scope actually chosen: a
    // fast hover-then-click (or V after hovering full page) must not
    // carry the other scope's filename into the result.
    const filename = filenameForFormat(
      current.filenameDirty
        ? current.filename.trim() || defaultSheetFilename(frame, scope)
        : defaultSheetFilename(frame, scope),
      exportSettings.format,
    );
    const methodKind = method();
    const effectiveMode = effectiveRouterMode(
      store.routerMode,
      store.mode,
      store.routerVerdict.status,
      store.extensionDetected,
    );
    const needsTabPrompt =
      methodKind === "tab" ||
      (store.mode === "url" && effectiveMode === "screenshot");
    if (needsTabPrompt && !current.allowTabFallback) {
      // Never fall through to the screen-share prompt silently: the
      // sheet's Update-extension state (or its explicit Chrome tab
      // capture choice) is the only way forward.
      toast(
        store.extensionDetected
          ? `Update Everywidth extension (detected v${store.extensionVersion || "old"}) to v0.3.12 for silent capture and the ✏️ Edit image editor — editor edits won't save on close until v0.3.10+, and v0.3.12 includes Save & close + the update checker — or explicitly choose Chrome tab capture in the sheet.`
          : "Get Everywidth — Preview & Unblock v0.3.12 for silent capture and the ✏️ Edit image editor with Save & close — or explicitly choose Chrome tab capture in the sheet.",
      );
      return;
    }
    setLastScope(scope);
    if (methodKind === "tab") setTabPromptSeen(true);
    setSheet(null);
    void run(
      scope === "full" ? `full page ${device.name}` : device.name,
      async () => {
        setProgress({
          title: `Capturing ${device.name}`,
          segment: 0,
          totalSegments: 0,
          percent: 45,
          guided: false,
          message: frame.paused
            ? "Saving the labelled paused placeholder…"
            : effectiveMode === "screenshot" && store.mode === "url"
              ? "Chrome will ask to share a tab — pick the original site's tab. Sharing stops when you finish or cancel; cancelling the prompt captures nothing."
              : methodKind === "extension"
                ? scope === "full"
                  ? `Extension is scrolling ${device.name} and stitching — no screen-share prompt.`
                  : `Capturing ${device.name} with the extension — no screen-share prompt.`
                : methodKind === "tab"
                  ? scope === "full"
                  ? `Chrome asks once — Allow this tab, scroll ${device.name} segment by segment, sharing stops when you finish.`
                  : `Chrome asks once — Allow this tab, Everywidth crops to ${device.name}, sharing stops.`
                : scope === "full"
                  ? "Auto-scrolling and stitching…"
                  : "Rendering this frame…",
        });
        const input = {
          name: device.name,
          w,
          h,
          paused: Boolean(frame.paused),
          target: targetsRef.current.get(frame.uid),
          date: new Date(),
          filename,
        };
        const item =
          scope === "full"
            ? await produceFullPageItem(input)
            : await produceFrameItem(input);
        setProgress({
          title: `Capturing ${device.name}`,
          segment: 0,
          totalSegments: 0,
          percent: 92,
          guided: false,
          message: "Preparing preview…",
        });
        return {
          title:
            scope === "full"
              ? `Full-page capture — ${device.name}`
              : `Capture — ${device.name}`,
          items: [item],
        };
      },
      () => openDeviceCapture(frame.uid, scope, anchor),
      {
        invoker: anchor,
        deviceUid: frame.uid,
        progress: {
          title: `Capturing ${device.name}`,
          segment: 0,
          totalSegments: 0,
          percent: 12,
          guided: false,
          message: `${scope === "full" ? "Full page" : "Visible area"} · ${captureFormatLabel(exportSettings.format)} · ${filename}`,
        },
        onError: (message) => openDeviceCapture(frame.uid, scope, anchor, message),
        onCancel: () =>
          openDeviceCapture(
            frame.uid,
            scope,
            anchor,
            methodKind === "tab"
              ? "Cancelled — nothing was captured or downloaded. Chrome asks permission every time without the Everywidth extension; choose again to retry, or update Everywidth — Preview & Unblock for silent capture."
              : "Cancelled — nothing was captured or downloaded. Choose again to retry.",
          ),
      },
    );
  };

  const captureFullPage = useCallback(
    (uid: number, anchor?: HTMLElement | null) =>
      openDeviceCapture(uid, "full", anchor),
    [openDeviceCapture],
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
        "Full-page capture for every frame needs rendered frames or Everywidth — Preview & Unblock v0.3.12. Without it, use guided full-page capture one frame at a time.",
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
    if (method() === "tab") {
      toast(
        "Update Everywidth — Preview & Unblock to v0.3.12 for silent capture. Chrome tab capture is only in a device sheet, after you explicitly choose it.",
      );
      captureFocused();
      return;
    }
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
          document.body.classList.add("grabbing");
          const captured = methodKind === "extension"
            ? await captureWithExtension({
                scope: "visible", element: shell, iframe: null,
                targetUrl: store.url, deviceWidth: shell.clientWidth,
                deviceHeight: shell.clientHeight,
                shouldCancel: () => cancelRef.current.cancelled,
              }).finally(() => document.body.classList.remove("grabbing"))
            : await captureTabRegion(shell);
          canvas = captured.canvas;
          notes = [
            ...captured.notes,
            methodKind === "extension"
              ? "Extension canvas capture is the visible workspace cropped in the extension — frames below the fold are not in the image. Zoom out, or capture frames individually."
              : "Cross-origin canvas capture is the visible tab area cropped to the canvas — frames below the fold are not in the image. Zoom out, or capture frames individually.",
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
        "A contact sheet needs rendered frames or Everywidth — Preview & Unblock v0.3.12. Update the extension, or capture cross-origin frames one by one.",
      );
      captureFocused();
      return;
    }
    void run(
      "contact sheet",
      async () => {
        const date = new Date();
        const methodKind = method();
        const rendered = methodKind === "extension"
          ? await Promise.all([]).then(async () => {
              const entries = [];
              for (const frame of store.frames) {
                const { w, h, device } = frameDims(frame, store.landscape);
                const item = await produceFrameItem({
                  name: device.name, w, h, paused: Boolean(frame.paused),
                  target: targetsRef.current.get(frame.uid), date,
                });
                entries.push({ name: device.name, w, h, canvas: item.canvas,
                  notes: item.metadata.notes,
                  target: targetsRef.current.get(frame.uid) });
              }
              return entries;
            })
          : await renderAllFrames(date);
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
            subtitle: subtitle(date, methodKind),
            viewportW: null,
          });
        }
        const item = await makeItem(canvas, canvasFilename(date), {
          kind: "contact-sheet",
          device: `All frames (${rendered.length})`,
          viewport: null,
          url: previewLabel(store.mode, store.url),
          timestamp: date.toISOString(),
          method: methodKind,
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
        "Individual images for a cross-origin site need Everywidth — Preview & Unblock v0.3.12 for silent capture, or one tab-capture permission per frame. Use each frame's Capture button.",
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
        return { title: `Capture — ${items.length} individual images`, items };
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
    busyUid,
    sheetUid: sheet?.uid ?? null,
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
      {sheet && (
        <DeviceCaptureSheet
          sheet={sheet}
          target={targetsRef.current.get(sheet.uid)}
          exportSettings={exportSettings}
          onExportSettingsChange={updateExportSettings}
          labelled={labelled}
          onLabelledChange={setLabelled}
          onScopeChange={setSheetScope}
          onFilenameChange={(filename) =>
            setSheet((current) =>
              current ? { ...current, filename, filenameDirty: true } : current,
            )
          }
          onClose={closeDeviceCapture}
          onStart={startDeviceCapture}
          onResume={() => {
            const uid = sheet.uid;
            const frame = useEverywidthStore
              .getState()
              .frames.find((f) => f.uid === uid);
            closeDeviceCapture(true);
            if (frame?.paused) {
              togglePause(uid);
              const { device } = frameDims(
                frame,
                useEverywidthStore.getState().landscape,
              );
              toast(`${device.name} resuming — capture again once it has loaded.`);
            }
          }}
          onAllowTabFallback={() =>
            setSheet((current) =>
              current ? { ...current, allowTabFallback: true } : current,
            )
          }
          onUseScreenshot={() => {
            setRouterMode("screenshot");
            setSheetScope("full");
            toast("Screenshot mode — guided capture still needs your explicit Chrome tab choice in the sheet.");
          }}
        />
      )}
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
                  I&apos;ve scrolled — capture segment {progress.segment + 1}
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => guidedRef.current?.("finish")}
                >
                  Finish &amp; stitch {progress.segment} segment
                  {progress.segment === 1 ? "" : "s"}
                </button>
              </>
            )}
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                cancelRef.current.cancelled = true;
                guidedRef.current?.("cancel");
                setProgress((current) =>
                  current
                    ? {
                        ...current,
                        message:
                          "Cancelling — finishing the current step, then discarding it. No image will be saved.",
                      }
                    : current,
                );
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
          // While the editor is open, Escape/backdrop close the
          // editor first — closing SAVES its edits onto the capture
          // result (v0.3.10), it never discards them.
          if (dialogRef.current?.querySelector(".capture-editor")) {
            window.dispatchEvent(new Event("ew-capture-editor-back"));
          } else {
            closeResult();
          }
        }}
        onClick={(event) => {
          if (event.target !== dialogRef.current) return;
          if (dialogRef.current?.querySelector(".capture-editor")) {
            window.dispatchEvent(new Event("ew-capture-editor-back"));
          } else {
            closeResult();
          }
        }}
      >
        {result && (
          <CapturePreview
            key={result.items
              .map((item) => `${item.metadata.timestamp}-${item.filename}`)
              .join("|")}
            result={result}
            exportSettings={exportSettings}
            onExportSettingsChange={updateExportSettings}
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

/**
 * Per-device capture sheet. Anchored to that device's Capture button
 * on desktop (viewport-clamped, flips above when space below is
 * short); a bottom sheet on phones. One decision up front — visible
 * or full page, each with size + output estimate + honest method —
 * with format/scale/quality/filename/labels collapsed underneath.
 */
function DeviceCaptureSheet({
  sheet,
  target,
  exportSettings,
  onExportSettingsChange,
  labelled,
  onLabelledChange,
  onScopeChange,
  onFilenameChange,
  onClose,
  onStart,
  onResume,
  onUseScreenshot,
  onAllowTabFallback,
}: {
  sheet: DeviceCaptureSheetState;
  target: CaptureTarget | undefined;
  exportSettings: CaptureExportSettings;
  onExportSettingsChange: (patch: Partial<CaptureExportSettings>) => void;
  labelled: boolean;
  onLabelledChange: (value: boolean) => void;
  onScopeChange: (scope: CaptureScope) => void;
  onFilenameChange: (filename: string) => void;
  onClose: (returnFocus?: boolean) => void;
  onStart: (scope: CaptureScope) => void;
  onResume: () => void;
  onUseScreenshot: () => void;
  onAllowTabFallback: () => void;
}) {
  const frames = useEverywidthStore((s) => s.frames);
  const landscape = useEverywidthStore((s) => s.landscape);
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const frame = frames.find((f) => f.uid === sheet.uid);
  const dims = frame
    ? frameDims(frame, landscape)
    : { w: 390, h: 844, device: { name: "Device", dpr: 1, kind: "phone" as const } };
  const { w, h, device } = dims;
  const methodKind =
    typeof window === "undefined"
      ? "render"
      : decideCaptureMethod({ mode, url, pageOrigin: window.location.origin,
          extensionDetected, extensionVersion });
  const effectiveMode = effectiveRouterMode(
    routerMode,
    mode,
    verdictStatus,
    extensionDetected,
  );
  const plan = captureSheetPlan({
    paused: Boolean(frame?.paused),
    method: methodKind,
    effectiveMode,
    mode,
    tabSupported: tabCaptureSupported(),
    scope: sheet.scope,
    extensionDetected,
    extensionVersion,
    allowTabFallback: Boolean(sheet.allowTabFallback),
  });
  const fullHeight =
    methodKind === "render" && !frame?.paused
      ? accessibleFramePageHeight(target?.iframe)
      : null;
  const visibleEstimate = estimateCaptureOutput({
    w,
    h,
    scope: "visible",
    method: methodKind,
    format: exportSettings.format,
    scale: exportSettings.scale,
  });
  const fullEstimate = estimateCaptureOutput({
    w,
    h,
    scope: "full",
    fullHeight,
    method: methodKind,
    format: exportSettings.format,
    scale: exportSettings.scale,
  });

  const sheetRef = useRef<HTMLElement>(null);
  const openedAtRef = useRef(Date.now());
  const visibleRef = useRef<HTMLButtonElement>(null);
  const fullRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const position = useCallback(() => {
    const el = sheetRef.current;
    if (!el) return;
    if (window.innerWidth <= 560) {
      setStyle({ visibility: "visible" });
      return;
    }
    const viewport = {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: document.documentElement.clientHeight || window.innerHeight,
    };
    const width = Math.min(392, Math.max(0, viewport.width - 24));
    el.style.width = `${width}px`;
    const height = el.scrollHeight + (el.offsetHeight - el.clientHeight);
    const anchor = sheet.anchor?.getBoundingClientRect();
    const pos = computePopoverPosition(
      anchor
        ? { left: anchor.right - width, top: anchor.top, bottom: anchor.bottom }
        : { left: viewport.width - width - 12, top: 12, bottom: 12 },
      viewport,
      { width: 392, height },
    );
    setStyle({
      left: pos.left,
      top: pos.top,
      width: pos.width,
      maxHeight: pos.maxHeight,
      visibility: "visible",
    });
  }, [sheet.anchor]);

  useLayoutEffect(() => {
    position();
    const raf = requestAnimationFrame(position);
    return () => cancelAnimationFrame(raf);
  }, [position, sheet.scope, optionsOpen]);

  // Focus the recommended choice on open/reopen (not on hover scope
  // changes, which would fight the pointer).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const preferred =
        sheet.scope === "full" ? fullRef.current : visibleRef.current;
      if (preferred && !preferred.disabled) preferred.focus({ preventScroll: true });
      else if (fullRef.current && !fullRef.current.disabled)
        fullRef.current.focus({ preventScroll: true });
      else closeRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet.focusToken]);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      const el = sheetRef.current;
      if (!el || el.contains(event.target as Node)) return;
      if (sheet.anchor?.contains(event.target as Node)) return;
      onClose(false);
    };
    const onScroll = (event: Event) => {
      const el = sheetRef.current;
      if (!el || el.contains(event.target as Node)) return;
      const rect = sheet.anchor?.getBoundingClientRect();
      if (rect && (rect.bottom < 0 || rect.top > window.innerHeight)) {
        // Opening from ⌘K/menu scrolls the device into view; the first
        // scroll events of that journey must not dismiss the sheet.
        if (Date.now() - openedAtRef.current < 900) {
          position();
          return;
        }
        onClose(false);
        return;
      }
      position();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", position);
    window.addEventListener("orientationchange", position);
    window.visualViewport?.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("orientationchange", position);
      window.visualViewport?.removeEventListener("resize", position);
    };
  }, [onClose, position, sheet.anchor]);

  if (!frame) return null;

  const startIfEnabled = (scope: CaptureScope) => {
    if (scope === "full" ? plan.fullDisabled : plan.visibleDisabled) return;
    onStart(scope);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
      return;
    }
    const targetEl = event.target as HTMLElement;
    const typing = Boolean(targetEl.closest("input, select, textarea"));
    if (!typing && (event.key === "v" || event.key === "V")) {
      event.preventDefault();
      startIfEnabled("visible");
      return;
    }
    if (!typing && (event.key === "f" || event.key === "F")) {
      event.preventDefault();
      startIfEnabled("full");
      return;
    }
    if (
      event.key === "Enter" &&
      !targetEl.closest("button, a, select, summary")
    ) {
      event.preventDefault();
      startIfEnabled(sheet.scope);
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = Array.from(
      sheetRef.current?.querySelectorAll<HTMLElement>(
        "button, input, select, a, summary",
      ) ?? [],
    ).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // One calm line up front; the technical why sits collapsed.
  const note: { line: ReactNode; why?: ReactNode } = (() => {
    switch (plan.note) {
      case "paused":
        return { line: <><b>Paused frame</b> — resume it, let it load, then capture.</> };
      case "proxy":
        return { line: <><b>Nothing to capture in proxy mode</b> — use Screenshot guided capture, or Live / Extension.</> };
      case "screenshot":
        return {
          line: <><b>Guided capture chosen:</b> Chrome asks once — <b>Allow</b> this tab, scroll, Everywidth stitches, sharing stops.</>,
          why: <>This frame is a placeholder, not the live site, so the visible area is never captured as if it were the page. Guided full page shares the original tab segment by segment and is labelled guided, not an exact device viewport. No web page can screenshot another site silently — that permission cannot be bypassed.</>,
        };
      case "unsupported":
        return {
          line: <><b>Can&apos;t capture here</b> — this browser has no tab capture. Open the original, or try desktop Chrome/Edge.</>,
          why: <>Cross-origin sites cannot be screenshotted silently by any web page, and this browser (common on mobile) offers no tab-capture API. Alternatives: your device screenshot on the original, desktop Chrome/Edge, or the demo / a same-origin page, which renders directly with no prompt.</>,
        };
      case "extension-update":
        return {
          line: <><b>Update Everywidth extension</b>{extensionVersion ? <> (detected v{extensionVersion})</> : null} — v0.3.12 captures silently (no screen-share prompt) and its capture page has the ✏️ Edit image editor (annotate, crop, blur/redact) with explicit Save & close and an update checker. Editor edits won&apos;t save on close until v0.3.10+ — older installs lose edits from the preview when the editor closes. Reload the extension, then this tab if it was already open.</>,
          why: <>Older versions unblock sites but cannot capture devices. Chrome also leaves the old copy running in tabs that were open during an update, so this tab can still report the old version until it reloads. Everywidth will not fall back to Chrome tab sharing unless you explicitly choose it below.</>,
        };
      case "extension-absent":
        return {
          line: <><b>Get Everywidth — Preview &amp; Unblock v0.3.12</b> — silent capture, no screen-share prompt, editor with Save &amp; close and an update checker.</>,
          why: <>A web page cannot screenshot a cross-origin frame silently. The extension can, locally, and crops to this device before anything returns to the page. Everywidth will not use Chrome tab sharing unless you explicitly choose it below.</>,
        };
      case "extension-full":
        return { line: <><b>Extension capture</b> — silent, no screen-share prompt.</> };
      case "extension-visible":
        return { line: <><b>Extension capture</b> — silent, no screen-share prompt.</> };
      case "render-full":
        return { line: <><b>Exact render</b> — no permission prompt.</> };
      case "render-visible":
        return { line: <><b>Exact render</b> — no permission prompt.</> };
      case "tab-full":
        return {
          line: <><b>Chrome tab capture chosen:</b> Chrome asks once — <b>Allow</b> this tab, scroll screen by screen, Everywidth crops to this device and stops.</>,
          why: <>No web page can screenshot or scroll a cross-origin frame silently, and Chrome&apos;s prompt cannot be bypassed — it asks once per capture. Only this device frame is kept, nothing is uploaded, and sharing stops when you finish or cancel. Sticky headers repeat per segment. Alternatives: update Everywidth — Preview & Unblock to v0.3.12 for silent extension capture, open the original, or capture the demo / a same-origin page.</>,
        };
      default:
        return {
          line: <><b>Chrome tab capture chosen:</b> Chrome asks once — <b>Allow</b> this tab, Everywidth crops to this device, sharing stops.</>,
          why: <>No web page can silently screenshot a cross-origin frame, and Chrome&apos;s prompt cannot be bypassed — it asks once per capture. Only this device frame is kept, the rest is discarded, nothing is uploaded. Only the part visible in the tab is captured, so focus or zoom out if the frame is cut off. Alternatives: update Everywidth — Preview & Unblock to v0.3.12 for silent extension capture, open the original, or capture the demo / a same-origin page.</>,
        };
    }
  })();

  /* Detected-but-old extension (v0.3.11/v0.3.12 guidance): silent capture
     works from v0.3.5, but editor edits only save on close from
     v0.3.10 — a v0.3.9 install must hear that here, before it
     annotates on the extension capture page and loses the marks. */
  const updateAdvice = extensionDetected
    ? extensionUpdateAdvice(extensionVersion)
    : "current";
  const updateMessage = extensionDetected
    ? extensionUpdateMessage(extensionVersion)
    : null;

  const visibleHint = plan.note === "screenshot" ? "Placeholder — not the live site" : "What you see now";
  const fullHint = methodKind === "render" || methodKind === "extension" ? "Auto-scroll + stitch" : "Guided scroll + stitch";

  const choiceClass = (scope: CaptureScope) =>
    `dc-choice${sheet.scope === scope ? " primary" : ""}${
      plan.recommendedScope === scope ? " is-recommended" : ""
    }`;
  const canWebp = webpSupported();

  return (
    <section
      ref={sheetRef}
      className="device-capture"
      id="device-capture-sheet"
      role="dialog"
      aria-modal="false"
      aria-labelledby="device-capture-title"
      aria-describedby="device-capture-note"
      style={style}
      onKeyDown={onKeyDown}
    >
      <div className="dc-head">
        <div>
          <h2 id="device-capture-title">{device.name}</h2>
          <p>{w} × {h}</p>
        </div>
        <button
          type="button"
          ref={closeRef}
          className="btn ghost small dc-close"
          aria-label="Close capture options"
          onClick={() => onClose(true)}
        >
          ✕
        </button>
      </div>

      {sheet.error && (
        <div className="dc-error" role="alert">
          <b>Capture didn&apos;t finish.</b> {sheet.error} Adjust the options and try
          again — nothing was downloaded.
        </div>
      )}

      <div className="dc-choices" role="group" aria-label="What to capture">
        <button
          type="button"
          ref={visibleRef}
          className={choiceClass("visible")}
          disabled={plan.visibleDisabled}
          aria-label={`${plan.visibleLabel} — ${device.name}`}
          onMouseEnter={() => !plan.visibleDisabled && onScopeChange("visible")}
          onFocus={() => !plan.visibleDisabled && onScopeChange("visible")}
          onClick={() => startIfEnabled("visible")}
        >
          <strong>{plan.visibleLabel}</strong>
          <small>{visibleHint}</small>
        </button>
        <button
          type="button"
          ref={fullRef}
          className={choiceClass("full")}
          disabled={plan.fullDisabled}
          aria-label={`${plan.fullLabel} — ${device.name}`}
          onMouseEnter={() => !plan.fullDisabled && onScopeChange("full")}
          onFocus={() => !plan.fullDisabled && onScopeChange("full")}
          onClick={() => startIfEnabled("full")}
        >
          <strong>{plan.fullLabel}</strong>
          <small>{fullHint}</small>
        </button>
      </div>

      <p
        className={`dc-note${plan.tone !== "ok" ? " warn" : ""}`}
        id="device-capture-note"
      >
        {note.line}
      </p>
      {updateMessage && (
        <div
          className={`dc-update-warning${
            updateAdvice === "edits-wont-save" ? " is-strong" : ""
          }`}
          role="alert"
        >
          <p>
            <b>⚠ {updateMessage}</b>
          </p>
          <p className="dc-update-links">
            <a href="/help#install">Update extension in Help</a>
            {" · "}
            <a href={EXTENSION_RELEASE_URL} target="_blank" rel="noreferrer">
              GitHub Release v0.3.12 ↗
            </a>
          </p>
        </div>
      )}
      {note.why && (
        <details className="dc-why">
          <summary>Why permission?</summary>
          <p>{note.why}</p>
        </details>
      )}

      <details
        className="dc-options"
        open={optionsOpen}
        onToggle={(event) => setOptionsOpen(event.currentTarget.open)}
      >
        <summary>
          Export options · {captureFormatLabel(exportSettings.format)} ·{" "}
          {exportSettings.scale}×
          {exportSettings.format === "png"
            ? ""
            : ` · quality ${exportSettings.quality}%`}{" "}
          · {labelled ? "Labelled" : "Clean"}
        </summary>
        <div className="dc-options-body">
          <div className="dc-grid">
            <label>
              Format
              <select
                value={exportSettings.format}
                onChange={(event) =>
                  onExportSettingsChange({
                    format: event.target.value as CaptureFormat,
                  })
                }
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
              Scale
              <select
                value={exportSettings.scale}
                onChange={(event) =>
                  onExportSettingsChange({
                    scale: Number(event.target.value) as 1 | 2,
                  })
                }
              >
                <option value={2}>2× (source max)</option>
                <option value={1}>1×</option>
              </select>
            </label>
            {exportSettings.format === "pdf" && (
              <label>
                PDF pages
                <select
                  value={exportSettings.pdfMode}
                  onChange={(event) =>
                    onExportSettingsChange({
                      pdfMode: event.target.value as PdfMode,
                    })
                  }
                >
                  <option value="single">Single tall page</option>
                  <option value="a4">Paginated A4</option>
                  <option value="letter">Paginated Letter</option>
                </select>
              </label>
            )}
            {(exportSettings.format === "jpeg" ||
              exportSettings.format === "pdf") && (
              <label>
                Background
                <select
                  value={exportSettings.background}
                  onChange={(event) =>
                    onExportSettingsChange({ background: event.target.value })
                  }
                >
                  <option value="#ffffff">White</option>
                  <option value="#171225">Deep plum</option>
                  <option value="#000000">Black</option>
                </select>
              </label>
            )}
          </div>
          {exportSettings.format !== "png" && (
            <div className="dc-quality">
              <label htmlFor="dc-quality">Quality</label>
              <input
                id="dc-quality"
                type="range"
                min={50}
                max={100}
                step={1}
                value={exportSettings.quality}
                onChange={(event) =>
                  onExportSettingsChange({ quality: Number(event.target.value) })
                }
              />
              <output>{exportSettings.quality}%</output>
            </div>
          )}
          <label className="dc-file">
            Filename
            <input
              type="text"
              value={sheet.filename}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onFilenameChange(event.target.value)}
            />
          </label>
          <div className="dc-grid">
            <label>
              Labels
              <select
                value={labelled ? "labelled" : "clean"}
                onChange={(event) =>
                  onLabelledChange(event.target.value === "labelled")
                }
              >
                <option value="labelled">Labelled</option>
                <option value="clean">Clean</option>
              </select>
            </label>
            <p className="dc-est">
              {(sheet.scope === "full" ? fullEstimate : visibleEstimate).label}
            </p>
          </div>
        </div>
      </details>

      {(frame.paused || plan.note === "proxy" || plan.tone === "bad" ||
        plan.note === "extension-update" || plan.note === "extension-absent") && (
        <div className="dc-secondary">
          {frame.paused && <button type="button" className="btn" onClick={onResume}>Resume frame</button>}
          {plan.note === "proxy" && <button type="button" className="btn" onClick={onUseScreenshot}>Use Screenshot instead</button>}
          {(plan.note === "extension-update" || plan.note === "extension-absent") && (
            <>
              <a className="btn primary" href="/help#install">
                {plan.note === "extension-update" ? "Update Everywidth extension" : "Get Everywidth extension"}
              </a>
              <button type="button" className="btn ghost" onClick={onAllowTabFallback}>
                Use Chrome tab capture instead
              </button>
            </>
          )}
          {plan.tone === "bad" && mode === "url" && url && <a className="btn" href={url} target="_blank" rel="noreferrer">Open original ↗</a>}
        </div>
      )}
    </section>
  );
}

function CapturePreview({
  result,
  exportSettings,
  onExportSettingsChange,
  onClose,
  onRetake,
}: {
  result: CaptureResult;
  exportSettings: CaptureExportSettings;
  onExportSettingsChange: (patch: Partial<CaptureExportSettings>) => void;
  onClose: () => void;
  onRetake: () => void;
}) {
  const { toast, confirm } = useToasts();
  /* Editor docs (v0.3.10): closing the editor saves annotations +
     crop onto this capture. The doc is vector JSON bound to the
     capture identity (autosaved to sessionStorage, never a rendered
     image — tall captures stay quota-safe); the composite preview
     below is rendered on demand as an object URL. A new/replaced
     capture has a different identity and inherits nothing. */
  const identities = useMemo(
    () =>
      result.items.map((item) =>
        captureIdentityFor({
          url: item.metadata.url,
          device: item.metadata.device,
          kind: item.metadata.kind,
          timestamp: Date.parse(item.metadata.timestamp) || 0,
          imageW: item.canvas.width,
          imageH: item.canvas.height,
          filename: item.filename,
        }),
      ),
    [result],
  );
  const [editorDocs, setEditorDocs] = useState<
    Record<string, EditorDocBundle>
  >(() => {
    const initial: Record<string, EditorDocBundle> = {};
    for (const id of identities) {
      const doc = loadEditorDoc(id);
      if (doc) initial[id] = doc;
    }
    return initial;
  });
  const [editedPreview, setEditedPreview] = useState<
    Record<string, { url: string; updatedAt: number }>
  >({});
  const editedPreviewRef = useRef(editedPreview);
  editedPreviewRef.current = editedPreview;
  useEffect(
    () => () => {
      for (const entry of Object.values(editedPreviewRef.current)) {
        URL.revokeObjectURL(entry.url);
      }
    },
    [],
  );
  const [filenames, setFilenames] = useState(() =>
    Object.fromEntries(result.items.map((item, i) => [i, item.filename])),
  );
  const [copied, setCopied] = useState<number | null>(null);
  const [shared, setShared] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  // Device mockup alternative per visible item: Plain screenshot |
  // Device mockup. Full-page results stay plain (no tabs, templates,
  // backgrounds or Download both).
  const [mockupView, setMockupView] = useState<Record<number, boolean>>({});
  const [mockupTemplate, setMockupTemplate] = useState<Record<number, MockupTemplate>>({});
  const [mockupBg, setMockupBg] = useState<Record<number, MockupBackground>>({});
  const [mockupPreview, setMockupPreview] = useState<Record<number, string>>({});
  // Item open in the local editor (issue #74), or null for the result.
  const [editing, setEditing] = useState<number | null>(null);
  const { format, quality, scale, pdfMode, background } = exportSettings;
  const canCopy = imageClipboardSupported();
  const canWebp = webpSupported();
  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const exportName = (i: number) =>
    filenameForFormat(filenames[i] || result.items[i].filename, format);
  const mockupName = (i: number) => mockupFilename(exportName(i));
  const mockupEligible = (item: CaptureItem) =>
    isMockupEligible({
      kind: item.metadata.kind,
      viewport: item.metadata.viewport,
    });
  const templateFor = (i: number): MockupTemplate =>
    mockupTemplate[i] ??
    autoMockupTemplate({
      deviceName: result.items[i].metadata.device,
      w: result.items[i].metadata.viewport?.w ?? result.items[i].canvas.width,
      h: result.items[i].metadata.viewport?.h ?? result.items[i].canvas.height,
    });
  const bgFor = (i: number): MockupBackground => mockupBg[i] ?? "transparent";
  const docFor = (i: number) => editorDocs[identities[i]] ?? null;
  const hasEdits = (i: number) => bundleHasEdits(docFor(i));
  const editedExportName = (i: number) => {
    const doc = docFor(i);
    const base = editedFilename(exportName(i));
    return doc?.mockup.on ? mockupFilename(base) : base;
  };
  /** Flatten the saved doc on demand. includeEditorMockup=false gives
      annotations+crop only, so the preview's own Device mockup tab
      never double-frames an editor mockup. */
  const editedCanvasFor = (i: number, includeEditorMockup = true) => {
    const item = result.items[i];
    const doc = docFor(i);
    if (!doc) return item.canvas;
    const edited = renderEditedCanvas(item.canvas, doc.state);
    if (
      includeEditorMockup &&
      doc.mockup.on &&
      editorMockupAllowed({
        kind: item.metadata.kind,
        viewport: item.metadata.viewport,
        crop: doc.state.crop,
        imageW: item.canvas.width,
        imageH: item.canvas.height,
      })
    ) {
      let urlLabel: string | undefined;
      try { urlLabel = new URL(item.metadata.url).host; } catch { urlLabel = undefined; }
      return composeMockup({
        source: edited,
        template: doc.mockup.template ?? templateFor(i),
        background: doc.mockup.background,
        urlLabel,
      });
    }
    return edited;
  };
  const mockupCanvas = (i: number) => {
    const item = result.items[i];
    let urlLabel: string | undefined;
    try { urlLabel = new URL(item.metadata.url).host; } catch { urlLabel = undefined; }
    return composeMockup({
      // The mockup frames the edited/crop image when edits exist.
      source: hasEdits(i) ? editedCanvasFor(i, false) : item.canvas,
      template: templateFor(i),
      background: bgFor(i),
      urlLabel,
    });
  };
  const handleDocChange = (i: number, bundle: EditorDocBundle) => {
    saveEditorDoc(bundle);
    setEditorDocs((current) => {
      const existing = current[identities[i]];
      const strip = (b: EditorDocBundle) =>
        JSON.stringify({ ...b, updatedAt: 0 });
      if (existing && strip(existing) === strip(bundle)) return current;
      return { ...current, [identities[i]]: bundle };
    });
  };
  const discardEdits = async (i: number) => {
    const ok = await confirm({
      title: "Discard edits?",
      body: "Your annotations, crop and mockup choice for this capture will be removed. The original capture is unchanged. This cannot be undone.",
      confirmLabel: "Discard edits",
    });
    if (!ok) return;
    clearEditorDoc(identities[i]);
    setEditorDocs((current) => {
      const next = { ...current };
      delete next[identities[i]];
      return next;
    });
    setEditedPreview((current) => {
      const entry = current[identities[i]];
      if (entry) URL.revokeObjectURL(entry.url);
      const next = { ...current };
      delete next[identities[i]];
      return next;
    });
    toast("Edits discarded — the original capture is shown again.");
  };
  // Live mockup preview whenever template/background changes.
  useEffect(() => {
    const next: Record<number, string> = {};
    result.items.forEach((item, i) => {
      if (mockupEligible(item)) {
        try { next[i] = mockupCanvas(i).toDataURL("image/png"); } catch { /* preview optional */ }
      }
    });
    setMockupPreview(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mockupTemplate, mockupBg, result, editorDocs]);

  /* Closed-state preview shows the edited composite, rendered on
     demand from the saved doc as an object URL (downscaled only for
     display; downloads flatten at full resolution). Nothing rendered
     is stored, so a 2606x16384 capture cannot blow storage quota. */
  useEffect(() => {
    if (editing !== null) return;
    let cancelled = false;
    result.items.forEach((item, i) => {
      const doc = editorDocs[identities[i]];
      if (!bundleHasEdits(doc)) return;
      const existing = editedPreviewRef.current[identities[i]];
      if (existing && existing.updatedAt >= (doc?.updatedAt ?? 0)) return;
      try {
        const full = editedCanvasFor(i);
        const scale = Math.min(
          1,
          8192 / Math.max(full.width, full.height),
          Math.sqrt(16_000_000 / Math.max(1, full.width * full.height)),
        );
        let canvas = full;
        if (scale < 1) {
          canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(full.width * scale));
          canvas.height = Math.max(1, Math.round(full.height * scale));
          canvas.getContext("2d")?.drawImage(full, 0, 0, canvas.width, canvas.height);
        }
        void canvasToBlob(canvas).then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          setEditedPreview((current) => {
            const old = current[identities[i]];
            if (old) URL.revokeObjectURL(old.url);
            return {
              ...current,
              [identities[i]]: { url, updatedAt: doc?.updatedAt ?? Date.now() },
            };
          });
        }).catch(() => { /* preview falls back to the original */ });
      } catch { /* preview optional; download still flattens the doc */ }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorDocs, editing, result]);

  /** Resize to the chosen scale (never upscale past the source). */
  const exportCanvas = (item: CaptureItem, canvas: HTMLCanvasElement = item.canvas) => {
    const cssW = item.metadata.viewport?.w;
    const targetW = cssW
      ? Math.min(canvas.width, cssW * scale)
      : scale === 2
        ? canvas.width
        : Math.round(canvas.width / 2);
    return resizeCanvasToWidth(canvas, targetW);
  };

  const exportBlob = (item: CaptureItem) =>
    canvasToFormatBlob(exportCanvas(item), format, {
      quality: quality / 100,
      background,
      pdfMode,
    });

  const editedExportBlob = (i: number) =>
    canvasToFormatBlob(exportCanvas(result.items[i], editedCanvasFor(i)), format, {
      quality: quality / 100,
      background:
        docFor(i)?.mockup.on && docFor(i)?.mockup.background === "light"
          ? "#ffffff"
          : docFor(i)?.mockup.on && docFor(i)?.mockup.background === "plum"
            ? "#171225"
            : background,
      pdfMode,
    });

  const mockupBlob = (i: number) =>
    canvasToFormatBlob(mockupCanvas(i), format, {
      quality: quality / 100,
      background: bgFor(i) === "light" ? "#ffffff" : bgFor(i) === "plum" ? "#171225" : background,
      pdfMode,
    });

  const downloadMockup = async (i: number, both = false) => {
    setBusyAction(both ? `both-${i}` : `mockup-${i}`);
    try {
      downloadBlob(await mockupBlob(i), mockupName(i));
      if (both) {
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        if (hasEdits(i)) {
          downloadBlob(await editedExportBlob(i), editedExportName(i));
        } else {
          downloadBlob(await exportBlob(result.items[i]), exportName(i));
        }
        toast(`Downloading mockup + plain screenshot`);
      } else {
        toast(`Downloading ${mockupName(i)}`);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setBusyAction(null);
    }
  };

  const downloadItem = async (i: number, original = false) => {
    setBusyAction(original ? `download-original-${i}` : `download-${i}`);
    try {
      if (hasEdits(i) && !original) {
        downloadBlob(await editedExportBlob(i), editedExportName(i));
        toast(`Downloading ${editedExportName(i)}`);
      } else {
        downloadBlob(await exportBlob(result.items[i]), exportName(i));
        toast(`Downloading ${exportName(i)}`);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setBusyAction(null);
    }
  };

  const shareItem = async (i: number) => {
    setBusyAction(`share-${i}`);
    try {
      const useMockup = mockupView[i] && mockupEligible(result.items[i]);
      const blob = useMockup
        ? await mockupBlob(i)
        : hasEdits(i)
          ? await editedExportBlob(i)
          : await exportBlob(result.items[i]);
      const name = useMockup
        ? mockupName(i)
        : hasEdits(i)
          ? editedExportName(i)
          : exportName(i);
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        throw new Error("This browser cannot share files — download or copy instead.");
      }
      await navigator.share({ files: [file], title: name });
      setShared(i);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        toast(
          error instanceof Error
            ? error.message
            : "Share failed — download instead.",
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const downloadAll = async () => {
    setBusyAction("download-all");
    try {
      for (let i = 0; i < result.items.length; i += 1) {
        if (hasEdits(i)) {
          downloadBlob(await editedExportBlob(i), editedExportName(i));
        } else {
          downloadBlob(await exportBlob(result.items[i]), exportName(i));
        }
        await new Promise((resolve) => window.setTimeout(resolve, 350));
      }
      toast(
        `Downloading ${result.items.length} files — your browser may ask to allow multiple downloads.`,
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setBusyAction(null);
    }
  };

  if (editing !== null && result.items[editing]) {
    const item = result.items[editing];
    let urlLabel: string | undefined;
    try { urlLabel = new URL(item.metadata.url).host; } catch { urlLabel = undefined; }
    return (
      <CaptureEditor
        captureId={identities[editing]}
        initialDoc={docFor(editing)}
        onDocChange={(bundle) => handleDocChange(editing, bundle)}
        onDiscardEdits={() => {
          clearEditorDoc(identities[editing]);
          setEditorDocs((current) => {
            const next = { ...current };
            delete next[identities[editing]];
            return next;
          });
        }}
        source={item.canvas}
        filename={filenames[editing] || item.filename}
        kind={item.metadata.kind}
        viewport={item.metadata.viewport}
        deviceName={item.metadata.device}
        urlLabel={urlLabel}
        exportSettings={exportSettings}
        onBack={() => setEditing(null)}
        onDownloadOriginal={() => void downloadItem(editing, true)}
      />
    );
  }

  return (
    <div>
      <div className="capture-head">
        <h2 id="capture-title">{result.title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Close ✕
        </button>
      </div>
      <details className="capture-export-details">
        <summary>
          Download format — {captureFormatLabel(format)} · {scale}×
          {format === "png" ? "" : ` · quality ${quality}%`} (change)
        </summary>
        <fieldset className="capture-export">
          <legend className="sr-only">Download format</legend>
          <label>
            Format
            <select
              value={format}
              onChange={(event) =>
                onExportSettingsChange({
                  format: event.target.value as CaptureFormat,
                })
              }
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
              onChange={(event) =>
                onExportSettingsChange({ quality: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Scale
            <select
              value={scale}
              onChange={(event) =>
                onExportSettingsChange({
                  scale: Number(event.target.value) as 1 | 2,
                })
              }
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
              onChange={(event) =>
                onExportSettingsChange({
                  pdfMode: event.target.value as PdfMode,
                })
              }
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
              onChange={(event) =>
                onExportSettingsChange({ background: event.target.value })
              }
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
      </details>
      <div className="capture-items">
        {result.items.map((item, i) => {
          const meta = item.metadata;
          const tall = meta.kind === "full-page";
          const eligible = mockupEligible(item);
          const showMockup = eligible && Boolean(mockupView[i]);
          return (
            <figure className="capture-item" key={`${item.filename}-${i}`}>
              {eligible && (
                <div className="capture-view-tabs" role="tablist" aria-label="Capture download style">
                  <button type="button" role="tab" aria-selected={!showMockup}
                    className={!showMockup ? "active" : ""}
                    onClick={() => setMockupView((c) => ({ ...c, [i]: false }))}>
                    Plain screenshot
                  </button>
                  <button type="button" role="tab" aria-selected={showMockup}
                    className={showMockup ? "active" : ""}
                    onClick={() => setMockupView((c) => ({ ...c, [i]: true }))}>
                    Device mockup
                  </button>
                </div>
              )}
              <div className={`capture-scroll${tall && !showMockup ? " tall" : ""}${showMockup && bgFor(i) === "transparent" ? " checker" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    showMockup && mockupPreview[i]
                      ? mockupPreview[i]
                      : hasEdits(i) && editedPreview[identities[i]]
                        ? editedPreview[identities[i]].url
                        : item.url
                  }
                  alt={
                    showMockup
                      ? `Device mockup preview: ${meta.device}`
                      : hasEdits(i)
                        ? `Edited capture preview: ${meta.device}`
                        : `Capture preview: ${meta.device}`
                  }
                />
              </div>
              {showMockup && (
                <div className="capture-mockup-controls">
                  <div className="capture-chip-row" role="group" aria-label="Mockup template">
                    {MOCKUP_TEMPLATES.map((t) => (
                      <button key={t.id} type="button"
                        className={templateFor(i) === t.id ? "chip active" : "chip"}
                        aria-pressed={templateFor(i) === t.id}
                        onClick={() => setMockupTemplate((c) => ({ ...c, [i]: t.id }))}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="capture-chip-row" role="group" aria-label="Mockup background">
                    {MOCKUP_BACKGROUNDS.map((b) => (
                      <button key={b.id} type="button"
                        className={bgFor(i) === b.id ? "chip active" : "chip"}
                        aria-pressed={bgFor(i) === b.id}
                        onClick={() => setMockupBg((c) => ({ ...c, [i]: b.id }))}>
                        <span className={`mockup-swatch ${b.id}`} aria-hidden="true" />
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <figcaption>
                {hasEdits(i) && (
                  <p className="capture-edits-saved" role="status">
                    Edits saved ✓ — this preview, Download, Copy and Share
                    use the edited image. Download original keeps the
                    untouched capture.
                  </p>
                )}
                <div className="capture-actions">
                  <button
                    type="button"
                    className="btn small"
                    data-capture-download={i === 0 ? "" : undefined}
                    disabled={busyAction !== null}
                    onClick={() => void (showMockup ? downloadMockup(i) : downloadItem(i))}
                  >
                    {busyAction === `download-${i}` || busyAction === `mockup-${i}`
                      ? "Preparing…"
                      : showMockup
                        ? `Download mockup ${captureFormatLabel(format)}`
                        : hasEdits(i)
                          ? `Download edited ${captureFormatLabel(format)}`
                          : `Download ${captureFormatLabel(format)}`}
                  </button>
                  {hasEdits(i) && !showMockup && (
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={busyAction !== null}
                      onClick={() => void downloadItem(i, true)}
                    >
                      {busyAction === `download-original-${i}`
                        ? "Preparing…"
                        : "Download original"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn small"
                    disabled={busyAction !== null}
                    title="Annotate, crop, blur or redact locally — Save & close (⌘S / Ctrl+S) keeps edits on this capture; the original stays downloadable"
                    onClick={() => setEditing(i)}
                  >
                    {hasEdits(i) ? "✏️ Edit image (edits saved)" : "✏️ Edit image"}
                  </button>
                  {hasEdits(i) && (
                    <button
                      type="button"
                      className="btn ghost small danger"
                      disabled={busyAction !== null}
                      onClick={() => void discardEdits(i)}
                    >
                      Discard edits
                    </button>
                  )}
                  {eligible && (
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={busyAction !== null}
                      onClick={() => void downloadMockup(i, true)}
                    >
                      {busyAction === `both-${i}` ? "Preparing…" : "Download both"}
                    </button>
                  )}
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
                        await copyImageBlob(
                          showMockup
                            ? await canvasToBlob(mockupCanvas(i))
                            : hasEdits(i)
                              ? await canvasToBlob(editedCanvasFor(i))
                              : item.blob,
                        );
                        setCopied(i);
                        toast(
                          showMockup
                            ? "Mockup copied as PNG — paste it anywhere images go."
                            : hasEdits(i)
                              ? "Edited capture copied as PNG — paste it anywhere images go."
                              : "Capture copied as PNG — paste it anywhere images go.",
                        );
                      } catch (error) {
                        toast(
                          error instanceof Error
                            ? error.message
                            : "Copy failed — download instead.",
                        );
                      }
                    }}
                  >
                    {copied === i ? "Copied ✓" : hasEdits(i) && !showMockup ? "Copy edited (PNG)" : "Copy image (PNG)"}
                  </button>
                  {canShare && (
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={busyAction !== null}
                      onClick={() => void shareItem(i)}
                    >
                      {busyAction === `share-${i}`
                        ? "Preparing…"
                        : shared === i
                          ? "Shared ✓"
                          : "Share…"}
                    </button>
                  )}
                </div>
                <label className="lbl" htmlFor={`capture-name-${i}`}>
                  Filename
                </label>
                <input
                  id={`capture-name-${i}`}
                  type="text"
                  value={showMockup ? mockupName(i) : hasEdits(i) ? editedExportName(i) : exportName(i)}
                  onChange={(event) =>
                    setFilenames((current) => ({ ...current, [i]: event.target.value }))
                  }
                />
                <details className="capture-details">
                  <summary>
                    Details · {meta.image.w} × {meta.image.h} px · {meta.device}
                  </summary>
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
                </details>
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
            disabled={busyAction !== null}
            onClick={() => void downloadAll()}
          >
            {busyAction === "download-all"
              ? "Preparing…"
              : `Download all ${result.items.length} files`}
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={onRetake}>
          Retake
        </button>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Done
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
  const frames = useEverywidthStore((s) => s.frames);
  const landscape = useEverywidthStore((s) => s.landscape);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const frameCount = frames.length;
  const focusedFrame =
    frames.find((f) => f.uid === capture.focusedUid) ?? frames[0];
  const focusedDims = focusedFrame ? frameDims(focusedFrame, landscape) : null;
  const effectiveMode = effectiveRouterMode(
    routerMode,
    mode,
    verdictStatus,
    extensionDetected,
  );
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
      : decideCaptureMethod({ mode, url, pageOrigin: window.location.origin,
          extensionDetected, extensionVersion });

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
      data-tour="capture"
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
          <span className="capture-chevron" aria-hidden="true">▾</span>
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
            <small>Whole workspace as one image · P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFocused)}>
            Capture focused frame…
            <small>
              {focusedDims
                ? `Selected: ${focusedDims.device.name} · ${focusedDims.w} × ${focusedDims.h} — visible or full page`
                : "No frames on the canvas"}
            </small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFullPageFocused)}>
            Capture full page — focused frame…
            <small>Options first, then stitch one tall image · Alt+P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFullPageAll)}>
            Capture full page — all frames
            <small>One tall image per device</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureContactSheet)}>
            Capture all frames — contact sheet
            <small>{frameCount} frames in one labelled image · ⇧P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureIndividual)}>
            Capture all frames — individual images
            <small>One image per device, download together or singly</small>
          </button>
          <p className="capture-hint">
            {mode === "url" && effectiveMode === "screenshot"
              ? "Screenshot mode: exact-width headless rendering needs the screenshot service (not configured here), so capture is guided — open the original, share its tab when the picker asks, scroll segment by segment, and Everywidth stitches. Guided images are labelled guided, not exact device viewports. Downloads: PNG, JPG, WebP or PDF."
              : mode === "url" && effectiveMode === "proxy"
                ? "Proxy mode is gated and no proxy endpoint is run here, so there is no page to capture. Switch to Screenshot mode for guided capture, or Live / Extension for a live frame."
                : methodKind === "render"
                  ? "Demo / same-origin page: frames render directly at exact CSS viewport size, and full-page capture auto-scrolls, waits for lazy content, and stitches one tall image (sticky headers once, scroll restored). Web fonts may fall back in rendered captures. Downloads: PNG, JPG, WebP or PDF."
                  : methodKind === "extension"
                    ? "Extension capture: Everywidth — Preview & Unblock photographs the device frame and crops it in the extension — no screen-share prompt. Full page auto-scrolls the frame and stitches. Downloads: PNG, JPG, WebP or PDF."
                    : tabCaptureSupported()
                    ? "Cross-origin site: update Everywidth — Preview & Unblock to v0.3.12 for silent capture. Without it, a device Capture sheet offers Chrome tab capture only after you explicitly choose it — it never starts the screen-share prompt by default."
                    : "Cross-origin site, and this browser has no tab-capture API. Try Chrome/Edge on desktop, or capture the demo / a same-origin page, which renders directly."}
          </p>
        </div>
      )}
    </div>
  );
}
