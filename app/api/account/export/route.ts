import { readAuthConfig } from "@/lib/auth-config";
import { getSessionUser } from "@/lib/server/auth";
import { readSync } from "@/lib/server/sync-store";

/** Download everything the account holds, as JSON. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const config = readAuthConfig(process.env);
  if (!config.configured) {
    return Response.json({ error: "accounts_not_configured" }, { status: 501 });
  }
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const { payload, updatedAt } = await readSync(user.id);
    const body = JSON.stringify(
      {
        app: "everywidth",
        export: "account",
        version: 1,
        exportedAt: new Date().toISOString(),
        note: "Capture images are never synced, so none are in this export — they live only in the browser that recorded them.",
        user: { name: user.name, email: user.email },
        syncUpdatedAt: updatedAt,
        sync: payload,
      },
      null,
      2,
    );
    return new Response(body, {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="everywidth-account.json"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "export_failed", message: "Export failed — try again." },
      { status: 503 },
    );
  }
}
