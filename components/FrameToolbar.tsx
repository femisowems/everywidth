"use client";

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
  onCapture: () => void;
  onCaptureFullPage: () => void;
}

/** Per-frame actions. Every button is labelled with the device name. */
export function FrameToolbar(props: FrameToolbarProps) {
  const { frame, deviceName, focused, isFirst, isLast } = props;
  return (
    <div className="frame-tools" role="group" aria-label={`Actions for ${deviceName}`}>
      <button
        type="button"
        className="mini-btn"
        aria-pressed={focused}
        aria-label={focused ? `Unfocus ${deviceName}` : `Focus ${deviceName} at full canvas width`}
        onClick={props.onFocus}
      >
        {focused ? "Unfocus" : "Focus"}
      </button>
      <button type="button" className="mini-btn" aria-label={`Rotate ${deviceName}`} onClick={props.onRotate}>
        Rotate
      </button>
      <button
        type="button"
        className="mini-btn"
        aria-pressed={Boolean(frame.paused)}
        aria-label={frame.paused ? `Resume ${deviceName}` : `Pause ${deviceName} to free resources`}
        onClick={props.onTogglePause}
      >
        {frame.paused ? "Resume" : "Pause"}
      </button>
      <button type="button" className="mini-btn" aria-label={`Reload ${deviceName}`} onClick={props.onReload}>
        Reload
      </button>
      <button type="button" className="mini-btn" aria-label={`Duplicate ${deviceName}`} onClick={props.onDuplicate}>
        Duplicate
      </button>
      <button
        type="button"
        className="mini-btn"
        aria-label={`Move ${deviceName} earlier`}
        onClick={() => props.onMove(-1)}
        disabled={isFirst}
      >
        ←
      </button>
      <button
        type="button"
        className="mini-btn"
        aria-label={`Move ${deviceName} later`}
        onClick={() => props.onMove(1)}
        disabled={isLast}
      >
        →
      </button>
      <button
        type="button"
        className="mini-btn"
        aria-label={`Capture ${deviceName} frame as PNG`}
        title="Capture this frame as a PNG"
        onClick={props.onCapture}
      >
        Capture
      </button>
      <button
        type="button"
        className="mini-btn"
        aria-label={`Capture full page of ${deviceName} frame`}
        title="Auto-scroll and stitch the full page into one tall image"
        onClick={props.onCaptureFullPage}
      >
        Full page
      </button>
      <button type="button" className="mini-btn" aria-label={`Remove ${deviceName} from canvas`} onClick={props.onRemove}>
        Remove
      </button>
    </div>
  );
}
