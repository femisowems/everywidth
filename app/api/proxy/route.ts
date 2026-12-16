import { NextResponse } from "next/server";

/**
 * /api/proxy — deliberately not a proxy.
 *
 * A server proxy that fetches arbitrary sites, strips framing
 * headers, and rewrites asset URLs would break on auth, cookies,
 * checkout, WebSockets, and bot checks, while creating an open-proxy
 * abuse and SSRF surface. Everywidth therefore ships no open public
 * proxy: this endpoint exists so the experimental Proxy mode has an
 * honest `endpoint-required` state to point at.
 *
 * A future proxy route may only run behind a strict allowlist, the
 * same SSRF guards as /api/embed-check, timeouts and size caps, no
 * cookie or credential forwarding, and no auth/checkout flows — and
 * only when EVERYWIDTH_PROXY_ENABLED is set by the operator.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function gated() {
  const enabled = process.env.EVERYWIDTH_PROXY_ENABLED === "1";
  return NextResponse.json(
    {
      error: enabled ? "endpoint-required" : "proxy-disabled",
      message: enabled
        ? "The experimental proxy gate is on for this deployment, but no proxy " +
          "implementation is enabled in this build. Use Screenshot mode or the " +
          "Everywidth Unblock extension instead."
        : "Proxy mode is experimental and disabled. Everywidth does not run an " +
          "open public proxy. Use Screenshot mode or the Everywidth Unblock " +
          "extension for sites that block embedding.",
    },
    { status: enabled ? 503 : 403 },
  );
}

export async function GET() {
  return gated();
}

export async function POST() {
  return gated();
}
