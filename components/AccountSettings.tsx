"use client";

import { useCallback, useEffect, useState } from "react";
import {
  deleteAccount,
  fetchAccountStatus,
  signInWithGoogle,
  signOutAccount,
  type AccountStatus,
} from "@/lib/account-client";
import { listHistory } from "@/lib/history";
import { loadWorkspace, saveWorkspace } from "@/lib/persistence";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import {
  buildSyncPayload,
  loadSyncPrefs,
  saveSyncPrefs,
  shouldPromptMigration,
  SYNC_MIGRATION_KEY,
  type SyncPayload,
  type SyncPrefs,
} from "@/lib/sync";

/**
 * Optional account + sync controls (Settings and History page).
 *
 * Signed-out / unconfigured states are calm and explicit: sign-in is
 * optional, setup may be pending, and nothing syncs until each
 * toggle — plus separate preview-URL consent — is switched on.
 * Capture images never sync in v1; the copy says so wherever sync
 * is offered.
 */
export function AccountSettings() {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [prefs, setPrefs] = useState<SyncPrefs>(() => loadSyncPrefs());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [migration, setMigration] = useState<{
    localCount: number;
    remoteCount: number;
  } | null>(null);
  const [remote, setRemote] = useState<SyncPayload | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchAccountStatus(true);
    setStatus(next);
    return next;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const updatePrefs = (patch: Partial<SyncPrefs>) => {
    const next = { ...prefs, ...patch };
    if (patch.consentPreviewUrls === true && !prefs.consentPreviewUrls) {
      next.consentAt = new Date().toISOString();
    }
    if (patch.consentPreviewUrls === false) {
      next.consentAt = null;
      next.includeLocalUrls = false;
      next.includeTokenisedUrls = false;
    }
    setPrefs(saveSyncPrefs(next));
  };

  const pullRemote = useCallback(async (): Promise<SyncPayload | null> => {
    try {
      const response = await fetch("/api/sync", { credentials: "same-origin" });
      if (!response.ok) return null;
      const body = (await response.json()) as { payload: SyncPayload };
      setRemote(body.payload);
      return body.payload;
    } catch {
      return null;
    }
  }, []);

  // First sign-in with data on both sides: prompt, never merge silently.
  useEffect(() => {
    if (!status?.user) return;
    const userId = status.user.id;
    let cancelled = false;
    void (async () => {
      const [local, remotePayload] = await Promise.all([listHistory(), pullRemote()]);
      if (cancelled || !remotePayload) return;
      const remoteCount = remotePayload.setups.length + remotePayload.history.length;
      let decided: string | null = null;
      try {
        decided = window.localStorage.getItem(SYNC_MIGRATION_KEY);
      } catch {
        decided = null;
      }
      if (
        shouldPromptMigration({
          userId,
          localCount: local.length,
          remoteCount,
          decidedForUserId: decided,
        })
      ) {
        setMigration({ localCount: local.length, remoteCount });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status?.user, pullRemote]);

  const markMigrationDecided = () => {
    if (!status?.user) return;
    try {
      window.localStorage.setItem(SYNC_MIGRATION_KEY, status.user.id);
    } catch {
      // Prompt may reappear next visit; harmless.
    }
    setMigration(null);
  };

  const currentWorkspace = () =>
    loadWorkspace() ?? toWorkspaceData(useEverywidthStore.getState());

  const pushPayload = async (payload: SyncPayload): Promise<boolean> => {
    const response = await fetch("/api/sync", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => ({}))) as {
      counts?: { setups: number; history: number };
      dropped?: { urlsStripped: number };
      message?: string;
    };
    if (!response.ok) {
      setNote(body.message ?? "Sync failed — try again.");
      return false;
    }
    const stripped = body.dropped?.urlsStripped ?? 0;
    setNote(
      `Synced ${body.counts?.setups ?? 0} setup(s) and ${body.counts?.history ?? 0} history metadata item(s). ` +
        (stripped
          ? `${stripped} preview URL(s) were left out by your consent/exclusion settings. `
          : "") +
        "Capture images never sync.",
    );
    return true;
  };

  const syncNow = async () => {
    setBusy(true);
    try {
      const history = await listHistory();
      const payload = buildSyncPayload({
        prefs,
        workspace: currentWorkspace(),
        history,
      });
      if (await pushPayload(payload)) await pullRemote();
    } catch {
      setNote("Sync failed — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const mergeLocalAndRemote = async () => {
    setBusy(true);
    try {
      const nextPrefs = saveSyncPrefs({
        ...prefs,
        setups: true,
        preferences: true,
        historyMetadata: true,
      });
      setPrefs(nextPrefs);
      const history = await listHistory();
      const local = buildSyncPayload({
        prefs: nextPrefs,
        workspace: currentWorkspace(),
        history,
      });
      const remotePayload = remote ?? (await pullRemote());
      const byId = <T extends { id: string; updatedAt: number }>(items: T[]) =>
        new Map(items.map((item) => [item.id, item]));
      const setups = byId(remotePayload?.setups ?? []);
      for (const setup of local.setups) {
        const prior = setups.get(setup.id);
        if (!prior || setup.updatedAt >= prior.updatedAt) setups.set(setup.id, setup);
      }
      const historyById = byId(remotePayload?.history ?? []);
      for (const entry of local.history) {
        const prior = historyById.get(entry.id);
        if (!prior || entry.updatedAt >= prior.updatedAt) historyById.set(entry.id, entry);
      }
      const merged: SyncPayload = {
        prefs: nextPrefs,
        setups: [...setups.values()],
        preferences: local.preferences ?? remotePayload?.preferences ?? null,
        history: [...historyById.values()],
      };
      if (await pushPayload(merged)) {
        markMigrationDecided();
        await pullRemote();
      }
    } catch {
      setNote("Merge failed — nothing was changed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const restoreRemoteSetup = () => {
    const setup =
      remote?.setups.find((item) => item.id === "current") ?? remote?.setups[0];
    if (!setup) {
      setNote("No synced setup to restore yet.");
      return;
    }
    saveWorkspace(setup.workspace);
    useEverywidthStore.getState().hydrate(setup.workspace);
    setNote("Synced setup restored — open the workspace to see it.");
  };

  if (!status) {
    return (
      <div className="account-box">
        <strong>Account (optional)</strong>
        <p>Checking sign-in status…</p>
      </div>
    );
  }

  if (!status.configured) {
    return (
      <div className="account-box">
        <strong>Account (optional) — setup pending</strong>
        <p>
          Google sign-in isn&apos;t set up on this deployment yet, so there is
          nothing to sign into and nothing leaves this device. Everywidth is
          fully usable without an account: history and captures stay local
          either way. Deployment steps live in{" "}
          <span className="mono">docs/ACCOUNTS.md</span> in the repository.
        </p>
      </div>
    );
  }

  if (!status.user) {
    return (
      <div className="account-box">
        <strong>Account (optional)</strong>
        <p>
          Sign in with Google only if you want setups, preferences or history
          metadata to follow you between devices. Nothing is gated, capture
          images never sync, and preview URLs upload only with your explicit
          consent after sign-in.
        </p>
        <button
          type="button"
          className="btn small"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGoogle().catch(() => {
              setBusy(false);
              setNote("Sign-in could not start — try again.");
            });
          }}
        >
          Sign in with Google
        </button>
        {note ? <p role="status">{note}</p> : null}
      </div>
    );
  }

  const user = status.user;
  const toggle = (
    label: string,
    description: string,
    key: "setups" | "preferences" | "historyMetadata",
  ) => (
    <div className="rowline" key={key}>
      <div>
        <strong>{label}</strong>
        <p>{description}</p>
      </div>
      <button
        type="button"
        className="chip"
        aria-pressed={prefs[key]}
        onClick={() => updatePrefs({ [key]: !prefs[key] } as Partial<SyncPrefs>)}
      >
        {prefs[key] ? "On" : "Off"}
      </button>
    </div>
  );

  return (
    <div className="account-box">
      <div className="account-head">
        {user.image ? (
          // Google avatar; plain img avoids next/image remote config.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="account-avatar" src={user.image} alt="" width={36} height={36} />
        ) : (
          <span className="account-avatar account-avatar-fallback" aria-hidden="true">
            {(user.name || user.email).slice(0, 1).toUpperCase()}
          </span>
        )}
        <div>
          <strong>{user.name || "Signed in"}</strong>
          <p>{user.email}</p>
        </div>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => {
            void signOutAccount().then(refresh);
          }}
        >
          Sign out
        </button>
      </div>

      {migration ? (
        <div className="notice amber" role="status">
          <p>
            <strong>Local data found.</strong> This browser has{" "}
            {migration.localCount} history item(s) and your account already has{" "}
            {migration.remoteCount} synced item(s). Merge them, keep the account
            copy only, or keep this browser local-only? Nothing uploads until
            you choose — and preview URLs still need the consent below.
          </p>
          <div className="btnrow">
            <button type="button" className="btn small" disabled={busy} onClick={() => void mergeLocalAndRemote()}>
              Merge both
            </button>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                markMigrationDecided();
                setNote("Keeping the account copy. Local history stays on this device, unsynced.");
              }}
            >
              Keep account only
            </button>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                markMigrationDecided();
                setPrefs(saveSyncPrefs({ ...prefs, setups: false, preferences: false, historyMetadata: false }));
                setNote("Local-only. Sync toggles are off; nothing uploads.");
              }}
            >
              Keep local only
            </button>
          </div>
        </div>
      ) : null}

      <div className="settings-grid account-toggles">
        {toggle("Sync setups", "Screen layouts, including the current setup.", "setups")}
        {toggle("Sync preferences", "Theme, motion, density, zoom and router mode.", "preferences")}
        {toggle(
          "Sync history metadata",
          "Titles, times and capture details — never capture images.",
          "historyMetadata",
        )}
      </div>

      <label className="account-consent">
        <input
          type="checkbox"
          checked={prefs.consentPreviewUrls}
          onChange={(event) =>
            updatePrefs({ consentPreviewUrls: event.target.checked })
          }
        />
        <span>
          <strong>I consent to uploading preview URLs</strong> with synced setups
          and history. Without this, layouts sync with the demo page instead of
          the site you previewed.
        </span>
      </label>
      <label className="account-consent">
        <input
          type="checkbox"
          disabled={!prefs.consentPreviewUrls}
          checked={prefs.includeLocalUrls}
          onChange={(event) => updatePrefs({ includeLocalUrls: event.target.checked })}
        />
        <span>
          Also include localhost / private-network URLs (excluded by default —
          they can reveal internal hostnames and ports).
        </span>
      </label>
      <label className="account-consent">
        <input
          type="checkbox"
          disabled={!prefs.consentPreviewUrls}
          checked={prefs.includeTokenisedUrls}
          onChange={(event) =>
            updatePrefs({ includeTokenisedUrls: event.target.checked })
          }
        />
        <span>
          Also include tokenised URLs (excluded by default — query strings with
          token/key/secret-style parameters can act as credentials).
        </span>
      </label>

      <div className="btnrow">
        <button type="button" className="btn small" disabled={busy} onClick={() => void syncNow()}>
          {busy ? "Syncing…" : "Sync now"}
        </button>
        <button
          type="button"
          className="btn ghost small"
          disabled={busy}
          onClick={() => {
            void pullRemote().then((payload) =>
              setNote(
                payload
                  ? `Account holds ${payload.setups.length} setup(s) and ${payload.history.length} history metadata item(s).`
                  : "Could not reach sync storage — try again.",
              ),
            );
          }}
        >
          Check account copy
        </button>
        <button type="button" className="btn ghost small" onClick={restoreRemoteSetup}>
          Restore synced setup
        </button>
        <a className="btn ghost small" href="/api/account/export" download>
          Export account JSON
        </a>
      </div>
      <p className="account-note">
        Turning a toggle off and pressing Sync now also removes that section
        from your account. Capture images never sync in v1.
      </p>
      {note ? <p role="status">{note}</p> : null}

      <div className="account-danger">
        {!confirmDelete ? (
          <button
            type="button"
            className="btn danger small"
            onClick={() => setConfirmDelete(true)}
          >
            Delete account &amp; synced data…
          </button>
        ) : (
          <>
            <p>
              <strong>Delete your account?</strong> Synced setups, preferences
              and history metadata are removed from the server. Local history
              on this device stays until you clear it in History. This cannot
              be undone.
            </p>
            <div className="btnrow">
              <button
                type="button"
                className="btn danger small"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void deleteAccount().then(async (result) => {
                    setBusy(false);
                    setConfirmDelete(false);
                    setNote(result.message);
                    if (result.ok) {
                      await signOutAccount().catch(() => undefined);
                      await refresh();
                    }
                  });
                }}
              >
                Yes, delete my account
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setConfirmDelete(false)}
              >
                Keep my account
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
