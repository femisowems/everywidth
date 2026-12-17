"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEVICES, PRESETS } from "@/lib/devices";
import { loadWorkspaceWithMigration, saveWorkspace } from "@/lib/persistence";
import { matchShortcut } from "@/lib/shortcuts";
import { decodeShareState, encodeShareState } from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import { normalizeUrl } from "@/lib/url";
import { BlockedDialog } from "./BlockedDialog";
import { BlockedSites } from "./BlockedSites";
import { UnblockHelp } from "./UnblockHelp";
import { CaptureProvider, useCapture } from "./Capture";
import { Canvas } from "./Canvas";
import { CanvasControls } from "./CanvasControls";
import { CommandPalette, type PaletteAction } from "./CommandPalette";
import { CustomViewportPanel } from "./CustomViewportPanel";
import { DeviceLibrary } from "./DeviceLibrary";
import { PresetBar } from "./PresetBar";
import { SettingsPanel } from "./SettingsPanel";
import { ToastProvider, copyText, useToasts } from "./Toasts";
import { UrlBar } from "./UrlBar";

export interface WorkspaceAppProps {
  /** Preset from a deep link (?preset=…). */
  initialPreset?: string;
  /** Device id to add from a deep link (?add=…). */
  initialAdd?: string;
  /** URL to preview from a deep link (?url=…). */
  initialUrl?: string;
}

/**
 * The Everywidth workspace — the whole product: URL bar, presets,
 * device library, canvas, and the opt-in custom widths + breakpoint
 * sweep section (hidden until enabled from the toolbar).
 *
 * Hydration precedence on load: share-state fragment > deep link
 * (preset/add/url) > saved local setup > defaults. Persistence is
 * debounced localStorage; theme/motion preferences apply to <html>.
 */
function WorkspaceAppInner({ initialPreset, initialAdd, initialUrl }: WorkspaceAppProps) {
  const customEnabled = useEverywidthStore((s) => s.customEnabled);
  const theme = useEverywidthStore((s) => s.theme);
  const reduceMotion = useEverywidthStore((s) => s.reduceMotion);
  const { toast } = useToasts();
  const capture = useCapture();
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sweepCommand, setSweepCommand] = useState(0);
  const hydratedRef = useRef(false);

  // ---- initial hydration (once) ----
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const store = useEverywidthStore.getState();

    const shared = decodeShareState(window.location.hash);
    if (shared) {
      store.hydrate(shared);
      toast(
        `Shared setup restored — ${shared.frames.length} frames.`,
      );
      return;
    }

    const loaded = loadWorkspaceWithMigration();
    const saved = loaded?.data ?? null;
    if (saved) store.hydrate(saved);

    if (initialPreset) {
      useEverywidthStore.getState().applyPreset(initialPreset);
    }
    if (initialAdd && DEVICES.some((device) => device.id === initialAdd)) {
      useEverywidthStore.getState().addFrame({ d: initialAdd });
    }
    if (initialUrl) {
      const result = normalizeUrl(initialUrl);
      if (result.ok) useEverywidthStore.getState().setPreview("url", result.url);
    }
    if (saved && !initialPreset && !initialUrl) {
      toast(
        loaded?.migratedDefaults
          ? "Start simple — reset to Desktop Full HD + iPhone 16 Pro (2 frames). Your URL and mode were kept; add devices from the library anytime."
          : `Welcome back — restored your last setup: ${useEverywidthStore.getState().frames.length} screens, ` +
              `${useEverywidthStore.getState().mode === "url" ? useEverywidthStore.getState().url : "demo page"}.`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- persistence (debounced, flushed on hide/close) ----
  // Exact session restore: last mode, URL/demo, which/how many screens
  // are open (order, custom sizes, per-frame state), focused frame,
  // orientation, zoom/density, overlays, custom-section state, and the
  // capture labelled/clean preference all come back on reload/reopen.
  useEffect(() => {
    let timer: number | undefined;
    const flush = () => {
      window.clearTimeout(timer);
      saveWorkspace(toWorkspaceData(useEverywidthStore.getState()));
    };
    const unsubscribe = useEverywidthStore.subscribe((state) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => saveWorkspace(toWorkspaceData(state)), 250);
    });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
    };
  }, []);

  // ---- theme + motion preferences on <html> ----
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (reduceMotion) root.setAttribute("data-motion", "reduced");
    else root.removeAttribute("data-motion");
  }, [reduceMotion]);

  // ---- keyboard shortcuts ----
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = matchShortcut(event);
      if (!action) return;
      const store = useEverywidthStore.getState();
      switch (action) {
        case "palette":
          event.preventDefault();
          setPaletteOpen((value) => !value);
          break;
        case "undo":
          event.preventDefault();
          store.undo();
          break;
        case "redo":
          event.preventDefault();
          store.redo();
          break;
        case "zoom-in":
          store.cycleZoom(1);
          break;
        case "zoom-out":
          store.cycleZoom(-1);
          break;
        case "rotate":
          store.setLandscape(!store.landscape);
          break;
        case "sweep":
          if (!store.customEnabled) {
            // S first enables (and reveals) the section; pressing it
            // again plays/pauses the sweep.
            store.setCustomEnabled(true);
            toast("Custom width & sweep enabled — press S again to play the sweep.");
            requestAnimationFrame(() => {
              const heading = document.getElementById("custom-viewport-title");
              heading?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              heading?.focus({ preventScroll: true });
            });
          } else {
            setSweepCommand((value) => value + 1);
          }
          break;
        case "router-mode":
          // Silent: the one-line router pill reflects the mode.
          store.cycleRouterMode();
          break;
        case "share": {
          const hash = encodeShareState(toWorkspaceData(store));
          const link = `${window.location.origin}${window.location.pathname}${hash}`;
          void copyText(link).then((ok) =>
            toast(ok ? "Share link copied." : `Share link: ${link}`),
          );
          break;
        }
        case "capture":
          captureRef.current.captureCanvas();
          break;
        case "capture-sheet":
          captureRef.current.captureContactSheet();
          break;
        case "capture-fullpage":
          captureRef.current.captureFullPageFocused();
          break;
        case "help":
          setSettingsOpen(true);
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toast]);

  // ---- command palette actions ----
  const paletteActions = useMemo<PaletteAction[]>(() => {
    const store = () => useEverywidthStore.getState();
    const actions: PaletteAction[] = [
      {
        id: "demo",
        label: "Load the demo page",
        hint: "preview",
        run: () => store().setPreview("demo", ""),
      },
      {
        id: "share",
        label: "Copy share link",
        hint: "share",
        run: () => {
          const hash = encodeShareState(toWorkspaceData(store()));
          const link = `${window.location.origin}${window.location.pathname}${hash}`;
          void copyText(link).then((ok) => toast(ok ? "Share link copied." : link));
        },
      },
      {
        id: "landscape",
        label: "Toggle landscape",
        hint: "canvas",
        run: () => store().setLandscape(!store().landscape),
      },
      { id: "zoom-fit", label: "Zoom: fit each frame", hint: "canvas", run: () => store().setZoom("fit") },
      { id: "zoom-100", label: "Zoom: 100% true size", hint: "canvas", run: () => store().setZoom("1") },
      { id: "grid", label: "Toggle layout grid", hint: "overlay", run: () => store().toggleCanvasFlag("grid") },
      { id: "safe", label: "Toggle safe-area overlay", hint: "overlay", run: () => store().toggleCanvasFlag("safe") },
      { id: "ruler", label: "Toggle breakpoint ruler", hint: "overlay", run: () => store().toggleCanvasFlag("ruler") },
      { id: "sync", label: "Toggle sync scroll", hint: "canvas", run: () => store().toggleCanvasFlag("sync") },
      { id: "reload-all", label: "Reload all frames", hint: "canvas", run: () => store().reloadAll() },
      { id: "capture-canvas", label: "Capture canvas as PNG", hint: "capture · P", run: () => captureRef.current.captureCanvas() },
      { id: "capture-focused", label: "Capture focused frame as PNG", hint: "capture", run: () => captureRef.current.captureFocused() },
      { id: "capture-sheet", label: "Capture all frames — contact sheet", hint: "capture · ⇧P", run: () => captureRef.current.captureContactSheet() },
      { id: "capture-individual", label: "Capture all frames — individual PNGs", hint: "capture", run: () => captureRef.current.captureIndividual() },
      { id: "capture-fullpage", label: "Capture full page — focused frame", hint: "capture · Alt+P", run: () => captureRef.current.captureFullPageFocused() },
      { id: "capture-fullpage-all", label: "Capture full page — all frames", hint: "capture", run: () => captureRef.current.captureFullPageAll() },
      { id: "undo", label: "Undo layout change", hint: "history", run: () => store().undo() },
      { id: "redo", label: "Redo layout change", hint: "history", run: () => store().redo() },
      {
        id: "custom-section",
        label: customEnabled
          ? "Disable custom width & sweep"
          : "Enable custom width & sweep",
        hint: "panel",
        run: () => {
          const next = !store().customEnabled;
          store().setCustomEnabled(next);
          toast(
            next
              ? "Custom width & sweep enabled — dial a width, pin it, or play the sweep."
              : "Custom width & sweep disabled — section hidden, sweep stopped, custom frames kept.",
          );
          if (next) {
            requestAnimationFrame(() => {
              const heading = document.getElementById("custom-viewport-title");
              heading?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              heading?.focus({ preventScroll: true });
            });
          }
        },
      },
      ...(customEnabled
        ? [
            {
              id: "sweep",
              label: "Play / pause breakpoint sweep",
              hint: "sweep",
              run: () => setSweepCommand((value) => value + 1),
            },
          ]
        : []),
      {
        id: "router-auto",
        label: "Preview mode: Auto route",
        hint: "router · M cycles",
        run: () => store().setRouterMode("auto"),
      },
      {
        id: "router-live",
        label: "Preview mode: Live iframe",
        hint: "router",
        run: () => store().setRouterMode("live"),
      },
      {
        id: "router-screenshot",
        label: "Preview mode: Screenshot (blocked sites)",
        hint: "router",
        run: () => store().setRouterMode("screenshot"),
      },
      {
        id: "blocked-why",
        label: "Why can't this site be shown?",
        hint: "router",
        run: () => {
          const state = store();
          if (state.mode !== "url") {
            toast("Load a site first — the demo page always shows.");
            return;
          }
          if (state.routerVerdict.status === "embeddable" && state.slowFrameUids.length === 0) {
            toast("This site allows embedding — live frames should load, no popup needed.");
            return;
          }
          // Let the palette dialog close first so popups never stack.
          window.setTimeout(() => {
            const current = store();
            current.openBlockedExplanation(
              current.routerVerdict.status === "blocked"
                ? "blocked"
                : current.slowFrameUids.length > 0
                  ? "slow"
                  : "unknown",
              true,
            );
          }, 60);
        },
      },
      {
        id: "router-extension",
        label: "Preview mode: Extension unblock",
        hint: "router",
        run: () => store().setRouterMode("extension"),
      },
      {
        id: "blocked-fixes",
        label: "10 blocked sites — fixes & per-site routes",
        hint: "router · EOD list",
        run: () => {
          const help = document.getElementById("unblock-help") as HTMLDetailsElement | null;
          if (help) help.open = true;
          document
            .getElementById("blocked-fixes")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        },
      },
      {
        id: "standalone-extension",
        label: "Standalone extension — plan + 7 features (Help)",
        hint: "extension v0.3.4",
        run: () => {
          const help = document.getElementById("unblock-help") as HTMLDetailsElement | null;
          if (help) help.open = true;
          document
            .getElementById("standalone-extension")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        },
      },
      {
        id: "router-proxy",
        label: "Preview mode: Proxy experimental",
        hint: "router",
        run: () => store().setRouterMode("proxy"),
      },
      {
        id: "reset-screens",
        label: "Reset screens to default (Desktop Full HD + iPhone 16 Pro)",
        hint: "screens",
        run: () => {
          store().resetScreensToDefault();
          toast("Screens reset to the calm default — Desktop Full HD + iPhone 16 Pro. URL and mode kept.");
        },
      },
      { id: "settings", label: "Open settings & shortcuts", hint: "settings", run: () => setSettingsOpen(true) },
      {
        id: "theme",
        label: "Cycle theme (system / light / dark)",
        hint: "settings",
        run: () => {
          const current = store().theme;
          store().setTheme(current === "system" ? "light" : current === "light" ? "dark" : "system");
        },
      },
    ];
    for (const preset of PRESETS) {
      actions.push({
        id: `preset-${preset.id}`,
        label: `Preset: ${preset.label}`,
        hint: "preset",
        run: () => store().applyPreset(preset.id),
      });
    }
    for (const device of DEVICES) {
      if (!device.id) continue;
      const id = device.id;
      actions.push({
        id: `add-${id}`,
        label: `Add ${device.name} (${device.w}×${device.h})`,
        hint: "device",
        run: () => store().addFrame({ d: id }),
      });
    }
    return actions;
  }, [toast, customEnabled]);

  return (
    <div className="workspace-flow">
      <section className="hero" style={{ paddingBottom: 0 }}>
        <h1>
          See your site at <em>every width</em>.
        </h1>
        <p className="lede">
          Start simple — Desktop Full HD + iPhone 16 Pro, side by side at exact CSS
          viewport sizes. Paste a URL and watch it reflow, then add devices from the
          library when you need more widths. Blocked sites unblock themselves when
          the standalone extension is installed.
        </p>
        <div className="pill-row">
          <span className="pill ok">Free — no account</span>
          <span className="pill">Nothing gated</span>
          <span className="pill">Exact CSS viewports</span>
        </div>
        <div className="btnrow no-print">
          <button type="button" className="btn ghost small" onClick={() => setPaletteOpen(true)}>
            Command palette <kbd>⌘K</kbd>
          </button>
          <button type="button" className="btn ghost small" onClick={() => setSettingsOpen(true)}>
            Settings &amp; shortcuts
          </button>
        </div>
      </section>

      <UrlBar />

      <div className="toolbar" aria-label="Canvas toolbar">
        <PresetBar />
        <CanvasControls />
      </div>

      <div className="workspace-grid">
        <div className="side-stack no-print">
          <DeviceLibrary />
          <CustomViewportPanel sweepCommand={sweepCommand} />
        </div>
        <Canvas />
      </div>

      <details className="help-details" id="unblock-help">
        <summary>Help — blocked sites, standalone extension &amp; the 10-site test list</summary>
        <div className="help-body">
          <UnblockHelp />
          <BlockedSites />
        </div>
      </details>

      <BlockedDialog />
      <CommandPalette open={paletteOpen} actions={paletteActions} onClose={() => setPaletteOpen(false)} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

export function WorkspaceApp(props: WorkspaceAppProps) {
  return (
    <ToastProvider>
      <CaptureProvider>
        <WorkspaceAppInner {...props} />
      </CaptureProvider>
    </ToastProvider>
  );
}
