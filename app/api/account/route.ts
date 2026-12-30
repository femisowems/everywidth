import { readAuthConfig } from "@/lib/auth-config";
import { getSessionUser } from "@/lib/server/auth";
import { deleteAccount } from "@/lib/server/sync-store";

/**
 * Account status + deletion.
 * GET is deliberately 200 even when unconfigured ({configured:false})
 * so the account UI can render calm setup-pending copy without
 * treating it as an error. DELETE requires a signed-in session and
 * an explicit confirmation body.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const config = readAuthConfig(process.env);
  if (!config.configured) {
    return Response.json({
      configured: false,
      user: null,
      message:
        "Optional Google sign-in is not set up on this deployment yet. " +
        "Everywidth works fully without an account.",
    });
  }
  const user = await getSessionUser(request);
  return Response.json({ configured: true, user });
}

export async function DELETE(request: Request): Promise<Response> {
  const config = readAuthConfig(process.env);
  if (!config.configured) {
    return Response.json({ error: "accounts_not_configured" }, { status: 501 });
  }
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const confirm =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).confirm
      : null;
  if (confirm !== "DELETE") {
    return Response.json(
      {
        error: "confirmation_required",
        message: 'Send {"confirm":"DELETE"} to delete your account and synced data.',
      },
      { status: 400 },
    );
  }
  try {
    await deleteAccount(user.id);
  } catch {
    return Response.json(
      { error: "delete_failed", message: "Account deletion failed — try again." },
      { status: 503 },
    );
  }
  return Response.json({
    deleted: true,
    message:
      "Account and synced data deleted. Local history on your devices is untouched — clear it from History if you want it gone too.",
  });
}
