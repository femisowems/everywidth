import { readAuthConfig } from "@/lib/auth-config";
import { rateLimitCheck, sanitizeSyncPayload, SYNC_LIMITS } from "@/lib/sync";
import { getSessionUser } from "@/lib/server/auth";
import { readSync, writeSync } from "@/lib/server/sync-store";

/**
 * Account sync: GET pulls, PUT replaces.
 *
 * Authenticated (Better Auth session), payload re-sanitized on the
 * server with the exact client rules (consent, URL exclusions,
 * capture images stripped), size-capped, and rate-limited per user.
 * The rate limiter is in-memory per instance — a speed bump against
 * runaway clients, not a hard quota (documented in ACCOUNTS.md).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = SYNC_LIMITS.maxPayloadBytes + 64 * 1024;
const hits = new Map<string, number[]>();

function rateLimited(userId: string): Response | null {
  const now = Date.now();
  const check = rateLimitCheck(hits.get(userId) ?? [], now, 30, 60_000);
  hits.set(userId, check.allowed ? [...check.kept, now] : check.kept);
  if (check.allowed) return null;
  return Response.json(
    { error: "rate_limited", message: "Too many syncs — wait a moment." },
    {
      status: 429,
      headers: { "Retry-After": String(Math.ceil(check.retryAfterMs / 1000)) },
    },
  );
}

async function requireUser(request: Request) {
  const config = readAuthConfig(process.env);
  if (!config.configured) {
    return {
      user: null,
      response: Response.json({ error: "accounts_not_configured" }, { status: 501 }),
    };
  }
  const user = await getSessionUser(request);
  if (!user) {
    return {
      user: null,
      response: Response.json({ error: "unauthorized" }, { status: 401 }),
    };
  }
  const limited = rateLimited(user.id);
  if (limited) return { user: null, response: limited };
  return { user, response: null };
}

export async function GET(request: Request): Promise<Response> {
  const { user, response } = await requireUser(request);
  if (!user) return response as Response;
  try {
    const stored = await readSync(user.id);
    return Response.json(stored, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      {
        error: "sync_unavailable",
        message: "Sync storage is not ready yet — the database migration may still be pending.",
      },
      { status: 503 },
    );
  }
}

export async function PUT(request: Request): Promise<Response> {
  const { user, response } = await requireUser(request);
  if (!user) return response as Response;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return Response.json(
      { error: "payload_too_large", message: "Sync payload is too large." },
      { status: 413 },
    );
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return Response.json(
      { error: "payload_too_large", message: "Sync payload is too large." },
      { status: 413 },
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const { payload, dropped, errors } = sanitizeSyncPayload(parsed);
  if (errors.length) {
    return Response.json({ error: "invalid_payload", errors }, { status: 422 });
  }
  try {
    await writeSync(user.id, payload);
  } catch {
    return Response.json(
      {
        error: "sync_unavailable",
        message: "Sync storage is not ready yet — the database migration may still be pending.",
      },
      { status: 503 },
    );
  }
  return Response.json({
    synced: true,
    counts: {
      setups: payload.setups.length,
      history: payload.history.length,
      preferences: payload.preferences ? 1 : 0,
    },
    dropped,
    note: "Capture images never sync — metadata only.",
  });
}
