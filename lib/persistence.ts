import { DEFAULT_PRESET_ID, presetById } from "./devices";
import { sanitizeWorkspaceData } from "./share-state";
import type { WorkspaceData } from "./types";

/**
 * Local persistence: schema-versioned localStorage with migration.
 *
 * The visitor's setup and preferences live
 * only in their browser. Nothing is uploaded unless optional account sync is configured and switched on (lib/sync.ts).
 * Schema v1 stored the workspace data flat; v2 wraps it with a version
 * stamp; v3 adds framesCustomized so stale default layouts (the old
 * 8-frame "launch" set) migrate to the calm start-simple default.
 * v4 is a one-time calm-default reset: any pre-v4 saved layout with
 * more than 2 frames — including ones older code marked customized,
 * e.g. a phone still restoring 7 devices — resets once to Start
 * simple (Desktop Full HD + iPhone 16 Pro), keeping mode, URL and
 * preferences. The reset is stamped v4 immediately, so screens added
 * afterwards are an explicit choice and restore exactly. Migrations
 * must never lose user data silently: unparseable payloads return
 * null and the app starts from defaults, leaving the stored value
 * untouched until the next save.
 */

export const SCHEMA_VERSION = 4;
export const STORAGE_KEY = "everywidth-v2";
export const LEGACY_STORAGE_KEY = "everywidth-v1";

interface PersistedV4 {
  schemaVersion: 4;
  savedAt: string;
  data: WorkspaceData;
}

export function serializeWorkspace(data: WorkspaceData): string {
  const payload: PersistedV4 = {
    schemaVersion: SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    data,
  };
  return JSON.stringify(payload);
}

export interface ParsedPersisted {
  data: WorkspaceData;
  /** True when the schema-v4 one-time reset replaced the saved screens. */
  migratedDefaults: boolean;
}

/**
 * Parse a stored or imported payload (v4/v3/v2 wrapper or legacy v1
 * flat object), applying the schema-v4 one-time calm-default reset to
 * pre-v4 layouts with more than 2 frames.
 */
export function parsePersistedWithMigration(
  raw: string | null,
): ParsedPersisted | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const wrapped =
      typeof record.schemaVersion === "number" &&
      typeof record.data === "object" &&
      record.data !== null;
    // Legacy v1: the workspace data was stored flat, without a wrapper.
    const version = wrapped ? (record.schemaVersion as number) : 1;
    const data = sanitizeWorkspaceData(wrapped ? record.data : record);
    if (version < SCHEMA_VERSION && data.frames.length > 2) {
      const start = presetById(DEFAULT_PRESET_ID);
      if (start) {
        data.frames = structuredClone(start.specs);
        data.preset = DEFAULT_PRESET_ID;
        data.framesCustomized = false;
        data.frameStates = [];
        data.focusedIndex = null;
        return { data, migratedDefaults: true };
      }
    }
    return { data, migratedDefaults: false };
  } catch {
    return null;
  }
}

export function parsePersisted(raw: string | null): WorkspaceData | null {
  return parsePersistedWithMigration(raw)?.data ?? null;
}

export function loadWorkspaceWithMigration(): ParsedPersisted | null {
  if (typeof window === "undefined") return null;
  try {
    const current = parsePersistedWithMigration(
      window.localStorage.getItem(STORAGE_KEY),
    );
    if (current) {
      // Stamp schema v4 immediately so the one-time reset runs once,
      // even if the visitor closes the tab without changing anything.
      if (current.migratedDefaults) saveWorkspace(current.data);
      return current;
    }
    const legacy = parsePersistedWithMigration(
      window.localStorage.getItem(LEGACY_STORAGE_KEY),
    );
    if (legacy) {
      // Migrate forward immediately so the legacy key can be retired.
      saveWorkspace(legacy.data);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadWorkspace(): WorkspaceData | null {
  return loadWorkspaceWithMigration()?.data ?? null;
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
