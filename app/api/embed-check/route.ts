import { NextResponse } from "next/server";
import {
  DEFAULT_ANCESTOR_ORIGIN,
  EmbedCheckError,
  cachedEmbedCheck,
  checkEmbed,
  storeEmbedCheck,
} from "@/lib/embed-check";

/**
 * GET /api/embed-check?url=https%3A%2F%2Fgithub.com%2F
 *
 * Returns the framing verdict for a public URL from its response
 * headers only (see lib/embed-check.ts for the SSRF guards). The page
 * body is never read or returned, and no cookies or credentials are
 * forwarded.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Per-instance rate limit: enough for interactive use, useless as a
// scanner. (Serverless instances each keep their own counter; the
// SSRF guards are the real boundary, this is politeness.)
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 1000;
const hits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 1000) hits.clear();
  return recent.length > RATE_LIMIT;
}

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url") ?? "";
  if (!url) {
    return NextResponse.json(
      { error: "missing-url", message: "Pass ?url=<encoded URL> to check." },
      { status: 400 },
    );
  }

  const clientKey =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(clientKey)) {
    return NextResponse.json(
      { error: "rate-limited", message: "Too many header checks — wait a minute and retry." },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  // The verdict is relative to the embedding origin: use the caller's
  // Origin when it is Everywidth itself (or localhost dev), otherwise
  // the production origin.
  const origin = request.headers.get("origin") ?? "";
  const ancestorOrigin =
    origin === DEFAULT_ANCESTOR_ORIGIN ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ? origin
      : DEFAULT_ANCESTOR_ORIGIN;

  const cacheKey = `${ancestorOrigin}\n${url}`;
  const cached = cachedEmbedCheck(cacheKey);
  if (cached) {
    return NextResponse.json(cached, {
      headers: { "cache-control": "private, max-age=60" },
    });
  }

  try {
    const result = await checkEmbed(url, { ancestorOrigin });
    storeEmbedCheck(cacheKey, result);
    return NextResponse.json(result, {
      headers: { "cache-control": "private, max-age=60" },
    });
  } catch (error) {
    if (error instanceof EmbedCheckError) {
      return NextResponse.json(
        { error: error.code, message: error.message, verdict: "unknown" },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json(
      { error: "check-failed", message: "The header check failed unexpectedly.", verdict: "unknown" },
      { status: 502 },
    );
  }
}
