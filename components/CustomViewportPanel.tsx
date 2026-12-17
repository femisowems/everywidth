"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_HTML } from "@/lib/demo";
import { BREAKPOINTS, bandFor } from "@/lib/devices";
import { CUSTOM_MAX, CUSTOM_MIN, sweepPreviewScale, sweepWidthAt } from "@/lib/engine";
import { effectiveRouterMode } from "@/lib/router";
import { showWhyButtons } from "@/lib/blocked";
import { useEverywidthStore } from "@/lib/store";
import { previewLabel } from "@/lib/url";
import { useCapture } from "./Capture";
import { useToasts } from "./Toasts";

interface CustomViewportPanelProps {
  /** Incremented by the workspace keyboard shortcut to toggle the sweep. */
  sweepCommand?: number;
}

const SWEEP_FROM = 320;
const SWEEP_TO = 1920;
const SWEEP_DURATION_MS = 14000;

/**
 * Custom viewport sizing plus the breakpoint sweep: an animated frame
 * that travels 320→1920 (and back) so you see the precise width where
 * a layout gives up. The sweep writes width through refs +
 * requestAnimationFrame; React state only carries the readout.
 */
export function CustomViewportPanel({ sweepCommand = 0 }: CustomViewportPanelProps) {
  const customEnabled = useEverywidthStore((s) => s.customEnabled);
  const setCustomEnabled = useEverywidthStore((s) => s.setCustomEnabled);
  const customW = useEverywidthStore((s) => s.customW);
  const customH = useEverywidthStore((s) => s.customH);
  const setCustomSize = useEverywidthStore((s) => s.setCustomSize);
  const addFrame = useEverywidthStore((s) => s.addFrame);
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const anySlow = useEverywidthStore((s) => s.slowFrameUids.length > 0);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const openBlockedExplanation = useEverywidthStore((s) => s.openBlockedExplanation);
  const effective = effectiveRouterMode(routerMode, mode, verdictStatus, extensionDetected);
  const sweepPlaceholder =
    mode === "url" && (effective === "screenshot" || effective === "proxy")
      ? effective
      : null;
  const reduceMotionPref = useEverywidthStore((s) => s.reduceMotion);
  const { toast } = useToasts();
  const capture = useCapture();
  const sweepIframeRef = useRef<HTMLIFrameElement | null>(null);
  const sweepViewportRef = useRef<HTMLDivElement | null>(null);

  const [sweepW, setSweepW] = useState(SWEEP_FROM);
  const [playing, setPlaying] = useState(false);
  // Measured stage width: the sweep preview fits inside its panel and a
  // height cap, so it reads as one resizable viewport — not a device
  // frame, and never a full-height phone screen in the sidebar.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => setStageWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const progressRef = useRef(0);
  const directionRef = useRef<1 | -1>(1);
  const lastCommandRef = useRef(sweepCommand);

  const prefersReduced =
    reduceMotionPref ||
    (typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    if (sweepCommand !== lastCommandRef.current) {
      lastCommandRef.current = sweepCommand;
      if (!prefersReduced) setPlaying((value) => !value);
    }
  }, [sweepCommand, prefersReduced]);

  // Disabling the section stops the sweep animation immediately.
  useEffect(() => {
    if (!customEnabled) setPlaying(false);
  }, [customEnabled]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const delta = (now - last) / SWEEP_DURATION_MS;
      last = now;
      progressRef.current += delta * directionRef.current;
      if (progressRef.current >= 1) {
        progressRef.current = 1;
        directionRef.current = -1;
      } else if (progressRef.current <= 0) {
        progressRef.current = 0;
        directionRef.current = 1;
      }
      setSweepW(sweepWidthAt(progressRef.current, SWEEP_FROM, SWEEP_TO));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const stepSweep = (deltaPx: number) => {
    setPlaying(false);
    setSweepW((current) => {
      const next = Math.min(SWEEP_TO, Math.max(SWEEP_FROM, current + deltaPx));
      // Keep the animation progress roughly in sync for resume.
      progressRef.current = (next - SWEEP_FROM) / (SWEEP_TO - SWEEP_FROM);
      return next;
    });
  };

  // Opt-in section: rendering nothing when disabled unloads the sweep
  // iframe, and the effect above stops the animation. Custom frames
  // already added to the canvas are untouched.
  if (!customEnabled) return null;

  const disableSection = () => {
    setCustomEnabled(false);
    toast("Custom width & sweep disabled — section hidden, sweep stopped, custom frames kept.");
    requestAnimationFrame(() =>
      document.getElementById("custom-section-toggle")?.focus({ preventScroll: true }),
    );
  };

  const sweepAvailable = stageWidth > 48 ? stageWidth - 36 : 220;
  const sweepScale = sweepPreviewScale(sweepW, sweepAvailable, 800);
  const sweepDisplayW = Math.max(80, Math.round(sweepW * sweepScale));
  const sweepDisplayH = Math.round(800 * sweepScale);

  return (
    <section
      className="card"
      id="custom-viewport-panel"
      aria-labelledby="custom-viewport-title"
    >
      <div className="item-head">
        <h2
          id="custom-viewport-title"
          tabIndex={-1}
          style={{ margin: "0 0 4px", fontSize: "1.05rem" }}
        >
          Custom width &amp; sweep
        </h2>
        <button type="button" className="btn ghost small" onClick={disableSection}>
          Disable
        </button>
      </div>
      <p className="sub" style={{ fontSize: "0.88rem" }}>
        Dial an exact viewport, or sweep 320→1920 to find the breaking pixel.
        Turn it off with the toolbar toggle or Disable; custom frames already
        on the canvas stay put.
      </p>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="custom-w-range">
            Width — <span className="mono">{customW}px</span> ({bandFor(customW)})
          </label>
          <input
            id="custom-w-range"
            type="range"
            min={CUSTOM_MIN}
            max={CUSTOM_MAX}
            step={1}
            value={customW}
            onChange={(event) => setCustomSize(Number(event.target.value), customH)}
          />
        </div>
        <div className="form-row">
          <div className="field">
            <label htmlFor="custom-w-num">Width (px)</label>
            <input
              id="custom-w-num"
              type="number"
              min={CUSTOM_MIN}
              max={CUSTOM_MAX}
              value={customW}
              onChange={(event) => setCustomSize(Number(event.target.value), customH)}
            />
          </div>
          <div className="field">
            <label htmlFor="custom-h-num">Height (px)</label>
            <input
              id="custom-h-num"
              type="number"
              min={320}
              max={1800}
              value={customH}
              onChange={(event) => setCustomSize(customW, Number(event.target.value))}
            />
          </div>
        </div>
        <div className="chiprow" role="group" aria-label="Breakpoint widths">
          {BREAKPOINTS.map((width) => (
            <button
              key={width}
              type="button"
              className="chip"
              aria-pressed={customW === width}
              onClick={() => setCustomSize(width, customH)}
            >
              {width}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            addFrame({
              c: { name: `Custom ${customW}`, w: customW, h: customH, dpr: 1, kind: "custom" },
            });
            toast(`Custom ${customW} × ${customH} frame added to the canvas.`);
          }}
        >
          Add {customW} × {customH} frame
        </button>
      </div>

      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />

      <div className="item-head">
        <h3 style={{ margin: 0, fontSize: "0.98rem" }}>Breakpoint sweep</h3>
        <span className="sweep-readout" aria-live="polite">
          {sweepW}px <span>· {bandFor(sweepW)}</span>
        </span>
      </div>
      <div className="btnrow">
        <button
          type="button"
          className="btn small"
          aria-pressed={playing}
          disabled={prefersReduced}
          onClick={() => setPlaying((value) => !value)}
        >
          {playing ? "Pause sweep" : "Play sweep 320→1920"}
        </button>
        <button type="button" className="btn ghost small" onClick={() => stepSweep(-40)} aria-label="Step sweep 40 pixels narrower">
          −40px
        </button>
        <button type="button" className="btn ghost small" onClick={() => stepSweep(40)} aria-label="Step sweep 40 pixels wider">
          +40px
        </button>
        <button
          type="button"
          className="btn ghost small"
          aria-label={`Capture sweep viewport at ${sweepW} pixels as PNG`}
          onClick={() =>
            capture.captureCustom({
              name: `Sweep ${sweepW}`,
              w: sweepW,
              h: 800,
              iframe: sweepIframeRef.current,
              viewportEl: sweepViewportRef.current,
            })
          }
        >
          Capture sweep PNG
        </button>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => {
            addFrame({
              c: { name: `Sweep ${sweepW}`, w: sweepW, h: 800, dpr: 1, kind: "custom" },
            });
            toast(`Pinned a ${sweepW}px frame to the canvas.`);
          }}
        >
          Pin this width
        </button>
      </div>
      {prefersReduced && (
        <p className="sub" style={{ fontSize: "0.86rem", marginTop: 8 }}>
          Reduced motion is on, so the sweep steps manually instead of animating.
        </p>
      )}
      <div className="sweep-stage" ref={stageRef}>
        <div className="sweep-stage-head">
          <strong>Breakpoint sweep preview</strong>
          <span>One resizable viewport — not a device frame.</span>
          {showWhyButtons({ mode, verdict: verdictStatus, anySlow, extensionDetected }) && (
            <button
              type="button"
              className="why-btn"
              aria-haspopup="dialog"
              aria-label="Why this site can't be viewed live in the sweep preview"
              onClick={() =>
                openBlockedExplanation(
                  verdictStatus === "blocked" ? "blocked" : anySlow ? "slow" : "unknown",
                  true,
                )
              }
            >
              Why?
            </button>
          )}
        </div>
        <div
          className="frame-viewport sweep-viewport"
          ref={sweepViewportRef}
          style={{ width: sweepDisplayW + 12 }}
        >
          {sweepPlaceholder ? (
            <div
              className="mode-placeholder"
              style={{ width: sweepDisplayW, height: Math.min(sweepDisplayH, 420), minHeight: 200 }}
            >
              <strong>
                {sweepPlaceholder === "screenshot" ? "Screenshot mode" : "Proxy · experimental"}
              </strong>
              <span>
                The sweep preview needs a live frame. Switch to Live iframe or Extension
                unblock to sweep this site, or use guided capture in Screenshot mode.
              </span>
              {showWhyButtons({ mode, verdict: verdictStatus, anySlow, extensionDetected }) && (
                <button
                  type="button"
                  className="why-btn"
                  aria-haspopup="dialog"
                  onClick={() =>
                    openBlockedExplanation(
                      verdictStatus === "blocked" ? "blocked" : anySlow ? "slow" : "unknown",
                      true,
                    )
                  }
                >
                  Why?
                </button>
              )}
            </div>
          ) : (
          <div
            className="frame-scaler"
            style={{ width: sweepDisplayW, height: sweepDisplayH }}
          >
          <iframe
            ref={sweepIframeRef}
            title={`Breakpoint sweep preview of ${previewLabel(mode, url)} at ${sweepW} CSS pixels wide`}
            width={sweepW}
            height={800}
            style={{ transform: `scale(${sweepScale})` }}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            referrerPolicy="no-referrer"
            {...(mode === "demo" ? { srcDoc: DEMO_HTML } : { src: url })}
            />
          </div>
          )}
        </div>
        <p className="sweep-scale-note">
          {sweepW} × 800 CSS px · shown at {Math.round(sweepScale * 100)}% · {bandFor(sweepW)}
        </p>
      </div>
    </section>
  );
}
