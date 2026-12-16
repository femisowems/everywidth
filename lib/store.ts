import { create } from "zustand";
import { isStaleLaunchLayout, presetById, PRESETS } from "./devices";
import { clampCustomHeight, clampCustomWidth } from "./engine";
import {
  demoVerdict,
  knownVerdict,
  nextRouterMode,
  type RouterVerdict,
} from "./router";
import {
  DEFAULT_WORKSPACE_DATA,
  type Density,
  type Frame,
  type FrameSpec,
  type PreviewMode,
  type RouterMode,
  type ThemePref,
  type WorkspaceData,
  type Zoom,
} from "./types";

/**
 * Application state, organized as slices in one Zustand store:
 * session, frames, canvas, preferences, and layout history.
 *
 * Rules that keep the canvas fast:
 * - Pointer-frequency work (sweep animation, transform scaling) never
 *   writes here; it uses refs + requestAnimationFrame and commits only
 *   settled state.
 * - Layout mutations snapshot into history for undo/redo.
 * - The serializable subset (see `toWorkspaceData`) is what persistence,
 *   share links, and import/export all share.
 */

let nextUid = 1;
function makeFrames(specs: FrameSpec[]): Frame[] {
  return specs.map((spec) => ({ uid: nextUid++, spec: structuredClone(spec) }));
}

function initialFrames(): Frame[] {
  const launch = presetById("launch") ?? PRESETS[0];
  return makeFrames(launch.specs);
}

interface LayoutSnapshot {
  frames: Frame[];
  preset: string;
  framesCustomized: boolean;
  landscape: boolean;
  zoom: Zoom;
  density: Density;
}

export interface SessionSlice {
  mode: PreviewMode;
  url: string;
  recent: string[];
  setPreview: (mode: PreviewMode, url: string) => void;
  /** Hybrid preview router mode (persisted + shared). */
  routerMode: RouterMode;
  setRouterMode: (mode: RouterMode) => void;
  cycleRouterMode: () => void;
  /**
   * Experimental proxy gate. Per-session only: never persisted, never
   * in share links, always false on hydrate/reset.
   */
  proxyEnabled: boolean;
  setProxyEnabled: (value: boolean) => void;
  /** Latest framing verdict (verified list, then live header check). */
  routerVerdict: RouterVerdict;
  setRouterVerdict: (verdict: RouterVerdict) => void;
  /** Everywidth Unblock companion detection (handshake). */
  extensionDetected: boolean;
  extensionVersion: string;
  setExtensionDetected: (detected: boolean, version?: string) => void;
}

export interface FramesSlice {
  frames: Frame[];
  preset: string;
  framesCustomized: boolean;
  applyPreset: (presetId: string) => void;
  addFrame: (spec: FrameSpec) => void;
  removeFrame: (uid: number) => void;
  duplicateFrame: (uid: number) => void;
  moveFrame: (uid: number, direction: -1 | 1) => void;
  toggleRotate: (uid: number) => void;
  togglePause: (uid: number) => void;
  reloadFrame: (uid: number) => void;
  reloadAll: () => void;
}

export interface CanvasSlice {
  landscape: boolean;
  zoom: Zoom;
  density: Density;
  grid: boolean;
  ruler: boolean;
  safe: boolean;
  sync: boolean;
  darkCanvas: boolean;
  customW: number;
  customH: number;
  /** Opt-in: the Custom width & sweep section only renders when true. */
  customEnabled: boolean;
  setCustomEnabled: (value: boolean) => void;
  setLandscape: (value: boolean) => void;
  setZoom: (zoom: Zoom) => void;
  cycleZoom: (direction: 1 | -1) => void;
  setDensity: (density: Density) => void;
  toggleCanvasFlag: (flag: "grid" | "ruler" | "safe" | "sync" | "darkCanvas") => void;
  setCustomSize: (w: number, h: number) => void;
}

export interface PreferencesSlice {
  theme: ThemePref;
  reduceMotion: boolean;
  setTheme: (theme: ThemePref) => void;
  setReduceMotion: (value: boolean) => void;
}

export interface HistorySlice {
  past: LayoutSnapshot[];
  future: LayoutSnapshot[];
  undo: () => void;
  redo: () => void;
}

export interface RootSlice {
  hydrate: (data: WorkspaceData) => void;
  resetAll: () => void;
}

export type EverywidthStore = SessionSlice &
  FramesSlice &
  CanvasSlice &
  PreferencesSlice &
  HistorySlice &
  RootSlice;

const ZOOM_STEPS: Zoom[] = ["0.25", "0.5", "0.75", "1", "fit"];

function snapshot(state: EverywidthStore): LayoutSnapshot {
  return {
    frames: structuredClone(state.frames),
    preset: state.preset,
    framesCustomized: state.framesCustomized,
    landscape: state.landscape,
    zoom: state.zoom,
    density: state.density,
  };
}

export const useEverywidthStore = create<EverywidthStore>()((set, get) => {
  /** Push the current layout onto the undo stack before mutating it. */
  const pushHistory = () => {
    set((state) => ({
      past: [...state.past.slice(-49), snapshot(state)],
      future: [],
    }));
  };

  return {
    // ---- session ----
    mode: DEFAULT_WORKSPACE_DATA.mode,
    url: DEFAULT_WORKSPACE_DATA.url,
    recent: [],
    setPreview: (mode, url) =>
      set((state) => ({
        mode,
        url,
        // Instant verdict from the verified list; the router panel
        // refreshes unknown hosts via /api/embed-check.
        routerVerdict: mode === "url" && url ? knownVerdict(url) : demoVerdict(),
        recent:
          mode === "url" && url
            ? [url, ...state.recent.filter((r) => r !== url)].slice(0, 8)
            : state.recent,
      })),
    routerMode: DEFAULT_WORKSPACE_DATA.routerMode,
    setRouterMode: (routerMode) => set({ routerMode }),
    cycleRouterMode: () =>
      set((state) => ({ routerMode: nextRouterMode(state.routerMode) })),
    proxyEnabled: false,
    setProxyEnabled: (proxyEnabled) => set({ proxyEnabled }),
    routerVerdict: demoVerdict(),
    setRouterVerdict: (routerVerdict) => set({ routerVerdict }),
    extensionDetected: false,
    extensionVersion: "",
    setExtensionDetected: (extensionDetected, version = "") =>
      set({ extensionDetected, extensionVersion: version }),

    // ---- frames ----
    frames: initialFrames(),
    preset: "launch",
    framesCustomized: false,
    applyPreset: (presetId) => {
      const preset = presetById(presetId);
      if (!preset) return;
      pushHistory();
      set({
        frames: makeFrames(preset.specs),
        preset: presetId,
        framesCustomized: presetId !== "launch",
      });
    },
    addFrame: (spec) => {
      pushHistory();
      set((state) => ({
        frames: [...state.frames, { uid: nextUid++, spec: structuredClone(spec) }],
        preset: "",
        framesCustomized: true,
      }));
    },
    removeFrame: (uid) => {
      pushHistory();
      set((state) => ({
        frames: state.frames.filter((f) => f.uid !== uid),
        preset: "",
        framesCustomized: true,
      }));
    },
    duplicateFrame: (uid) => {
      const source = get().frames.find((f) => f.uid === uid);
      if (!source) return;
      pushHistory();
      set((state) => {
        const index = state.frames.findIndex((f) => f.uid === uid);
        const copy: Frame = { ...structuredClone(source), uid: nextUid++, paused: false };
        const frames = [...state.frames];
        frames.splice(index + 1, 0, copy);
        return { frames, preset: "", framesCustomized: true };
      });
    },
    moveFrame: (uid, direction) => {
      const frames = [...get().frames];
      const index = frames.findIndex((f) => f.uid === uid);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= frames.length) return;
      pushHistory();
      [frames[index], frames[target]] = [frames[target], frames[index]];
      set({ frames, preset: "", framesCustomized: true });
    },
    toggleRotate: (uid) =>
      set((state) => ({
        frames: state.frames.map((f) => (f.uid === uid ? { ...f, rotated: !f.rotated } : f)),
      })),
    togglePause: (uid) =>
      set((state) => ({
        frames: state.frames.map((f) => (f.uid === uid ? { ...f, paused: !f.paused } : f)),
      })),
    reloadFrame: (uid) =>
      set((state) => ({
        frames: state.frames.map((f) =>
          f.uid === uid ? { ...f, paused: false, reloadKey: (f.reloadKey ?? 0) + 1 } : f,
        ),
      })),
    reloadAll: () =>
      set((state) => ({
        frames: state.frames.map((f) => ({ ...f, reloadKey: (f.reloadKey ?? 0) + 1 })),
      })),

    // ---- canvas ----
    landscape: false,
    zoom: DEFAULT_WORKSPACE_DATA.zoom,
    density: DEFAULT_WORKSPACE_DATA.density,
    grid: false,
    ruler: true,
    safe: false,
    sync: true,
    darkCanvas: false,
    customW: DEFAULT_WORKSPACE_DATA.customW,
    customH: DEFAULT_WORKSPACE_DATA.customH,
    customEnabled: DEFAULT_WORKSPACE_DATA.customEnabled,
    setCustomEnabled: (customEnabled) => set({ customEnabled }),
    setLandscape: (landscape) => {
      pushHistory();
      set({ landscape });
    },
    setZoom: (zoom) => set({ zoom }),
    cycleZoom: (direction) => {
      const current = ZOOM_STEPS.indexOf(get().zoom);
      const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, current + direction));
      set({ zoom: ZOOM_STEPS[next] });
    },
    setDensity: (density) => set({ density }),
    toggleCanvasFlag: (flag) => set((state) => ({ [flag]: !state[flag] }) as Partial<EverywidthStore>),
    setCustomSize: (w, h) => set({ customW: clampCustomWidth(w), customH: clampCustomHeight(h) }),

    // ---- preferences ----
    theme: DEFAULT_WORKSPACE_DATA.theme,
    reduceMotion: false,
    setTheme: (theme) => set({ theme }),
    setReduceMotion: (reduceMotion) => set({ reduceMotion }),

    // ---- history ----
    past: [],
    future: [],
    undo: () => {
      const { past, future } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      set({
        ...previous,
        past: past.slice(0, -1),
        future: [snapshot(get()), ...future].slice(0, 50),
      });
    },
    redo: () => {
      const { past, future } = get();
      if (future.length === 0) return;
      const [next, ...rest] = future;
      set({
        ...next,
        future: rest,
        past: [...past, snapshot(get())].slice(-50),
      });
    },

    // ---- root ----
    hydrate: (data) => {
      // Defence in depth (sanitizeWorkspaceData already migrates): a stale
      // "launch" layout from an older default restores the current
      // two-per-category default; customized layouts are respected.
      const staleLaunch = isStaleLaunchLayout(
        data.preset,
        data.frames,
        data.framesCustomized,
      );
      const frames =
        data.frames.length > 0 && !staleLaunch ? makeFrames(data.frames) : initialFrames();
      set({
        mode: data.mode,
        url: data.url,
        recent: data.recent,
        frames,
        preset: data.preset,
        framesCustomized: staleLaunch ? false : data.framesCustomized,
        landscape: data.landscape,
        zoom: data.zoom,
        density: data.density,
        grid: data.grid,
        ruler: data.ruler,
        safe: data.safe,
        sync: data.sync,
        darkCanvas: data.darkCanvas,
        customW: clampCustomWidth(data.customW),
        customH: clampCustomHeight(data.customH),
        customEnabled: data.customEnabled === true,
        routerMode: data.routerMode ?? "auto",
        // The proxy gate never restores from saved/shared state.
        proxyEnabled: false,
        routerVerdict:
          data.mode === "url" && data.url ? knownVerdict(data.url) : demoVerdict(),
        theme: data.theme,
        reduceMotion: data.reduceMotion,
        past: [],
        future: [],
      });
    },
    resetAll: () => {
      get().hydrate({ ...DEFAULT_WORKSPACE_DATA, frames: [] });
    },
  };
});

/** Extract the serializable workspace data from store state. */
export function toWorkspaceData(state: EverywidthStore): WorkspaceData {
  return {
    mode: state.mode,
    url: state.url,
    preset: state.preset,
    frames: state.frames.map((f) => structuredClone(f.spec)),
    framesCustomized: state.framesCustomized,
    landscape: state.landscape,
    zoom: state.zoom,
    density: state.density,
    grid: state.grid,
    ruler: state.ruler,
    safe: state.safe,
    sync: state.sync,
    darkCanvas: state.darkCanvas,
    theme: state.theme,
    reduceMotion: state.reduceMotion,
    recent: state.recent,
    customW: state.customW,
    customH: state.customH,
    customEnabled: state.customEnabled,
    routerMode: state.routerMode,
  };
}
