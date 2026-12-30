# Accounts & sync — research, choice, and setup

Everywidth is local-first: the workspace, local history
(`/history`, IndexedDB) and captures work with **no account at all**.
Optional Google sign-in exists only so setups, preferences and
history *metadata* can follow a user between devices. This document
records the provider comparison, why **Better Auth + Neon Postgres**
was chosen, and the exact steps to switch it on. Until every env var
below is set, the account UI says "setup pending", `/api/auth/*`
answers 501, and the core tool is untouched.

## What syncs (and what never does)

| Data | Syncs? | Gate |
|---|---|---|
| Screen setups (layouts) | Yes | "Sync setups" toggle, off by default |
| Preferences (theme, motion, density, zoom, router mode) | Yes | "Sync preferences" toggle |
| History metadata (titles, times, capture device/filename/size) | Yes | "Sync history metadata" toggle |
| Preview URLs inside setups/history | Only with consent | Separate explicit consent checkbox |
| Localhost / private-network URLs | Excluded by default | Own opt-in, on top of consent |
| Tokenised URLs (`?token=`, `?api_key=`, OAuth `code=`, …) | Excluded by default | Own opt-in, on top of consent |
| URLs with embedded credentials (`user:pass@`) | **Never** | — |
| Capture images / thumbnails | **Never in v1** | No column exists; payloads are stripped server-side |

Enforcement is code, not copy: `lib/sync.ts` sanitizes on the client
and again on the server (`app/api/sync/route.ts`), with count/size
caps (50 setups, 500 history items, 64 KB/entry, 512 KB payload) and
a per-user rate limit (30 syncs/minute/instance, in-memory — a speed
bump, not a quota). Turning a toggle off and syncing deletes that
section from the account. First sign-in with data on both sides
prompts merge / keep-account / keep-local; nothing merges silently.
Account export (`/api/account/export`) and deletion
(`DELETE /api/account`, cascades all rows) are in Settings/History.

## Provider comparison (prices checked Dec 30, 2026, USD)

| Option | Model | Cost at Everywidth's scale | Trade-offs |
|---|---|---|---|
| **Better Auth** (chosen) | Open-source library in our Next app; we own the DB rows | $0 licence; only the database below | Full control of schema/privacy rules, no per-user pricing, no third-party auth domain; we own upgrades and the session tables |
| **Auth.js** (NextAuth) | Open-source library, similar shape | $0 licence + database | Mature and fine, but database sessions + account deletion/export and typed server APIs need more hand-rolled adapter work; Better Auth's built-in `pg` Pool adapter and delete-user hooks fit this scaffold with fewer moving parts |
| **Clerk** | Hosted auth + prebuilt UI | Hobby free to 50,000 monthly *retained* users/app; Pro $25/mo ($20 annual) incl. 50k, then $0.02/user | Fastest to ship, polished UI; but user data lives with Clerk, per-user pricing returns at scale, branding removal/MFA are Pro features, and sync data still needs our own database |
| **Supabase** (Auth + Postgres) | Hosted Postgres with auth, storage, RLS | Free: 50,000 MAU, 500 MB DB, 2 projects (pauses after ~1 week idle); Pro from $25/mo, 100,000 MAU then $0.00325/MAU | One vendor for auth+DB and generous free tier; but free projects pause when idle (bad for a public tool), and adopting it means Supabase's auth schema/RLS model for what is a tiny sync payload |
| **Neon** (chosen database) | Serverless Postgres, scale-to-zero | Free: 100 CU-hours + 1 GB storage per project, 5 GB egress; Launch is usage-only (no base fee): $0.106/CU-hour, $0.35/GB-month storage | Plain Postgres we can leave anytime (`pg_dump`), pooled connections suit Vercel serverless, free tier is far beyond metadata-sync needs; compute suspends when idle and wakes on first query (a small cold-start on first sign-in/sync) |

**Chosen: Better Auth + Neon.** It keeps Everywidth's "free, nothing
gated, data stays yours" posture: $0 at expected scale, no per-user
meter, no hosted-auth domain in the sign-in flow, and the whole
account dataset is a few Postgres tables we can export or delete.
Clerk would be the pick if prebuilt account UI mattered more than
data ownership; Supabase if we wanted storage/realtime too — v1
sync needs neither (capture images stay local by design).

Dependencies added: `better-auth` + `pg` (runtime), `@types/pg`
(dev). Better Auth's Kysely adapter accepts a `pg` Pool directly, so
no ORM. Note `.npmrc` sets `legacy-peer-deps=true`: better-auth
declares optional peers for frameworks we don't use (SvelteKit,
TanStack Start, Vue…), npm auto-installs them, and they conflict
with vitest/vite. The peers we do use (next, react, pg) are real
dependencies.

## Setup steps (Femi)

Nothing here has been done for you — no accounts created, no secrets
generated, no spend. About 15 minutes, all free tiers.

### 1. Neon database

1. Create a project at neon.tech (free plan), region near Vercel's.
2. Copy two connection strings from the dashboard:
   - **Pooled** (`-pooler` in the host) → this becomes `DATABASE_URL`.
     Keep `?sslmode=require` on it.
   - **Direct** (no `-pooler`) → only for running the migration.
3. Open the Neon SQL editor (or `psql "<direct-url>"`) and run
   `db/migrations/001_accounts_sync.sql`. It is idempotent.
   (The sync tables also self-create on first sync, but the Better
   Auth tables must exist before the first sign-in.)

### 2. Google OAuth client

1. Google Cloud Console → APIs & Services → Credentials → Create
   OAuth client ID → **Web application**. Name it "Everywidth".
2. Authorized JavaScript origins:
   - `https://everywidth.starterdev.com`
   - `http://localhost:3000` (only if you test sign-in locally)
3. Authorized redirect URIs (exact):
   - `https://everywidth.starterdev.com/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (local testing)
4. OAuth consent screen: External, app name "Everywidth", scopes
   only `openid`, `email`, `profile` (the defaults). Publish it —
   in Testing mode only listed test users can sign in.
5. Copy the client ID and secret. Never commit them.

### 3. Vercel env vars

Project → Settings → Environment Variables (Production; add Preview
only with a separate Neon branch + Google client if you want sign-in
on previews — the callback URL must match the preview origin, which
usually makes Production-only the sane choice):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string with `?sslmode=require` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` output (32+ chars) |
| `BETTER_AUTH_URL` | `https://everywidth.starterdev.com` |
| `GOOGLE_CLIENT_ID` | From step 2 |
| `GOOGLE_CLIENT_SECRET` | From step 2 |

Redeploy. The Account menu stops saying "setup pending" and offers
**Sign in with Google**. Verify: sign in, enable a sync toggle +
URL consent in Settings, Sync now, then Export account JSON and
confirm the payload contains no capture images and no
localhost/tokenised URLs (unless you opted those in).

Local development: same five vars in `.env.local` with
`BETTER_AUTH_URL=http://localhost:3000` and the localhost redirect
URI registered. `http` base URLs are accepted only for localhost.

### Rotating / removing

- Rotate `BETTER_AUTH_SECRET`: existing sessions and encrypted
  OAuth tokens become invalid; users sign in again. No data loss.
- Turn accounts off: remove any one required env var and redeploy —
  UI returns to setup-pending, auth routes 501, local history and
  the workspace are unaffected. Delete the Neon project to erase
  account data entirely.

## Privacy notes

- Google sees a standard OAuth sign-in (openid/email/profile only);
  no Drive/Gmail scopes are requested, and `accessType: "online"`
  means no refresh token is issued for offline access.
- OAuth tokens are encrypted at rest (`encryptOAuthTokens`) with
  `BETTER_AUTH_SECRET`; session cookies are httpOnly, SameSite=Lax,
  Secure on https, 30-day expiry with daily refresh.
- The one external image origin in the CSP is
  `lh3.googleusercontent.com`, for the signed-in avatar only.
- What the server stores per user: name, email, avatar URL, session
  rows, and whatever sync sections they enabled — exportable and
  deletable by the user from Settings/History.
- Local history (IndexedDB) is separate from the account: deleting
  the account does not clear local history, and clearing local
  history does not delete synced metadata. Both say so in the UI.
