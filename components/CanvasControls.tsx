"use client";

import { useEverywidthStore } from "@/lib/store";
import { CaptureMenu } from "./Capture";
import { useToasts } from "./Toasts";
import type { Density, Zoom } from "@/lib/types";

/**
 * Canvas-wide controls: orientation, zoom, density, overlays,
 * sync-scroll, and layout undo/redo.
 */
export function CanvasControls() {
  const landscape = useEverywidthStore((s) => s.landscape);
  const zoom = useEverywidthStore((s) => s.zoom);
  const density = useEverywidthStore((s) => s.density);
  const grid = useEverywidthStore((s) => s.grid);
  const ruler = useEverywidthStore((s) => s.ruler);
  const safe = useEverywidthStore((s) => s.safe);
  const sync = useEverywidthStore((s) => s.sync);
  const darkCanvas = useEverywidthStore((s) => s.darkCanvas);
  const customEnabled = useEverywidthStore((s) => s.customEnabled);
  const canUndo = useEverywidthStore((s) => s.past.length > 0);
  const canRedo = useEverywidthStore((s) => s.future.length > 0);

  const setLandscape = useEverywidthStore((s) => s.setLandscape);
  const setZoom = useEverywidthStore((s) => s.setZoom);
  const setDensity = useEverywidthStore((s) => s.setDensity);
  const toggleCanvasFlag = useEverywidthStore((s) => s.toggleCanvasFlag);
  const setCustomEnabled = useEverywidthStore((s) => s.setCustomEnabled);
  const { toast } = useToasts();

  const toggleCustomSection = () => {
    const next = !customEnabled;
    setCustomEnabled(next);
    toast(
      next
        ? "Custom width & sweep enabled — dial a width, pin it, or play the sweep."
        : "Custom width & sweep disabled — section hidden, sweep stopped, custom frames kept.",
    );
    if (next) {
      // Move focus to the revealed section heading once it renders.
      requestAnimationFrame(() => {
        const heading = document.getElementById("custom-viewport-title");
        heading?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        heading?.focus({ preventScroll: true });
      });
    }
  };
  const undo = useEverywidthStore((s) => s.undo);
  const redo = useEverywidthStore((s) => s.redo);
  const frameCount = useEverywidthStore((s) => s.frames.length);
  const resetScreensToDefault = useEverywidthStore((s) => s.resetScreensToDefault);

  const toggles = [
    { flag: "grid" as const, label: "Grid", value: grid, title: "12-column layout grid overlay" },
    { flag: "ruler" as const, label: "Ruler", value: ruler, title: "Breakpoint ruler above the canvas" },
    { flag: "safe" as const, label: "Safe area", value: safe, title: "Safe-area inset overlay" },
    {
      flag: "sync" as const,
      label: "Sync scroll",
      value: sync,
      title: "Synchronize scrolling where the browser allows it (demo and same-origin pages)",
    },
    { flag: "darkCanvas" as const, label: "Dark canvas", value: darkCanvas, title: "Dark canvas background" },
  ];

  return (
    <>
      <div className="ctl-group">
        <span className="lbl">Orientation</span>
        <div className="toggle-row" role="group" aria-label="Orientation">
          <button
            type="button"
            className="chip"
            aria-pressed={!landscape}
            onClick={() => setLandscape(false)}
          >
            Portrait
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={landscape}
            onClick={() => setLandscape(true)}
          >
            Landscape
          </button>
        </div>
      </div>

      <div className="field">
        <label htmlFor="zoom-select">Zoom</label>
        <select
          id="zoom-select"
          value={zoom}
          onChange={(event) => setZoom(event.target.value as Zoom)}
        >
          <option value="fit">Fit each frame</option>
          <option value="0.25">25%</option>
          <option value="0.5">50%</option>
          <option value="0.75">75%</option>
          <option value="1">100% (true size)</option>
        </select>
      </div>

      <div className="field">
        <label htmlFor="density-select">Density</label>
        <select
          id="density-select"
          value={density}
          onChange={(event) => setDensity(event.target.value as Density)}
        >
          <option value="comfortable">Comfortable</option>
          <option value="compact">Compact</option>
        </select>
      </div>

      <div className="ctl-group">
        <span className="lbl">Overlays &amp; canvas</span>
        <div className="toggle-row" role="group" aria-label="Overlays and canvas options">
          {toggles.map((toggle) => (
            <button
              key={toggle.flag}
              type="button"
              className="chip"
              aria-pressed={toggle.value}
              title={toggle.title}
              data-tour={toggle.flag === "sync" ? "sync" : undefined}
              onClick={() => toggleCanvasFlag(toggle.flag)}
            >
              {toggle.label}
            </button>
          ))}
        </div>
      </div>

      <div className="ctl-group">
        <span className="lbl">Custom</span>
        <div className="toggle-row" role="group" aria-label="Custom width and sweep section">
          <button
            type="button"
            id="custom-section-toggle"
            className="chip"
            aria-pressed={customEnabled}
            aria-expanded={customEnabled}
            aria-controls="custom-viewport-panel"
            title="Show or hide the custom width and breakpoint sweep section"
            onClick={toggleCustomSection}
          >
            Custom width &amp; sweep
          </button>
        </div>
      </div>

      <CaptureMenu />

      <div className="ctl-group">
        <span className="lbl">Screens · {frameCount} open</span>
        <div className="toggle-row">
          <button
            type="button"
            className="chip"
            title="Restore the calm default — Desktop Full HD + iPhone 16 Pro (2 frames). URL, preview mode and preferences are kept; undo brings your screens back."
            onClick={() => {
              resetScreensToDefault();
              toast("Screens reset to the calm default — Desktop Full HD + iPhone 16 Pro. URL and mode kept.");
            }}
          >
            Reset screens · Desktop + iPhone
          </button>
        </div>
      </div>

      <div className="ctl-group">
        <span className="lbl">Layout history</span>
        <div className="toggle-row">
          <button type="button" className="chip" onClick={undo} disabled={!canUndo} aria-label="Undo layout change">
            ↩ Undo
          </button>
          <button type="button" className="chip" onClick={redo} disabled={!canRedo} aria-label="Redo layout change">
            ↪ Redo
          </button>
        </div>
      </div>
    </>
  );
}
