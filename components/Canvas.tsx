"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { liveFrameBudget } from "@/lib/engine";
import { effectiveRouterMode } from "@/lib/router";
import {
  extensionSyncSupported,
  isScrollEcho,
  scrollRatio,
  scrollTopForRatio,
  syncScrollNote,
  syncScrollState,
} from "@/lib/scroll-sync";
import { useEverywidthStore } from "@/lib/store";
import { BreakpointRuler } from "./BreakpointRuler";
import { useCapture } from "./Capture";
import { DeviceFrame } from "./DeviceFrame";

/**
 * The multi-device canvas.
 *
 * Sync scroll: demo / same-origin frames are mirrored directly by
 * the page. Cross-origin frames cannot be scripted by a web page, so
 * Everywidth — Preview & Unblock v0.3.7+ joins the exact direct
 * device frames through its proportional, loop-guarded relay — no
 * prompt. Without it, the note says so plainly instead of pretending.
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
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const url = useEverywidthStore((s) => s.url);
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
  const appliedRef = useRef(new Map<number, { ratio: number; at: number }>());
  const [syncParticipants, setSyncParticipants] = useState(0);
  const [frameLoadTick, setFrameLoadTick] = useState(0);
  const syncTokenRef = useRef("");
  const syncActiveRef = useRef(false);

  const registerIframe = useCallback((uid: number, element: HTMLIFrameElement | null) => {
    if (element) iframesRef.current.set(uid, element);
    else iframesRef.current.delete(uid);
  }, []);

  const onFrameScroll = useCallback(
    (sourceUid: number, sourceElement?: HTMLIFrameElement | null) => {
      if (!sync) return;
      const source = sourceElement ?? iframesRef.current.get(sourceUid);
      if (!source) return;
      try {
        const sourceWin = source.contentWindow;
        const sourceDoc = source.contentDocument;
        if (!sourceWin || !sourceDoc) return;
        const ratio = scrollRatio(
          sourceWin.scrollY,
          sourceDoc.documentElement.scrollHeight,
          sourceWin.innerHeight,
        );
        if (isScrollEcho(ratio, appliedRef.current.get(sourceUid), Date.now()))
          return;
        const targets = new Map(iframesRef.current);
        if (targets.size < 2 && canvasRef.current) {
          canvasRef.current
            .querySelectorAll("iframe")
            .forEach((iframe, index) => targets.set(-1 - index, iframe));
        }
        targets.forEach((iframe, uid) => {
          if (uid === sourceUid || iframe === source) return;
          try {
            const win = iframe.contentWindow;
            const doc = iframe.contentDocument;
            if (!win || !doc) return;
            appliedRef.current.set(uid, { ratio, at: Date.now() });
            win.scrollTo({
              top: scrollTopForRatio(
                ratio,
                doc.documentElement.scrollHeight,
                win.innerHeight,
              ),
              left: win.scrollX,
              behavior: "instant" as ScrollBehavior,
            });
          } catch {
            // Cross-origin: the extension relay owns those frames.
          }
        });
      } catch {
        // Cross-origin source: the extension relay reports it.
      }
    },
    [sync],
  );

  const liveFrames = !(mode === "url" && (effective === "screenshot" || effective === "proxy"));
  const frameSignature = frames
    .map((f) => `${f.uid}:${f.paused ? 1 : 0}:${f.reloadKey}`)
    .join("|");
  const extensionSync =
    sync &&
    mode === "url" &&
    liveFrames &&
    extensionDetected &&
    extensionSyncSupported(extensionVersion);

  // Extension relay lifecycle: start/update while Sync scroll is on
  // for a live cross-origin preview (frame loads re-inject the new
  // document), stop when it turns off. Quiet — status is one note.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin)
        return;
      const data = event.data as {
        type?: string;
        token?: string;
        ok?: boolean;
        participants?: number;
      } | null;
      if (data?.type !== "everywidth-unblock:sync-status") return;
      if (!data.token || data.token !== syncTokenRef.current) return;
      setSyncParticipants(data.ok ? Math.max(0, Number(data.participants) || 0) : 0);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!extensionSync || !url) {
      if (syncActiveRef.current) {
        syncActiveRef.current = false;
        setSyncParticipants(0);
        window.postMessage(
          { type: "everywidth-unblock:sync-stop" },
          window.location.origin,
        );
      }
      return;
    }
    if (!syncTokenRef.current)
      syncTokenRef.current = `ewsync-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2)}`;
    syncActiveRef.current = true;
    window.postMessage(
      {
        type: "everywidth-unblock:sync-start",
        previewUrl: url,
        token: syncTokenRef.current,
      },
      window.location.origin,
    );
  }, [extensionSync, url, frameSignature, frameLoadTick]);

  useEffect(
    () => () => {
      if (syncActiveRef.current)
        window.postMessage(
          { type: "everywidth-unblock:sync-stop" },
          window.location.origin,
        );
    },
    [],
  );

  const syncState = syncScrollState({
    sync,
    mode,
    url,
    pageOrigin: typeof window === "undefined" ? "" : window.location.origin,
    liveFrames,
    extensionDetected,
    extensionVersion,
    participants: syncParticipants,
  });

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
        {syncScrollNote(syncState, syncParticipants)}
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
              onFrameLoad={() => setFrameLoadTick((tick) => tick + 1)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
