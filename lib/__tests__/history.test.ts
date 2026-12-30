import { describe, expect, it } from "vitest";
import {
  DEFAULT_HISTORY_SETTINGS,
  filterHistory,
  formatBytes,
  historyExport,
  historyStats,
  planPrune,
  previewDedupeKey,
  sanitizeHistorySettings,
  setupDedupeKey,
  setupSignature,
  thumbnailSize,
  type HistoryEntry,
} from "@/lib/history";
import { DEFAULT_WORKSPACE_DATA, type WorkspaceData } from "@/lib/types";

const workspace = (patch: Partial<WorkspaceData> = {}): WorkspaceData => ({
  ...structuredClone(DEFAULT_WORKSPACE_DATA),
  frames: [{ d: "desktop-full-hd" }, { d: "iphone-16-pro" }],
  ...patch,
});

const entry = (patch: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: "e1",
  kind: "preview",
  createdAt: 1000,
  updatedAt: 1000,
  title: "https://example.com/",
  url: "https://example.com/",
  mode: "url",
  dedupeKey: "preview:https://example.com/",
  bytes: 100,
  ...patch,
});

describe("history settings", () => {
  it("defaults to recording with bounded retention", () => {
    expect(sanitizeHistorySettings(null)).toEqual(DEFAULT_HISTORY_SETTINGS);
    expect(DEFAULT_HISTORY_SETTINGS.paused).toBe(false);
  });

  it("clamps out-of-range values and only honours boolean pause", () => {
    const settings = sanitizeHistorySettings({
      paused: "yes",
      retentionDays: -5,
      maxBytes: 10,
      maxItems: 999_999,
    });
    expect(settings.paused).toBe(false);
    expect(settings.retentionDays).toBe(0);
    expect(settings.maxBytes).toBe(1024 * 1024);
    expect(settings.maxItems).toBe(5000);
    expect(sanitizeHistorySettings({ paused: true }).paused).toBe(true);
  });
});

describe("dedupe keys", () => {
  it("previews dedupe by URL, demo is its own entry", () => {
    expect(previewDedupeKey(workspace({ mode: "url", url: "https://a.com/" }))).toBe(
      "preview:https://a.com/",
    );
    expect(previewDedupeKey(workspace({ mode: "demo", url: "" }))).toBe("preview:demo");
  });

  it("setups dedupe by layout, not by URL or recents", () => {
    const a = workspace({ mode: "url", url: "https://a.com/", recent: ["https://a.com/"] });
    const b = workspace({ mode: "url", url: "https://b.com/", recent: [] });
    expect(setupDedupeKey(a)).toBe(setupDedupeKey(b));
    const c = workspace({ frames: [{ d: "iphone-16-pro" }] });
    expect(setupSignature(c)).not.toBe(setupSignature(a));
  });
});

describe("planPrune", () => {
  const now = 100 * 24 * 60 * 60 * 1000;
  const day = 24 * 60 * 60 * 1000;

  it("prunes expired entries but always keeps the newest", () => {
    const entries = [
      entry({ id: "new", updatedAt: now - 200 * day }),
      entry({ id: "old", updatedAt: now - 201 * day }),
    ];
    expect(
      planPrune(entries, { ...DEFAULT_HISTORY_SETTINGS, retentionDays: 90 }, now),
    ).toEqual(["old"]);
  });

  it("retentionDays 0 keeps forever", () => {
    const entries = [entry({ id: "a", updatedAt: 0 }), entry({ id: "b", updatedAt: 1 })];
    expect(
      planPrune(entries, { ...DEFAULT_HISTORY_SETTINGS, retentionDays: 0 }, now),
    ).toEqual([]);
  });

  it("enforces maxItems newest-first", () => {
    const entries = Array.from({ length: 5 }, (_, i) =>
      entry({ id: `e${i}`, updatedAt: i }),
    );
    const doomed = planPrune(
      entries,
      { ...DEFAULT_HISTORY_SETTINGS, retentionDays: 0, maxItems: 2 },
      now,
    );
    expect(doomed.sort()).toEqual(["e0", "e1", "e2"]);
  });

  it("enforces the byte budget oldest-first, keeping the newest capture", () => {
    const entries = [
      entry({ id: "newest", kind: "capture", updatedAt: 30, bytes: 900 }),
      entry({ id: "mid", kind: "capture", updatedAt: 20, bytes: 900 }),
      entry({ id: "oldest", kind: "capture", updatedAt: 10, bytes: 900 }),
    ];
    const doomed = planPrune(
      entries,
      { ...DEFAULT_HISTORY_SETTINGS, retentionDays: 0, maxBytes: 1000 },
      now,
    );
    expect(doomed.sort()).toEqual(["mid", "oldest"]);
  });
});

describe("filter, stats, export", () => {
  const entries = [
    entry({ id: "p", title: "https://shop.example.com/checkout" }),
    entry({
      id: "c",
      kind: "capture",
      title: "iPhone 16 Pro · https://example.com/",
      capture: {
        filename: "everywidth-iphone-16-pro.png",
        captureKind: "frame",
        device: "iPhone 16 Pro",
        viewport: { w: 402, h: 874 },
        image: { w: 804, h: 1748 },
        method: "extension",
        labelled: true,
        notes: [],
        blobBytes: 1234,
        thumbnailBytes: 100,
      },
      bytes: 2000,
    }),
  ];

  it("filters by kind and multi-token search", () => {
    expect(filterHistory(entries, "", "capture").map((e) => e.id)).toEqual(["c"]);
    expect(filterHistory(entries, "iphone png", "all").map((e) => e.id)).toEqual(["c"]);
    expect(filterHistory(entries, "checkout", "all").map((e) => e.id)).toEqual(["p"]);
    expect(filterHistory(entries, "nope", "all")).toEqual([]);
  });

  it("stats count kinds and bytes", () => {
    const stats = historyStats(entries);
    expect(stats.count).toBe(2);
    expect(stats.byKind.capture.bytes).toBe(2000);
    expect(stats.byKind.preview.count).toBe(1);
  });

  it("export is metadata-only and says images are not embedded", () => {
    const exported = historyExport(entries, new Date("2026-12-30T00:00:00Z"));
    const json = JSON.stringify(exported);
    expect(exported.note).toContain("not embedded");
    expect(json).not.toContain("data:image");
    expect(exported.entries[1].capture?.filename).toContain("iphone");
  });

  it("formats bytes and thumbnail sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(thumbnailSize(1920, 1080)).toEqual({ w: 360, h: 203 });
    expect(thumbnailSize(100, 50)).toEqual({ w: 100, h: 50 });
  });
});
