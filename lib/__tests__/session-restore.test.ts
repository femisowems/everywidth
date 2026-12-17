import { afterEach, describe, expect, it } from "vitest";
import { DEVICES } from "../devices";
import { parsePersisted, serializeWorkspace } from "../persistence";
import { decodeShareState, encodeShareState } from "../share-state";
import { toWorkspaceData, useEverywidthStore } from "../store";
import { DEFAULT_WORKSPACE_DATA, type FrameSpec, type WorkspaceData } from "../types";

/**
 * Exact session restore: last mode + which/how many screens are open
 * must survive reload/reopen. Intentional layouts (1/4/8/11 screens,
 * custom frames, even 0) are respected; only stale uncustomized
 * default state migrates to the calm 2-frame start-simple default.
 */

const deviceSpecs = (count: number): FrameSpec[] =>
  DEVICES.slice(0, count).map((device) => ({ d: device.id as string }));

function savedData(overrides: Partial<WorkspaceData>): WorkspaceData {
  return { ...DEFAULT_WORKSPACE_DATA, ...overrides };
}

/** Simulate reload: serialize -> parse -> hydrate a fresh store state. */
function reload(data: WorkspaceData) {
  const parsed = parsePersisted(serializeWorkspace(data));
  expect(parsed).not.toBeNull();
  useEverywidthStore.getState().resetAll();
  useEverywidthStore.getState().hydrate(parsed as WorkspaceData);
  return useEverywidthStore.getState();
}

afterEach(() => {
  useEverywidthStore.getState().resetAll();
});

describe("exact session restore across reload", () => {
  it.each([1, 4, 8, 11])("restores exactly %i screens in order", (count) => {
    const frames = deviceSpecs(count);
    const state = reload(
      savedData({
        mode: "url",
        url: "https://github.com/",
        preset: "",
        frames,
        framesCustomized: true,
        routerMode: "screenshot",
      }),
    );
    expect(state.frames).toHaveLength(count);
    expect(state.frames.map((f) => f.spec)).toEqual(frames);
    expect(state.mode).toBe("url");
    expect(state.url).toBe("https://github.com/");
    expect(state.routerMode).toBe("screenshot");
  });

  it("restores mode, URL/demo, orientation, zoom, overlays and custom section", () => {
    const state = reload(
      savedData({
        mode: "url",
        url: "https://starterdev.com/pricing",
        preset: "",
        frames: deviceSpecs(3),
        framesCustomized: true,
        routerMode: "extension",
        landscape: true,
        zoom: "0.5",
        density: "compact",
        grid: true,
        safe: true,
        sync: false,
        darkCanvas: true,
        customW: 834,
        customH: 1112,
        customEnabled: true,
      }),
    );
    expect(state.routerMode).toBe("extension");
    expect(state.landscape).toBe(true);
    expect(state.zoom).toBe("0.5");
    expect(state.density).toBe("compact");
    expect(state.grid).toBe(true);
    expect(state.safe).toBe(true);
    expect(state.sync).toBe(false);
    expect(state.darkCanvas).toBe(true);
    expect(state.customW).toBe(834);
    expect(state.customH).toBe(1112);
    expect(state.customEnabled).toBe(true);
    expect(state.proxyEnabled).toBe(false);
  });

  it("restores custom frames, per-frame rotate/pause, focus and labelled preference", () => {
    const frames: FrameSpec[] = [
      { d: "iphone16pro" },
      { c: { name: "Custom 834", w: 834, h: 1112, dpr: 2, kind: "custom" } },
      { d: "desktop1440" },
    ];
    const state = reload(
      savedData({
        preset: "",
        frames,
        framesCustomized: true,
        frameStates: [{ rotated: true }, { paused: true }, {}],
        focusedIndex: 1,
        captureLabelled: false,
      }),
    );
    expect(state.frames.map((f) => f.spec)).toEqual(frames);
    expect(state.frames[0].rotated).toBe(true);
    expect(state.frames[1].paused).toBe(true);
    expect(state.focusedUid).toBe(state.frames[1].uid);
    expect(state.captureLabelled).toBe(false);

    // And it round-trips back out identically (next reload).
    const again = toWorkspaceData(state);
    expect(again.focusedIndex).toBe(1);
    expect(again.captureLabelled).toBe(false);
    expect(again.frameStates).toEqual([{ rotated: true }, { paused: true }, {}]);
  });

  it("respects an intentionally empty canvas (0 screens)", () => {
    const state = reload(
      savedData({ preset: "", frames: [], framesCustomized: true, routerMode: "live" }),
    );
    expect(state.frames).toHaveLength(0);
    expect(state.routerMode).toBe("live");
  });

  it("share links carry screens, focus, mode and labelled preference", () => {
    const data = savedData({
      mode: "url",
      url: "https://wakewater.com/",
      preset: "",
      frames: deviceSpecs(4),
      framesCustomized: true,
      frameStates: [{}, { paused: true }, {}, {}],
      focusedIndex: 2,
      captureLabelled: false,
      routerMode: "auto",
    });
    const restored = decodeShareState(encodeShareState(data));
    expect(restored?.frames).toEqual(data.frames);
    expect(restored?.focusedIndex).toBe(2);
    expect(restored?.captureLabelled).toBe(false);
    expect(restored?.frameStates[1]).toEqual({ paused: true });
  });
});

describe("stale state vs intentional layouts", () => {
  it("migrates stale uncustomized launch state to Desktop + iPhone", () => {
    const state = reload(
      savedData({
        preset: "launch",
        frames: deviceSpecs(1),
        framesCustomized: false,
        mode: "url",
        url: "https://starterdev.com/",
      }),
    );
    expect(state.frames.map((f) => f.spec)).toEqual([
      { d: "desktop1920" },
      { d: "iphone16pro" },
    ]);
    expect(state.preset).toBe("start");
    expect(state.url).toBe("https://starterdev.com/");
  });

  it("fresh state starts with exactly Desktop Full HD + iPhone 16 Pro", () => {
    const state = reload(savedData({ preset: "start", frames: [], framesCustomized: false }));
    expect(state.frames.map((f) => f.spec)).toEqual([
      { d: "desktop1920" },
      { d: "iphone16pro" },
    ]);
    expect(state.preset).toBe("start");
  });

  it("explicitly picking Launch check is respected on reload", () => {
    const store = useEverywidthStore.getState();
    store.resetAll();
    store.applyPreset("launch");
    expect(useEverywidthStore.getState().frames).toHaveLength(8);
    expect(useEverywidthStore.getState().framesCustomized).toBe(true);
    const state = reload(toWorkspaceData(useEverywidthStore.getState()));
    expect(state.frames).toHaveLength(8);
    expect(state.preset).toBe("launch");
  });

  it("never resets a deliberately changed screen count or mode", () => {
    // Same 1-frame shape, but customized: it was a choice, keep it.
    const state = reload(
      savedData({
        preset: "",
        frames: deviceSpecs(1),
        framesCustomized: true,
        routerMode: "proxy",
        mode: "url",
        url: "https://github.com/",
      }),
    );
    expect(state.frames).toHaveLength(1);
    expect(state.routerMode).toBe("proxy");
    expect(state.proxyEnabled).toBe(false); // gate itself never restores
  });

  it("removing screens marks the layout customized so reload keeps the count", () => {
    const store = useEverywidthStore.getState();
    store.resetAll();
    expect(useEverywidthStore.getState().frames).toHaveLength(2);
    // Remove down to 1 screen, then simulate reload from saved data.
    while (useEverywidthStore.getState().frames.length > 1) {
      const first = useEverywidthStore.getState().frames[0];
      useEverywidthStore.getState().removeFrame(first.uid);
    }
    const saved = toWorkspaceData(useEverywidthStore.getState());
    expect(saved.framesCustomized).toBe(true);
    const state = reload(saved);
    expect(state.frames).toHaveLength(1);
  });
});

describe("reset screens to default", () => {
  it("restores Desktop + iPhone, keeps URL and mode, undoable", () => {
    const store = useEverywidthStore.getState();
    store.setPreview("url", "https://github.com/");
    store.setRouterMode("screenshot");
    store.applyPreset("launch");
    while (useEverywidthStore.getState().frames.length > 3) {
      useEverywidthStore.getState().removeFrame(useEverywidthStore.getState().frames[0].uid);
    }
    useEverywidthStore.getState().resetScreensToDefault();
    const state = useEverywidthStore.getState();
    expect(state.frames.map((f) => f.spec)).toEqual([
      { d: "desktop1920" },
      { d: "iphone16pro" },
    ]);
    expect(state.preset).toBe("start");
    expect(state.framesCustomized).toBe(false);
    expect(state.url).toBe("https://github.com/");
    expect(state.routerMode).toBe("screenshot");
    expect(state.focusedUid).toBeNull();

    state.undo();
    expect(useEverywidthStore.getState().frames).toHaveLength(3);
  });
});
