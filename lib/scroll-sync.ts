import { compareExtensionVersions, isSameOrigin } from "./capture";

/**
 * Sync scroll in Preview at every width.
 *
 * Demo (srcdoc) and same-origin frames are scriptable by the page, so
 * Canvas mirrors them directly. Cross-origin frames are not: a normal
 * web page cannot read or set their scroll position. Everywidth —
 * Preview & Unblock v0.3.7+ joins those exact direct device frames
 * through the extension relay (proportional, loop-guarded, no prompt).
 * Without it the state is said plainly and frames scroll independently.
 */
export const EXTENSION_SYNC_MIN_VERSION = "0.3.7";

export function extensionSyncSupported(version: string): boolean {
  return compareExtensionVersions(version, EXTENSION_SYNC_MIN_VERSION) >= 0;
}

export type SyncScrollState =
  | "off"
  | "demo"
  | "same-origin"
  | "extension-active"
  | "extension-waiting"
  | "extension-update"
  | "extension-absent"
  | "no-live-frames";

export function syncScrollState(input: {
  sync: boolean;
  mode: "demo" | "url";
  url: string;
  pageOrigin: string;
  liveFrames: boolean;
  extensionDetected: boolean;
  extensionVersion: string;
  participants: number;
}): SyncScrollState {
  if (!input.sync) return "off";
  if (input.mode === "demo") return "demo";
  if (!input.liveFrames) return "no-live-frames";
  if (isSameOrigin(input.url, input.pageOrigin)) return "same-origin";
  if (!input.extensionDetected) return "extension-absent";
  if (!extensionSyncSupported(input.extensionVersion)) return "extension-update";
  return input.participants >= 2 ? "extension-active" : "extension-waiting";
}

export function syncScrollNote(state: SyncScrollState, participants = 0): string {
  switch (state) {
    case "off":
      return " Sync scroll is off.";
    case "demo":
      return " Sync scroll is on — scroll any demo frame and the rest follow.";
    case "same-origin":
      return " Sync scroll is on — scroll any frame and the rest follow.";
    case "extension-active":
      return ` Sync scroll is on — the extension joins ${participants} frames; scroll any frame and the rest follow.`;
    case "extension-waiting":
      return " Sync scroll is on — waiting for the extension to join the frames…";
    case "extension-update":
      return ` Sync scroll needs Everywidth — Preview & Unblock v${EXTENSION_SYNC_MIN_VERSION} for cross-origin frames; update it and frames will scroll together. Until then they scroll independently.`;
    case "extension-absent":
      return ` Sync scroll needs Everywidth — Preview & Unblock v${EXTENSION_SYNC_MIN_VERSION} for cross-origin frames; without it they scroll independently.`;
    case "no-live-frames":
      return " Sync scroll applies to live frames.";
  }
}

/** Proportional scroll position, clamped to 0..1. */
export function scrollRatio(scrollY: number, scrollHeight: number, innerHeight: number): number {
  const max = scrollHeight - innerHeight;
  if (!Number.isFinite(scrollY) || max <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / max));
}

export function scrollTopForRatio(
  ratio: number,
  scrollHeight: number,
  innerHeight: number,
): number {
  const max = Math.max(0, scrollHeight - innerHeight);
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  return Math.round(clamped * max);
}

/**
 * Loop guard for page-scripted frames: a scroll event that merely
 * echoes the position we just applied is not user input.
 */
export function isScrollEcho(
  ratio: number,
  applied: { ratio: number; at: number } | undefined,
  now: number,
): boolean {
  return Boolean(
    applied && now - applied.at < 350 && Math.abs(ratio - applied.ratio) < 0.002,
  );
}

/**
 * Attach a scroll listener to a frame only when it is scriptable
 * (demo srcdoc / same-origin). Returns a cleanup, or null when the
 * frame is cross-origin.
 *
 * Regression (Dec 26, 2026): switching Preview → Demo page reran the
 * frame effect while the iframe still held the cross-origin document.
 * `contentDocument` is null (no throw) for cross-origin frames, so a
 * try/catch around reading it did not protect the later
 * `win.addEventListener(...)`, which threw SecurityError and took the
 * whole workspace into the error boundary. Every access here is
 * therefore guarded, and a null document means "not scriptable".
 */
export function attachFrameScrollListener(
  iframe: {
    contentWindow: Window | null;
    contentDocument: Document | null;
  } | null,
  onScroll: () => void,
): (() => void) | null {
  if (!iframe) return null;
  let win: Window | null = null;
  try {
    if (!iframe.contentDocument) return null; // cross-origin: not scriptable
    win = iframe.contentWindow;
    if (!win) return null;
    win.addEventListener("scroll", onScroll, { passive: true });
  } catch {
    return null; // cross-origin navigation detached it mid-attach
  }
  return () => {
    try {
      win?.removeEventListener("scroll", onScroll);
    } catch {
      // Cross-origin navigation already detached it.
    }
  };
}
