import {
  sanitizeSyncPayload,
  type SyncPayload,
  type SyncedHistoryEntry,
  type SyncedSetup,
} from "@/lib/sync";
import { getPool } from "./auth";

/**
 * Postgres storage for synced setups / preferences / history
 * metadata. Capture images have no column here by design — v1 sync
 * is metadata only (see lib/sync.ts).
 *
 * Schema: db/migrations/001_accounts_sync.sql. The sync tables are
 * also created idempotently on first use so a deployment that ran
 * only the Better Auth part of the migration still works; failures
 * surface as a setup-pending error, never a crash of the core tool.
 */

let schemaReady: Promise<void> | null = null;

async function ensureSyncSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("accounts_not_configured");
  schemaReady ??= (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS everywidth_sync_state (
        user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
        prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
        preferences jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS everywidth_synced_setups (
        user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        id text NOT NULL,
        title text NOT NULL,
        payload jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, id)
      );
      CREATE TABLE IF NOT EXISTS everywidth_synced_history (
        user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        id text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('preview','setup','capture')),
        payload jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, id)
      );
      CREATE INDEX IF NOT EXISTS everywidth_synced_history_user_idx
        ON everywidth_synced_history (user_id, updated_at DESC);
    `);
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

export interface StoredSync {
  payload: SyncPayload;
  updatedAt: string | null;
}

/** Everything synced for a user (empty payload when nothing stored). */
export async function readSync(userId: string): Promise<StoredSync> {
  const pool = getPool();
  if (!pool) throw new Error("accounts_not_configured");
  await ensureSyncSchema();
  const [state, setups, history] = await Promise.all([
    pool.query(
      "SELECT prefs, preferences, updated_at FROM everywidth_sync_state WHERE user_id = $1",
      [userId],
    ),
    pool.query(
      "SELECT id, title, payload, updated_at FROM everywidth_synced_setups WHERE user_id = $1 ORDER BY updated_at DESC",
      [userId],
    ),
    pool.query(
      "SELECT payload FROM everywidth_synced_history WHERE user_id = $1 ORDER BY updated_at DESC",
      [userId],
    ),
  ]);
  const row = state.rows[0] as
    | { prefs: unknown; preferences: unknown; updated_at: Date }
    | undefined;
  // Re-sanitize on the way out too: prefs may have tightened since
  // the rows were written (e.g. URL consent revoked).
  const { payload } = sanitizeSyncPayload({
    prefs: row?.prefs ?? {},
    preferences: row?.preferences ?? null,
    setups: (setups.rows as { id: string; title: string; payload: unknown; updated_at: Date }[]).map(
      (setup) => ({
        id: setup.id,
        title: setup.title,
        updatedAt: new Date(setup.updated_at).getTime(),
        workspace: setup.payload,
      }),
    ),
    history: (history.rows as { payload: unknown }[]).map((entry) => entry.payload),
  });
  return {
    payload,
    updatedAt: row ? new Date(row.updated_at).toISOString() : null,
  };
}

/**
 * Replace a user's synced data with a sanitized payload. Sections
 * whose toggle is off are cleared server-side as well, so turning a
 * toggle off and syncing actually removes that data from the account.
 */
export async function writeSync(userId: string, payload: SyncPayload): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("accounts_not_configured");
  await ensureSyncSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO everywidth_sync_state (user_id, prefs, preferences, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, now())
       ON CONFLICT (user_id) DO UPDATE
         SET prefs = EXCLUDED.prefs,
             preferences = EXCLUDED.preferences,
             updated_at = now()`,
      [
        userId,
        JSON.stringify(payload.prefs),
        payload.preferences ? JSON.stringify(payload.preferences) : null,
      ],
    );
    await client.query("DELETE FROM everywidth_synced_setups WHERE user_id = $1", [
      userId,
    ]);
    for (const setup of payload.setups as SyncedSetup[]) {
      await client.query(
        `INSERT INTO everywidth_synced_setups (user_id, id, title, payload, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, to_timestamp($5 / 1000.0))`,
        [userId, setup.id, setup.title, JSON.stringify(setup.workspace), setup.updatedAt],
      );
    }
    await client.query("DELETE FROM everywidth_synced_history WHERE user_id = $1", [
      userId,
    ]);
    for (const entry of payload.history as SyncedHistoryEntry[]) {
      await client.query(
        `INSERT INTO everywidth_synced_history (user_id, id, kind, payload, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, to_timestamp($5 / 1000.0))`,
        [userId, entry.id, entry.kind, JSON.stringify(entry), entry.updatedAt],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Remove all synced data (account itself untouched). */
export async function deleteSyncData(userId: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSyncSchema().catch(() => undefined);
  await Promise.all([
    pool.query("DELETE FROM everywidth_synced_setups WHERE user_id = $1", [userId]),
    pool.query("DELETE FROM everywidth_synced_history WHERE user_id = $1", [userId]),
    pool.query("DELETE FROM everywidth_sync_state WHERE user_id = $1", [userId]),
  ]);
}

/**
 * Delete the account and everything attached: sync rows, sessions,
 * OAuth accounts and the user row (FK cascades cover the rest, the
 * explicit deletes keep it true even on a hand-rolled schema).
 */
export async function deleteAccount(userId: string): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("accounts_not_configured");
  await deleteSyncData(userId).catch(() => undefined);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query('DELETE FROM "session" WHERE "userId" = $1', [userId]);
    await client.query('DELETE FROM "account" WHERE "userId" = $1', [userId]);
    await client.query('DELETE FROM "user" WHERE id = $1', [userId]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
