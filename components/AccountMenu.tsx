"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  fetchAccountStatus,
  signInWithGoogle,
  signOutAccount,
  type AccountStatus,
} from "@/lib/account-client";

/**
 * Compact account entry in the top bar. Unconfigured deployments say
 * setup is pending (sign-in is optional; nothing is gated); signed-in
 * users see their avatar/name and sign-out. Full sync controls live
 * in Settings and on the History page.
 */
export function AccountMenu() {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void fetchAccountStatus().then(setStatus);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const user = status?.user ?? null;
  const label = user ? user.name || user.email : "Account";

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className="account-button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {user?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="account-avatar small" src={user.image} alt="" width={24} height={24} />
        ) : null}
        <span>{label}</span>
      </button>
      {open ? (
        <div className="account-pop" role="menu" aria-label="Account">
          {!status ? (
            <p>Checking sign-in status…</p>
          ) : !status.configured ? (
            <>
              <strong>Sign-in setup pending</strong>
              <p>
                Optional Google sign-in isn&apos;t configured on this deployment
                yet. Everywidth works fully without an account — history and
                captures stay on this device.
              </p>
              <Link href="/history" onClick={() => setOpen(false)}>
                Open local history
              </Link>
            </>
          ) : !user ? (
            <>
              <strong>Optional account</strong>
              <p>
                Sign in only to sync setups, preferences or history metadata
                between devices. Nothing is gated; capture images never sync.
              </p>
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void signInWithGoogle().catch(() => setBusy(false));
                }}
              >
                Sign in with Google
              </button>
            </>
          ) : (
            <>
              <strong>{user.name || "Signed in"}</strong>
              <p>{user.email}</p>
              <Link href="/history#account" onClick={() => setOpen(false)}>
                Sync settings
              </Link>
              <Link href="/history" onClick={() => setOpen(false)}>
                Local history
              </Link>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => {
                  void signOutAccount().then(async () => {
                    setStatus(await fetchAccountStatus(true));
                    setOpen(false);
                  });
                }}
              >
                Sign out
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
