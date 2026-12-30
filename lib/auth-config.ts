/**
 * Optional Google sign-in — environment gating (pure, unit-tested).
 *
 * Accounts are an add-on, never a requirement: with no env vars set
 * the workspace, history and captures work exactly as before and the
 * account UI says setup is pending. Sign-in only exists when every
 * required variable is present, so a half-configured deployment
 * fails closed (501 from the auth routes) instead of half-working.
 *
 * Required (see docs/ACCOUNTS.md for exact setup steps):
 *   DATABASE_URL          Neon Postgres connection string (pooled)
 *   BETTER_AUTH_SECRET    32+ chars, `openssl rand -base64 32`
 *   BETTER_AUTH_URL       canonical origin, e.g. https://everywidth.starterdev.com
 *   GOOGLE_CLIENT_ID      Google Cloud OAuth web client
 *   GOOGLE_CLIENT_SECRET  …and its secret
 */

export const AUTH_ENV_VARS = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;

export type AuthEnvVar = (typeof AUTH_ENV_VARS)[number];

export interface AuthConfig {
  configured: boolean;
  /** Names of missing/invalid variables — never values. */
  missing: AuthEnvVar[];
  /** Canonical origin without trailing slash, when valid. */
  baseURL: string | null;
}

type EnvLike = Record<string, string | undefined>;

function validBaseURL(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    // http is for local development only; a production origin must be
    // https or session cookies would travel in the clear.
    const local =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol === "http:" && !local) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function readAuthConfig(env: EnvLike): AuthConfig {
  const missing: AuthEnvVar[] = [];
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl || !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    missing.push("DATABASE_URL");
  }
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (!secret || secret.length < 32) missing.push("BETTER_AUTH_SECRET");
  const baseURL = validBaseURL(env.BETTER_AUTH_URL);
  if (!baseURL) missing.push("BETTER_AUTH_URL");
  if (!env.GOOGLE_CLIENT_ID?.trim()) missing.push("GOOGLE_CLIENT_ID");
  if (!env.GOOGLE_CLIENT_SECRET?.trim()) missing.push("GOOGLE_CLIENT_SECRET");
  return { configured: missing.length === 0, missing, baseURL };
}

export function isAuthConfigured(env: EnvLike): boolean {
  return readAuthConfig(env).configured;
}

/** Google OAuth redirect URI to register in Google Cloud Console. */
export function googleCallbackURL(baseURL: string): string {
  return `${baseURL.replace(/\/$/, "")}/api/auth/callback/google`;
}
