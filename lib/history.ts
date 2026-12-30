import type { CaptureKind, CaptureMethod } from "./capture";
import type { WorkspaceData } from "./types";

/**
 * Local history — previews, setups and captures, stored only in this
 * browser's IndexedDB.
 *
 * Design rules:
 * - Nothing here ever leaves the device. Sync (lib/sync.ts) may upload
 *   history *metadata* only, after explicit consent, and capture
 *   images never sync in v1.
 * - Pause is respected immediately: the setting lives in localStorage
 *   (synchronous, cross-tab via `storage` events) and every record
 *   function re-reads it before writing.
 * - Previews and setups are deduped by content key and bumped to the
 *   top on repeat; captures are always distinct entries.
 * - Retention (days / max items / max MB) prunes oldest-first after
 *   every write, so the store cannot grow without bound.
 * - Pure helpers (settings, dedupe keys, prune planning, filtering,
 *   export shape) are unit-tested; the IndexedDB layer below them is
 *   browser-only and guarded so importing this module is always safe.
 */

export type HistoryKind = "preview" | "setup" | "capture";

export interface HistorySettings {
  /** When true, nothing new is recorded — effective immediately. */
  paused: boolean;
  /** Entries older than this many days are pruned. 0 = keep forever. */
  retentionDays: number;
  /** Total history budget in bytes (capture images dominate). */
  maxBytes: number;
  /** Maximum number of entries kept, newest first. */
  maxItems: number;
}

export const HISTORY_SETTINGS_KEY = "ew-history-settings-v1";
export const HISTORY_DB_NAME = "everywidth-history";
export const HISTORY_DB_VERSION = 1;

const MB = 1024 * 1024;

export const DEFAULT_HISTORY_SETTINGS: HistorySettings = {
  paused: false,
  retentionDays: 90,
  maxBytes: 50 * MB,
  maxItems: 500,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Defensive parse of stored/user-supplied history settings. */
export function sanitizeHistorySettings(input: unknown): HistorySettings {
  const record =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return {
    paused: record.paused === true,
    retentionDays: clampInt(
      record.retentionDays,
      0,
      3650,
      DEFAULT_HISTORY_SETTINGS.retentionDays,
    ),
    maxBytes: clampInt(record.maxBytes, MB, 500 * MB, DEFAULT_HISTORY_SETTINGS.maxBytes),
    maxItems: clampInt(record.maxItems, 10, 5000, DEFAULT_HISTORY_SETTINGS.maxItems),
  };
}

/** Read settings fresh (pause must apply the moment it is toggled). */
export function loadHistorySettings(): HistorySettings {
  if (typeof window === "undefined") return { ...DEFAULT_HISTORY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(HISTORY_SETTINGS_KEY);
    return sanitizeHistorySettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_HISTORY_SETTINGS };
  }
}

export function saveHistorySettings(settings: HistorySettings): HistorySettings {
  const clean = sanitizeHistorySettings(settings);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(HISTORY_SETTINGS_KEY, JSON.stringify(clean));
      // Same-tab listeners (storage events only fire in other tabs).
      window.dispatchEvent(new CustomEvent("ew-history-settings", { detail: clean }));
    } catch {
      // Storage blocked: settings apply for this call only.
    }
  }
  return clean;
}

export function isHistoryPaused(): boolean {
  return loadHistorySettings().paused;
}

/* ------------------------------------------------------------------ */
/* Entry shapes                                                        */
/* ------------------------------------------------------------------ */

export interface CaptureHistoryMeta {
  filename: string;
  captureKind: CaptureKind;
  device: string;
  viewport: { w: number; h: number } | null;
  image: { w: number; h: number };
  method: CaptureMethod;
  labelled: boolean;
  notes: string[];
  /** Full image size in bytes (the blob itself stays in IndexedDB). */
  blobBytes: number;
  thumbnailBytes: number;
}

export interface HistoryEntry {
  id: string;
  kind: HistoryKind;
  createdAt: number;
  updatedAt: number;
  title: string;
  /** Previewed URL for url-mode entries; absent for the demo page. */
  url?: string;
  mode?: "demo" | "url";
  /** Full workspace snapshot for preview/setup restore. */
  workspace?: WorkspaceData;
  dedupeKey: string;
  /** Estimated stored size: JSON metadata + blob bytes. */
  bytes: number;
  capture?: CaptureHistoryMeta;
}

/** Stored record: entry plus the capture image blobs (capture kind only). */
export interface StoredHistoryEntry extends HistoryEntry {
  blob?: Blob;
  thumbnail?: Blob;
}

/** List view: metadata plus thumbnail, never the full capture blob. */
export interface HistoryListEntry extends HistoryEntry {
  thumbnail?: Blob;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/**
 * Layout signature for setup dedupe: screens + canvas options, not the
 * previewed URL (that is the preview entry's job) and not recents or
 * theme (preferences, not a setup).
 */
export function setupSignature(data: WorkspaceData): string {
  return JSON.stringify({
    preset: data.preset,
    frames: data.frames,
    framesCustomized: data.framesCustomized,
    frameStates: data.frameStates,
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
  });
}

export function previewDedupeKey(data: Pick<WorkspaceData, "mode" | "url">): string {
  return data.mode === "url" && data.url ? `preview:${data.url}` : "preview:demo";
}

export function setupDedupeKey(data: WorkspaceData): string {
  return `setup:${setupSignature(data)}`;
}

export function historyTitle(kind: HistoryKind, data: WorkspaceData): string {
  const target = data.mode === "url" && data.url ? data.url : "Built-in demo page";
  if (kind === "preview") return target;
  const screens = data.frames.length;
  return `${screens} screen${screens === 1 ? "" : "s"} · ${target}`;
}

export function estimateEntryBytes(entry: {
  workspace?: WorkspaceData;
  capture?: CaptureHistoryMeta;
  title: string;
  url?: string;
}): number {
  let bytes = 256 + entry.title.length * 2 + (entry.url?.length ?? 0) * 2;
  if (entry.workspace) bytes += JSON.stringify(entry.workspace).length * 2;
  if (entry.capture) {
    bytes += entry.capture.blobBytes + entry.capture.thumbnailBytes;
    bytes += JSON.stringify({ ...entry.capture, blobBytes: 0, thumbnailBytes: 0 }).length * 2;
  }
  return bytes;
}

/**
 * Which entries to delete so retention holds. Expired entries go
 * first, then the oldest beyond maxItems, then the oldest beyond the
 * byte budget. The single newest entry is always kept, even if it
 * alone exceeds the budget (deleting the capture you just took would
 * be worse than briefly exceeding a soft cap).
 */
export function planPrune(
  entries: Pick<HistoryEntry, "id" | "updatedAt" | "bytes">[],
  settings: HistorySettings,
  now: number,
): string[] {
  const sorted = [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
  const doomed = new Set<string>();
  if (settings.retentionDays > 0) {
    const cutoff = now - settings.retentionDays * 24 * 60 * 60 * 1000;
    for (const entry of sorted.slice(1)) {
      if (entry.updatedAt < cutoff) doomed.add(entry.id);
    }
  }
  const kept = sorted.filter((entry) => !doomed.has(entry.id));
  for (const entry of kept.slice(Math.max(1, settings.maxItems))) {
    doomed.add(entry.id);
  }
  let total = 0;
  for (const entry of kept) {
    if (doomed.has(entry.id)) continue;
    total += entry.bytes;
    if (total > settings.maxBytes && entry.id !== kept[0]?.id) {
      doomed.add(entry.id);
      total -= entry.bytes;
    }
  }
  return [...doomed];
}

export function filterHistory<T extends HistoryEntry>(
  entries: T[],
  query: string,
  kind: HistoryKind | "all",
): T[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (kind !== "all" && entry.kind !== kind) return false;
    if (!q) return true;
    const haystack = [
      entry.title,
      entry.url ?? "",
      entry.kind,
      entry.capture?.filename ?? "",
      entry.capture?.device ?? "",
      entry.capture?.captureKind ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}

/**
 * Export shape: metadata only. Capture images are deliberately not
 * embedded (they can be megabytes each) — download them individually
 * from the History page. The note in the file says so plainly.
 */
export function historyExport(entries: HistoryEntry[], exportedAt: Date) {
  return {
    app: "everywidth",
    export: "history-metadata",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    note:
      "Metadata only — capture images are not embedded in this file. " +
      "Download each capture individually from Everywidth History in the browser that recorded it.",
    entries: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      createdAt: new Date(entry.createdAt).toISOString(),
      updatedAt: new Date(entry.updatedAt).toISOString(),
      title: entry.title,
      ...(entry.url ? { url: entry.url } : {}),
      ...(entry.mode ? { mode: entry.mode } : {}),
      ...(entry.workspace ? { workspace: entry.workspace } : {}),
      ...(entry.capture ? { capture: entry.capture } : {}),
      bytes: entry.bytes,
    })),
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
}

/** Thumbnail dimensions: fit within maxEdge, never upscale. */
export function thumbnailSize(
  w: number,
  h: number,
  maxEdge = 360,
): { w: number; h: number } {
  const scale = Math.min(1, maxEdge / Math.max(1, w, h));
  return {
    w: Math.max(1, Math.round(w * scale)),
    h: Math.max(1, Math.round(h * scale)),
  };
}

export interface HistoryStats {
  count: number;
  bytes: number;
  byKind: Record<HistoryKind, { count: number; bytes: number }>;
}

export function historyStats(entries: Pick<HistoryEntry, "kind" | "bytes">[]): HistoryStats {
  const byKind: HistoryStats["byKind"] = {
    preview: { count: 0, bytes: 0 },
    setup: { count: 0, bytes: 0 },
    capture: { count: 0, bytes: 0 },
  };
  let bytes = 0;
  for (const entry of entries) {
    byKind[entry.kind].count += 1;
    byKind[entry.kind].bytes += entry.bytes;
    bytes += entry.bytes;
  }
  return { count: entries.length, bytes, byKind };
}

/* ------------------------------------------------------------------ */
/* IndexedDB layer (browser only)                                      */
/* ------------------------------------------------------------------ */

function idbAvailable(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!idbAvailable()) return Promise.reject(new Error("IndexedDB unavailable"));
  dbPromise ??= new Promise((resolve, reject) => {
    const request = window.indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("entries")) {
        const store = db.createObjectStore("entries", { keyPath: "id" });
        store.createIndex("kind", "kind", { unique: false });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
        store.createIndex("dedupeKey", "dedupeKey", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("Could not open history database"));
    };
  });
  return dbPromise;
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction("entries", mode);
        const store = transaction.objectStore("entries");
        let request: IDBRequest<T> | void;
        try {
          request = run(store);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () =>
          resolve((request as IDBRequest<T> | undefined)?.result as T);
        transaction.onerror = () =>
          reject(transaction.error ?? new Error("History transaction failed"));
        transaction.onabort = () =>
          reject(transaction.error ?? new Error("History transaction aborted"));
      }),
  );
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function allStored(): Promise<StoredHistoryEntry[]> {
  if (!idbAvailable()) return [];
  const rows = await tx<StoredHistoryEntry[]>("readonly", (store) => store.getAll());
  return (rows ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Delete whatever retention says must go. Returns how many were pruned. */
export async function pruneHistory(
  settings: HistorySettings = loadHistorySettings(),
  now: number = Date.now(),
): Promise<number> {
  if (!idbAvailable()) return 0;
  try {
    const rows = await allStored();
    const doomed = planPrune(rows, settings, now);
    if (!doomed.length) return 0;
    await tx("readwrite", (store) => {
      for (const id of doomed) store.delete(id);
    });
    return doomed.length;
  } catch {
    return 0;
  }
}

function stripBlobs(entry: StoredHistoryEntry): HistoryEntry {
  const { blob, thumbnail, ...meta } = entry;
  void blob;
  void thumbnail;
  return meta;
}

async function upsertWorkspaceEntry(
  kind: "preview" | "setup",
  data: WorkspaceData,
): Promise<HistoryEntry | null> {
  // Pause is checked fresh on every write — toggling it stops the
  // very next record, including one already debounced by the caller.
  if (!idbAvailable() || isHistoryPaused()) return null;
  try {
    const dedupeKey = kind === "preview" ? previewDedupeKey(data) : setupDedupeKey(data);
    const existing = await tx<StoredHistoryEntry[]>("readonly", (store) =>
      store.index("dedupeKey").getAll(dedupeKey),
    );
    const now = Date.now();
    const prior = (existing ?? []).find((entry) => entry.kind === kind);
    const entry: StoredHistoryEntry = {
      id: prior?.id ?? makeId(),
      kind,
      createdAt: prior?.createdAt ?? now,
      updatedAt: now,
      title: historyTitle(kind, data),
      ...(data.mode === "url" && data.url ? { url: data.url } : {}),
      mode: data.mode,
      workspace: structuredClone(data),
      dedupeKey,
      bytes: 0,
    };
    entry.bytes = estimateEntryBytes(entry);
    await tx("readwrite", (store) => store.put(entry));
    await pruneHistory();
    return stripBlobs(entry);
  } catch {
    return null;
  }
}

/** Record a previewed site (deduped by URL, bumped on repeat). */
export function recordPreview(data: WorkspaceData): Promise<HistoryEntry | null> {
  return upsertWorkspaceEntry("preview", data);
}

/** Record a screen setup (deduped by layout signature). */
export function recordSetup(data: WorkspaceData): Promise<HistoryEntry | null> {
  return upsertWorkspaceEntry("setup", data);
}

export interface RecordCaptureInput {
  blob: Blob;
  thumbnail?: Blob | null;
  filename: string;
  captureKind: CaptureKind;
  device: string;
  viewport: { w: number; h: number } | null;
  image: { w: number; h: number };
  method: CaptureMethod;
  labelled: boolean;
  notes: string[];
  /** Previewed URL, or undefined for the demo page. */
  url?: string;
  mode: "demo" | "url";
}

/** Record a finished capture result item (image + thumbnail blobs). */
export async function recordCapture(
  input: RecordCaptureInput,
): Promise<HistoryEntry | null> {
  if (!idbAvailable() || isHistoryPaused()) return null;
  try {
    const now = Date.now();
    const capture: CaptureHistoryMeta = {
      filename: input.filename,
      captureKind: input.captureKind,
      device: input.device,
      viewport: input.viewport,
      image: input.image,
      method: input.method,
      labelled: input.labelled,
      notes: [...input.notes],
      blobBytes: input.blob.size,
      thumbnailBytes: input.thumbnail?.size ?? 0,
    };
    const entry: StoredHistoryEntry = {
      id: makeId(),
      kind: "capture",
      createdAt: now,
      updatedAt: now,
      title: `${input.device} · ${input.url ?? "Built-in demo page"}`,
      ...(input.url ? { url: input.url } : {}),
      mode: input.mode,
      dedupeKey: `capture:${now}:${input.filename}`,
      bytes: 0,
      capture,
      blob: input.blob,
      ...(input.thumbnail ? { thumbnail: input.thumbnail } : {}),
    };
    entry.bytes = estimateEntryBytes(entry);
    await tx("readwrite", (store) => store.put(entry));
    await pruneHistory();
    return stripBlobs(entry);
  } catch {
    return null;
  }
}

/** Newest-first metadata + thumbnails (full blobs stay in the DB). */
export async function listHistory(): Promise<HistoryListEntry[]> {
  try {
    const rows = await allStored();
    return rows.map((row) => {
      const { blob, ...rest } = row;
      void blob;
      return rest;
    });
  } catch {
    return [];
  }
}

/** Full stored entry including the capture blob, for download. */
export async function getHistoryEntry(id: string): Promise<StoredHistoryEntry | null> {
  if (!idbAvailable()) return null;
  try {
    const row = await tx<StoredHistoryEntry | undefined>("readonly", (store) =>
      store.get(id),
    );
    return row ?? null;
  } catch {
    return null;
  }
}

export async function deleteHistoryEntry(id: string): Promise<boolean> {
  if (!idbAvailable()) return false;
  try {
    await tx("readwrite", (store) => store.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function clearHistory(): Promise<boolean> {
  if (!idbAvailable()) return false;
  try {
    await tx("readwrite", (store) => store.clear());
    return true;
  } catch {
    return false;
  }
}

export interface StorageEstimate {
  usage: number | null;
  quota: number | null;
}

/** Browser storage quota estimate, when the browser exposes one. */
export async function estimateStorage(): Promise<StorageEstimate> {
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage ?? null, quota: estimate.quota ?? null };
    }
  } catch {
    // Fall through to unknown.
  }
  return { usage: null, quota: null };
}

/** Small JPEG thumbnail from a capture canvas (PNG fallback). */
export async function makeThumbnailBlob(
  canvas: HTMLCanvasElement,
): Promise<Blob | null> {
  try {
    const size = thumbnailSize(canvas.width, canvas.height);
    const thumb = document.createElement("canvas");
    thumb.width = size.w;
    thumb.height = size.h;
    const ctx = thumb.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, size.w, size.h);
    const jpeg = await new Promise<Blob | null>((resolve) =>
      thumb.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (jpeg) return jpeg;
    return await new Promise<Blob | null>((resolve) =>
      thumb.toBlob(resolve, "image/png"),
    );
  } catch {
    return null;
  }
}
