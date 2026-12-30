"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  clearHistory,
  deleteHistoryEntry,
  estimateStorage,
  filterHistory,
  formatBytes,
  getHistoryEntry,
  historyExport,
  historyStats,
  listHistory,
  loadHistorySettings,
  pruneHistory,
  saveHistorySettings,
  type HistoryKind,
  type HistoryListEntry,
  type HistorySettings,
  type StorageEstimate,
} from "@/lib/history";
import { saveWorkspace } from "@/lib/persistence";
import dynamic from "next/dynamic";

// Account/sync UI (and the workspace store it reads) loads on demand,
// keeping the history list itself light.
const AccountSettings = dynamic(
  () => import("./AccountSettings").then((mod) => mod.AccountSettings),
  { loading: () => <p className="sub">Loading account controls…</p> },
);

const KIND_LABELS: Record<HistoryKind, string> = {
  preview: "Preview",
  setup: "Setup",
  capture: "Capture",
};

function downloadBlob(blob: Blob, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(anchor.href);
    anchor.remove();
  }, 500);
}

/**
 * Local history page: search/filter previews, setups and captures;
 * restore a setup/preview, download a capture, delete entries, and
 * control recording (pause, retention, size/item caps, quota).
 * Everything shown here lives in this browser's IndexedDB only.
 */
export function HistoryClient() {
  const router = useRouter();
  const [entries, setEntries] = useState<HistoryListEntry[]>([]);
  const [settings, setSettings] = useState<HistorySettings>(() =>
    loadHistorySettings(),
  );
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<HistoryKind | "all">("all");
  const [storage, setStorage] = useState<StorageEstimate>({ usage: null, quota: null });
  const [note, setNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const [rows, estimate] = await Promise.all([listHistory(), estimateStorage()]);
    setEntries(rows);
    setStorage(estimate);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refresh();
    const onSettings = () => setSettings(loadHistorySettings());
    window.addEventListener("ew-history-settings", onSettings);
    window.addEventListener("storage", onSettings);
    return () => {
      window.removeEventListener("ew-history-settings", onSettings);
      window.removeEventListener("storage", onSettings);
    };
  }, [refresh]);

  useEffect(() => {
    const urls: Record<string, string> = {};
    for (const entry of entries) {
      if (entry.thumbnail) urls[entry.id] = URL.createObjectURL(entry.thumbnail);
    }
    setThumbUrls(urls);
    return () => Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  }, [entries]);

  const stats = useMemo(() => historyStats(entries), [entries]);
  const visible = useMemo(
    () => filterHistory(entries, query, kind),
    [entries, query, kind],
  );

  const updateSettings = async (patch: Partial<HistorySettings>) => {
    const next = saveHistorySettings({ ...settings, ...patch });
    setSettings(next);
    if (patch.paused !== undefined) {
      setNote(
        next.paused
          ? "History paused — nothing new will be recorded, effective now."
          : "History recording resumed.",
      );
    }
    const pruned = await pruneHistory(next);
    if (pruned) setNote(`Retention pruned ${pruned} older item(s).`);
    await refresh();
  };

  const restore = (entry: HistoryListEntry) => {
    if (!entry.workspace) return;
    saveWorkspace(entry.workspace);
    router.push("/");
  };

  const downloadCapture = async (entry: HistoryListEntry) => {
    const full = await getHistoryEntry(entry.id);
    if (!full?.blob || !full.capture) {
      setNote("That capture image is no longer stored in this browser.");
      return;
    }
    downloadBlob(full.blob, full.capture.filename);
  };

  const exportMetadata = () => {
    const blob = new Blob(
      [JSON.stringify(historyExport(entries, new Date()), null, 2)],
      { type: "application/json" },
    );
    downloadBlob(blob, "everywidth-history.json");
    setNote(
      "History metadata exported. Capture images are not embedded — download them individually above.",
    );
  };

  return (
    <div className="history-page">
      <div className="notice green" role="note">
        <p>
          <strong>Local only.</strong> History lives in this browser
          (IndexedDB) — previews, setups and capture images are not uploaded.
          Optional account sync, if you enable it below, sends metadata only
          and never capture images.
        </p>
      </div>

      <section className="card history-controls" aria-labelledby="history-controls-title">
        <h2 id="history-controls-title">Recording &amp; retention</h2>
        <div className="settings-grid">
          <div className="rowline">
            <div>
              <strong>Pause history</strong>
              <p>
                Stops recording previews, setups and captures immediately.
                Existing history is kept.
              </p>
            </div>
            <button
              type="button"
              className="chip"
              aria-pressed={settings.paused}
              onClick={() => void updateSettings({ paused: !settings.paused })}
            >
              {settings.paused ? "Paused" : "Recording"}
            </button>
          </div>
          <div className="history-retention">
            <label>
              Keep for (days, 0 = forever)
              <input
                type="number"
                min={0}
                max={3650}
                value={settings.retentionDays}
                onChange={(event) =>
                  void updateSettings({ retentionDays: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Max size (MB)
              <input
                type="number"
                min={1}
                max={500}
                value={Math.round(settings.maxBytes / (1024 * 1024))}
                onChange={(event) =>
                  void updateSettings({
                    maxBytes: Number(event.target.value) * 1024 * 1024,
                  })
                }
              />
            </label>
            <label>
              Max items
              <input
                type="number"
                min={10}
                max={5000}
                step={10}
                value={settings.maxItems}
                onChange={(event) =>
                  void updateSettings({ maxItems: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <p className="account-note">
            {stats.count} item(s) · {formatBytes(stats.bytes)} of{" "}
            {formatBytes(settings.maxBytes)} budget · {stats.byKind.preview.count}{" "}
            previews, {stats.byKind.setup.count} setups, {stats.byKind.capture.count}{" "}
            captures.
            {storage.quota
              ? ` Browser storage: ${formatBytes(storage.usage ?? 0)} used of ${formatBytes(storage.quota)} quota (all sites in this profile share it).`
              : " Browser quota estimate unavailable."}{" "}
            Oldest items prune first when a limit is hit.
          </p>
          <div className="btnrow">
            <button type="button" className="btn ghost small" onClick={exportMetadata}>
              Export history JSON (metadata)
            </button>
            {!confirmClear ? (
              <button
                type="button"
                className="btn danger small"
                disabled={!entries.length}
                onClick={() => setConfirmClear(true)}
              >
                Clear all history…
              </button>
            ) : (
              <>
                <span>
                  <strong>Clear all {entries.length} item(s)?</strong> Capture
                  images stored here will be deleted too. This cannot be undone.
                </span>
                <button
                  type="button"
                  className="btn danger small"
                  onClick={() => {
                    void clearHistory().then(async () => {
                      setConfirmClear(false);
                      setNote("History cleared from this browser.");
                      await refresh();
                    });
                  }}
                >
                  Yes, clear all
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setConfirmClear(false)}
                >
                  Keep history
                </button>
              </>
            )}
          </div>
          {note ? <p role="status">{note}</p> : null}
        </div>
      </section>

      <section aria-labelledby="history-list-title">
        <h2 id="history-list-title">History</h2>
        <div className="history-filter">
          <label className="sr-only" htmlFor="history-search">
            Search history
          </label>
          <input
            id="history-search"
            type="search"
            placeholder="Search URLs, devices, filenames…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="chiprow" role="group" aria-label="Filter by type">
            {(["all", "preview", "setup", "capture"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className="chip"
                aria-pressed={kind === option}
                onClick={() => setKind(option)}
              >
                {option === "all" ? "All" : `${KIND_LABELS[option]}s`}
              </button>
            ))}
          </div>
        </div>

        {!loaded ? (
          <p className="sub">Loading local history…</p>
        ) : visible.length === 0 ? (
          <p className="sub">
            {entries.length
              ? "Nothing matches that search/filter."
              : settings.paused
                ? "History is paused and empty. Resume recording, then preview a site or take a capture."
                : "No history yet. Preview a site, change your screens, or take a capture in the workspace and it will appear here — on this device only."}
          </p>
        ) : (
          <ul className="history-list">
            {visible.map((entry) => (
              <li key={entry.id} className="card history-item">
                {thumbUrls[entry.id] ? (
                  // Blob thumbnail from IndexedDB.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="history-thumb"
                    src={thumbUrls[entry.id]}
                    alt={`Capture thumbnail: ${entry.capture?.device ?? entry.title}`}
                  />
                ) : (
                  <span className="history-kind" aria-hidden="true">
                    {KIND_LABELS[entry.kind]}
                  </span>
                )}
                <div className="history-main">
                  <strong>{entry.title}</strong>
                  <p>
                    {KIND_LABELS[entry.kind]} ·{" "}
                    {new Date(entry.updatedAt).toLocaleString()} ·{" "}
                    {formatBytes(entry.bytes)}
                    {entry.capture
                      ? ` · ${entry.capture.filename} · ${entry.capture.image.w}×${entry.capture.image.h}px · ${entry.capture.method}`
                      : ""}
                  </p>
                  {entry.url ? <p className="mono history-url">{entry.url}</p> : null}
                </div>
                <div className="history-actions">
                  {entry.workspace ? (
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => restore(entry)}
                    >
                      Restore
                    </button>
                  ) : null}
                  {entry.kind === "capture" ? (
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => void downloadCapture(entry)}
                    >
                      Download
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn danger small"
                    aria-label={`Delete history item: ${entry.title}`}
                    onClick={() => {
                      void deleteHistoryEntry(entry.id).then(refresh);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" id="account" aria-labelledby="history-account-title">
        <h2 id="history-account-title">Account &amp; sync (optional)</h2>
        <AccountSettings />
      </section>
    </div>
  );
}
