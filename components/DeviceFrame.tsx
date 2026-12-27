"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_HTML } from "@/lib/demo";
import { frameDims } from "@/lib/devices";
import { capScaleToWidth, frameScale, scaledSize } from "@/lib/engine";
import { effectiveRouterMode } from "@/lib/router";
import { attachFrameScrollListener } from "@/lib/scroll-sync";
import { useEverywidthStore } from "@/lib/store";
import type { Frame } from "@/lib/types";
import { previewLabel } from "@/lib/url";
import { useCapture } from "./Capture";
import { FrameToolbar } from "./FrameToolbar";
import { useToasts } from "./Toasts";

interface DeviceFrameProps {
  frame: Frame;
  index: number;
  total: number;
  focused: boolean;
  /** Measured canvas width; display scale is capped to fit inside it. */
  availableWidth?: number;
  onFocusToggle: (uid: number) => void;
  registerIframe: (uid: number, element: HTMLIFrameElement | null) => void;
  onFrameScroll: (uid: number, iframe: HTMLIFrameElement | null) => void;
  /** A (re)loaded document may need the extension sync relay re-injected. */
  onFrameLoad?: (uid: number) => void;
}

type LoadState = "loading" | "live" | "slow";

/**
 * One device frame. The iframe always renders at the true CSS viewport
 * size; only a CSS transform scales it for display, so media queries
 * inside the preview respond to the real width. Paused frames unmount
 * their iframe entirely, returning the browsing context's resources.
 */
export function DeviceFrame(props: DeviceFrameProps) {
  const { frame, index, total, focused } = props;
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const proxyEnabled = useEverywidthStore((s) => s.proxyEnabled);
  const setRouterMode = useEverywidthStore((s) => s.setRouterMode);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const openBlockedExplanation = useEverywidthStore((s) => s.openBlockedExplanation);
  const setSlowFrame = useEverywidthStore((s) => s.setSlowFrame);
  const effective = effectiveRouterMode(routerMode, mode, verdictStatus, extensionDetected);
  const placeholderMode =
    mode === "url" && (effective === "screenshot" || effective === "proxy")
      ? effective
      : null;
  const landscape = useEverywidthStore((s) => s.landscape);
  const zoom = useEverywidthStore((s) => s.zoom);
  const density = useEverywidthStore((s) => s.density);
  const grid = useEverywidthStore((s) => s.grid);
  const safe = useEverywidthStore((s) => s.safe);
  const removeFrame = useEverywidthStore((s) => s.removeFrame);
  const duplicateFrame = useEverywidthStore((s) => s.duplicateFrame);
  const moveFrame = useEverywidthStore((s) => s.moveFrame);
  const toggleRotate = useEverywidthStore((s) => s.toggleRotate);
  const togglePause = useEverywidthStore((s) => s.togglePause);
  const reloadFrame = useEverywidthStore((s) => s.reloadFrame);
  const { toast } = useToasts();
  const capture = useCapture();

  const { w, h, device } = frameDims(frame, landscape);
  const rawScale = frameScale({ w, h, kind: device.kind, zoom, density, landscape, focused });
  // No-overlap cap: never display wider than the canvas column (minus the
  // device bezel padding), whatever the zoom. The header labels the
  // actual shown percentage, so the cap is honest, not hidden clipping.
  const scale =
    props.availableWidth && props.availableWidth > 24
      ? capScaleToWidth(rawScale, w, props.availableWidth - 12)
      : rawScale;
  const display = scaledSize(w, h, scale);

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrollCleanupRef = useRef<(() => void) | null>(null);
  const onFrameScrollRef = useRef(props.onFrameScroll);
  onFrameScrollRef.current = props.onFrameScroll;

  useEffect(() => {
    if (frame.paused || placeholderMode) return;
    setLoadState("loading");
    const timer = window.setTimeout(() => {
      setLoadState((current) => (current === "loading" ? "slow" : current));
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [mode, url, frame.reloadKey, frame.paused, placeholderMode]);

  // A frame stuck loading is labelled slow-or-blocked; the small
  // Why? button explains on tap — nothing pops up automatically.
  useEffect(() => {
    const slow = loadState === "slow" && mode === "url" && !frame.paused && !placeholderMode;
    setSlowFrame(frame.uid, slow);
    return () => setSlowFrame(frame.uid, false);
  }, [loadState, mode, frame.paused, frame.uid, placeholderMode, setSlowFrame]);

  useEffect(() => {
    return () => {
      try {
        scrollCleanupRef.current?.();
      } catch {
        // Cross-origin navigation already detached it.
      }
    };
  }, []);

  // Attach in an effect (not only onLoad): the iframe window survives
  // navigation while documents/uids change under it, and a load-only
  // listener can end up bound to a stale closure/document — demo sync
  // then silently dies. The handler always reads the current frame.
  // loadTick rebinds after each navigation completes: switching
  // Preview -> Demo reruns this effect while the iframe still holds
  // the cross-origin document (attach returns null, no crash), then
  // onLoad bumps the tick so demo sync binds to the new document.
  const [loadTick, setLoadTick] = useState(0);
  useEffect(() => {
    if (frame.paused || placeholderMode) return;
    const cleanup = attachFrameScrollListener(iframeRef.current, () =>
      onFrameScrollRef.current(frame.uid, iframeRef.current),
    );
    if (!cleanup) return; // Cross-origin: extension relay owns this frame.
    scrollCleanupRef.current = cleanup;
    return cleanup;
  }, [frame.uid, frame.paused, frame.reloadKey, placeholderMode, mode, url, loadTick]);

  useEffect(() => {
    capture.registerFrame(frame.uid, {
      iframe: iframeRef.current,
      viewportEl: viewportRef.current,
    });
    return () => capture.registerFrame(frame.uid, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame.uid, frame.paused, frame.reloadKey, placeholderMode]);

  const handleLoad = () => {
    setLoadState("live");
    setLoadTick((tick) => tick + 1);
    props.onFrameLoad?.(frame.uid);
  };

  const badge = frame.paused
    ? { text: "Paused", className: "frame-badge paused" }
    : placeholderMode === "screenshot"
      ? { text: "Screenshot mode", className: "frame-badge paused" }
      : placeholderMode === "proxy"
        ? {
            text: proxyEnabled ? "Proxy · endpoint required" : "Proxy · gated off",
            className: "frame-badge slow",
          }
        : loadState === "live"
          ? {
              text:
                effective === "extension"
                  ? extensionDetected
                    ? "Live"
                    : "Responded — blank means extension inactive"
                  : "Live",
              className: "frame-badge live",
            }
          : loadState === "slow"
            ? { text: "Slow or blocked — check frame", className: "frame-badge slow" }
            : { text: "Loading…", className: "frame-badge" };

  const host = (() => {
    try {
      return url ? new URL(url).hostname : "";
    } catch {
      return "";
    }
  })();
  const showWhy =
    mode === "url" &&
    !frame.paused &&
    (verdictStatus === "blocked" || verdictStatus === "unknown" || loadState === "slow") &&
    !extensionDetected;
  const whyButton = showWhy ? (
    <button
      type="button"
      className="why-btn"
      aria-haspopup="dialog"
      title="Why can't this site be viewed live here?"
      aria-label={`Why ${host || "this site"} can't be viewed live in the ${device.name} frame`}
      onClick={() =>
        openBlockedExplanation(
          verdictStatus === "blocked" ? "blocked" : loadState === "slow" ? "slow" : "unknown",
          true,
        )
      }
    >
      Why?
    </button>
  ) : null;

  return (
    <article
      className={`frame-card${focused ? " focused" : ""}${
        capture.busyUid === frame.uid ? " is-capturing" : ""
      }`}
      data-frame-uid={frame.uid}
      aria-label={`${device.name} frame`}
      aria-busy={capture.busyUid === frame.uid || undefined}
    >
      <div className="frame-head">
        <div className="frame-title">
          <h3 title={device.name}>{device.name}</h3>
          <div className="frame-dims mono">
            {w} × {h} CSS px · DPR {device.dpr} · shown at {Math.round(scale * 100)}%
          </div>
        </div>
        <span className={badge.className} role="status">
          {badge.text}
        </span>
        {whyButton}
      </div>
      <FrameToolbar
        frame={frame}
        deviceName={device.name}
        focused={focused}
        isFirst={index === 0}
        isLast={index === total - 1}
        onFocus={() => props.onFocusToggle(frame.uid)}
        onRotate={() => toggleRotate(frame.uid)}
        onTogglePause={() => togglePause(frame.uid)}
        onReload={() => reloadFrame(frame.uid)}
        onDuplicate={() => {
          duplicateFrame(frame.uid);
          toast(`${device.name} duplicated.`);
        }}
        onMove={(direction) => moveFrame(frame.uid, direction)}
        captureBusy={capture.busyUid === frame.uid}
        captureSheetOpen={capture.sheetUid === frame.uid}
        onCapture={(anchor) => capture.captureFrame(frame.uid, anchor)}
        onCaptureFullPage={(anchor) => capture.captureFullPage(frame.uid, anchor)}
        onRemove={() => {
          removeFrame(frame.uid);
          toast(`${device.name} removed — undo restores it.`);
        }}
      />
      <div className="frame-viewport" ref={viewportRef} style={{ width: display.w + 12 }}>
        {placeholderMode && !frame.paused ? (
          <div
            className="mode-placeholder"
            style={{ width: display.w, height: Math.min(display.h, 520), minHeight: 220 }}
          >
            {placeholderMode === "screenshot" ? (
              <>
                <strong>Screenshot mode</strong>
                <span>
                  {w} × {h} CSS px · server-rendered exact widths (#3, no user scrolling)
                  need the headless screenshot service (not configured here), so this frame
                  is a labelled placeholder — not a fake preview. Guided tab capture (#4)
                  means you scroll the real site in another tab/window and Everywidth
                  stitches one image; it does not live-render that tab in every frame.
                  On mobile guided capture is limited — desktop Chrome recommended.
                </span>
                <span className="btnrow" style={{ justifyContent: "center", marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn small"
                    aria-haspopup="dialog"
                    onClick={(event) =>
                      capture.captureFullPage(frame.uid, event.currentTarget)
                    }
                  >
                    Guided capture — you scroll…
                  </button>
                  <a className="btn ghost small" href={url} target="_blank" rel="noreferrer">
                    Open original ↗
                  </a>
                  {whyButton}
                </span>
              </>
            ) : (
              <>
                <strong>Proxy · experimental</strong>
                <span>
                  {proxyEnabled
                    ? "Gate enabled for this session, but no proxy endpoint is run here — Everywidth does not ship an open public proxy. A live proxy route needs an allowlist, SSRF guards, timeouts, size caps and no credential forwarding."
                    : "Proxy mode is off. Enable the experimental gate in the preview-mode panel to review its limits — it never turns on from a share link or saved state."}
                </span>
                <span className="btnrow" style={{ justifyContent: "center", marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      document
                        .getElementById("router-panel")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      document.getElementById("proxy-gate")?.focus({ preventScroll: true });
                    }}
                  >
                    Review proxy gate
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setRouterMode("screenshot")}
                  >
                    Use Screenshot instead
                  </button>
                  {whyButton}
                </span>
              </>
            )}
          </div>
        ) : frame.paused ? (
          <div className="frame-paused" style={{ width: display.w, height: Math.min(display.h, 420) }}>
            <p>
              <strong>{device.name} paused.</strong>
              <br />
              The live frame is unmounted to free memory.
            </p>
            <button type="button" className="btn small" onClick={() => togglePause(frame.uid)}>
              Resume frame
            </button>
          </div>
        ) : (
          <div className="frame-scaler" style={{ width: display.w, height: display.h }}>
            <iframe
              key={frame.reloadKey ?? 0}
              ref={(element) => {
                iframeRef.current = element;
                props.registerIframe(frame.uid, element);
              }}
              title={`${device.name} preview of ${previewLabel(mode, url)} at ${w} by ${h} CSS pixels`}
              width={w}
              height={h}
              style={{ transform: `scale(${scale})` }}
              loading="lazy"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              {...(mode === "demo" ? { srcDoc: DEMO_HTML } : { src: url })}
            />
            {grid && <div className="overlay-grid" aria-hidden="true" />}
            {safe && <div className="overlay-safe" aria-hidden="true" />}
          </div>
        )}
      </div>
    </article>
  );
}
