/**
 * Client-side account helpers.
 *
 * The Better Auth client is dynamically imported only after
 * /api/account confirms sign-in is configured on this deployment, so
 * an unconfigured (or signed-out, never-clicking) visitor downloads
 * none of it and the core workspace bundle is untouched.
 */

export interface AccountUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface AccountStatus {
  configured: boolean;
  user: AccountUser | null;
  message?: string;
}

let statusCache: Promise<AccountStatus> | null = null;

export function fetchAccountStatus(force = false): Promise<AccountStatus> {
  if (force) statusCache = null;
  statusCache ??= fetch("/api/account", { credentials: "same-origin" })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as AccountStatus;
    })
    .catch(() => ({
      configured: false,
      user: null,
      message: "Account status could not be checked — Everywidth works fully without one.",
    }));
  return statusCache;
}

async function authClient() {
  const { createAuthClient } = await import("better-auth/react");
  return createAuthClient({ baseURL: window.location.origin });
}

/** Start Google sign-in; returns to the current page afterwards. */
export async function signInWithGoogle(): Promise<void> {
  const client = await authClient();
  await client.signIn.social({
    provider: "google",
    callbackURL: window.location.pathname + window.location.search,
  });
}

export async function signOutAccount(): Promise<void> {
  const client = await authClient();
  await client.signOut();
  statusCache = null;
}

/** Delete account + synced data. Local history is not touched. */
export async function deleteAccount(): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await fetch("/api/account", {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
    };
    if (response.ok) statusCache = null;
    return {
      ok: response.ok,
      message:
        body.message ??
        (response.ok ? "Account deleted." : "Account deletion failed — try again."),
    };
  } catch {
    return { ok: false, message: "Account deletion failed — check your connection." };
  }
}
