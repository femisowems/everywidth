"use client";

import { useEffect, useRef, useState } from "react";
import type { Frame } from "@/lib/types";

interface FrameToolbarProps {
  frame: Frame;
  deviceName: string;
  focused: boolean;
  isFirst: boolean;
  isLast: boolean;
  onFocus: () => void;
  onRotate: () => void;
  onTogglePause: () => void;
  onReload: () => void;
  onDuplicate: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  captureBusy: boolean;
  captureSheetOpen: boolean;
  onCapture: (anchor: HTMLElement) => void;
  onCaptureFullPage: (anchor: HTMLElement) => void;
}

/**
 * Per-frame actions in one compact row: icon + text on desktop,
 * icon-only on phones (labels stay in aria-label/title), secondary
 * actions in an overflow menu so the row never wraps into an orphan
 * button above the device. Spaces-style rounded buttons.
 */
export function FrameToolbar(props: FrameToolbarProps) {
  const { frame, deviceName, focused, isFirst, isLast } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  const run = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <div className="frame-tools" role="group" aria-label={`Actions for ${deviceName}`}>
      <button
        type="button"
        className="mini-btn ft-btn"
        aria-pressed={focused}
        aria-label={focused ? `Unfocus ${deviceName}` : `Focus ${deviceName} at full canvas width`}
        title={focused ? "Unfocus" : "Focus"}
        onClick={props.onFocus}
      >
        <span className="ft-ico" aria-hidden="true">⤢</span>
        <span className="ft-txt">{focused ? "Unfocus" : "Focus"}</span>
      </button>
      <button
        type="button"
        className="mini-btn ft-btn"
        aria-label={`Rotate ${deviceName}`}
        title="Rotate"
        onClick={props.onRotate}
      >
        <span className="ft-ico" aria-hidden="true">⟳</span>
        <span className="ft-txt">Rotate</span>
      </button>
      <button
        type="button"
        className="mini-btn ft-btn"
        aria-pressed={Boolean(frame.paused)}
        aria-label={frame.paused ? `Resume ${deviceName}` : `Pause ${deviceName} to free resources`}
        title={frame.paused ? "Resume" : "Pause"}
        onClick={props.onTogglePause}
      >
        <span className="ft-ico" aria-hidden="true">{frame.paused ? "▶" : "❚❚"}</span>
        <span className="ft-txt">{frame.paused ? "Resume" : "Pause"}</span>
      </button>
      <button
        type="button"
        className="mini-btn ft-btn"
        aria-label={`Reload ${deviceName}`}
        title="Reload"
        onClick={props.onReload}
      >
        <span className="ft-ico" aria-hidden="true">↻</span>
        <span className="ft-txt">Reload</span>
      </button>
      <button
        type="button"
        className="mini-btn ft-btn ft-capture"
        data-capture-button={frame.uid}
        aria-haspopup="dialog"
        aria-expanded={props.captureSheetOpen}
        aria-controls="device-capture-sheet"
        aria-busy={props.captureBusy || undefined}
        disabled={props.captureBusy}
        aria-label={`Capture ${deviceName} — choose visible or full page and format`}
        title={`Capture ${deviceName} — visible or full page, PNG/JPG/WebP/PDF`}
        onClick={(event) => props.onCapture(event.currentTarget)}
      >
        <span className="ft-ico" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </span>
        <span className="ft-txt">{props.captureBusy ? "Capturing…" : "Capture"}</span>
      </button>
      <div className="ft-overflow" ref={menuRef}>
        <button
          type="button"
          className="mini-btn ft-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={`frame-menu-${frame.uid}`}
          aria-label={`More actions for ${deviceName}`}
          title="More actions"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="ft-ico" aria-hidden="true">⋯</span>
          <span className="ft-txt">More</span>
        </button>
        {menuOpen && (
          <div className="ft-menu" id={`frame-menu-${frame.uid}`} role="menu" aria-label={`More actions for ${deviceName}`}>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="dialog"
              disabled={props.captureBusy}
              title="Capture full page — options first"
              aria-label={`Capture full page of ${deviceName} — choose format first`}
              onClick={(event) => {
                const anchor = event.currentTarget;
                run(() => props.onCaptureFullPage(anchor))();
              }}
            >
              <span aria-hidden="true">↕</span> Full page capture…
            </button>
            <button type="button" role="menuitem" onClick={run(props.onDuplicate)}>
              <span aria-hidden="true">⧉</span> Duplicate
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={isFirst}
              onClick={run(() => props.onMove(-1))}
            >
              <span aria-hidden="true">←</span> Move earlier
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={isLast}
              onClick={run(() => props.onMove(1))}
            >
              <span aria-hidden="true">→</span> Move later
            </button>
            <button type="button" role="menuitem" className="ft-danger" onClick={run(props.onRemove)}>
              <span aria-hidden="true">✕</span> Remove frame
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
