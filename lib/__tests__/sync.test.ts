import { describe, expect, it } from "vitest";
import {
  buildSyncPayload,
  DEFAULT_SYNC_PREFS,
  mergePlan,
  rateLimitCheck,
  sanitizeSyncPayload,
  sanitizeSyncPrefs,
  shouldPromptMigration,
  stripImageFields,
  urlExclusion,
  urlMaySync,
  type SyncPrefs,
} from "@/lib/sync";
import { DEFAULT_WORKSPACE_DATA, type WorkspaceData } from "@/lib/types";
import type { HistoryEntry } from "@/lib/history";

const prefs = (patch: Partial<SyncPrefs> = {}): SyncPrefs => ({
  ...DEFAULT_SYNC_PREFS,
  setups: true,
  preferences: true,
  historyMetadata: true,
  ...patch,
});

const workspace = (patch: Partial<WorkspaceData> = {}): WorkspaceData => ({
  ...structuredClone(DEFAULT_WORKSPACE_DATA),
  mode: "url",
  url: "https://example.com/pricing",
  frames: [{ d: "desktop-full-hd" }],
  recent: ["https://example.com/", "http://localhost:5173/"],
  ...patch,
});

describe("sync prefs", () => {
  it("everything is off by default", () => {
    expect(sanitizeSyncPrefs(null)).toEqual(DEFAULT_SYNC_PREFS);
    expect(DEFAULT_SYNC_PREFS.consentPreviewUrls).toBe(false);
  });

  it("exclusion opt-ins cannot arm without URL consent", () => {
    const clean = sanitizeSyncPrefs({
      includeLocalUrls: true,
      includeTokenisedUrls: true,
    });
    expect(clean.includeLocalUrls).toBe(false);
    expect(clean.includeTokenisedUrls).toBe(false);
  });
});

describe("URL exclusions", () => {
  it("classifies local, tokenised, credential and scheme URLs", () => {
    expect(urlExclusion("http://localhost:5173/app")).toBe("local");
    expect(urlExclusion("http://192.168.1.20:3000/")).toBe("local");
    expect(urlExclusion("https://staging.internal/")).toBe("local");
    expect(urlExclusion("https://example.com/?token=abc")).toBe("tokenised");
    expect(urlExclusion("https://example.com/cb?code=xyz&state=1")).toBe("tokenised");
    expect(urlExclusion("https://example.com/#access_token=abc")).toBe("tokenised");
    expect(urlExclusion("https://user:pass@example.com/")).toBe("credentials");
    expect(urlExclusion("javascript:alert(1)")).toBe("scheme");
    expect(urlExclusion("https://example.com/pricing?plan=pro")).toBeNull();
  });

  it("consent gates everything; local/tokenised need their own opt-ins", () => {
    expect(urlMaySync("https://example.com/", prefs())).toBe(false);
    const consented = prefs({ consentPreviewUrls: true });
    expect(urlMaySync("https://example.com/", consented)).toBe(true);
    expect(urlMaySync("http://localhost:5173/", consented)).toBe(false);
    expect(urlMaySync("https://example.com/?api_key=x", consented)).toBe(false);
    const optedIn = prefs({
      consentPreviewUrls: true,
      includeLocalUrls: true,
      includeTokenisedUrls: true,
    });
    expect(urlMaySync("http://localhost:5173/", optedIn)).toBe(true);
    expect(urlMaySync("https://example.com/?api_key=x", optedIn)).toBe(true);
    // Credentials never sync, opt-in or not.
    expect(urlMaySync("https://user:pass@example.com/", optedIn)).toBe(false);
  });
});

describe("sanitizeSyncPayload", () => {
  it("strips preview URLs without consent and filters recents", () => {
    const { payload, dropped } = sanitizeSyncPayload({
      prefs: prefs(),
      setups: [{ id: "s1", title: "Setup", updatedAt: 1, workspace: workspace() }],
      preferences: { theme: "dark", evil: "x" },
      history: [],
    });
    expect(payload.setups[0].workspace.mode).toBe("demo");
    expect(payload.setups[0].workspace.url).toBe("");
    expect(payload.setups[0].workspace.recent).toEqual([]);
    expect(dropped.urlsStripped).toBeGreaterThan(0);
    expect(payload.preferences).toEqual({ theme: "dark" });
  });

  it("keeps consented public URLs, still drops localhost recents", () => {
    const { payload } = sanitizeSyncPayload({
      prefs: prefs({ consentPreviewUrls: true }),
      setups: [{ id: "s1", title: "Setup", updatedAt: 1, workspace: workspace() }],
      history: [],
    });
    expect(payload.setups[0].workspace.url).toBe("https://example.com/pricing");
    expect(payload.setups[0].workspace.recent).toEqual(["https://example.com/"]);
  });

  it("capture images never survive sanitization", () => {
    const { payload } = sanitizeSyncPayload({
      prefs: prefs({ consentPreviewUrls: true }),
      setups: [],
      history: [
        {
          id: "c1",
          kind: "capture",
          title: "iPhone",
          url: "https://example.com/",
          createdAt: 1,
          updatedAt: 2,
          blob: "data:image/png;base64,AAAA",
          thumbnail: "data:image/jpeg;base64,BBBB",
          capture: {
            filename: "shot.png",
            captureKind: "frame",
            device: "iPhone 16 Pro",
            viewport: { w: 402, h: 874 },
            image: { w: 804, h: 1748 },
            method: "extension",
            labelled: true,
            dataUrl: "data:image/png;base64,CCCC",
          },
        },
      ],
    });
    const json = JSON.stringify(payload);
    expect(json).not.toContain("base64");
    expect(json).not.toContain("data:image");
    expect(payload.history[0].capture?.filename).toBe("shot.png");
  });

  it("toggles off means sections are emptied, caps are enforced", () => {
    const many = Array.from({ length: 600 }, (_, i) => ({
      id: `h${i}`,
      kind: "preview",
      title: "x",
      createdAt: i,
      updatedAt: i,
    }));
    const { payload, dropped } = sanitizeSyncPayload({
      prefs: prefs({ setups: false }),
      setups: [{ id: "s1", title: "S", updatedAt: 1, workspace: workspace() }],
      history: many,
    });
    expect(payload.setups).toEqual([]);
    expect(payload.history.length).toBe(500);
    expect(dropped.history).toBe(100);
  });

  it("titles cannot smuggle excluded URLs past consent", () => {
    const { payload } = sanitizeSyncPayload({
      prefs: prefs({ consentPreviewUrls: true }),
      setups: [
        {
          id: "s1",
          title: "2 screens · http://localhost:5173/app",
          updatedAt: 1,
          workspace: workspace(),
        },
      ],
      history: [
        {
          id: "p1",
          kind: "preview",
          title: "https://example.com/?token=secret",
          url: "https://example.com/?token=secret",
          createdAt: 1,
          updatedAt: 2,
        },
        {
          id: "p2",
          kind: "preview",
          title: "https://example.com/pricing",
          url: "https://example.com/pricing",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
    });
    expect(payload.setups[0].title).toBe("Setup");
    expect(payload.history[0].title).toBe("Preview");
    expect(payload.history[0].url).toBeUndefined();
    expect(payload.history[1].title).toBe("https://example.com/pricing");
    expect(JSON.stringify(payload)).not.toContain("localhost");
    expect(JSON.stringify(payload)).not.toContain("token=secret");
  });

  it("stripImageFields is recursive", () => {
    expect(
      stripImageFields({ a: { blob: 1, keep: 2 }, list: [{ thumbnail: 3, ok: 4 }] }),
    ).toEqual({ a: { keep: 2 }, list: [{ ok: 4 }] });
  });
});

describe("buildSyncPayload + migration + rate limit", () => {
  it("builds from local workspace/history through the sanitizer", () => {
    const history: HistoryEntry[] = [
      {
        id: "c1",
        kind: "capture",
        createdAt: 1,
        updatedAt: 2,
        title: "Capture",
        url: "http://localhost:5173/",
        dedupeKey: "capture:1",
        bytes: 10,
        capture: {
          filename: "a.png",
          captureKind: "frame",
          device: "iPhone",
          viewport: null,
          image: { w: 10, h: 10 },
          method: "render",
          labelled: false,
          notes: [],
          blobBytes: 5,
          thumbnailBytes: 1,
        },
      },
    ];
    const payload = buildSyncPayload({
      prefs: prefs({ consentPreviewUrls: true }),
      workspace: workspace(),
      history,
    });
    expect(payload.setups[0].id).toBe("current");
    // Localhost capture URL excluded by default even with consent.
    expect(payload.history[0].url).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain("blobBytes");
  });

  it("merge plan splits local/remote/both", () => {
    expect(mergePlan(["a", "b"], ["b", "c"])).toEqual({
      onlyLocal: ["a"],
      onlyRemote: ["c"],
      both: ["b"],
    });
  });

  it("migration prompts once per account when both sides have data", () => {
    expect(
      shouldPromptMigration({
        userId: "u1",
        localCount: 3,
        remoteCount: 2,
        decidedForUserId: null,
      }),
    ).toBe(true);
    expect(
      shouldPromptMigration({
        userId: "u1",
        localCount: 3,
        remoteCount: 2,
        decidedForUserId: "u1",
      }),
    ).toBe(false);
    expect(
      shouldPromptMigration({
        userId: "u1",
        localCount: 0,
        remoteCount: 2,
        decidedForUserId: null,
      }),
    ).toBe(false);
  });

  it("rate limit allows under the cap and reports retry delay", () => {
    const now = 100_000;
    expect(rateLimitCheck([], now, 2, 60_000).allowed).toBe(true);
    const blocked = rateLimitCheck([now - 1000, now - 500], now, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(59_000);
    expect(rateLimitCheck([now - 61_000], now, 1, 60_000).allowed).toBe(true);
  });
});
