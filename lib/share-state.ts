import { DEFAULT_PRESET_ID, isStaleDefaultLayout, presetById } from "./devices";
import { DEFAULT_WORKSPACE_DATA, type WorkspaceData } from "./types";

/**
 * Versioned share-state encoding.
 *
 * A share link carries the whole setup in the URL fragment (`#s=…`), so
 * sharing needs no account, no database, and no upload — the fragment
 * never reaches a server. Current version is 3 (adds framesCustomized,
 * so a stale saved default layout can be told apart from an intentional
 * one); version 1/2 links must keep restoring, so decoding migrates
 * forward and sanitizes anything unexpected instead of throwing.
 */

export const SHARE_STATE_VERSION = 3;

interface SharePayloadV3 extends Omit<WorkspaceData, "recent" | "theme" | "reduceMotion"> {
  v: 3;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Encode workspace data as a `#s=…` fragment. Recent URLs and theme stay private to the sender. */
export function encodeShareState(data: WorkspaceData): string {
  const payload: SharePayloadV3 = {
    v: SHARE_STATE_VERSION,
    mode: data.mode,
    url: data.url,
    preset: data.preset,
    frames: data.frames,
    framesCustomized: data.framesCustomized,
    landscape: data.landscape,
    zoom: data.zoom,
    density: data.density,
    grid: data.grid,
    ruler: data.ruler,
    safe: data.safe,
    sync: data.sync,
    darkCanvas: data.darkCanvas,
    customW: data.customW,
    customH: data.customH,
    customEnabled: data.customEnabled,
    routerMode: data.routerMode,
    frameStates: data.frameStates,
    focusedIndex: data.focusedIndex,
    captureLabelled: data.captureLabelled,
  };
  return `#s=${toBase64Url(JSON.stringify(payload))}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Merge an untrusted decoded payload over the defaults, keeping only
 * fields with the expected shape. Unknown or malformed fields fall back
 * to defaults rather than breaking restoration.
 */
export function sanitizeWorkspaceData(input: unknown): WorkspaceData {
  const data: WorkspaceData = { ...DEFAULT_WORKSPACE_DATA };
  if (!isRecord(input)) return data;

  if (input.mode === "demo" || input.mode === "url") data.mode = input.mode;
  if (typeof input.url === "string") data.url = input.url;
  if (data.mode === "url" && !data.url) data.mode = "demo";
  const explicitPreset = typeof input.preset === "string";
  if (explicitPreset) data.preset = input.preset as string;
  if (typeof input.framesCustomized === "boolean") {
    data.framesCustomized = input.framesCustomized;
  } else if (!explicitPreset && Array.isArray(input.frames) && input.frames.length > 0) {
    // Legacy payload with frames but no preset claim: the frames were
    // chosen somehow — respect them instead of migrating to the default.
    data.framesCustomized = true;
    data.preset = "";
  }
  if (Array.isArray(input.frames)) {
    data.frames = input.frames.filter(
      (f): f is WorkspaceData["frames"][number] =>
        isRecord(f) && (typeof f.d === "string" || isRecord(f.c)),
    );
  }
  const boolKeys = ["landscape", "grid", "ruler", "safe", "sync", "darkCanvas", "reduceMotion", "customEnabled"] as const;
  for (const key of boolKeys) {
    if (typeof input[key] === "boolean") data[key] = input[key] as boolean;
  }
  if (input.zoom === "fit" || input.zoom === "0.25" || input.zoom === "0.5" || input.zoom === "0.75" || input.zoom === "1") {
    data.zoom = input.zoom;
  }
  if (input.density === "comfortable" || input.density === "compact") data.density = input.density;
  if (input.theme === "system" || input.theme === "light" || input.theme === "dark") data.theme = input.theme;
  if (Array.isArray(input.recent)) {
    data.recent = input.recent.filter((r): r is string => typeof r === "string").slice(0, 8);
  }
  if (
    input.routerMode === "auto" ||
    input.routerMode === "live" ||
    input.routerMode === "screenshot" ||
    input.routerMode === "extension" ||
    input.routerMode === "proxy"
  ) {
    data.routerMode = input.routerMode;
  }
  if (Array.isArray(input.frameStates)) {
    data.frameStates = input.frameStates.map((entry) =>
      isRecord(entry)
        ? {
            ...(entry.rotated === true ? { rotated: true } : {}),
            ...(entry.paused === true ? { paused: true } : {}),
          }
        : {},
    );
  }
  if (
    typeof input.focusedIndex === "number" &&
    Number.isInteger(input.focusedIndex) &&
    input.focusedIndex >= 0 &&
    input.focusedIndex < data.frames.length
  ) {
    data.focusedIndex = input.focusedIndex;
  } else {
    data.focusedIndex = null;
  }
  if (typeof input.captureLabelled === "boolean") {
    data.captureLabelled = input.captureLabelled;
  }
  if (typeof input.customW === "number") data.customW = input.customW;
  if (typeof input.customH === "number") data.customH = input.customH;
  // Migration: a stale default layout (the old 8-frame "launch" set, or
  // a partial layout saved under an older default, never customized)
  // restores the calm start-simple default — Desktop Full HD + iPhone
  // 16 Pro — instead of overwhelming or collapsing the workspace.
  if (isStaleDefaultLayout(data.preset, data.frames, data.framesCustomized)) {
    const start = presetById(DEFAULT_PRESET_ID);
    if (start) {
      data.frames = structuredClone(start.specs);
      data.preset = DEFAULT_PRESET_ID;
      data.frameStates = [];
      data.focusedIndex = null;
    }
  }
  return data;
}

/**
 * Decode a `#s=…` fragment (or a full URL containing one). Returns null
 * when there is no share payload; never throws on malformed input.
 * Version 1/2 payloads are migrated by the sanitizer's defaults.
 */
export function decodeShareState(hash: string): WorkspaceData | null {
  const match = /#s=([A-Za-z0-9\-_]+)/.exec(hash ?? "");
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(match[1]));
    if (!isRecord(parsed)) return null;
    return sanitizeWorkspaceData(parsed);
  } catch {
    return null;
  }
}
