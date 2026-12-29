"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  canvasToBlob,
  canvasToFormatBlob,
  captureFormatLabel,
  copyImageBlob,
  downloadBlob,
  imageClipboardSupported,
  type CaptureExportSettings,
  type CaptureFormat,
} from "@/lib/capture";
import {
  annotationBounds,
  annotationLabel,
  clampRectToImage,
  clampView,
  createHistory,
  defaultColorForTool,
  defaultFontSize,
  defaultPinRadius,
  defaultStrokeWidth,
  drawAnnotation,
  editedFilename,
  editorMockupAllowed,
  effectiveRect,
  fitScale,
  fitWidthScale,
  hasEditorEdits,
  makeDragAnnotation,
  moveAnnotation,
  nextAnnotationId,
  nextPinNumber,
  normalizeRect,
  pickAnnotation,
  pushHistory,
  redoHistory,
  renderEditedCanvas,
  resizeAnnotation,
  undoHistory,
  zoomAtPoint,
  EDITOR_COLORS,
  type Annotation,
  type EditorPoint,
  type EditorRect,
  type EditorDocBundle,
  type EditorState,
  type EditorTool,
  type EditorView,
} from "@/lib/capture-editor";
import {
  autoMockupTemplate,
  composeMockup,
  mockupFilename,
  MOCKUP_BACKGROUNDS,
  MOCKUP_TEMPLATES,
  type MockupBackground,
  type MockupTemplate,
} from "@/lib/mockup";
import { useToasts } from "./Toasts";

/**
 * Local capture editor (issue #74): annotate a capture result before
 * downloading it. Everything happens on canvas in this tab — the image
 * is never uploaded, and the original capture stays untouched and
 * downloadable as "Download original".
 *
 * Closing the editor SAVES (v0.3.10; explicit Save & close v0.3.11):
 * every edit autosaves the vector doc (annotations + crop + mockup +
 * undo history) to the capture result and sessionStorage, the closed
 * preview/download/copy/share use the edited composite, and reopening
 * restores the doc. Only the explicit Discard edits button removes
 * edits. The sticky header keeps the primary Save & close button, a
 * visible Edits saved ✓ indicator and Download edited on screen while
 * editing — tall captures included — and ⌘S / Ctrl+S saves & closes
 * (never the browser's Save page dialog), even while typing a label.
 *
 * Tall full-page captures open fit-to-width with pan/zoom (wheel,
 * pinch, pan tool, space-drag); annotations are stored in source
 * pixels so zooming never moves them. Device mockup is explicit-only
 * and off by default: visible captures may opt in, full-page captures
 * stay plain until an explicit crop unlocks the option.
 */

export interface CaptureEditorProps {
  /** Identity of this capture; the saved doc is bound to it. */
  captureId: string;
  /** Previously saved doc for this capture, restored on open. */
  initialDoc: EditorDocBundle | null;
  /** Autosave hook: called (debounced) on every edit and on close. */
  onDocChange: (bundle: EditorDocBundle) => void;
  /** Explicit Discard edits: parent clears the saved doc. */
  onDiscardEdits: () => void;
  source: HTMLCanvasElement;
  filename: string;
  kind: string;
  viewport: { w: number; h: number } | null;
  deviceName: string;
  urlLabel?: string;
  exportSettings: CaptureExportSettings;
  onBack: () => void;
  onDownloadOriginal: () => void;
}

const TOOLS: { id: EditorTool; label: string; shortcut: string; hint: string }[] = [
  { id: "select", label: "Select", shortcut: "V", hint: "Tap a mark to select, drag to move, corner to resize" },
  { id: "pan", label: "Pan", shortcut: "M", hint: "Drag to pan. Scroll pans, Ctrl/⌘+scroll zooms, pinch zooms" },
  { id: "text", label: "Text", shortcut: "T", hint: "Tap where the label should go, then type" },
  { id: "crop", label: "Crop", shortcut: "C", hint: "Drag the section to keep, then Apply crop" },
  { id: "rect", label: "Rectangle", shortcut: "R", hint: "Drag a box around what matters" },
  { id: "circle", label: "Circle", shortcut: "O", hint: "Drag an ellipse around what matters" },
  { id: "line", label: "Line", shortcut: "L", hint: "Drag a straight line" },
  { id: "arrow", label: "Arrow", shortcut: "A", hint: "Drag from tail to tip" },
  { id: "highlight", label: "Highlight", shortcut: "H", hint: "Drag over text to highlight it" },
  { id: "blur", label: "Blur", shortcut: "B", hint: "Drag over anything private to pixelate it" },
  { id: "redact", label: "Redact", shortcut: "D", hint: "Drag a solid block over anything private" },
  { id: "pin", label: "Numbered pin", shortcut: "N", hint: "Tap to drop the next numbered pin" },
  { id: "freehand", label: "Freehand", shortcut: "P", hint: "Draw freely" },
];

const SHORTCUT_TOOLS: Record<string, EditorTool> = Object.fromEntries(
  TOOLS.map((tool) => [tool.shortcut.toLowerCase(), tool.id]),
);

interface Gesture {
  type: "pan" | "move" | "resize" | "draw" | "crop" | "freehand";
  startDisplay: EditorPoint;
  startSource: EditorPoint;
  startView: EditorView;
  annotation?: Annotation;
  bounds?: EditorRect;
}

interface TextDraft {
  x: number;
  y: number;
  value: string;
  editingId?: string;
}

export function CaptureEditor({
  captureId,
  initialDoc,
  onDocChange,
  onDiscardEdits,
  source,
  filename,
  kind,
  viewport,
  deviceName,
  urlLabel,
  exportSettings,
  onBack,
  onDownloadOriginal,
}: CaptureEditorProps) {
  const { toast, confirm } = useToasts();
  const [tool, setToolState] = useState<EditorTool>("select");
  const [color, setColor] = useState("#e03131");
  const [strokeWidth, setStrokeWidth] = useState(() => defaultStrokeWidth(source.width));
  const [textSize, setTextSize] = useState<"s" | "m" | "l">("m");
  const [history, setHistory] = useState(() =>
    initialDoc
      ? { past: initialDoc.past, present: initialDoc.state, future: initialDoc.future }
      : createHistory(),
  );
  const [preview, setPreview] = useState<EditorState | null>(null);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [cropDraft, setCropDraft] = useState<EditorRect | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [view, setView] = useState<EditorView>({ scale: 1, panX: 0, panY: 0 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [format, setFormat] = useState<CaptureFormat>(
    exportSettings.format === "webp" ? "png" : exportSettings.format,
  );
  const [mockupOn, setMockupOn] = useState(initialDoc?.mockup.on ?? false);
  const [mockupTemplate, setMockupTemplate] = useState<MockupTemplate | null>(
    initialDoc?.mockup.template ?? null,
  );
  const [mockupBg, setMockupBg] = useState<MockupBackground>(
    initialDoc?.mockup.background ?? "transparent",
  );
  const [mockupPreview, setMockupPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState(
    initialDoc && hasEditorEdits(initialDoc.state, initialDoc.mockup.on)
      ? "Edits restored — Save & close (⌘S / Ctrl+S) keeps them saved. Discard edits is the only way to remove them."
      : "Editing locally — nothing is uploaded. Edits save automatically; Save & close (⌘S / Ctrl+S) keeps them on the capture.",
  );
  /* Always visible near the title while editing: Autosave on →
     Saving edits… → Edits saved ✓, so saving is never a guess. */
  const [savedNote, setSavedNote] = useState(
    initialDoc && hasEditorEdits(initialDoc.state, initialDoc.mockup.on)
      ? "Edits saved ✓"
      : "Autosave on",
  );
  const [spacePan, setSpacePan] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const pointersRef = useRef(new Map<number, EditorPoint>());
  const gestureRef = useRef<Gesture | null>(null);
  const pinchRef = useRef<{
    dist: number;
    center: EditorPoint;
    view: EditorView;
  } | null>(null);
  const fittedForRef = useRef<string>("");

  const liveState = preview ?? history.present;
  const hasEdits = hasEditorEdits(liveState, mockupOn);
  const selected =
    liveState.annotations.find((ann) => ann.id === selectedId) ?? null;
  const canCopy = imageClipboardSupported();
  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  // While cropping, show the whole source so a new crop can be dragged
  // anywhere; otherwise show the effective (cropped) window.
  const displayRect = useMemo<EditorRect>(
    () =>
      tool === "crop"
        ? { x: 0, y: 0, w: source.width, h: source.height }
        : effectiveRect(liveState, source.width, source.height),
    [tool, liveState, source],
  );
  const rectKey = `${displayRect.x},${displayRect.y},${displayRect.w},${displayRect.h}`;

  const mockupAllowed = editorMockupAllowed({
    kind,
    viewport,
    crop: liveState.crop,
    imageW: source.width,
    imageH: source.height,
  });
  const template =
    mockupTemplate ??
    autoMockupTemplate({
      deviceName,
      w: viewport?.w ?? displayRect.w,
      h: viewport?.h ?? displayRect.h,
    });

  const commit = useCallback((next: EditorState) => {
    setHistory((current) => pushHistory(current, next));
    setPreview(null);
  }, []);

  const commitPreview = useCallback(() => {
    setPreview((current) => {
      if (current) setHistory((h) => pushHistory(h, current));
      return null;
    });
  }, []);

  /* Autosave: the vector doc (never a rendered image) goes to the
     capture result + sessionStorage on every edit, debounced, and is
     flushed synchronously on close/unmount — closing saves, always. */
  const discardedRef = useRef(false);
  const docRef = useRef<EditorDocBundle | null>(null);
  docRef.current = {
    v: 1,
    captureId,
    state: liveState,
    past: preview ? [...history.past, history.present] : history.past,
    future: preview ? [] : history.future,
    mockup: { on: mockupOn, template: mockupTemplate, background: mockupBg },
    updatedAt: Date.now(),
  };
  const onDocChangeRef = useRef(onDocChange);
  onDocChangeRef.current = onDocChange;
  const flushDoc = useCallback(() => {
    if (discardedRef.current || !docRef.current) return;
    onDocChangeRef.current(docRef.current);
  }, []);
  useEffect(() => {
    if (discardedRef.current) return;
    setSavedNote(hasEdits ? "Saving edits…" : "Autosave on");
    const timer = window.setTimeout(() => {
      flushDoc();
      setSavedNote(hasEdits ? "Edits saved ✓" : "Autosave on");
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, preview, mockupOn, mockupTemplate, mockupBg]);
  // Unmount (close, dialog close, retake) flushes the latest doc.
  useEffect(() => () => flushDoc(), [flushDoc]);

  const fitView = useCallback(
    (mode: "width" | "whole" | "auto") => {
      const { w: cw, h: ch } = stageSize;
      if (!cw || !ch) return;
      const rect = displayRect;
      const scale =
        mode === "width"
          ? fitWidthScale(cw, rect.w)
          : mode === "whole"
            ? fitScale(cw, ch, rect.w, rect.h)
            : rect.h / rect.w > ch / cw
              ? fitWidthScale(cw, rect.w) // tall: fill width, pan down
              : fitScale(cw, ch, rect.w, rect.h);
      setView(clampView({ scale, panX: 0, panY: 0 }, cw, ch, rect.w, rect.h));
    },
    [stageSize, displayRect],
  );

  // Measure the stage; fit once per displayed window (mount, crop
  // applied/reset, entering/leaving the crop tool).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      setStageSize({ w: stage.clientWidth, h: stage.clientHeight });
    });
    observer.observe(stage);
    setStageSize({ w: stage.clientWidth, h: stage.clientHeight });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!stageSize.w || fittedForRef.current === rectKey) return;
    fittedForRef.current = rectKey;
    fitView("auto");
  }, [stageSize, rectKey, fitView]);

  // Keep pan valid when the stage resizes.
  useEffect(() => {
    if (!stageSize.w) return;
    setView((current) =>
      clampView(current, stageSize.w, stageSize.h, displayRect.w, displayRect.h),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageSize]);

  useEffect(() => {
    if (!mockupAllowed && mockupOn) setMockupOn(false);
  }, [mockupAllowed, mockupOn]);

  // Mockup preview (only while opted in; from committed state so drags
  // don't re-render it every pointer move).
  useEffect(() => {
    if (!mockupOn || !mockupAllowed) {
      setMockupPreview(null);
      return;
    }
    try {
      const edited = renderEditedCanvas(source, history.present);
      const mockup = composeMockup({
        source: edited,
        template,
        background: mockupBg,
        urlLabel,
      });
      setMockupPreview(mockup.toDataURL("image/png"));
    } catch {
      setMockupPreview(null);
    }
  }, [mockupOn, mockupAllowed, history.present, source, template, mockupBg, urlLabel]);

  // Land keyboard focus on the stage so tool shortcuts work at once.
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (textDraft) textAreaRef.current?.focus();
  }, [textDraft?.editingId, textDraft === null]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- drawing ---------------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage || !stageSize.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(stageSize.w * dpr);
    canvas.height = Math.round(stageSize.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle =
      getComputedStyle(stage).getPropertyValue("--canvas").trim() || "#e7e7ee";
    ctx.fillRect(0, 0, stageSize.w, stageSize.h);
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.scale, view.scale);
    ctx.translate(-displayRect.x, -displayRect.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(displayRect.x, displayRect.y, displayRect.w, displayRect.h);
    ctx.clip();
    ctx.drawImage(source, 0, 0);
    for (const ann of liveState.annotations) drawAnnotation(ctx, ann, source);
    if (draft) drawAnnotation(ctx, draft, source);
    ctx.restore();
    // Image edge.
    ctx.strokeStyle = "rgba(109, 40, 217, 0.55)";
    ctx.lineWidth = 1.5 / view.scale;
    ctx.strokeRect(displayRect.x, displayRect.y, displayRect.w, displayRect.h);

    if (tool === "crop" && cropDraft) {
      ctx.save();
      ctx.fillStyle = "rgba(18, 16, 22, 0.55)";
      ctx.beginPath();
      ctx.rect(displayRect.x, displayRect.y, displayRect.w, displayRect.h);
      ctx.rect(cropDraft.x, cropDraft.y, cropDraft.w, cropDraft.h);
      ctx.fill("evenodd");
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2 / view.scale;
      ctx.setLineDash([8 / view.scale, 6 / view.scale]);
      ctx.strokeRect(cropDraft.x, cropDraft.y, cropDraft.w, cropDraft.h);
      ctx.restore();
    }

    if (selected && tool !== "crop") {
      const bounds = annotationBounds(selected);
      const pad = 6 / view.scale;
      ctx.save();
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 2 / view.scale;
      ctx.setLineDash([7 / view.scale, 5 / view.scale]);
      ctx.strokeRect(
        bounds.x - pad,
        bounds.y - pad,
        bounds.w + pad * 2,
        bounds.h + pad * 2,
      );
      ctx.setLineDash([]);
      const handle = 14 / view.scale;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(
        bounds.x + bounds.w + pad - handle / 2,
        bounds.y + bounds.h + pad - handle / 2,
        handle,
        handle,
      );
      ctx.strokeRect(
        bounds.x + bounds.w + pad - handle / 2,
        bounds.y + bounds.h + pad - handle / 2,
        handle,
        handle,
      );
      ctx.restore();
    }
  }, [stageSize, view, displayRect, liveState, draft, cropDraft, selected, tool, source]);

  /* ---------------- coordinates ---------------- */

  const toDisplay = (event: ReactPointerEvent): EditorPoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    };
  };

  const toSource = useCallback(
    (display: EditorPoint): EditorPoint => ({
      x: displayRect.x + (display.x - view.panX) / view.scale,
      y: displayRect.y + (display.y - view.panY) / view.scale,
    }),
    [displayRect, view],
  );

  const setTool = (next: EditorTool) => {
    commitPreview();
    setDraft(null);
    if (next !== "crop") setCropDraft(null);
    setToolState(next);
    setColor((current) => defaultColorForTool(next, current));
    const hint = TOOLS.find((t) => t.id === next)?.hint;
    if (hint) setStatus(hint);
  };

  const addAnnotation = (ann: Annotation) => {
    commit({
      ...history.present,
      annotations: [...history.present.annotations, ann],
    });
    setSelectedId(ann.id);
    setStatus(`${annotationLabel(ann)} added.`);
  };

  const deleteSelected = () => {
    if (!selected) return;
    commit({
      ...history.present,
      annotations: history.present.annotations.filter((a) => a.id !== selected.id),
    });
    setStatus(`${annotationLabel(selected)} deleted.`);
    setSelectedId(null);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const offset = Math.max(12, source.width * 0.02);
    const copy = moveAnnotation(
      { ...selected, id: nextAnnotationId() } as Annotation,
      offset,
      offset,
    );
    if (copy.kind === "pin") copy.n = nextPinNumber(history.present.annotations);
    addAnnotation(copy);
  };

  const applyStyleToSelected = (patch: Partial<Annotation>, live: boolean) => {
    if (!selectedId) return;
    const base = preview ?? history.present;
    const next: EditorState = {
      ...base,
      annotations: base.annotations.map((ann) =>
        ann.id === selectedId ? ({ ...ann, ...patch } as Annotation) : ann,
      ),
    };
    if (live) setPreview(next);
    else commit(next);
  };

  /* ---------------- pointer gestures ---------------- */

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== undefined && event.button > 0 && event.button !== 1) return;
    canvasRef.current?.setPointerCapture(event.pointerId);
    const display = toDisplay(event);
    pointersRef.current.set(event.pointerId, display);
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = {
        dist: Math.hypot(b.x - a.x, b.y - a.y),
        center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view,
      };
      gestureRef.current = null;
      setDraft(null);
      return;
    }
    if (pointersRef.current.size > 2) return;
    commitPreview();
    const point = toSource(display);
    const base: Gesture = {
      type: "pan",
      startDisplay: display,
      startSource: point,
      startView: view,
    };

    if (tool === "pan" || spacePan || event.button === 1) {
      gestureRef.current = base;
      return;
    }
    if (tool === "select") {
      if (selected) {
        const bounds = annotationBounds(selected);
        const handleDisplay = {
          x: view.panX + (bounds.x + bounds.w - displayRect.x) * view.scale,
          y: view.panY + (bounds.y + bounds.h - displayRect.y) * view.scale,
        };
        if (Math.hypot(display.x - handleDisplay.x, display.y - handleDisplay.y) <= 22) {
          gestureRef.current = { ...base, type: "resize", annotation: selected, bounds };
          return;
        }
      }
      const picked = pickAnnotation(
        history.present.annotations,
        point,
        12 / view.scale,
      );
      if (picked) {
        setSelectedId(picked.id);
        setColor(picked.color);
        setStrokeWidth(picked.strokeWidth);
        gestureRef.current = { ...base, type: "move", annotation: picked };
      } else {
        setSelectedId(null);
        gestureRef.current = base; // drag empty space to pan
      }
      return;
    }
    if (tool === "text") {
      setTextDraft({ x: point.x, y: point.y, value: "" });
      return;
    }
    if (tool === "pin") {
      addAnnotation({
        id: nextAnnotationId(),
        kind: "pin",
        x: point.x,
        y: point.y,
        n: nextPinNumber(history.present.annotations),
        radius: defaultPinRadius(source.width),
        color,
        strokeWidth,
      });
      return;
    }
    if (tool === "crop") {
      setCropDraft({ x: point.x, y: point.y, w: 0, h: 0 });
      gestureRef.current = { ...base, type: "crop" };
      return;
    }
    if (tool === "freehand") {
      setDraft({
        id: nextAnnotationId(),
        kind: "freehand",
        points: [point],
        color,
        strokeWidth,
      });
      gestureRef.current = { ...base, type: "freehand" };
      return;
    }
    gestureRef.current = { ...base, type: "draw" };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    const display = toDisplay(event);
    pointersRef.current.set(event.pointerId, display);
    if (pinchRef.current && pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const start = pinchRef.current;
      const zoomed = zoomAtPoint(
        start.view,
        dist / Math.max(1, start.dist),
        start.center,
        stageSize.w,
        stageSize.h,
        displayRect.w,
        displayRect.h,
      );
      setView(
        clampView(
          {
            ...zoomed,
            panX: zoomed.panX + (center.x - start.center.x),
            panY: zoomed.panY + (center.y - start.center.y),
          },
          stageSize.w,
          stageSize.h,
          displayRect.w,
          displayRect.h,
        ),
      );
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture) return;
    const point = toSource(display);
    const dx = point.x - gesture.startSource.x;
    const dy = point.y - gesture.startSource.y;
    switch (gesture.type) {
      case "pan":
        setView(
          clampView(
            {
              ...gesture.startView,
              panX: gesture.startView.panX + (display.x - gesture.startDisplay.x),
              panY: gesture.startView.panY + (display.y - gesture.startDisplay.y),
            },
            stageSize.w,
            stageSize.h,
            displayRect.w,
            displayRect.h,
          ),
        );
        break;
      case "move":
        if (gesture.annotation) {
          const moved = moveAnnotation(gesture.annotation, dx, dy);
          setPreview({
            ...history.present,
            annotations: history.present.annotations.map((ann) =>
              ann.id === moved.id ? moved : ann,
            ),
          });
        }
        break;
      case "resize":
        if (gesture.annotation && gesture.bounds) {
          const resized = resizeAnnotation(gesture.annotation, {
            ...gesture.bounds,
            w: gesture.bounds.w + dx,
            h: gesture.bounds.h + dy,
          });
          setPreview({
            ...history.present,
            annotations: history.present.annotations.map((ann) =>
              ann.id === resized.id ? resized : ann,
            ),
          });
        }
        break;
      case "crop":
        setCropDraft(normalizeRect(gesture.startSource, point));
        break;
      case "freehand":
        setDraft((current) => {
          if (!current || current.kind !== "freehand") return current;
          const last = current.points[current.points.length - 1];
          if (Math.hypot(point.x - last.x, point.y - last.y) < 2 / view.scale) {
            return current;
          }
          return { ...current, points: [...current.points, point] };
        });
        break;
      case "draw":
        setDraft(
          makeDragAnnotation({
            tool,
            start: gesture.startSource,
            end: point,
            color,
            strokeWidth,
            minSize: 2 / view.scale,
          }),
        );
        break;
    }
  };

  const endPointer = (event: ReactPointerEvent<HTMLCanvasElement>, cancelled = false) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (!gesture) return;
    if (cancelled) {
      setDraft(null);
      setPreview(null);
      if (gesture.type === "crop") setCropDraft(null);
      return;
    }
    if (gesture.type === "draw" || gesture.type === "freehand") {
      if (draft) addAnnotation(draft);
      setDraft(null);
    } else if (gesture.type === "move" || gesture.type === "resize") {
      commitPreview();
    } else if (gesture.type === "crop") {
      setCropDraft((current) => {
        const clamped = current
          ? clampRectToImage(current, source.width, source.height, 16)
          : null;
        setStatus(
          clamped
            ? `Crop ready: ${clamped.w} × ${clamped.h} px. Apply crop to keep this section.`
            : "Drag a larger section to crop.",
        );
        return clamped;
      });
    }
  };

  // Wheel: scroll pans (tall captures), Ctrl/⌘+scroll zooms at cursor.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (event.ctrlKey || event.metaKey) {
        setView((current) =>
          zoomAtPoint(
            current,
            Math.exp(-event.deltaY * 0.002),
            anchor,
            stageSize.w,
            stageSize.h,
            displayRect.w,
            displayRect.h,
          ),
        );
      } else {
        setView((current) =>
          clampView(
            {
              ...current,
              panX: current.panX - (event.shiftKey ? event.deltaY : event.deltaX),
              panY: current.panY - (event.shiftKey ? 0 : event.deltaY),
            },
            stageSize.w,
            stageSize.h,
            displayRect.w,
            displayRect.h,
          ),
        );
      }
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [stageSize, displayRect]);

  const onDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const point = toSource({
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    });
    const picked = pickAnnotation(history.present.annotations, point, 12 / view.scale);
    if (picked?.kind === "text") {
      setSelectedId(picked.id);
      setTextDraft({ x: picked.x, y: picked.y, value: picked.text, editingId: picked.id });
    }
  };

  /* ---------------- crop / text actions ---------------- */

  const applyCrop = () => {
    if (!cropDraft) return;
    commit({ ...history.present, crop: cropDraft });
    setCropDraft(null);
    setToolState("select");
    setStatus(
      kind === "full-page"
        ? "Cropped. The optional device mockup is now available below — it stays off unless you turn it on."
        : "Cropped. Reset crop brings the whole capture back.",
    );
  };

  const resetCrop = () => {
    commit({ ...history.present, crop: null });
    setStatus("Crop reset — the whole capture is back.");
  };

  /* Returns the committed state (or null) so Save & close can flush
     a just-typed label synchronously instead of racing setState. */
  const submitText = (): EditorState | null => {
    if (!textDraft) return null;
    const value = textDraft.value.trim();
    if (!value) {
      setTextDraft(null);
      return null;
    }
    let next: EditorState;
    if (textDraft.editingId) {
      next = {
        ...history.present,
        annotations: history.present.annotations.map((ann) =>
          ann.id === textDraft.editingId && ann.kind === "text"
            ? { ...ann, text: value }
            : ann,
        ),
      };
      commit(next);
      setStatus("Text updated.");
    } else {
      const multiplier = textSize === "s" ? 0.75 : textSize === "l" ? 1.5 : 1;
      const ann: Annotation = {
        id: nextAnnotationId(),
        kind: "text",
        x: textDraft.x,
        y: textDraft.y,
        text: value,
        fontSize: Math.round(defaultFontSize(source.width) * multiplier),
        color,
        strokeWidth,
      };
      next = {
        ...history.present,
        annotations: [...history.present.annotations, ann],
      };
      commit(next);
      setSelectedId(ann.id);
      setStatus(`${annotationLabel(ann)} added.`);
    }
    setTextDraft(null);
    return next;
  };

  /* ---------------- keyboard ---------------- */

  const undo = () => {
    commitPreview();
    setHistory((current) => undoHistory(current));
    setStatus("Undone.");
  };
  const redo = () => {
    setHistory((current) => redoHistory(current));
    setStatus("Redone.");
  };

  const zoomBy = (factor: number) => {
    setView((current) =>
      zoomAtPoint(
        current,
        factor,
        { x: stageSize.w / 2, y: stageSize.h / 2 },
        stageSize.w,
        stageSize.h,
        displayRect.w,
        displayRect.h,
      ),
    );
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select")) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
      return;
    }
    if (event.key === " ") {
      setSpacePan(true);
      return;
    }
    if (event.key === "Escape") {
      if (textDraft) setTextDraft(null);
      else if (cropDraft) setCropDraft(null);
      else if (draft) setDraft(null);
      else if (selectedId) setSelectedId(null);
      else setTool("select");
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selected) {
      event.preventDefault();
      deleteSelected();
      return;
    }
    if (event.key.startsWith("Arrow") && selected) {
      event.preventDefault();
      const step = (event.shiftKey ? 40 : 8) / view.scale;
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      const base = preview ?? history.present;
      setPreview({
        ...base,
        annotations: base.annotations.map((ann) =>
          ann.id === selected.id ? moveAnnotation(ann, dx, dy) : ann,
        ),
      });
      return;
    }
    if (event.key === "[" || event.key === "]") {
      const anns = history.present.annotations;
      if (!anns.length) return;
      const index = anns.findIndex((ann) => ann.id === selectedId);
      const next =
        event.key === "]"
          ? anns[(index + 1) % anns.length]
          : anns[(index - 1 + anns.length) % anns.length];
      setSelectedId(next.id);
      setStatus(`${annotationLabel(next)} selected. Arrow keys move it, Delete removes it.`);
      return;
    }
    if (event.key === "Enter" && selected?.kind === "text") {
      setTextDraft({
        x: selected.x,
        y: selected.y,
        value: selected.text,
        editingId: selected.id,
      });
      return;
    }
    if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-") zoomBy(0.8);
    else if (event.key === "0") fitView("auto");
    else if (!mod && SHORTCUT_TOOLS[event.key.toLowerCase()]) {
      setTool(SHORTCUT_TOOLS[event.key.toLowerCase()]);
    }
  };

  /* ---------------- export ---------------- */

  const editedCanvas = useCallback((): HTMLCanvasElement => {
    const edited = renderEditedCanvas(source, liveState);
    if (mockupOn && mockupAllowed) {
      return composeMockup({ source: edited, template, background: mockupBg, urlLabel });
    }
    return edited;
  }, [source, liveState, mockupOn, mockupAllowed, template, mockupBg, urlLabel]);

  const exportName = (fmt: CaptureFormat) => {
    const base = editedFilename(filename, fmt);
    return mockupOn && mockupAllowed ? mockupFilename(base) : base;
  };

  const downloadEdited = async () => {
    setBusy("download");
    try {
      const blob = await canvasToFormatBlob(editedCanvas(), format, {
        quality: exportSettings.quality / 100,
        background:
          mockupOn && mockupBg === "light"
            ? "#ffffff"
            : mockupOn && mockupBg === "plum"
              ? "#171225"
              : exportSettings.background,
        pdfMode: exportSettings.pdfMode,
      });
      downloadBlob(blob, exportName(format));
      toast(`Downloading ${exportName(format)}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Export failed — try PNG.");
    } finally {
      setBusy(null);
    }
  };

  const copyEdited = async () => {
    setBusy("copy");
    try {
      await copyImageBlob(await canvasToBlob(editedCanvas()));
      toast("Edited capture copied as PNG — paste it anywhere images go.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Copy failed — download instead.");
    } finally {
      setBusy(null);
    }
  };

  const shareEdited = async () => {
    setBusy("share");
    try {
      const blob = await canvasToFormatBlob(editedCanvas(), format, {
        quality: exportSettings.quality / 100,
        background: exportSettings.background,
        pdfMode: exportSettings.pdfMode,
      });
      const name = exportName(format);
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        throw new Error("This browser cannot share files — download or copy instead.");
      }
      await navigator.share({ files: [file], title: name });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        toast(error instanceof Error ? error.message : "Share failed — download instead.");
      }
    } finally {
      setBusy(null);
    }
  };

  /* Save & close: flush the doc, keep the edits on the capture.
     There is no discard prompt here — Discard edits below is the
     only destructive path, and it confirms. A label still being
     typed is committed into the flushed doc synchronously, so
     ⌘S / Ctrl+S mid-typing saves the label too. */
  const goBack = useCallback(() => {
    const submitted =
      textDraft && textDraft.value.trim() ? submitText() : null;
    if (submitted && docRef.current) {
      docRef.current = {
        ...docRef.current,
        state: submitted,
        past: [...history.past, history.present],
        future: [],
        updatedAt: Date.now(),
      };
    }
    flushDoc();
    if (hasEdits || submitted) {
      toast("Edits saved ✓ — the preview, Download edited and Copy now use the edited image.");
    }
    onBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flushDoc, hasEdits, history, onBack, textDraft, toast]);

  const discardEdits = async () => {
    const ok = await confirm({
      title: "Discard edits?",
      body: "Your annotations, crop and mockup choice for this capture will be removed. The original capture is unchanged. This cannot be undone.",
      confirmLabel: "Discard edits",
    });
    if (!ok) return;
    discardedRef.current = true;
    setHistory(createHistory());
    setPreview(null);
    setMockupOn(false);
    setMockupTemplate(null);
    setMockupBg("transparent");
    setSelectedId(null);
    setCropDraft(null);
    setDraft(null);
    setTextDraft(null);
    setSavedNote("Autosave on");
    onDiscardEdits();
    // Later edits save again from a clean doc.
    window.setTimeout(() => { discardedRef.current = false; }, 0);
    setStatus("Edits discarded — back to the original capture.");
    toast("Edits discarded — the original capture is shown again.");
  };

  // The result dialog routes Escape/backdrop here while editing;
  // closing saves the edits (see goBack), it never discards them.
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  useEffect(() => {
    const handler = () => void goBackRef.current();
    window.addEventListener("ew-capture-editor-back", handler);
    return () => window.removeEventListener("ew-capture-editor-back", handler);
  }, []);

  /* ⌘S / Ctrl+S = Save & close while editing. Capture phase on
     window, so it works wherever focus is — canvas, toolbar, or
     mid-typing in a label/crop field — and always preventDefaults
     the browser's Save page dialog. The editor only mounts while
     editing, so the shortcut is never hijacked elsewhere. */
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) goBackRef.current();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);

  const zoomPercent = Math.round(view.scale * 100);

  return (
    <div
      className="capture-editor"
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        if (event.key === " ") setSpacePan(false);
        if (event.key.startsWith("Arrow")) commitPreview();
      }}
    >
      <div className="capture-head editor-head">
        <div className="editor-title-block">
          <h2 id="capture-title">
            Edit capture{" "}
            <span
              className={`editor-saved-pill${
                savedNote === "Edits saved ✓" ? " is-saved" : ""
              }`}
              role="status"
            >
              {savedNote}
            </span>
          </h2>
          <p className="editor-sub">
            {deviceName} · {source.width} × {source.height} px · local only,
            nothing is uploaded ·{" "}
            <span className="editor-shortcut-hint">
              <kbd>⌘S</kbd> / <kbd>Ctrl+S</kbd> saves &amp; closes
            </span>
          </p>
        </div>
        <div className="editor-head-actions">
          <button
            type="button"
            className="btn ghost small"
            disabled={busy !== null}
            title="Download the edited image now, without closing the editor"
            onClick={() => void downloadEdited()}
          >
            {busy === "download"
              ? "Preparing…"
              : `Download edited ${captureFormatLabel(format)}`}
          </button>
          <button
            type="button"
            className="btn small editor-save-close"
            aria-keyshortcuts="Meta+S Control+S"
            title="Save & close (⌘S / Ctrl+S) — edits stay on the capture"
            onClick={goBack}
          >
            Save &amp; close
          </button>
        </div>
      </div>

      <div className="editor-toolbar" role="toolbar" aria-label="Editor tools">
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tool === item.id ? "editor-tool active" : "editor-tool"}
            aria-pressed={tool === item.id}
            title={`${item.label} (${item.shortcut}) — ${item.hint}`}
            onClick={() => setTool(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="editor-stylebar">
        <div className="editor-swatches" role="group" aria-label="Colour">
          {EDITOR_COLORS.map((swatch) => (
            <button
              key={swatch.value}
              type="button"
              className={color === swatch.value ? "editor-swatch active" : "editor-swatch"}
              style={{ background: swatch.value }}
              aria-label={swatch.label}
              aria-pressed={color === swatch.value}
              title={swatch.label}
              onClick={() => {
                setColor(swatch.value);
                applyStyleToSelected({ color: swatch.value }, false);
              }}
            />
          ))}
          <label className="editor-color-input">
            <span className="sr-only">Custom colour</span>
            <input
              type="color"
              value={color}
              onChange={(event) => {
                setColor(event.target.value);
                applyStyleToSelected({ color: event.target.value }, true);
              }}
              onBlur={commitPreview}
            />
          </label>
        </div>
        <label className="editor-stroke">
          Stroke
          <input
            type="range"
            min={1}
            max={Math.max(24, Math.round(source.width / 40))}
            step={1}
            value={strokeWidth}
            aria-label="Stroke width"
            onChange={(event) => {
              const value = Number(event.target.value);
              setStrokeWidth(value);
              applyStyleToSelected({ strokeWidth: value }, true);
            }}
            onPointerUp={commitPreview}
            onBlur={commitPreview}
          />
          <output>{strokeWidth}px</output>
        </label>
        {(tool === "text" || selected?.kind === "text") && (
          <label className="editor-textsize">
            Text size
            <select
              value={textSize}
              onChange={(event) => setTextSize(event.target.value as "s" | "m" | "l")}
            >
              <option value="s">Small</option>
              <option value="m">Medium</option>
              <option value="l">Large</option>
            </select>
          </label>
        )}
        <div className="editor-history">
          <button type="button" className="btn ghost small" disabled={!history.past.length && !preview} onClick={undo}>
            Undo
          </button>
          <button type="button" className="btn ghost small" disabled={!history.future.length} onClick={redo}>
            Redo
          </button>
        </div>
      </div>

      <div className="editor-stage-wrap">
        <div
          ref={stageRef}
          className="editor-stage"
          tabIndex={0}
          role="application"
          aria-label={`Capture editor canvas. ${TOOLS.find((t) => t.id === tool)?.hint}. Keyboard: tool letters, arrow keys move the selected mark, Delete removes it, Ctrl Z undoes, plus and minus zoom, 0 fits, Command S or Control S saves and closes.`}
        >
          <canvas
            ref={canvasRef}
            className={`editor-canvas tool-${tool}${spacePan ? " panning" : ""}`}
            style={{ width: stageSize.w || undefined, height: stageSize.h || undefined }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => endPointer(event)}
            onPointerCancel={(event) => endPointer(event, true)}
            onDoubleClick={onDoubleClick}
          />
        </div>
        <div className="editor-zoombar" role="group" aria-label="Zoom">
          <button type="button" className="btn ghost small" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
            −
          </button>
          <output aria-label="Zoom level">{zoomPercent}%</output>
          <button type="button" className="btn ghost small" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
            +
          </button>
          <button type="button" className="btn ghost small" onClick={() => fitView("width")}>
            Fit width
          </button>
          <button type="button" className="btn ghost small" onClick={() => fitView("whole")}>
            Fit whole
          </button>
        </div>
      </div>

      <p className="editor-status" role="status" aria-live="polite">
        {status}
      </p>

      {textDraft && (
        <form
          className="editor-textform"
          onSubmit={(event) => {
            event.preventDefault();
            submitText();
          }}
        >
          <label htmlFor="editor-text-input">
            {textDraft.editingId ? "Edit label" : "Label text"}
          </label>
          <textarea
            id="editor-text-input"
            ref={textAreaRef}
            rows={2}
            value={textDraft.value}
            placeholder="e.g. Button overlaps the footer here"
            onChange={(event) =>
              setTextDraft({ ...textDraft, value: event.target.value })
            }
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submitText();
              }
              if (event.key === "Escape") setTextDraft(null);
            }}
          />
          <div className="btnrow">
            <button type="submit" className="btn small">
              {textDraft.editingId ? "Update label" : "Add label"}
            </button>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setTextDraft(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {tool === "crop" && (
        <div className="editor-cropbar">
          <span>
            {cropDraft
              ? `Section: ${cropDraft.w} × ${cropDraft.h} px`
              : "Drag the section to keep."}
          </span>
          <button type="button" className="btn small" disabled={!cropDraft} onClick={applyCrop}>
            Apply crop
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setCropDraft(null);
              setTool("select");
            }}
          >
            Cancel crop
          </button>
        </div>
      )}

      {liveState.crop && tool !== "crop" && (
        <div className="editor-cropbar">
          <span>
            Cropped to {liveState.crop.w} × {liveState.crop.h} px — marks
            outside the crop are clipped on export.
          </span>
          <button type="button" className="btn ghost small" onClick={resetCrop}>
            Reset crop
          </button>
        </div>
      )}

      {selected && (
        <div className="editor-selectionbar">
          <span>
            <b>{annotationLabel(selected)}</b> selected — drag to move,
            corner handle resizes, arrow keys nudge.
          </span>
          {selected.kind === "text" && (
            <button
              type="button"
              className="btn ghost small"
              onClick={() =>
                setTextDraft({
                  x: selected.x,
                  y: selected.y,
                  value: selected.text,
                  editingId: selected.id,
                })
              }
            >
              Edit text
            </button>
          )}
          <button type="button" className="btn ghost small" onClick={duplicateSelected}>
            Duplicate
          </button>
          <button type="button" className="btn ghost small danger" onClick={deleteSelected}>
            Delete
          </button>
        </div>
      )}

      {liveState.annotations.length > 0 && (
        <details className="editor-list">
          <summary>Marks ({liveState.annotations.length})</summary>
          <ul>
            {liveState.annotations.map((ann) => (
              <li key={ann.id}>
                <button
                  type="button"
                  className={ann.id === selectedId ? "chip active" : "chip"}
                  aria-pressed={ann.id === selectedId}
                  onClick={() => {
                    setTool("select");
                    setSelectedId(ann.id);
                  }}
                >
                  {annotationLabel(ann)}
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  aria-label={`Delete ${annotationLabel(ann)}`}
                  onClick={() => {
                    commit({
                      ...history.present,
                      annotations: history.present.annotations.filter(
                        (a) => a.id !== ann.id,
                      ),
                    });
                    if (selectedId === ann.id) setSelectedId(null);
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="editor-mockup">
        {mockupAllowed ? (
          <>
            <label className="editor-mockup-toggle">
              <input
                type="checkbox"
                checked={mockupOn}
                onChange={(event) => setMockupOn(event.target.checked)}
              />
              Device mockup (optional, off by default)
            </label>
            {mockupOn && (
              <>
                <div className="capture-chip-row" role="group" aria-label="Mockup template">
                  {MOCKUP_TEMPLATES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={template === item.id ? "chip active" : "chip"}
                      aria-pressed={template === item.id}
                      onClick={() => setMockupTemplate(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="capture-chip-row" role="group" aria-label="Mockup background">
                  {MOCKUP_BACKGROUNDS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={mockupBg === item.id ? "chip active" : "chip"}
                      aria-pressed={mockupBg === item.id}
                      onClick={() => setMockupBg(item.id)}
                    >
                      <span className={`mockup-swatch ${item.id}`} aria-hidden="true" />
                      {item.label}
                    </button>
                  ))}
                </div>
                {mockupPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="editor-mockup-preview"
                    src={mockupPreview}
                    alt={`Edited capture in a ${template} mockup`}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <p className="editor-mockup-note">
            Full-page captures export plain — no device mockup. Crop a
            section first and the optional mockup unlocks for the cropped
            image.
          </p>
        )}
      </div>

      <div className="editor-exportbar">
        <label>
          Format
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value as CaptureFormat)}
          >
            <option value="png">PNG</option>
            <option value="jpeg">JPG</option>
            <option value="webp">WebP</option>
            <option value="pdf">PDF</option>
          </select>
        </label>
        <button
          type="button"
          className="btn small"
          disabled={busy !== null}
          onClick={() => void downloadEdited()}
        >
          {busy === "download"
            ? "Preparing…"
            : `Download edited ${captureFormatLabel(format)}`}
        </button>
        <button
          type="button"
          className="btn ghost small"
          disabled={!canCopy || busy !== null}
          title={
            canCopy
              ? "Copy the edited PNG to your clipboard"
              : "Image clipboard is not supported in this browser"
          }
          onClick={() => void copyEdited()}
        >
          {busy === "copy" ? "Copying…" : "Copy edited (PNG)"}
        </button>
        {canShare && (
          <button
            type="button"
            className="btn ghost small"
            disabled={busy !== null}
            onClick={() => void shareEdited()}
          >
            {busy === "share" ? "Preparing…" : "Share edited…"}
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={onDownloadOriginal}>
          Download original
        </button>
        {hasEdits && (
          <button
            type="button"
            className="btn ghost small danger"
            onClick={() => void discardEdits()}
          >
            Discard edits
          </button>
        )}
      </div>
      <p className="editor-filename mono">{exportName(format)}</p>
    </div>
  );
}
