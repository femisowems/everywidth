import type { HistoryEntry } from "./history";
import { sanitizeWorkspaceData } from "./share-state";
import type { WorkspaceData } from "./types";
import { isLocalHost } from "./url";

/**
 * Optional account sync — pure sanitization/consent logic shared by
 * the client (before upload) and the server routes (again, because
 * the client is never trusted).
 *
 * Privacy rules, enforced here rather than by convention:
 * - Everything is opt-in: setups, preferences and history metadata
 *   each have their own toggle, all off by default.
 * - Preview URLs need explicit consent on top of the toggles. Without
 *   it, URLs are stripped (setups sync as demo-mode layouts).
 * - Localhost / private-network / tokenised URLs are excluded by
 *   default even with consent; each exclusion class has its own
 *   explicit opt-in.
 * - Capture images NEVER sync in v1: any blob/thumbnail/image-data
 *   field is stripped from history metadata, recursively.
 */

export interface SyncPrefs {
  setups: boolean;
  preferences: boolean;
  historyMetadata: boolean;
  /** Explicit consent to upload preview URLs at all. */
  consentPreviewUrls: boolean;
  consentAt: string | null;
  /** Opt-in: also sync localhost / private-network preview URLs. */
  includeLocalUrls: boolean;
  /** Opt-in: also sync URLs carrying token-like query parameters. */
  includeTokenisedUrls: boolean;
}

export const DEFAULT_SYNC_PREFS: SyncPrefs = {
  setups: false,
  preferences: false,
  historyMetadata: false,
  consentPreviewUrls: false,
  consentAt: null,
  includeLocalUrls: false,
  includeTokenisedUrls: false,
};

export const SYNC_PREFS_KEY = "ew-sync-prefs-v1";
export const SYNC_MIGRATION_KEY = "ew-sync-migration-v1";

export function sanitizeSyncPrefs(input: unknown): SyncPrefs {
  const record =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const consent = record.consentPreviewUrls === true;
  return {
    setups: record.setups === true,
    preferences: record.preferences === true,
    historyMetadata: record.historyMetadata === true,
    consentPreviewUrls: consent,
    consentAt:
      consent && typeof record.consentAt === "string" ? record.consentAt : null,
    // Exclusion opt-ins are meaningless without URL consent; forcing
    // them off here keeps a stale "include localhost" from silently
    // re-arming when consent is granted later.
    includeLocalUrls: consent && record.includeLocalUrls === true,
    includeTokenisedUrls: consent && record.includeTokenisedUrls === true,
  };
}

export function loadSyncPrefs(): SyncPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_SYNC_PREFS };
  try {
    const raw = window.localStorage.getItem(SYNC_PREFS_KEY);
    return sanitizeSyncPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SYNC_PREFS };
  }
}

export function saveSyncPrefs(prefs: SyncPrefs): SyncPrefs {
  const clean = sanitizeSyncPrefs(prefs);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SYNC_PREFS_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent("ew-sync-prefs", { detail: clean }));
    } catch {
      // Best effort.
    }
  }
  return clean;
}

/* ------------------------------------------------------------------ */
/* URL exclusion                                                       */
/* ------------------------------------------------------------------ */

const TOKEN_PARAM =
  /^(access_?token|refresh_?token|id_?token|auth_?token|token|api_?key|apikey|secret|client_?secret|password|passwd|pwd|auth|authorization|session|session_?id|sid|signature|sig|jwt|code|otp|key|private_?key|x-amz-.+|x-goog-.+)$/i;

export type UrlExclusion = "local" | "tokenised" | "credentials" | "scheme" | null;

/** Why a URL must not sync under the default exclusions, if it must not. */
export function urlExclusion(rawUrl: string): UrlExclusion {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "scheme";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "scheme";
  if (parsed.username || parsed.password) return "credentials";
  const host = parsed.hostname.toLowerCase();
  if (
    isLocalHost(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    !host.includes(".")
  ) {
    return "local";
  }
  for (const name of parsed.searchParams.keys()) {
    if (TOKEN_PARAM.test(name)) return "tokenised";
  }
  if (/(^|[&#])(access_token|id_token|token|jwt)=/i.test(parsed.hash)) {
    return "tokenised";
  }
  return null;
}

/**
 * May this URL leave the device under these prefs? Consent is the
 * gate; local/tokenised classes need their own opt-ins; credentials
 * in a URL never sync, opt-in or not.
 */
export function urlMaySync(rawUrl: string, prefs: SyncPrefs): boolean {
  if (!prefs.consentPreviewUrls) return false;
  const exclusion = urlExclusion(rawUrl);
  if (exclusion === null) return true;
  if (exclusion === "local") return prefs.includeLocalUrls;
  if (exclusion === "tokenised") return prefs.includeTokenisedUrls;
  return false;
}

/* ------------------------------------------------------------------ */
/* Payload sanitization                                                */
/* ------------------------------------------------------------------ */

export const SYNC_LIMITS = {
  maxSetups: 50,
  maxHistoryEntries: 500,
  maxEntryBytes: 64 * 1024,
  maxPayloadBytes: 512 * 1024,
} as const;

export interface SyncedSetup {
  id: string;
  title: string;
  updatedAt: number;
  workspace: WorkspaceData;
}

export interface SyncedPreferences {
  theme?: string;
  reduceMotion?: boolean;
  density?: string;
  zoom?: string;
  routerMode?: string;
  captureLabelled?: boolean;
}

export interface SyncedHistoryEntry {
  id: string;
  kind: HistoryEntry["kind"];
  title: string;
  url?: string;
  createdAt: number;
  updatedAt: number;
  capture?: {
    filename: string;
    captureKind: string;
    device: string;
    viewport: { w: number; h: number } | null;
    image: { w: number; h: number };
    method: string;
    labelled: boolean;
  };
}

export interface SyncPayload {
  prefs: SyncPrefs;
  setups: SyncedSetup[];
  preferences: SyncedPreferences | null;
  history: SyncedHistoryEntry[];
}

export interface SanitizeResult {
  payload: SyncPayload;
  /** Counts of things removed, so the UI can say so honestly. */
  dropped: { setups: number; history: number; urlsStripped: number };
  errors: string[];
}

const IMAGE_FIELD = /^(blob|thumbnail|imageData|dataUrl|data_url|base64|png|jpeg|webp)$/i;

/** Recursively strip anything that could carry capture image bytes. */
export function stripImageFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripImageFields);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (IMAGE_FIELD.test(key)) continue;
      if (typeof entry === "string" && entry.startsWith("data:image/")) continue;
      out[key] = stripImageFields(entry);
    }
    return out;
  }
  return value;
}

function cleanWorkspaceForSync(
  input: unknown,
  prefs: SyncPrefs,
): { workspace: WorkspaceData; urlStripped: boolean } {
  const workspace = sanitizeWorkspaceData(stripImageFields(input));
  let urlStripped = false;
  if (workspace.mode === "url" && workspace.url && !urlMaySync(workspace.url, prefs)) {
    workspace.mode = "demo";
    workspace.url = "";
    urlStripped = true;
  }
  const before = workspace.recent.length;
  workspace.recent = workspace.recent.filter((url) => urlMaySync(url, prefs));
  if (workspace.recent.length !== before) urlStripped = true;
  return { workspace, urlStripped };
}

function cleanPreferences(input: unknown): SyncedPreferences | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  const out: SyncedPreferences = {};
  if (["system", "light", "dark"].includes(String(record.theme))) {
    out.theme = String(record.theme);
  }
  if (typeof record.reduceMotion === "boolean") out.reduceMotion = record.reduceMotion;
  if (["comfortable", "compact"].includes(String(record.density))) {
    out.density = String(record.density);
  }
  if (["fit", "0.25", "0.5", "0.75", "1"].includes(String(record.zoom))) {
    out.zoom = String(record.zoom);
  }
  if (["auto", "live", "screenshot", "extension", "proxy"].includes(String(record.routerMode))) {
    out.routerMode = String(record.routerMode);
  }
  if (typeof record.captureLabelled === "boolean") {
    out.captureLabelled = record.captureLabelled;
  }
  return out;
}

/**
 * Titles are user-visible labels that often embed the preview URL
 * ("2 screens · http://localhost:5173", or the URL itself for
 * previews). A title must not smuggle a URL past consent/exclusions:
 * if it contains any http(s) URL that may not sync, replace it with
 * a generic label.
 */
export function scrubSyncTitle(title: string, prefs: SyncPrefs, fallback: string): string {
  const urls = title.match(/https?:\/\/[^\s·]+/g) ?? [];
  if (urls.some((url) => !urlMaySync(url, prefs))) return fallback;
  return title;
}

function clampTimestamp(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : Date.now();
  return Math.min(Math.max(0, n), Date.now() + 24 * 60 * 60 * 1000);
}

function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value) ?? "").length;
}

/**
 * Validate + sanitize an untrusted sync payload against the prefs it
 * carries. The server re-runs this exact function; a client that
 * sends capture blobs, tokenised URLs or oversized entries gets them
 * stripped/dropped, and the counts say what happened.
 */
export function sanitizeSyncPayload(input: unknown): SanitizeResult {
  const errors: string[] = [];
  const dropped = { setups: 0, history: 0, urlsStripped: 0 };
  const record =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const prefs = sanitizeSyncPrefs(record.prefs);

  const setups: SyncedSetup[] = [];
  if (prefs.setups && Array.isArray(record.setups)) {
    for (const raw of record.setups.slice(0, SYNC_LIMITS.maxSetups)) {
      if (!raw || typeof raw !== "object") {
        dropped.setups += 1;
        continue;
      }
      const item = raw as Record<string, unknown>;
      const { workspace, urlStripped } = cleanWorkspaceForSync(item.workspace, prefs);
      if (urlStripped) dropped.urlsStripped += 1;
      const setup: SyncedSetup = {
        id: typeof item.id === "string" && item.id ? item.id.slice(0, 128) : "",
        title: scrubSyncTitle(
          typeof item.title === "string" ? item.title.slice(0, 300) : "Setup",
          prefs,
          "Setup",
        ),
        updatedAt: clampTimestamp(item.updatedAt),
        workspace,
      };
      if (!setup.id || jsonBytes(setup) > SYNC_LIMITS.maxEntryBytes) {
        dropped.setups += 1;
        continue;
      }
      setups.push(setup);
    }
    dropped.setups += Math.max(0, record.setups.length - SYNC_LIMITS.maxSetups);
  }

  const history: SyncedHistoryEntry[] = [];
  if (prefs.historyMetadata && Array.isArray(record.history)) {
    for (const raw of record.history.slice(0, SYNC_LIMITS.maxHistoryEntries)) {
      if (!raw || typeof raw !== "object") {
        dropped.history += 1;
        continue;
      }
      const item = stripImageFields(raw) as Record<string, unknown>;
      const kind = item.kind;
      if (kind !== "preview" && kind !== "setup" && kind !== "capture") {
        dropped.history += 1;
        continue;
      }
      const entry: SyncedHistoryEntry = {
        id: typeof item.id === "string" ? item.id.slice(0, 128) : "",
        kind,
        title: scrubSyncTitle(
          typeof item.title === "string" ? item.title.slice(0, 300) : kind,
          prefs,
          kind === "capture" ? "Capture" : kind === "setup" ? "Setup" : "Preview",
        ),
        createdAt: clampTimestamp(item.createdAt),
        updatedAt: clampTimestamp(item.updatedAt),
      };
      if (typeof item.url === "string" && item.url) {
        if (urlMaySync(item.url, prefs)) entry.url = item.url;
        else dropped.urlsStripped += 1;
      }
      if (kind === "capture" && item.capture && typeof item.capture === "object") {
        const capture = item.capture as Record<string, unknown>;
        const viewport =
          capture.viewport && typeof capture.viewport === "object"
            ? (capture.viewport as Record<string, unknown>)
            : null;
        const image =
          capture.image && typeof capture.image === "object"
            ? (capture.image as Record<string, unknown>)
            : {};
        entry.capture = {
          filename: String(capture.filename ?? "").slice(0, 200),
          captureKind: String(capture.captureKind ?? "frame").slice(0, 40),
          device: String(capture.device ?? "").slice(0, 120),
          viewport: viewport
            ? { w: Number(viewport.w) || 0, h: Number(viewport.h) || 0 }
            : null,
          image: { w: Number(image.w) || 0, h: Number(image.h) || 0 },
          method: String(capture.method ?? "").slice(0, 40),
          labelled: capture.labelled === true,
        };
      }
      if (!entry.id || jsonBytes(entry) > SYNC_LIMITS.maxEntryBytes) {
        dropped.history += 1;
        continue;
      }
      history.push(entry);
    }
    dropped.history += Math.max(
      0,
      record.history.length - SYNC_LIMITS.maxHistoryEntries,
    );
  }

  const payload: SyncPayload = {
    prefs,
    setups,
    preferences: prefs.preferences ? cleanPreferences(record.preferences) : null,
    history,
  };
  if (jsonBytes(payload) > SYNC_LIMITS.maxPayloadBytes) {
    errors.push(
      `Sync payload exceeds ${Math.round(SYNC_LIMITS.maxPayloadBytes / 1024)} KB — sync fewer entries.`,
    );
  }
  return { payload, dropped, errors };
}

/** Build the client-side payload from local state + history entries. */
export function buildSyncPayload(input: {
  prefs: SyncPrefs;
  workspace: WorkspaceData;
  history: HistoryEntry[];
}): SyncPayload {
  const setups: SyncedSetup[] = input.history
    .filter((entry) => entry.kind === "setup" && entry.workspace)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      updatedAt: entry.updatedAt,
      workspace: entry.workspace as WorkspaceData,
    }));
  // The current setup always syncs, even before history records it.
  setups.unshift({
    id: "current",
    title: "Current setup",
    updatedAt: Date.now(),
    workspace: input.workspace,
  });
  return sanitizeSyncPayload({
    prefs: input.prefs,
    setups,
    preferences: {
      theme: input.workspace.theme,
      reduceMotion: input.workspace.reduceMotion,
      density: input.workspace.density,
      zoom: input.workspace.zoom,
      routerMode: input.workspace.routerMode,
      captureLabelled: input.workspace.captureLabelled,
    },
    history: input.history,
  }).payload;
}

/* ------------------------------------------------------------------ */
/* Migration merge planning                                            */
/* ------------------------------------------------------------------ */

export interface MergePlan {
  onlyLocal: string[];
  onlyRemote: string[];
  both: string[];
}

export function mergePlan(localIds: string[], remoteIds: string[]): MergePlan {
  const remote = new Set(remoteIds);
  const local = new Set(localIds);
  return {
    onlyLocal: localIds.filter((id) => !remote.has(id)),
    onlyRemote: remoteIds.filter((id) => !local.has(id)),
    both: localIds.filter((id) => remote.has(id)),
  };
}

/**
 * After first sign-in, local data and account data may both exist.
 * Prompt once per account: merge (upload local, keep remote), keep
 * account only, or keep local only (sync nothing yet). Never merge
 * silently — preview URLs are involved.
 */
export function shouldPromptMigration(input: {
  userId: string | null;
  localCount: number;
  remoteCount: number;
  decidedForUserId: string | null;
}): boolean {
  if (!input.userId) return false;
  if (input.decidedForUserId === input.userId) return false;
  return input.localCount > 0 && input.remoteCount > 0;
}

/* ------------------------------------------------------------------ */
/* Rate limiting (pure core; server keeps the timestamps)              */
/* ------------------------------------------------------------------ */

export function rateLimitCheck(
  timestamps: number[],
  now: number,
  limit = 30,
  windowMs = 60_000,
): { allowed: boolean; retryAfterMs: number; kept: number[] } {
  const kept = timestamps.filter((at) => now - at < windowMs);
  if (kept.length < limit) return { allowed: true, retryAfterMs: 0, kept };
  const oldest = Math.min(...kept);
  return { allowed: false, retryAfterMs: windowMs - (now - oldest), kept };
}
