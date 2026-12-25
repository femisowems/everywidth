import { describe, expect, it } from "vitest";
import {
  extensionSyncSupported,
  isScrollEcho,
  scrollRatio,
  scrollTopForRatio,
  syncScrollNote,
  syncScrollState,
} from "../scroll-sync";

const base = {
  sync: true,
  mode: "url" as const,
  url: "https://example.com/",
  pageOrigin: "https://everywidth.starterdev.com",
  liveFrames: true,
  extensionDetected: false,
  extensionVersion: "",
  participants: 0,
};

describe("sync scroll state", () => {
  it("demo and same-origin sync without the extension", () => {
    expect(syncScrollState({ ...base, mode: "demo", url: "" })).toBe("demo");
    expect(
      syncScrollState({ ...base, url: "https://everywidth.starterdev.com/guide" }),
    ).toBe("same-origin");
  });

  it("cross-origin is honest without / with an old extension", () => {
    expect(syncScrollState(base)).toBe("extension-absent");
    expect(
      syncScrollState({ ...base, extensionDetected: true, extensionVersion: "0.3.6" }),
    ).toBe("extension-update");
    expect(syncScrollNote("extension-absent")).toContain("scroll independently");
    expect(syncScrollNote("extension-update")).toContain("v0.3.7");
  });

  it("v0.3.7 waits, then activates with two joined frames", () => {
    const supported = {
      ...base,
      extensionDetected: true,
      extensionVersion: "0.3.7",
    };
    expect(extensionSyncSupported("0.3.7")).toBe(true);
    expect(extensionSyncSupported("0.3.6")).toBe(false);
    expect(syncScrollState(supported)).toBe("extension-waiting");
    expect(syncScrollState({ ...supported, participants: 2 })).toBe(
      "extension-active",
    );
    expect(syncScrollNote("extension-active", 2)).toContain("joins 2 frames");
  });

  it("off and placeholder modes do not claim live sync", () => {
    expect(syncScrollState({ ...base, sync: false })).toBe("off");
    expect(syncScrollState({ ...base, liveFrames: false })).toBe("no-live-frames");
  });
});

describe("proportional sync math + loop guard", () => {
  it("maps by percent of scrollable height", () => {
    expect(scrollRatio(500, 2000, 1000)).toBe(0.5);
    expect(scrollTopForRatio(0.5, 5000, 1000)).toBe(2000);
    expect(scrollRatio(9999, 2000, 1000)).toBe(1);
    expect(scrollTopForRatio(-1, 2000, 1000)).toBe(0);
  });

  it("ignores echoes of an applied position, not genuine scrolls", () => {
    const applied = { ratio: 0.5, at: 1000 };
    expect(isScrollEcho(0.5005, applied, 1100)).toBe(true);
    expect(isScrollEcho(0.6, applied, 1100)).toBe(false);
    expect(isScrollEcho(0.5, applied, 2000)).toBe(false);
  });
});
