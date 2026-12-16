"use client";

import { BREAKPOINTS, bandFor } from "@/lib/devices";

/**
 * Breakpoint ruler: common widths from 320 to 1920 on a linear scale,
 * so the canvas reads against the widths layouts actually break at.
 * Decorative for assistive tech; the same information is in frame
 * headers and the custom-width readout.
 */
export function BreakpointRuler() {
  const min = 320;
  const max = 1920;
  return (
    <div className="ruler" aria-hidden="true">
      <div className="ruler-track">
        {BREAKPOINTS.map((width, index) => (
          <span
            key={width}
            className={`ruler-tick${
              index === 0
                ? " tick-first"
                : index === BREAKPOINTS.length - 1
                  ? " tick-last"
                  : ""
            }`}
            data-w={width}
            style={{ left: `${((width - min) / (max - min)) * 100}%` }}
            title={`${width}px — ${bandFor(width)}`}
          >
            <span>{width}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
