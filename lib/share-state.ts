import {
  DEFAULT_PRESET_ID,
  PRESETS,
  frameSpecsEqual,
  isStaleDefaultLayout,
  presetById,
} from "./devices";
import { DEFAULT_WORKSPACE_DATA, type FrameSpec, type WorkspaceData } from "./types";
import { normalizeUrl } from "./url";

/**
 * Share-state encoding — two formats, one setup.
 *
 * Current links are short and readable: only what differs from the
 * defaults travels, as query params (`?u=google.com&p=start` is the
 * common case). Nothing is uploaded and no shortener is involved, so
 * a link cannot expire or be deleted; the QR code in the share dialog
 * is drawn on-device for the same reason. A true `/s/abc123` link
 * would need a server storing every setup (expiry, abuse and
 * rate-limit handling, and it would break the "uploads nothing"
 * promise) — short-and-readable wins.
 *
 * Legacy links carried the whole setup base64'd in the fragment
 * (`#s=…`, version 3; version 1/2 before it). They must keep
 * restoring forever, so the legacy decoder below stays and migrates
 * forward, sanitizing anything unexpected instead of throwing.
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

/* ------------------------------------------------------------------ */
/* Compact share links: ?u=google.com&p=start                          */
/*                                                                     */
/* Params: u site (https:// and a bare trailing / dropped) · demo=1 ·  */
/* p preset · f frames (device ids, WxH custom, c:… full custom,       */
/* none = empty canvas) · l landscape · z zoom · d density · g grid ·  */
/* ru=0 ruler off · sf safe areas · sync=0 · dark dark canvas ·        */
/* cw/ch custom size · ce custom section open · pm preview mode ·      */
/* sel selected frame · paused/rot frame indices · cap=0 clean         */
/* captures. Defaults are omitted, so the common link stays tiny.      */
/* ------------------------------------------------------------------ */

/** `https://google.com/` → `google.com`; anything else travels verbatim. */
export function shareUrlValue(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      let value = parsed.host + parsed.pathname + parsed.search + parsed.hash;
      if (parsed.pathname === "/" && !parsed.search && !parsed.hash) {
        value = value.slice(0, -1);
      }
      return value;
    }
  } catch {
    // Not a URL — hand it back untouched.
  }
  return url;
}

function shareEnc(value: string): string {
  // Keep the readable characters readable: / : = survive unencoded.
  return encodeURIComponent(value)
    .replace(/%2F/g, "/")
    .replace(/%3A/g, ":")
    .replace(/%3D/g, "=");
}

function presetIdForFrames(specs: FrameSpec[]): string {
  return PRESETS.find((preset) => frameSpecsEqual(preset.specs, specs))?.id ?? "";
}

function frameToken(spec: FrameSpec): string {
  if ("d" in spec) return spec.d;
  const c = spec.c;
  if ((c.dpr || 1) === 1 && (c.kind || "custom") === "custom" && c.name === `Custom ${c.w}`) {
    return `${c.w}x${c.h}`;
  }
  return (
    `c:${c.w}:${c.h}:${c.dpr || 1}:${c.kind || "custom"}:` +
    encodeURIComponent(c.name || `Custom ${c.w}`)
  );
}

/** Encode workspace data as a compact `?…` share query. */
export function encodeShareQuery(data: WorkspaceData): string {
  const parts: string[] = [];
  if (data.mode === "url" && data.url) parts.push(`u=${shareEnc(shareUrlValue(data.url))}`);
  else parts.push("demo=1");
  const preset = presetIdForFrames(data.frames);
  if (preset) parts.push(`p=${preset}`);
  else parts.push(`f=${data.frames.length ? data.frames.map(frameToken).join(",") : "none"}`);
  if (data.landscape) parts.push("l=1");
  if (data.zoom && data.zoom !== DEFAULT_WORKSPACE_DATA.zoom) parts.push(`z=${data.zoom}`);
  if (data.density && data.density !== DEFAULT_WORKSPACE_DATA.density) {
    parts.push(`d=${data.density}`);
  }
  if (data.grid) parts.push("g=1");
  if (!data.ruler) parts.push("ru=0");
  if (data.safe) parts.push("sf=1");
  if (!data.sync) parts.push("sync=0");
  if (data.darkCanvas) parts.push("dark=1");
  if (data.customW !== DEFAULT_WORKSPACE_DATA.customW) parts.push(`cw=${data.customW}`);
  if (data.customH !== DEFAULT_WORKSPACE_DATA.customH) parts.push(`ch=${data.customH}`);
  if (data.customEnabled) parts.push("ce=1");
  if (data.routerMode && data.routerMode !== "auto") parts.push(`pm=${data.routerMode}`);
  if (
    typeof data.focusedIndex === "number" &&
    data.focusedIndex >= 0 &&
    data.focusedIndex < data.frames.length
  ) {
    parts.push(`sel=${data.focusedIndex}`);
  }
  const indices = (key: "paused" | "rotated") =>
    data.frameStates
      .map((state, index) => (state?.[key] ? index : -1))
      .filter((index) => index >= 0);
  const paused = indices("paused");
  if (paused.length) parts.push(`paused=${paused.join(",")}`);
  const rotated = indices("rotated");
  if (rotated.length) parts.push(`rot=${rotated.join(",")}`);
  if (!data.captureLabelled) parts.push("cap=0");
  return `?${parts.join("&")}`;
}

/** Full share link for a base like `https://everywidth.starterdev.com/`. */
export function buildShareLink(base: string, data: WorkspaceData): string {
  return `${base.replace(/[?#].*$/, "")}${encodeShareQuery(data)}`;
}

function parseShareQuery(search: string): Record<string, string> {
  // Values stay percent-encoded here: f= splits on commas first and
  // decodes each custom name after, so a name containing "," or ":"
  // survives. u= is decoded by the caller.
  const out: Record<string, string> = {};
  const query = String(search ?? "").replace(/^\?/, "");
  if (!query) return out;
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    out[eq < 0 ? pair : pair.slice(0, eq)] = eq < 0 ? "" : pair.slice(eq + 1);
  }
  return out;
}

function shareDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function clampInt(value: string | undefined, lo: number, hi: number, fallback: number): number {
  const n = parseInt(value ?? "", 10);
  return Number.isNaN(n) ? fallback : Math.max(lo, Math.min(hi, n));
}

function decodeFrameToken(token: string): FrameSpec | null {
  if (!token) return null;
  const dims = /^(\d+)x(\d+)$/.exec(token);
  if (dims) {
    const w = clampInt(dims[1], 100, 5000, 390);
    const h = clampInt(dims[2], 100, 5000, 844);
    return { c: { name: `Custom ${w}`, w, h, dpr: 1, kind: "custom" } };
  }
  if (token.startsWith("c:")) {
    const parts = token.split(":");
    const w = clampInt(parts[1], 100, 5000, 390);
    const h = clampInt(parts[2], 100, 5000, 844);
    let name = `Custom ${w}`;
    try {
      name = decodeURIComponent(parts.slice(5).join(":")) || name;
    } catch {
      // Keep the fallback name.
    }
    const kind = parts[4];
    return {
      c: {
        name,
        w,
        h,
        dpr: parseFloat(parts[3]) || 1,
        kind:
          kind === "phone" || kind === "tablet" || kind === "laptop" || kind === "desktop"
            ? kind
            : "custom",
      },
    };
  }
  if (/^[a-z0-9]+$/i.test(token)) return { d: token };
  return null;
}

function indexList(value: string | undefined): number[] {
  if (!value) return [];
  return value
    .split(",")
    .map((entry) => parseInt(entry, 10))
    .filter((entry) => !Number.isNaN(entry) && entry >= 0);
}

/**
 * Decode a compact share query (`?u=…&p=…`). Returns null when the
 * query carries no share params — plain deep links (`?url=…`,
 * `?preset=…`, `?add=…`) are not share links and keep their own path.
 * Baseline is the calm defaults; every param present overrides one
 * piece. Never throws on malformed input.
 */
export function decodeShareQuery(search: string): WorkspaceData | null {
  const q = parseShareQuery(search);
  const isShare = "u" in q || q.demo === "1" || "p" in q || "f" in q;
  if (!isShare) return null;

  const start = presetById(DEFAULT_PRESET_ID);
  const shared: Record<string, unknown> = {
    mode: "demo",
    url: "",
    preset: DEFAULT_PRESET_ID,
    frames: start ? structuredClone(start.specs) : [],
    framesCustomized: false,
    landscape: false,
    zoom: DEFAULT_WORKSPACE_DATA.zoom,
    density: DEFAULT_WORKSPACE_DATA.density,
    grid: false,
    ruler: true,
    safe: false,
    sync: true,
    darkCanvas: false,
    customW: DEFAULT_WORKSPACE_DATA.customW,
    customH: DEFAULT_WORKSPACE_DATA.customH,
    customEnabled: false,
    routerMode: "auto",
    frameStates: [],
    focusedIndex: null,
    captureLabelled: true,
  };

  if (q.u) {
    const result = normalizeUrl(shareDecode(q.u));
    if (result.ok) {
      shared.mode = "url";
      shared.url = result.url;
    }
  }
  const preset = q.p ? presetById(q.p) : null;
  if (preset) {
    shared.preset = preset.id;
    shared.frames = structuredClone(preset.specs);
    // Picking a preset is a choice — even Launch check restores
    // exactly instead of migrating to the calm default.
    shared.framesCustomized = preset.id !== DEFAULT_PRESET_ID;
  } else if ("f" in q) {
    const frames =
      q.f === "none" || q.f === ""
        ? []
        : q.f.split(",").map(decodeFrameToken).filter((spec): spec is FrameSpec => spec !== null);
    shared.frames = frames;
    const match = presetIdForFrames(frames);
    shared.preset = match;
    shared.framesCustomized = match ? match !== DEFAULT_PRESET_ID : true;
  }
  shared.landscape = q.l === "1";
  if (q.z === "fit" || q.z === "0.25" || q.z === "0.5" || q.z === "0.75" || q.z === "1") {
    shared.zoom = q.z;
  }
  if (q.d === "compact" || q.d === "comfortable") shared.density = q.d;
  shared.grid = q.g === "1";
  shared.ruler = q.ru !== "0";
  shared.safe = q.sf === "1";
  shared.sync = q.sync !== "0";
  shared.darkCanvas = q.dark === "1";
  shared.customW = clampInt(q.cw, 240, 2560, DEFAULT_WORKSPACE_DATA.customW);
  shared.customH = clampInt(q.ch, 320, 1600, DEFAULT_WORKSPACE_DATA.customH);
  shared.customEnabled = q.ce === "1";
  if (
    q.pm === "auto" || q.pm === "live" || q.pm === "screenshot" ||
    q.pm === "extension" || q.pm === "proxy"
  ) {
    shared.routerMode = q.pm;
  }
  const frameCount = (shared.frames as FrameSpec[]).length;
  const frameStates: { rotated?: boolean; paused?: boolean }[] = Array.from(
    { length: frameCount },
    () => ({}),
  );
  for (const index of indexList(q.paused)) {
    if (index < frameCount) frameStates[index].paused = true;
  }
  for (const index of indexList(q.rot)) {
    if (index < frameCount) frameStates[index].rotated = true;
  }
  shared.frameStates = frameStates;
  if (q.sel !== undefined) {
    const sel = parseInt(q.sel, 10);
    if (!Number.isNaN(sel) && sel >= 0 && sel < frameCount) shared.focusedIndex = sel;
  }
  shared.captureLabelled = q.cap !== "0";
  return sanitizeWorkspaceData(shared);
}
