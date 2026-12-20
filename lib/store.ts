import { create } from "zustand";
import { removeRecent } from "./palette";
import { compareExtensionVersions } from "./capture";
import { DEFAULT_PRESET_ID, isStaleDefaultLayout, presetById, PRESETS } from "./devices";
import { clampCustomHeight, clampCustomWidth } from "./engine";
import {
  demoVerdict,
  effectiveRouterMode,
  knownVerdict,
  nextRouterMode,
  type RouterVerdict,
} from "./router";
import {
  hostOf,
  shouldShowBlockedExplanation,
  type BlockedKind,
} from "./blocked";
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
function makeFrames(
  specs: FrameSpec[],
  states: { rotated?: boolean; paused?: boolean }[] = [],
): Frame[] {
  return specs.map((spec, index) => ({
    uid: nextUid++,
    spec: structuredClone(spec),
    ...(states[index]?.rotated ? { rotated: true } : {}),
    ...(states[index]?.paused ? { paused: true } : {}),
  }));
}

function initialFrames(): Frame[] {
  const start = presetById(DEFAULT_PRESET_ID) ?? PRESETS[0];
  return makeFrames(start.specs);
}

interface LayoutSnapshot {
  frames: Frame[];
  preset: string;
  framesCustomized: boolean;
  landscape: boolean;
  zoom: Zoom;
  density: Density;
  focusedUid: number | null;
}

export interface SessionSlice {
  mode: PreviewMode;
  url: string;
  recent: string[];
  setPreview: (mode: PreviewMode, url: string) => void;
  /**
   * Remove one recent website from the saved list. Never touches the
   * site currently previewing; persists with the rest of the setup.
   */
  removeRecent: (url: string) => void;
  /** Clear every recent website saved in this browser. */
  clearRecents: () => void;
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
  /**
   * Focused/selected frame (uid is session-local; persistence stores
   * its index) and the capture labelled/clean preference — both part
   * of exact session restore across reload/reopen.
   */
  focusedUid: number | null;
  setFocusedUid: (uid: number | null) => void;
  /**
   * Blocked-site explanation popup. Session-only: never persisted or
   * shared, so a restored blocked site explains itself once again.
   */
  blockedDialogOpen: boolean;
  blockedDialogKind: BlockedKind;
  blockedShownHosts: string[];
  /** Frame uids currently labelled slow-or-blocked (drives Why?). */
  slowFrameUids: number[];
  setSlowFrame: (uid: number, slow: boolean) => void;
  openBlockedExplanation: (kind: BlockedKind, force?: boolean) => boolean;
  closeBlockedExplanation: () => void;
  /** Forget the once-per-site record so a header re-check can re-explain. */
  clearBlockedShown: (host: string) => void;
  /** Incremented to ask the router panel to run Check headers. */
  headerCheckRequest: number;
  requestHeaderCheck: () => void;
  captureLabelled: boolean;
  setCaptureLabelled: (value: boolean) => void;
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
  /** Back to the calm default: Desktop Full HD + iPhone 16 Pro (2 frames). */
  resetScreensToDefault: () => void;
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
    focusedUid: state.focusedUid,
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
    removeRecent: (url) =>
      set((state) => ({ recent: removeRecent(state.recent, url) })),
    clearRecents: () => set({ recent: [] }),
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
    // Never downgrade within a tab: duplicate installs / an orphaned
    // old content script can announce after the new copy. An explicit
    // probe that finds nothing live passes (false, "") and clears it.
    setExtensionDetected: (extensionDetected, version = "") =>
      set((state) =>
        extensionDetected &&
        state.extensionDetected &&
        compareExtensionVersions(state.extensionVersion, version) > 0
          ? state
          : { extensionDetected, extensionVersion: version },
      ),
    focusedUid: null,
    setFocusedUid: (focusedUid) => set({ focusedUid }),
    captureLabelled: DEFAULT_WORKSPACE_DATA.captureLabelled,
    setCaptureLabelled: (captureLabelled) => set({ captureLabelled }),
    blockedDialogOpen: false,
    blockedDialogKind: "blocked",
    blockedShownHosts: [],
    slowFrameUids: [],
    setSlowFrame: (uid, slow) =>
      set((state) => ({
        slowFrameUids: slow
          ? state.slowFrameUids.includes(uid)
            ? state.slowFrameUids
            : [...state.slowFrameUids, uid]
          : state.slowFrameUids.filter((candidate) => candidate !== uid),
      })),
    openBlockedExplanation: (kind, force = false) => {
      const state = get();
      const anotherDialogOpen =
        typeof document !== "undefined" &&
        Boolean(document.querySelector("dialog[open]"));
      const active =
        typeof document !== "undefined" ? document.activeElement : null;
      const typingInField = Boolean(
        active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            (active as HTMLElement).isContentEditable),
      );
      const show = shouldShowBlockedExplanation({
        mode: state.mode,
        url: state.url,
        verdict: state.routerVerdict.status,
        kind,
        shownHosts: state.blockedShownHosts,
        effectiveMode: effectiveRouterMode(
          state.routerMode,
          state.mode,
          state.routerVerdict.status,
          state.extensionDetected,
        ),
        extensionDetected: state.extensionDetected,
        dialogAlreadyOpen: state.blockedDialogOpen,
        anotherDialogOpen,
        typingInField,
        force,
      });
      if (!show) return false;
      const host = hostOf(state.url);
      set((current) => ({
        blockedDialogOpen: true,
        blockedDialogKind: kind,
        blockedShownHosts:
          host && !current.blockedShownHosts.includes(host)
            ? [...current.blockedShownHosts, host]
            : current.blockedShownHosts,
      }));
      return true;
    },
    closeBlockedExplanation: () => set({ blockedDialogOpen: false }),
    clearBlockedShown: (host) =>
      set((state) => ({
        blockedShownHosts: state.blockedShownHosts.filter(
          (candidate) => candidate !== host.toLowerCase(),
        ),
      })),
    headerCheckRequest: 0,
    requestHeaderCheck: () =>
      set((state) => ({ headerCheckRequest: state.headerCheckRequest + 1 })),

    // ---- frames ----
    frames: initialFrames(),
    preset: DEFAULT_PRESET_ID,
    framesCustomized: false,
    applyPreset: (presetId) => {
      const preset = presetById(presetId);
      if (!preset) return;
      pushHistory();
      set({
        frames: makeFrames(preset.specs),
        preset: presetId,
        framesCustomized: presetId !== DEFAULT_PRESET_ID,
        focusedUid: null,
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
        focusedUid: state.focusedUid === uid ? null : state.focusedUid,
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
    resetScreensToDefault: () => {
      const start = presetById(DEFAULT_PRESET_ID) ?? PRESETS[0];
      pushHistory();
      set({
        frames: makeFrames(start.specs),
        preset: DEFAULT_PRESET_ID,
        framesCustomized: false,
        focusedUid: null,
      });
    },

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
      // default layout (old 8-frame "launch" set, never customized)
      // restores the calm start-simple default; customized layouts are
      // respected exactly.
      const staleLaunch = isStaleDefaultLayout(
        data.preset,
        data.frames,
        data.framesCustomized,
      );
      // Exact restore: an intentionally customized layout is respected
      // as saved — including 1, 4, 11, or even 0 screens. Only a stale
      // uncustomized default layout (or a payload with no layout claim
      // at all) falls back to the start-simple 2-frame default.
      const intentionalEmpty =
        data.frames.length === 0 &&
        (data.framesCustomized ||
          (data.preset !== DEFAULT_PRESET_ID && data.preset !== "launch"));
      const frames = staleLaunch
        ? initialFrames()
        : data.frames.length > 0
          ? makeFrames(data.frames, data.frameStates ?? [])
          : intentionalEmpty
            ? []
            : initialFrames();
      const focusedUid =
        !staleLaunch &&
        typeof data.focusedIndex === "number" &&
        frames[data.focusedIndex]
          ? frames[data.focusedIndex].uid
          : null;
      set({
        mode: data.mode,
        url: data.url,
        recent: data.recent,
        frames,
        preset: staleLaunch ? DEFAULT_PRESET_ID : data.preset,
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
        focusedUid,
        blockedDialogOpen: false,
        slowFrameUids: [],
        captureLabelled: data.captureLabelled !== false,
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
    frameStates: state.frames.map((f) => ({
      ...(f.rotated ? { rotated: true } : {}),
      ...(f.paused ? { paused: true } : {}),
    })),
    focusedIndex:
      state.focusedUid === null
        ? null
        : (() => {
            const index = state.frames.findIndex((f) => f.uid === state.focusedUid);
            return index >= 0 ? index : null;
          })(),
    captureLabelled: state.captureLabelled,
  };
}
