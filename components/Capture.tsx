"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CaptureCancelledError,
  canvasFilename,
  canvasToBlob,
  captureTabRegion,
  composeContactSheet,
  composeLabelled,
  composeWorkspace,
  copyImageBlob,
  decideCaptureMethod,
  downloadBlob,
  frameFilename,
  imageClipboardSupported,
  methodLabel,
  placeholderCanvas,
  renderIframeToCanvas,
  tabCaptureSupported,
  type CaptureMetadata,
} from "@/lib/capture";
import { frameDims } from "@/lib/devices";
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
  const [focusedUid, setFocusedUid] = useState<number | null>(null);
  const [labelled, setLabelled] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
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
        dialog.querySelector<HTMLElement>("[data-capture-download]")?.focus();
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
    if (input.paused) {
      canvas = placeholderCanvas(input.w, input.h, `${input.name} — paused`);
      notes = ["Frame was paused (unmounted), so the capture is a labelled placeholder. Resume it and retake for the page itself."];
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
        rendered.push({
          name: device.name, w, h, target,
          canvas: placeholderCanvas(w, h, `${device.name} — paused`),
          notes: [`${device.name} was paused; placeholder used.`],
        });
      } else {
        const result = await renderIframeToCanvas(target.iframe, w, h);
        rendered.push({ name: device.name, w, h, target, canvas: result.canvas, notes: result.notes });
      }
    }
    void date;
    return rendered;
  };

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
  const canCopy = imageClipboardSupported();

  const downloadAll = () => {
    result.items.forEach((item, i) => {
      window.setTimeout(
        () => downloadBlob(item.blob, filenames[i] || item.filename),
        i * 350,
      );
    });
    toast(
      result.items.length > 1
        ? `Downloading ${result.items.length} PNGs — your browser may ask to allow multiple downloads.`
        : "PNG downloading.",
    );
  };

  return (
    <div>
      <div className="capture-head">
        <h2 id="capture-title">{result.title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Close ✕
        </button>
      </div>
      <div className="capture-items">
        {result.items.map((item, i) => {
          const meta = item.metadata;
          return (
            <figure className="capture-item" key={`${item.filename}-${i}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt={`Capture preview: ${meta.device}`} />
              <figcaption>
                <label className="lbl" htmlFor={`capture-name-${i}`}>
                  Filename
                </label>
                <input
                  id={`capture-name-${i}`}
                  type="text"
                  value={filenames[i] ?? item.filename}
                  onChange={(event) =>
                    setFilenames((current) => ({ ...current, [i]: event.target.value }))
                  }
                />
                <dl className="capture-meta">
                  <div><dt>Device</dt><dd>{meta.device}</dd></div>
                  {meta.viewport && (
                    <div><dt>Viewport</dt><dd>{meta.viewport.w} × {meta.viewport.h} CSS px</dd></div>
                  )}
                  <div><dt>Image</dt><dd>{meta.image.w} × {meta.image.h} px PNG</dd></div>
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
                    onClick={() => {
                      downloadBlob(item.blob, filenames[i] || item.filename);
                      toast(`Downloading ${filenames[i] || item.filename}`);
                    }}
                  >
                    Download PNG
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
                        toast("Capture copied — paste it anywhere images go.");
                      } catch (error) {
                        toast(
                          error instanceof Error
                            ? error.message
                            : "Copy failed — download the PNG instead.",
                        );
                      }
                    }}
                  >
                    {copied === i ? "Copied ✓" : "Copy image"}
                  </button>
                </div>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <div className="btnrow capture-foot">
        {result.items.length > 1 && (
          <button type="button" className="btn small" onClick={downloadAll}>
            Download all {result.items.length} PNGs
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
 */
export function CaptureMenu() {
  const capture = useCapture();
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const frameCount = useEverywidthStore((s) => s.frames.length);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const methodKind =
    typeof window === "undefined"
      ? "render"
      : decideCaptureMethod({ mode, url, pageOrigin: window.location.origin });

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div className="ctl-group capture-menu" ref={rootRef}>
      <span className="lbl">Screencapture</span>
      <div className="toggle-row">
        <button
          type="button"
          ref={buttonRef}
          className="chip capture-button"
          aria-haspopup="menu"
          aria-expanded={open}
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
        <div className="capture-pop" role="menu" aria-label="Capture options">
          <button type="button" role="menuitem" onClick={() => choose(capture.captureCanvas)}>
            Capture canvas
            <small>Whole workspace as one PNG · P</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(capture.captureFocused)}>
            Capture focused frame
            <small>{capture.focusedUid ? "The focused device frame" : "First frame (focus one to choose)"}</small>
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
              ? "Demo / same-origin page: frames render directly to PNG at exact CSS viewport size. Web fonts may fall back in rendered captures."
              : tabCaptureSupported()
                ? "Cross-origin site: browsers cannot silently screenshot another site. Your browser will ask permission — choose “This tab” — and Everywidth crops the capture to the frame or canvas. Cancelling the picker cancels the capture."
                : "Cross-origin site, and this browser has no tab-capture API. Try Chrome/Edge on desktop, or capture the demo / a same-origin page, which renders directly."}
          </p>
        </div>
      )}
    </div>
  );
}
