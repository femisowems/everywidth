import { describe, expect, it } from "vitest";
import { decodeShareState, encodeShareState } from "../share-state";
import { parsePersisted, parsePersistedWithMigration, serializeWorkspace } from "../persistence";
import { DEFAULT_WORKSPACE_DATA, type WorkspaceData } from "../types";

const sample: WorkspaceData = {
  ...DEFAULT_WORKSPACE_DATA,
  mode: "url",
  url: "https://example.com/ünïcode?q=✓",
  preset: "",
  framesCustomized: true,
  frames: [{ d: "iphone16pro" }, { c: { name: "Edge 768", w: 768, h: 1024, dpr: 2, kind: "custom" } }],
  landscape: true,
  zoom: "0.5",
  recent: ["https://private.example.com"],
};

describe("share-state round trip", () => {
  it("restores the setup, including unicode, from the fragment", () => {
    const hash = encodeShareState(sample);
    expect(hash.startsWith("#s=")).toBe(true);
    const restored = decodeShareState(hash);
    expect(restored).not.toBeNull();
    expect(restored?.url).toBe(sample.url);
    expect(restored?.frames).toEqual(sample.frames);
    expect(restored?.landscape).toBe(true);
  });

  it("keeps recent URLs and theme out of share links", () => {
    const restored = decodeShareState(encodeShareState(sample));
    expect(restored?.recent).toEqual([]);
    expect(restored?.theme).toBe("system");
  });

  it("returns null for missing or malformed payloads instead of throwing", () => {
    expect(decodeShareState("")).toBeNull();
    expect(decodeShareState("#other")).toBeNull();
    expect(decodeShareState("#s=not-valid-base64!!!")).toBeNull();
    expect(decodeShareState("#s=aGVsbG8")).toBeNull(); // "hello", not JSON object
  });

  it("ignores retired checklist/review fields in older payloads", () => {
    const legacy = {
      v: 2, mode: "demo", url: "", frames: [{ d: "iphone16pro" }],
      checklist: { nav: { status: "pass", device: "", notes: "" } },
      issues: [{ id: "i1" }], comments: [{ id: "c1" }], reviewStatus: "approved",
    };
    const encoded = btoa(JSON.stringify(legacy)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const restored = decodeShareState(`#s=${encoded}`);
    expect(restored?.frames).toEqual([{ d: "iphone16pro" }]);
    expect(restored).not.toHaveProperty("checklist");
    expect(restored).not.toHaveProperty("reviewStatus");
  });

  it("migrates version 1 payloads with defaults for new fields", () => {
    const v1 = { v: 1, mode: "demo", url: "", frames: [{ d: "galaxys24" }], zoom: "1" };
    const encoded = btoa(JSON.stringify(v1)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const restored = decodeShareState(`#s=${encoded}`);
    expect(restored?.frames).toEqual([{ d: "galaxys24" }]);
    expect(restored?.ruler).toBe(true);
    expect(restored?.density).toBe("comfortable");
  });
});

describe("stale default migration to start simple", () => {
  const encode = (payload: unknown) =>
    `#s=${btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;

  it("restores the calm 2-frame default from a stale launch layout", () => {
    // One saved frame still claiming the old launch default.
    const restored = decodeShareState(
      encode({ v: 2, mode: "url", url: "https://starterdev.com/", preset: "launch", frames: [{ d: "macbookpro14" }] }),
    );
    expect(restored?.frames).toEqual([{ d: "desktop1920" }, { d: "iphone16pro" }]);
    expect(restored?.preset).toBe("start");
    expect(restored?.url).toBe("https://starterdev.com/");
  });

  it("migrates the old uncustomized 8-frame launch default to start simple", () => {
    const launch8 = [
      "iphone16pro", "galaxys24", "ipadair", "galaxytab",
      "macbookpro14", "laptop1366", "desktop1440", "desktop1920",
    ].map((d) => ({ d }));
    const restored = decodeShareState(
      encode({ v: 3, mode: "demo", preset: "launch", framesCustomized: false, frames: launch8 }),
    );
    expect(restored?.frames).toEqual([{ d: "desktop1920" }, { d: "iphone16pro" }]);
    expect(restored?.preset).toBe("start");
  });

  it("migrates stale launch layouts from persisted storage too", () => {
    const stored = JSON.stringify({
      schemaVersion: 2,
      savedAt: "2026-12-15T00:00:00.000Z",
      data: { mode: "demo", preset: "launch", frames: [{ d: "macbookpro14" }] },
    });
    expect(parsePersisted(stored)?.frames).toEqual([
      { d: "desktop1920" },
      { d: "iphone16pro" },
    ]);
  });

  it("respects intentional removals (preset cleared, customized)", () => {
    const restored = decodeShareState(
      encode({ v: 3, mode: "demo", preset: "", framesCustomized: true, frames: [{ d: "macbookpro14" }] }),
    );
    expect(restored?.frames).toEqual([{ d: "macbookpro14" }]);
  });

  it("respects a customized layout even if it still names launch", () => {
    const restored = decodeShareState(
      encode({ v: 3, mode: "demo", preset: "launch", framesCustomized: true, frames: [{ d: "macbookpro14" }] }),
    );
    expect(restored?.frames).toEqual([{ d: "macbookpro14" }]);
  });

  it("respects other presets and legacy payloads without a preset claim", () => {
    const core = decodeShareState(
      encode({ v: 2, mode: "demo", preset: "core", frames: [{ d: "iphone16pro" }] }),
    );
    expect(core?.frames).toEqual([{ d: "iphone16pro" }]);
    const legacy = decodeShareState(encode({ v: 1, mode: "demo", frames: [{ d: "ipadair" }] }));
    expect(legacy?.frames).toEqual([{ d: "ipadair" }]);
  });
});

describe("custom width & sweep opt-in (customEnabled)", () => {
  const encode = (payload: unknown) =>
    `#s=${btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;

  it("defaults to hidden for fresh and stale payloads without the field", () => {
    expect(DEFAULT_WORKSPACE_DATA.customEnabled).toBe(false);
    const staleShare = decodeShareState(
      encode({ v: 3, mode: "demo", preset: "launch", frames: [{ d: "iphone16pro" }], customW: 900 }),
    );
    expect(staleShare?.customEnabled).toBe(false);
    const staleStored = JSON.stringify({
      schemaVersion: 3,
      savedAt: "2026-12-15T00:00:00.000Z",
      data: { mode: "demo", preset: "", frames: [{ d: "ipadair" }], customW: 900 },
    });
    expect(parsePersisted(staleStored)?.customEnabled).toBe(false);
  });

  it("round-trips an explicit enable through share links and storage", () => {
    const enabled: WorkspaceData = { ...sample, customEnabled: true };
    expect(decodeShareState(encodeShareState(enabled))?.customEnabled).toBe(true);
    expect(parsePersisted(serializeWorkspace(enabled))?.customEnabled).toBe(true);
    const disabled: WorkspaceData = { ...sample, customEnabled: false };
    expect(decodeShareState(encodeShareState(disabled))?.customEnabled).toBe(false);
    expect(parsePersisted(serializeWorkspace(disabled))?.customEnabled).toBe(false);
  });

  it("ignores non-boolean values instead of forcing the section open", () => {
    const restored = decodeShareState(
      encode({ v: 3, mode: "demo", frames: [{ d: "ipadair" }], customEnabled: "yes" }),
    );
    expect(restored?.customEnabled).toBe(false);
  });
});

describe("persistence", () => {
  it("round-trips through the v4 wrapper", () => {
    const serialized = serializeWorkspace(sample);
    expect(JSON.parse(serialized).schemaVersion).toBe(4);
    const restored = parsePersisted(serialized);
    expect(restored?.url).toBe(sample.url);
    expect(restored?.recent).toEqual(sample.recent);
    expect(restored?.framesCustomized).toBe(true);
  });

  it("still reads v2 wrappers", () => {
    const v2 = JSON.stringify({
      schemaVersion: 2,
      savedAt: "2026-12-15T00:00:00.000Z",
      data: { mode: "demo", preset: "", frames: [{ d: "ipadair" }] },
    });
    expect(parsePersisted(v2)?.frames).toEqual([{ d: "ipadair" }]);
  });

  it("reads legacy v1 flat payloads", () => {
    const legacy = JSON.stringify({ mode: "demo", frames: [{ d: "ipadair" }] });
    expect(parsePersisted(legacy)?.frames).toEqual([{ d: "ipadair" }]);
  });

  it("schema v4 one-time reset: pre-v4 saved 7 devices become Desktop + iPhone, URL/mode kept", () => {
    const seven = [
      "iphone16pro", "galaxys24", "ipadair", "macbookpro14",
      "laptop1366", "desktop1440", "desktop1920",
    ].map((d) => ({ d }));
    const stored = JSON.stringify({
      schemaVersion: 3,
      savedAt: "2026-12-17T00:00:00.000Z",
      data: {
        mode: "url", url: "https://example.com/", preset: "",
        framesCustomized: true, frames: seven,
        frameStates: seven.map(() => ({ paused: true })), focusedIndex: 3,
        routerMode: "live",
      },
    });
    const parsed = parsePersistedWithMigration(stored);
    expect(parsed?.migratedDefaults).toBe(true);
    expect(parsed?.data.frames).toEqual([{ d: "desktop1920" }, { d: "iphone16pro" }]);
    expect(parsed?.data.preset).toBe("start");
    expect(parsed?.data.framesCustomized).toBe(false);
    expect(parsed?.data.frameStates).toEqual([]);
    expect(parsed?.data.focusedIndex).toBeNull();
    expect(parsed?.data.mode).toBe("url");
    expect(parsed?.data.url).toBe("https://example.com/");
    expect(parsed?.data.routerMode).toBe("live");
  });

  it("schema v4: layouts saved after the reset restore exactly, even 7 customized", () => {
    const seven = [
      "iphone16pro", "galaxys24", "ipadair", "macbookpro14",
      "laptop1366", "desktop1440", "desktop1920",
    ].map((d) => ({ d }));
    const data: WorkspaceData = {
      ...DEFAULT_WORKSPACE_DATA, preset: "", framesCustomized: true, frames: seven,
    };
    const parsed = parsePersistedWithMigration(serializeWorkspace(data));
    expect(parsed?.migratedDefaults).toBe(false);
    expect(parsed?.data.frames).toEqual(seven);
  });

  it("schema v4 reset leaves pre-v4 layouts of 2 or fewer frames alone", () => {
    const stored = JSON.stringify({
      schemaVersion: 3,
      data: { mode: "demo", preset: "", framesCustomized: true,
        frames: [{ d: "macbookpro14" }, { d: "galaxys24" }] },
    });
    const parsed = parsePersistedWithMigration(stored);
    expect(parsed?.migratedDefaults).toBe(false);
    expect(parsed?.data.frames).toEqual([{ d: "macbookpro14" }, { d: "galaxys24" }]);
  });

  it("returns null for garbage", () => {
    expect(parsePersisted(null)).toBeNull();
    expect(parsePersisted("{nope")).toBeNull();
    expect(parsePersisted("42")).toBeNull();
  });
});
