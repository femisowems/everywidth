import { NextResponse } from "next/server";
import { EmbedCheckError, assertPublicUrl } from "@/lib/embed-check";

/**
 * POST /api/screenshot — exact-width headless screenshot contract.
 *
 * Request:  { url, viewports: [{ w, h }], fullPage?, format? }
 * Response: 200 { images: [{ viewport, url, width, height,
 *           fullHeight }], checkedAt } once a headless-browser
 *           service is configured; 503 { error: "service-required" }
 *           until then.
 *
 * This is route #3: server-rendered exact device widths, no user
 * scrolling and no tab sharing — the mobile-friendly route (images
 * in frames, export/share from the phone). It is not guided tab
 * capture (#4: user scrolls the real tab in another tab/window,
 * Everywidth stitches; not live in every frame; limited on mobile).
 *
 * Real headless Chromium cannot run free inside this Vercel
 * deployment (binary size, memory, and per-request cost), so this
 * route validates the contract and the target URL with the same SSRF
 * guards as /api/embed-check, then answers service-required. The UI
 * falls back to guided tab capture. It never returns a fake image.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_VIEWPORTS = 8;
const MAX_BODY_BYTES = 16 * 1024;

interface ScreenshotRequest {
  url: string;
  viewports: { w: number; h: number }[];
  fullPage: boolean;
  format: "png" | "jpeg" | "webp";
}

function parseRequest(body: unknown): ScreenshotRequest {
  if (typeof body !== "object" || body === null) {
    throw new EmbedCheckError("invalid-body", "Send a JSON body: { url, viewports: [{ w, h }], fullPage?, format? }.");
  }
  const record = body as Record<string, unknown>;
  if (typeof record.url !== "string" || !record.url) {
    throw new EmbedCheckError("invalid-url", "url is required.");
  }
  if (!Array.isArray(record.viewports) || record.viewports.length === 0) {
    throw new EmbedCheckError("invalid-viewports", "viewports must be a non-empty array of { w, h }.");
  }
  if (record.viewports.length > MAX_VIEWPORTS) {
    throw new EmbedCheckError("too-many-viewports", `At most ${MAX_VIEWPORTS} viewports per request.`);
  }
  const viewports = record.viewports.map((entry) => {
    const viewport = entry as Record<string, unknown>;
    const w = Number(viewport?.w);
    const h = Number(viewport?.h);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 240 || w > 2560 || h < 320 || h > 1800) {
      throw new EmbedCheckError(
        "invalid-viewport",
        "Each viewport needs integer w (240–2560) and h (320–1800).",
      );
    }
    return { w, h };
  });
  const format = record.format === undefined ? "png" : record.format;
  if (format !== "png" && format !== "jpeg" && format !== "webp") {
    throw new EmbedCheckError("invalid-format", "format must be png, jpeg, or webp.");
  }
  return {
    url: record.url,
    viewports,
    fullPage: record.fullPage === true,
    format,
  };
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "body-too-large", message: "Screenshot requests are small JSON — keep them under 16 KB." },
      { status: 413 },
    );
  }
  let parsed: ScreenshotRequest;
  try {
    parsed = parseRequest(JSON.parse(text || "{}"));
    // Same SSRF boundary as the header check: public http/https only,
    // every resolved address public. A future headless worker must
    // re-run these guards at render time (redirects included).
    await assertPublicUrl(parsed.url);
  } catch (error) {
    if (error instanceof EmbedCheckError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json(
      { error: "invalid-json", message: "Body must be JSON: { url, viewports: [{ w, h }], fullPage?, format? }." },
      { status: 400 },
    );
  }

  if (!process.env.EVERYWIDTH_SCREENSHOT_SERVICE_URL) {
    return NextResponse.json(
      {
        error: "service-required",
        message:
          "Server-rendered exact-width headless rendering (no user scrolling) is not " +
          "configured on this deployment. Use guided tab capture in Screenshot mode " +
          "(you scroll the real tab in another tab/window; Everywidth stitches — " +
          "limited on mobile, desktop Chrome recommended), or configure a headless-browser " +
          "service (queue + cache + rate limits, 30,000px / 60-segment full-page cap, " +
          "same SSRF guards, no cookies or credentials forwarded).",
        request: parsed,
        checkedAt: new Date().toISOString(),
      },
      { status: 503 },
    );
  }

  // A service URL alone is not an implementation: rendering must be
  // wired deliberately (auth, queueing, storage, abuse limits) before
  // this route may return images. Until then it stays service-required
  // rather than pretending.
  return NextResponse.json(
    {
      error: "service-required",
      message:
        "A screenshot service URL is set, but the server-rendered exact-width " +
        "integration is not enabled in this build. Guided tab capture (you scroll " +
        "the real tab) remains the honest fallback.",
      request: parsed,
      checkedAt: new Date().toISOString(),
    },
    { status: 503 },
  );
}

export async function GET() {
  return NextResponse.json({
    contract: "POST /api/screenshot { url, viewports: [{ w, h }], fullPage?, format? }",
    status: "service-required",
    message:
      "Server-rendered exact-width headless rendering (no user scrolling) is not " +
      "configured on this deployment; Screenshot mode uses guided tab capture " +
      "(you scroll the real tab in another tab/window; Everywidth stitches) " +
      "instead of faking images.",
  });
}
