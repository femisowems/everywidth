import { toNextJsHandler } from "better-auth/next-js";
import { authNotConfiguredResponse, getAuth } from "@/lib/server/auth";

/**
 * Better Auth handler: Google sign-in/callback/session/sign-out.
 * Unconfigured deployments answer 501 with setup-pending copy —
 * the core tool never depends on this route.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) return authNotConfiguredResponse();
  const handler = toNextJsHandler(auth);
  const method = request.method.toUpperCase();
  if (method === "GET") return handler.GET(request);
  if (method === "POST") return handler.POST(request);
  if (method === "PATCH") return handler.PATCH(request);
  if (method === "PUT") return handler.PUT(request);
  if (method === "DELETE") return handler.DELETE(request);
  return Response.json({ error: "method_not_allowed" }, { status: 405 });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
