import { describe, expect, it } from "vitest";
import { decodeShareState, encodeShareState } from "../share-state";
import { parsePersisted, serializeWorkspace } from "../persistence";
import { DEFAULT_WORKSPACE_DATA, type WorkspaceData } from "../types";

const sample: WorkspaceData = {
  ...DEFAULT_WORKSPACE_DATA,
  mode: "url",
  url: "https://example.com/ünïcode?q=✓",
  preset: "",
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

describe("persistence", () => {
  it("round-trips through the v2 wrapper", () => {
    const restored = parsePersisted(serializeWorkspace(sample));
    expect(restored?.url).toBe(sample.url);
    expect(restored?.recent).toEqual(sample.recent);
  });

  it("reads legacy v1 flat payloads", () => {
    const legacy = JSON.stringify({ mode: "demo", frames: [{ d: "ipadair" }] });
    expect(parsePersisted(legacy)?.frames).toEqual([{ d: "ipadair" }]);
  });

  it("returns null for garbage", () => {
    expect(parsePersisted(null)).toBeNull();
    expect(parsePersisted("{nope")).toBeNull();
    expect(parsePersisted("42")).toBeNull();
  });
});
