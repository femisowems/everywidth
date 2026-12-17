"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { liveFrameBudget } from "@/lib/engine";
import { effectiveRouterMode } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { BreakpointRuler } from "./BreakpointRuler";
import { useCapture } from "./Capture";
import { DeviceFrame } from "./DeviceFrame";

/**
 * The multi-device canvas.
 *
 * Sync scroll: when a frame the browser lets us script (the demo, or a
 * same-origin page) scrolls, every other scriptable frame scrolls to
 * the same proportional position. Cross-origin frames cannot be
 * scripted — that is a browser security rule, and the note under the
 * canvas says so instead of pretending otherwise.
 */
export function Canvas() {
  const frames = useEverywidthStore((s) => s.frames);
  const ruler = useEverywidthStore((s) => s.ruler);
  const sync = useEverywidthStore((s) => s.sync);
  const darkCanvas = useEverywidthStore((s) => s.darkCanvas);
  const mode = useEverywidthStore((s) => s.mode);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const effective = effectiveRouterMode(routerMode, mode, verdictStatus, extensionDetected);

  const capture = useCapture();
  const focusedUid = capture.focusedUid;
  const setFocusedUid = capture.setFocusedUid;
  // Measured canvas width: frames cap their display scale to this, so no
  // frame can ever be wider than its column (the overlap in the wild).
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const measure = () => setAvailableWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frames.length]);
  const iframesRef = useRef(new Map<number, HTMLIFrameElement>());
  const syncingRef = useRef(false);

  const registerIframe = useCallback((uid: number, element: HTMLIFrameElement | null) => {
    if (element) iframesRef.current.set(uid, element);
    else iframesRef.current.delete(uid);
  }, []);

  const onFrameScroll = useCallback(
    (sourceUid: number) => {
      if (!sync || syncingRef.current) return;
      const source = iframesRef.current.get(sourceUid);
      if (!source) return;
      try {
        const sourceWin = source.contentWindow;
        const sourceDoc = source.contentDocument;
        if (!sourceWin || !sourceDoc) return;
        const max = Math.max(1, sourceDoc.documentElement.scrollHeight - sourceWin.innerHeight);
        const ratio = Math.min(1, Math.max(0, sourceWin.scrollY / max));
        syncingRef.current = true;
        iframesRef.current.forEach((iframe, uid) => {
          if (uid === sourceUid) return;
          try {
            const win = iframe.contentWindow;
            const doc = iframe.contentDocument;
            if (!win || !doc) return;
            const targetMax = Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
            win.scrollTo(0, ratio * targetMax);
          } catch {
            // Cross-origin: not scriptable, by design.
          }
        });
        requestAnimationFrame(() => {
          syncingRef.current = false;
        });
      } catch {
        // Cross-origin source: nothing to sync from.
      }
    },
    [sync],
  );

  const budget = liveFrameBudget(frames.length, frames.filter((f) => f.paused).length);

  return (
    <section
      className={`canvas-shell${darkCanvas ? " dark" : ""}`}
      aria-label="Device preview canvas"
      ref={capture.registerCanvasShell}
    >
      {ruler && <BreakpointRuler />}
      <p className={`budget-note ${budget.level === "ok" ? "" : budget.level}`} role="status">
        {mode === "url" && effective === "screenshot"
          ? `${frames.length} screenshot placeholders — no live frames are loaded for this blocked site. Server-rendered exact widths need the headless service (no user scrolling); guided tab capture (you scroll the real tab) is in the preview-mode panel. `
          : mode === "url" && effective === "proxy"
            ? `${frames.length} proxy-gate placeholders — no proxy endpoint is run here. `
            : budget.message}
        {sync
          ? mode === "demo"
            ? " Sync scroll is on — scroll any demo frame and the rest follow."
            : " Sync scroll applies only where the browser allows scripting a frame (same-origin); cross-origin frames scroll independently."
          : " Sync scroll is off."}
      </p>
      {frames.length === 0 ? (
        <div className="empty-canvas">
          <h2>No frames on the canvas</h2>
          <p>Add a device from the library, pick a preset, or undo to bring the last set back.</p>
        </div>
      ) : (
        <div className="canvas" ref={canvasRef}>
          {frames.map((frame, index) => (
            <DeviceFrame
              key={frame.uid}
              frame={frame}
              index={index}
              total={frames.length}
              focused={focusedUid === frame.uid}
              availableWidth={availableWidth}
              onFocusToggle={(uid) => setFocusedUid(focusedUid === uid ? null : uid)}
              registerIframe={registerIframe}
              onFrameScroll={onFrameScroll}
            />
          ))}
        </div>
      )}
    </section>
  );
}
