import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { readAuthConfig } from "@/lib/auth-config";

/**
 * Server-only Better Auth instance (Google sign-in, Neon Postgres).
 *
 * Env-gated and lazy: `getAuth()` returns null unless every required
 * variable is set (lib/auth-config.ts), so an unconfigured deployment
 * builds and runs the core tool untouched and the auth routes answer
 * 501. Nothing in the client bundle imports this file.
 *
 * Better Auth's built-in Kysely adapter accepts a `pg` Pool directly
 * as `database`, so the only added dependencies are better-auth + pg
 * — no ORM. Tables come from db/migrations/001_accounts_sync.sql.
 */

const globalForAuth = globalThis as typeof globalThis & {
  __everywidthPool?: Pool;
  __everywidthAuth?: ReturnType<typeof createAuth>;
};

export function getPool(): Pool | null {
  const config = readAuthConfig(process.env);
  if (!config.configured) return null;
  globalForAuth.__everywidthPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    // Serverless-friendly: few connections per instance, don't hold
    // Neon's compute awake with idle sockets. Use Neon's pooled
    // connection string (-pooler host) in DATABASE_URL.
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return globalForAuth.__everywidthPool;
}

function createAuth() {
  const config = readAuthConfig(process.env);
  const pool = getPool();
  if (!config.configured || !config.baseURL || !pool) return null;
  return betterAuth({
    appName: "Everywidth",
    baseURL: config.baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: pool,
    // Google only. No email/password surface to secure or support.
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID as string,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        // Identity only — no Drive/Gmail/etc. scopes, ever.
        scope: ["openid", "email", "profile"],
        prompt: "select_account",
        accessType: "online",
      },
    },
    account: {
      // OAuth tokens are encrypted at rest with BETTER_AUTH_SECRET.
      encryptOAuthTokens: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh at most daily
      // Sensitive actions (account deletion) want a fresh session.
      freshAge: 60 * 60 * 24,
    },
    user: {
      deleteUser: {
        enabled: true,
        // Sync tables cascade from "user" in SQL; this hook is the
        // belt to that braces if the schema ever changes.
        beforeDelete: async (user) => {
          const { deleteSyncData } = await import("./sync-store");
          await deleteSyncData(user.id).catch(() => undefined);
        },
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
    },
    trustedOrigins: [config.baseURL],
    advanced: {
      useSecureCookies: config.baseURL.startsWith("https://"),
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: config.baseURL.startsWith("https://"),
        path: "/",
      },
    },
  });
}

export type EverywidthAuth = NonNullable<ReturnType<typeof createAuth>>;

/** The auth instance, or null when accounts are not configured. */
export function getAuth(): EverywidthAuth | null {
  globalForAuth.__everywidthAuth ??= createAuth();
  return globalForAuth.__everywidthAuth;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

/** Signed-in user for a request, or null (unconfigured or anonymous). */
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return null;
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
    };
  } catch {
    return null;
  }
}

/** Standard 501 body for every account route while unconfigured. */
export function authNotConfiguredResponse(): Response {
  const config = readAuthConfig(process.env);
  return Response.json(
    {
      error: "accounts_not_configured",
      message:
        "Optional Google sign-in is not set up on this deployment yet. " +
        "Everywidth works fully without an account; history stays on this device.",
      missing: config.missing,
    },
    { status: 501 },
  );
}
