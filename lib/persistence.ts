import { sanitizeWorkspaceData } from "./share-state";
import type { WorkspaceData } from "./types";

/**
 * Local persistence: schema-versioned localStorage with migration.
 *
 * The visitor's setup and preferences live
 * only in their browser. Nothing is uploaded and there is no account.
 * Schema v1 stored the workspace data flat; v2 wraps it with a version
 * stamp; v3 adds framesCustomized so stale default layouts (the old
 * 8-frame "launch" set) migrate to the calm start-simple default while
 * intentional layouts are respected. Migrations must never lose user
 * data silently: unparseable
 * payloads return null and the app starts from defaults, leaving the
 * stored value untouched until the next save.
 */

export const SCHEMA_VERSION = 3;
export const STORAGE_KEY = "everywidth-v2";
export const LEGACY_STORAGE_KEY = "everywidth-v1";

interface PersistedV3 {
  schemaVersion: 3;
  savedAt: string;
  data: WorkspaceData;
}

export function serializeWorkspace(data: WorkspaceData): string {
  const payload: PersistedV3 = {
    schemaVersion: SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    data,
  };
  return JSON.stringify(payload);
}

/** Parse a stored or imported payload (v3/v2 wrapper or legacy v1 flat object). */
export function parsePersisted(raw: string | null): WorkspaceData | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (
      (record.schemaVersion === 3 || record.schemaVersion === 2) &&
      typeof record.data === "object" &&
      record.data !== null
    ) {
      return sanitizeWorkspaceData(record.data);
    }
    // Legacy v1: the workspace data was stored flat, without a wrapper.
    return sanitizeWorkspaceData(record);
  } catch {
    return null;
  }
}

export function loadWorkspace(): WorkspaceData | null {
  if (typeof window === "undefined") return null;
  try {
    const current = parsePersisted(window.localStorage.getItem(STORAGE_KEY));
    if (current) return current;
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    const legacy = parsePersisted(legacyRaw);
    if (legacy) {
      // Migrate forward immediately so the legacy key can be retired.
      saveWorkspace(legacy);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveWorkspace(data: WorkspaceData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeWorkspace(data));
  } catch {
    // Storage full or blocked (private mode): the workspace keeps
    // working in memory; persistence is best-effort by design.
  }
}

export function clearWorkspace(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
