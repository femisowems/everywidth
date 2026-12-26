import { describe, expect, it } from "vitest";
import {
  buildShareLink,
  decodeShareQuery,
  decodeShareState,
  encodeShareQuery,
  encodeShareState,
} from "../share-state";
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

describe("compact share links (?u=…&p=…)", () => {
  const startFrames = [{ d: "desktop1920" }, { d: "iphone16pro" }];

  it("encodes the common case as a short readable link", () => {
    const data: WorkspaceData = {
      ...DEFAULT_WORKSPACE_DATA,
      mode: "url",
      url: "https://google.com/",
      frames: startFrames,
    };
    expect(encodeShareQuery(data)).toBe("?u=google.com&p=start");
    expect(buildShareLink("https://everywidth.starterdev.com/", data)).toBe(
      "https://everywidth.starterdev.com/?u=google.com&p=start",
    );
  });

  it("round-trips the common case and omits every default", () => {
    const restored = decodeShareQuery("?u=google.com&p=start");
    expect(restored?.mode).toBe("url");
    expect(restored?.url).toBe("https://google.com/");
    expect(restored?.frames).toEqual(startFrames);
    expect(restored?.preset).toBe("start");
    expect(restored?.framesCustomized).toBe(false);
    expect(restored?.zoom).toBe("fit");
    expect(restored?.ruler).toBe(true);
  });

  it("keeps paths, localhost and http sites intact", () => {
    const page: WorkspaceData = {
      ...DEFAULT_WORKSPACE_DATA,
      mode: "url",
      url: "https://example.com/page?x=1",
      frames: startFrames,
    };
    expect(encodeShareQuery(page)).toBe("?u=example.com/page%3Fx=1&p=start");
    expect(decodeShareQuery(encodeShareQuery(page))?.url).toBe("https://example.com/page?x=1");

    const local: WorkspaceData = { ...page, url: "http://localhost:5173/" };
    expect(encodeShareQuery(local)).toContain("u=http://localhost:5173/");
    expect(decodeShareQuery(encodeShareQuery(local))?.url).toBe("http://localhost:5173/");
  });

  it("round-trips a fully customized setup", () => {
    const data: WorkspaceData = {
      ...DEFAULT_WORKSPACE_DATA,
      mode: "url",
      url: "https://example.com/pricing",
      preset: "",
      framesCustomized: true,
      frames: [
        { d: "galaxys24" },
        { c: { name: "Custom 768", w: 768, h: 1024, dpr: 1, kind: "custom" } },
        { c: { name: "Edge, 480: tall", w: 480, h: 800, dpr: 2, kind: "custom" } },
      ],
      landscape: true,
      zoom: "0.5",
      density: "compact",
      grid: true,
      ruler: false,
      safe: true,
      sync: false,
      darkCanvas: true,
      customW: 900,
      customH: 700,
      customEnabled: true,
      routerMode: "live",
      frameStates: [{ paused: true }, { rotated: true }, {}],
      focusedIndex: 1,
      captureLabelled: false,
      recent: ["https://private.example.com"],
    };
    const query = encodeShareQuery(data);
    expect(query).not.toContain("private.example.com");
    const restored = decodeShareQuery(query);
    expect(restored?.url).toBe(data.url);
    expect(restored?.frames).toEqual(data.frames);
    expect(restored?.framesCustomized).toBe(true);
    expect(restored?.landscape).toBe(true);
    expect(restored?.zoom).toBe("0.5");
    expect(restored?.density).toBe("compact");
    expect(restored?.grid).toBe(true);
    expect(restored?.ruler).toBe(false);
    expect(restored?.safe).toBe(true);
    expect(restored?.sync).toBe(false);
    expect(restored?.darkCanvas).toBe(true);
    expect(restored?.customW).toBe(900);
    expect(restored?.customH).toBe(700);
    expect(restored?.customEnabled).toBe(true);
    expect(restored?.routerMode).toBe("live");
    expect(restored?.frameStates).toEqual(data.frameStates);
    expect(restored?.focusedIndex).toBe(1);
    expect(restored?.captureLabelled).toBe(false);
    expect(restored?.recent).toEqual([]);
  });

  it("restores an explicitly picked Launch check exactly (no stale migration)", () => {
    const restored = decodeShareQuery("?demo=1&p=launch");
    expect(restored?.frames).toHaveLength(8);
    expect(restored?.preset).toBe("launch");
    expect(restored?.framesCustomized).toBe(true);
  });

  it("restores demo mode and an empty canvas", () => {
    const restored = decodeShareQuery("?demo=1&f=none");
    expect(restored?.mode).toBe("demo");
    expect(restored?.frames).toEqual([]);
  });

  it("is dramatically shorter than the old base64 format", () => {
    const data: WorkspaceData = {
      ...DEFAULT_WORKSPACE_DATA,
      mode: "url",
      url: "https://google.com/",
      frames: startFrames,
    };
    const compact = buildShareLink("https://everywidth.starterdev.com/", data);
    const legacy = `https://everywidth.starterdev.com/${encodeShareState(data)}`;
    expect(compact.length).toBeLessThan(60);
    expect(legacy.length).toBeGreaterThan(compact.length * 5);
  });

  it("returns null for non-share queries and survives garbage", () => {
    expect(decodeShareQuery("")).toBeNull();
    expect(decodeShareQuery("?url=https://example.com")).toBeNull();
    expect(decodeShareQuery("?preset=core")).toBeNull();
    expect(decodeShareQuery("?u=%E0%A4%A&p=nope&f=,,,&sel=99")?.frames).toEqual([]);
    expect(decodeShareQuery("?u=javascript:alert(1)&p=start")?.mode).toBe("demo");
  });

  it("still restores the exact old long link from before compact sharing", () => {
    const oldLink =
      "https://everywidth.starterdev.com/#s=eyJ2IjozLCJtb2RlIjoidXJsIiwidXJsIjoiaHR0cHM6Ly9nb29nbGUuY29tLyIsInByZXNldCI6InN0YXJ0IiwiZnJhbWVzIjpbeyJkIjoiZGVza3RvcDE5MjAifSx7ImQiOiJpcGhvbmUxNnBybyJ9XSwiZnJhbWVzQ3VzdG9taXplZCI6ZmFsc2UsImxhbmRzY2FwZSI6ZmFsc2UsInpvb20iOiJmaXQiLCJkZW5zaXR5IjoiY29tZm9ydGFibGUiLCJncmlkIjpmYWxzZSwicnVsZXIiOnRydWUsInNhZmUiOmZhbHNlLCJzeW5jIjp0cnVlLCJkYXJrQ2FudmFzIjpmYWxzZSwiY3VzdG9tVyI6NzY4LCJjdXN0b21IIjoxMDI0LCJjdXN0b21FbmFibGVkIjpmYWxzZSwicm91dGVyTW9kZSI6ImF1dG8iLCJmcmFtZVN0YXRlcyI6W3t9LHt9XSwiZm9jdXNlZEluZGV4IjpudWxsLCJjYXB0dXJlTGFiZWxsZWQiOnRydWV9";
    const restored = decodeShareState(new URL(oldLink).hash);
    expect(restored?.mode).toBe("url");
    expect(restored?.url).toBe("https://google.com/");
    expect(restored?.frames).toEqual(startFrames);
    // …and re-sharing it now produces the compact form.
    expect(restored && encodeShareQuery(restored)).toBe("?u=google.com&p=start");
  });
});

describe("corrupt / stale persisted state never crashes restore", () => {
  it("garbage, truncated and wrong-shape payloads parse to null or defaults", () => {
    expect(parsePersisted(null)).toBeNull();
    expect(parsePersisted("")).toBeNull();
    expect(parsePersisted("not json {")).toBeNull();
    expect(parsePersisted('{"v":4,"mode":"url","url":"https://exa')).toBeNull();
    for (const raw of ["42", '"demo"', "[]", "{}", '{"frames":"nope"}', '{"mode":"url","url":123,"frames":[null,42,{"d":"nope"}]}']) {
      const parsed = parsePersisted(raw);
      if (parsed) {
        expect(Array.isArray(parsed.frames)).toBe(true);
        expect(["demo", "url"]).toContain(parsed.mode);
      }
    }
  });

  it("a saved cross-origin preview setup survives a Demo switch round trip", () => {
    const saved = parsePersisted(
      JSON.stringify({
        ...sample,
        mode: "url",
        url: "https://wavelette.starterdev.com/privacy",
        landscape: true,
        sync: true,
      }),
    );
    expect(saved?.url).toBe("https://wavelette.starterdev.com/privacy");
    expect(saved?.landscape).toBe(true);
  });
});
