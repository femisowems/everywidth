"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DEVICES, PRESETS, deviceById, frameDims } from "@/lib/devices";
import { recentLabel } from "@/lib/palette";
import { loadWorkspaceWithMigration, saveWorkspace } from "@/lib/persistence";
import { isTypingTarget, matchShortcut } from "@/lib/shortcuts";
import { decodeShareQuery, decodeShareState } from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import { normalizeUrl } from "@/lib/url";
import { BlockedDialog } from "./BlockedDialog";
import { CaptureProvider, useCapture } from "./Capture";
import { Canvas } from "./Canvas";
import { CanvasControls } from "./CanvasControls";
import { CommandPalette, type PaletteAction } from "./CommandPalette";
import { CustomViewportPanel } from "./CustomViewportPanel";
import { DeviceLibrary } from "./DeviceLibrary";
import { GuidedTour } from "./GuidedTour";
import { HistoryRecorder } from "./HistoryRecorder";
import { PresetBar } from "./PresetBar";
import { SettingsPanel, type SettingsView } from "./SettingsPanel";
import { ShareDialog } from "./ShareDialog";
import { ToastProvider, useToasts } from "./Toasts";
import { UrlBar } from "./UrlBar";

export interface WorkspaceAppProps {
  /** Preset from a deep link (?preset=…). */
  initialPreset?: string;
  /** Device id to add from a deep link (?add=…). */
  initialAdd?: string;
  /** URL to preview from a deep link (?url=…). */
  initialUrl?: string;
  /** Preview mode from a Help-page route (?pm=screenshot|extension|…). */
  initialRouterMode?: string;
  /** Arrived from a Help guided-capture route (?guided=1). */
  initialGuided?: boolean;
  /** Replay the guided tour (?tour=1 from footer / Guide / Help). */
  initialTour?: boolean;
}

/**
 * The Everywidth workspace — the whole product: URL bar, presets,
 * device library, canvas, and the opt-in custom widths + breakpoint
 * sweep section (hidden until enabled from the toolbar).
 *
 * Hydration precedence on load: share link (legacy `#s=…` fragment,
 * then compact `?u=…&p=…` query) > deep link (preset/add/url) >
 * saved local setup > defaults. Persistence is
 * debounced localStorage; theme/motion preferences apply to <html>.
 */
function WorkspaceAppInner({ initialPreset, initialAdd, initialUrl, initialRouterMode, initialGuided, initialTour }: WorkspaceAppProps) {
  const router = useRouter();
  const customEnabled = useEverywidthStore((s) => s.customEnabled);
  const theme = useEverywidthStore((s) => s.theme);
  // Palette state: live badges + Recent rows read these directly.
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const recent = useEverywidthStore((s) => s.recent);
  const presetState = useEverywidthStore((s) => s.preset);
  const frames = useEverywidthStore((s) => s.frames);
  const landscape = useEverywidthStore((s) => s.landscape);
  const pastLength = useEverywidthStore((s) => s.past.length);
  const futureLength = useEverywidthStore((s) => s.future.length);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const grid = useEverywidthStore((s) => s.grid);
  const ruler = useEverywidthStore((s) => s.ruler);
  const safe = useEverywidthStore((s) => s.safe);
  const sync = useEverywidthStore((s) => s.sync);
  const darkCanvas = useEverywidthStore((s) => s.darkCanvas);
  const density = useEverywidthStore((s) => s.density);
  const zoom = useEverywidthStore((s) => s.zoom);
  const reduceMotion = useEverywidthStore((s) => s.reduceMotion);
  const { toast } = useToasts();
  const capture = useCapture();
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsView, setSettingsView] = useState<SettingsView>("settings");
  const [settingsNonce, setSettingsNonce] = useState(0);
  // Platform-correct modifier label for button hints (⌘ vs Ctrl).
  const [modLabel, setModLabel] = useState("⌘");
  useEffect(() => {
    if (!/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "")) {
      setModLabel("Ctrl");
    }
  }, []);
  const [sweepCommand, setSweepCommand] = useState(0);
  const [tourNonce, setTourNonce] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const tourOpenRef = useRef(false);
  tourOpenRef.current = tourOpen;
  const hydratedRef = useRef(false);

  // ---- initial hydration (once) ----
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const store = useEverywidthStore.getState();

    // Legacy `#s=…` links keep restoring; compact `?u=…&p=…` links
    // are the current format. Either beats saved state and deep links.
    const shared =
      decodeShareState(window.location.hash) ??
      decodeShareQuery(window.location.search);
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
    if (
      initialRouterMode === "auto" ||
      initialRouterMode === "live" ||
      initialRouterMode === "screenshot" ||
      initialRouterMode === "extension" ||
      initialRouterMode === "proxy"
    ) {
      useEverywidthStore.getState().setRouterMode(initialRouterMode);
    }
    if (initialTour) {
      const params = new URLSearchParams(window.location.search);
      params.delete("tour");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    }
    if (initialGuided) {
      toast(
        "Guided capture: the real site is open in its own tab — use Capture → Full page here, share that tab, and scroll it while Everywidth stitches.",
      );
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
  // Mirror dialog state for the (stable) key handler.
  const dialogsRef = useRef({ paletteOpen, settingsOpen, settingsView, shareOpen });
  dialogsRef.current = { paletteOpen, settingsOpen, settingsView, shareOpen };
  useEffect(() => {
    const openSettings = (view: SettingsView) => {
      setPaletteOpen(false);
      setShareOpen(false);
      setSettingsView(view);
      setSettingsNonce((value) => value + 1);
      setSettingsOpen(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (tourOpenRef.current) return;
      const action = matchShortcut(event);
      if (!action) return;
      const store = useEverywidthStore.getState();
      const dialogs = dialogsRef.current;
      // Another modal (capture, blocked-site, confirm…) owns the
      // keyboard: dialog shortcuts never stack a second dialog on it.
      const otherModalOpen = [...document.querySelectorAll("dialog[open]")].some(
        (dialog) =>
          !dialog.classList.contains("cmdk") &&
          !dialog.classList.contains("settings-dialog") &&
          !dialog.classList.contains("share-dialog"),
      );
      // While any dialog is open, single-key workspace shortcuts
      // (R rotate, P capture…) must not act behind it.
      const anyDialogOpen =
        otherModalOpen || dialogs.paletteOpen || dialogs.settingsOpen || dialogs.shareOpen;
      if (
        anyDialogOpen &&
        !["palette", "settings", "shortcuts", "undo", "redo", "escape"].includes(action)
      ) {
        return;
      }
      switch (action) {
        case "palette":
          if (otherModalOpen) return;
          event.preventDefault();
          if (dialogs.paletteOpen) {
            setPaletteOpen(false);
          } else {
            // Switch, never stack: close Settings/Share first.
            setSettingsOpen(false);
            setShareOpen(false);
            setPaletteOpen(true);
          }
          break;
        case "settings":
          if (otherModalOpen) return;
          event.preventDefault();
          // ⌘/Ctrl+, toggles Settings (from either view).
          if (dialogs.settingsOpen) setSettingsOpen(false);
          else openSettings("settings");
          break;
        case "shortcuts":
          if (otherModalOpen) return;
          event.preventDefault();
          // ? / ⌘/Ctrl+/ toggles the shortcut reference; from the
          // Settings view it switches to the list instead of closing.
          if (dialogs.settingsOpen && dialogs.settingsView === "shortcuts") {
            setSettingsOpen(false);
          } else {
            openSettings("shortcuts");
          }
          break;
        case "undo":
        case "redo":
          // In a text field, ⌘/Ctrl+Z is the field's own text undo —
          // never swallow it for layout undo.
          if (isTypingTarget(event.target)) return;
          event.preventDefault();
          if (action === "undo") store.undo();
          else store.redo();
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
        case "share":
          setShareOpen(true);
          break;
        case "capture":
          captureRef.current.captureCanvas();
          break;
        case "capture-sheet":
          captureRef.current.captureContactSheet();
          break;
        case "capture-fullpage":
          captureRef.current.captureFullPageFocused();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toast]);

  // ---- command palette actions ----
  // Grouped Presets → Recent → Frequent → Actions → Devices → Export →
  // Settings → Pages (see lib/palette.ts for order + fuzzy ranking).
  // Start simple is always the first preset. Recent websites are
  // removable rows (× / Delete) plus Clear all, and are never tracked.
  const paletteActions = useMemo<PaletteAction[]>(() => {
    const store = () => useEverywidthStore.getState();
    const mod =
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "")
        ? "⌘"
        : "Ctrl";
    const current = (on: boolean, extra?: string) => [
      ...(on ? [{ label: "Current" }] : []),
      ...(extra ? [{ label: extra, tone: "neutral" as const }] : []),
    ];
    const onOff = (on: boolean) => [
      on ? { label: "On" } : { label: "Off", tone: "off" as const },
    ];
    const actions: PaletteAction[] = [];

    // Presets — Start simple first, always.
    const presetOrder = ["start", "core", "launch", "mobile", "wide", "edges", "all"];
    const presetKeywords: Record<string, string> = {
      start: "calm default desktop iphone two screens simple start",
      core: "phone tablet laptop three",
      launch: "full sweep eight release qa",
      mobile: "phones android ios deep dive",
      wide: "tablet laptop wide desktop",
      edges: "320 480 768 1024 1280 breakpoints edges",
      all: "every width range full",
    };
    for (const presetId of presetOrder) {
      const preset = PRESETS.find((p) => p.id === presetId);
      if (!preset) continue;
      const names = preset.specs.map((spec) =>
        "d" in spec ? (deviceById(spec.d)?.name ?? spec.d) : spec.c.name,
      );
      const shown =
        names.length <= 3
          ? names.join(" + ")
          : `${names.slice(0, 2).join(" + ")} + ${names.length - 2} more`;
      actions.push({
        id: `preset-${preset.id}`,
        label: `Preset: ${preset.label}`,
        group: "Presets",
        icon: "preset",
        description:
          `${shown} · ${preset.specs.length} screen${preset.specs.length === 1 ? "" : "s"}` +
          (preset.id === "start" ? " · the calm default" : ""),
        keywords: `${presetKeywords[preset.id] ?? ""} preset layout screens ${preset.description}`,
        badges: current(presetState === preset.id, preset.id === "start" ? "Default" : undefined),
        run: () => store().applyPreset(preset.id),
      });
    }

    // Actions
    actions.push(
      {
        id: "focus-url",
        label: "Focus URL bar",
        group: "Actions",
        icon: "link",
        description: "Paste a site to preview it at every width",
        keywords: "url address site paste preview go",
        run: () => {
          const input = document.getElementById("url-input") as HTMLInputElement | null;
          input?.focus();
          input?.select();
        },
      },
      {
        id: "guided-tour",
        label: "Take the 30-second tour",
        group: "Actions",
        icon: "help",
        description: "Six spotlight steps — URL, devices, sync, capture, share, Unblock",
        keywords: "tour guide new here onboarding walkthrough help start learn replay",
        run: () => setTourNonce((value) => value + 1),
      },
      {
        id: "demo",
        label: "Load the demo page",
        group: "Actions",
        icon: "play",
        description: "Built-in demo in every frame — scroll sync works here",
        keywords: "demo example sample preview",
        badges: current(mode === "demo"),
        run: () => store().setPreview("demo", ""),
      },
      {
        id: "reload-all",
        label: "Reload all frames",
        group: "Actions",
        icon: "reload",
        description: `Reload every screen (${frames.length} open)`,
        keywords: "refresh reload frames",
        run: () => store().reloadAll(),
      },
      {
        id: "landscape",
        label: "Rotate orientation",
        group: "Actions",
        icon: "rotate",
        description: landscape ? "Back to portrait" : "Switch phones & tablets to landscape",
        keywords: "landscape portrait orientation rotate",
        badges: [{ label: landscape ? "Landscape" : "Portrait", tone: "neutral" }],
        keys: ["R"],
        run: () => store().setLandscape(!store().landscape),
      },
      {
        id: "custom-section",
        label: customEnabled
          ? "Disable custom width & sweep"
          : "Enable custom width & sweep",
        group: "Actions",
        icon: "sweep",
        description: "Dial any width, pin it, or play the 320 → 1920 sweep",
        keywords: "custom width sweep breakpoint slider resize panel",
        badges: onOff(customEnabled),
        keys: ["S"],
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
              group: "Actions" as const,
              icon: "sweep",
              description: "Animate the custom frame from 320 to 1920",
              keywords: "sweep play pause breakpoint animate",
              keys: ["S"],
              run: () => setSweepCommand((value) => value + 1),
            },
          ]
        : []),
      {
        id: "blocked-why",
        label: "Why can't this site be shown?",
        group: "Actions",
        icon: "help",
        description: "Plain-language reason + Screenshot / Unblock / staging options",
        keywords: "blocked why blank iframe x-frame-options csp help router",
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
            const currentState = store();
            currentState.openBlockedExplanation(
              currentState.routerVerdict.status === "blocked"
                ? "blocked"
                : currentState.slowFrameUids.length > 0
                  ? "slow"
                  : "unknown",
              true,
            );
          }, 60);
        },
      },
      {
        id: "blocked-fixes",
        label: "10 blocked sites — fixes & per-site routes",
        group: "Actions",
        icon: "shield",
        description: "Per-site fixes for the blocked-site test list (Help page)",
        keywords: "blocked fixes sites routes router help list",
        run: () => router.push("/help#blocked-fixes"),
      },
      {
        id: "standalone-extension",
        label: "Standalone extension — plan + 7 features (Help)",
        group: "Actions",
        icon: "puzzle",
        description: "Unblock extension v0.3.12: what it does and how to install it",
        keywords: "extension unblock install chrome help v0.3.12",
        run: () => router.push("/help#standalone-extension"),
      },
      {
        id: "undo",
        label: "Undo layout change",
        group: "Actions",
        icon: "undo",
        description: pastLength ? "Step back one layout change" : "Nothing to undo yet",
        keywords: "undo back revert history",
        keys: [mod, "Z"],
        run: () => store().undo(),
      },
      {
        id: "redo",
        label: "Redo layout change",
        group: "Actions",
        icon: "redo",
        description: futureLength ? "Step forward one layout change" : "Nothing to redo yet",
        keywords: "redo forward history",
        keys: [mod, "⇧", "Z"],
        run: () => store().redo(),
      },
      {
        id: "reset-screens",
        label: "Reset screens to default",
        group: "Actions",
        icon: "reset",
        description: "Desktop Full HD + iPhone 16 Pro — URL, mode and preferences kept",
        keywords: "reset default screens start simple calm two",
        badges: current(presetState === "start"),
        run: () => {
          store().resetScreensToDefault();
          toast("Screens reset to the calm default — Desktop Full HD + iPhone 16 Pro. URL and mode kept.");
        },
      },
    );

    // Recent websites — each removable, plus Clear all. Index-based ids:
    // the URL itself is never put in usage tracking or any log.
    recent.forEach((item, index) => {
      const label = recentLabel(item);
      actions.push({
        id: `recent-${index}`,
        label,
        group: "Recent",
        icon: "clock",
        ariaLabel: `${label}. Recent website — Enter previews it again, Delete or the × button removes it.`,
        keywords: `recent website history site ${label}`,
        badges: mode === "url" && url === item ? [{ label: "Current" }] : [],
        noTrack: true,
        recentUrl: item,
        run: () => store().setPreview("url", item),
      });
    });
    if (recent.length) {
      actions.push({
        id: "clear-recents",
        label: "Clear all recent websites",
        group: "Recent",
        icon: "trash",
        description: "Current preview stays",
        keywords: "clear remove delete all recent websites history forget privacy",
        badges: [{ label: String(recent.length), tone: "neutral" }],
        noTrack: true,
        keepOpen: true,
        run: () => {
          store().clearRecents();
          toast("Recent websites cleared from this browser.");
        },
      });
    }

    // Devices — every library device, with on-canvas state.
    for (const device of DEVICES) {
      if (!device.id) continue;
      const id = device.id;
      const onCanvas = frames.filter(
        (frame) => "d" in frame.spec && frame.spec.d === id,
      ).length;
      actions.push({
        id: `add-${id}`,
        label: `Add ${device.name}`,
        group: "Devices",
        icon: device.kind,
        description: `${device.w} × ${device.h} CSS px · DPR ${device.dpr} · ${device.kind}`,
        keywords: `add device ${device.kind} ${device.name} ${device.w}x${device.h} ${device.w}`,
        badges: onCanvas
          ? [{ label: `On canvas${onCanvas > 1 ? ` ×${onCanvas}` : ""}` }]
          : [],
        run: () => store().addFrame({ d: id }),
      });
    }

    // Export
    actions.push(
      {
        id: "share",
        label: "Share setup — short link + QR code",
        group: "Export",
        icon: "share",
        description: "A short readable link (and scannable QR) that restores this exact setup",
        keywords: "share copy link url send restore qr code short",
        keys: ["C"],
        run: () => setShareOpen(true),
      },
      ...frames.map((frame) => {
        const dims = frameDims(frame, landscape);
        return {
          id: `capture-device-${frame.uid}`,
          label: `Capture ${dims.device.name}…`,
          group: "Export" as const,
          icon: "camera" as const,
          description: `${dims.w} × ${dims.h} CSS px · visible or full page, format first`,
          keywords: `capture screenshot png jpg webp pdf device frame ${dims.device.name} ${dims.w}x${dims.h}`,
          badges: frame.paused
            ? [{ label: "Paused", tone: "neutral" as const }]
            : [],
          run: () => captureRef.current.captureFrame(frame.uid),
        };
      }),
      {
        id: "capture-canvas",
        label: "Capture canvas",
        group: "Export",
        icon: "camera",
        description: "One image of every frame on the canvas",
        keywords: "capture screenshot png export image canvas",
        keys: ["P"],
        run: () => captureRef.current.captureCanvas(),
      },
      {
        id: "capture-focused",
        label: "Capture focused frame…",
        group: "Export",
        icon: "camera",
        description: "Selected screen — visible or full page, format first",
        keywords: "capture screenshot png focused selected frame visible full page",
        run: () => captureRef.current.captureFocused(),
      },
      {
        id: "capture-sheet",
        label: "Capture all frames — contact sheet",
        group: "Export",
        icon: "grid",
        description: "Every screen in one labelled sheet",
        keywords: "capture contact sheet all png export",
        keys: ["⇧", "P"],
        run: () => captureRef.current.captureContactSheet(),
      },
      {
        id: "capture-individual",
        label: "Capture all frames — individual images",
        group: "Export",
        icon: "grid",
        description: "One image file per screen",
        keywords: "capture individual pngs all export download",
        run: () => captureRef.current.captureIndividual(),
      },
      {
        id: "capture-fullpage",
        label: "Capture full page — focused frame…",
        group: "Export",
        icon: "fullpage",
        description: "Options first, then auto-scroll + stitch the whole page",
        keywords: "capture full page stitch scroll png",
        keys: ["Alt", "P"],
        run: () => captureRef.current.captureFullPageFocused(),
      },
      {
        id: "capture-fullpage-all",
        label: "Capture full page — all frames",
        group: "Export",
        icon: "fullpage",
        description: "Full-page stitch for every open screen",
        keywords: "capture full page all stitch png export",
        run: () => captureRef.current.captureFullPageAll(),
      },
    );

    // Settings — toggles keep the palette open so state can be flipped
    // and seen in place (badges update live).
    const themeName = theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System";
    const themeNext = theme === "system" ? "Light" : theme === "light" ? "Dark" : "System";
    const zoomLabels: Record<string, string> = {
      fit: "Fit row",
      "0.25": "25%",
      "0.5": "50%",
      "0.75": "75%",
      "1": "100%",
    };
    actions.push(
      {
        id: "theme",
        label: "Cycle theme (system / light / dark)",
        group: "Settings",
        icon: "theme",
        description: `Now ${themeName} — run again for ${themeNext}`,
        keywords: "theme dark light system appearance mode colour color",
        badges: [{ label: themeName, tone: "neutral" }],
        keepOpen: true,
        run: () => {
          const currentTheme = store().theme;
          store().setTheme(
            currentTheme === "system" ? "light" : currentTheme === "light" ? "dark" : "system",
          );
        },
      },
      ...(
        [
          ["auto", "Auto route", "Live when embeddable; Unblock or Screenshot when blocked"],
          ["live", "Live iframe", "Always embed live, even if it may stay blank"],
          ["screenshot", "Screenshot (blocked sites)", "Guided capture placeholders for blocked sites"],
          ["extension", "Extension unblock", "Live via the Unblock extension when detected"],
          ["proxy", "Proxy experimental", "Gated experimental route — never an open public proxy"],
        ] as const
      ).map(([routerModeValue, label, description]) => ({
        id: `router-${routerModeValue}`,
        label: `Preview mode: ${label}`,
        group: "Settings" as const,
        icon: "route",
        description,
        keywords: `preview mode router ${label} ${routerModeValue}`,
        badges: current(routerMode === routerModeValue),
        keys: routerModeValue === "auto" ? ["M"] : undefined,
        keepOpen: true,
        run: () => store().setRouterMode(routerModeValue),
      })),
      {
        id: "toggle-grid",
        label: "Toggle layout grid",
        group: "Settings",
        icon: "ruler",
        description: "Breakpoint grid over every frame",
        keywords: "grid overlay breakpoints guides",
        badges: onOff(grid),
        keepOpen: true,
        run: () => store().toggleCanvasFlag("grid"),
      },
      {
        id: "toggle-ruler",
        label: "Toggle breakpoint ruler",
        group: "Settings",
        icon: "ruler",
        description: "Pixel ruler with breakpoint marks",
        keywords: "ruler overlay breakpoints guides",
        badges: onOff(ruler),
        keepOpen: true,
        run: () => store().toggleCanvasFlag("ruler"),
      },
      {
        id: "toggle-safe",
        label: "Toggle safe-area overlay",
        group: "Settings",
        icon: "safe",
        description: "Notch and home-bar guides on phone frames",
        keywords: "safe areas notch home bar overlay",
        badges: onOff(safe),
        keepOpen: true,
        run: () => store().toggleCanvasFlag("safe"),
      },
      {
        id: "toggle-sync",
        label: "Toggle sync scroll",
        group: "Settings",
        icon: "sync",
        description: "Scroll one frame and the rest follow (demo / same-origin)",
        keywords: "sync scroll together linked",
        badges: onOff(sync),
        keepOpen: true,
        run: () => store().toggleCanvasFlag("sync"),
      },
      {
        id: "toggle-dark-canvas",
        label: "Toggle dark canvas",
        group: "Settings",
        icon: "theme",
        description: "Dark backdrop behind the device frames",
        keywords: "dark canvas backdrop background",
        badges: onOff(darkCanvas),
        keepOpen: true,
        run: () => store().toggleCanvasFlag("darkCanvas"),
      },
      {
        id: "cycle-density",
        label: `Canvas density: ${density === "compact" ? "Compact" : "Comfortable"}`,
        group: "Settings",
        icon: "density",
        description: `Run to switch to ${density === "compact" ? "comfortable" : "compact"} frames`,
        keywords: "density compact comfortable spacing",
        badges: [{ label: density === "compact" ? "Compact" : "Comfortable", tone: "neutral" }],
        keepOpen: true,
        run: () =>
          store().setDensity(store().density === "compact" ? "comfortable" : "compact"),
      },
      {
        id: "cycle-zoom",
        label: `Canvas zoom: ${zoomLabels[zoom] ?? zoom}`,
        group: "Settings",
        icon: "zoom",
        description: "Run to zoom in — [ and ] step zoom anywhere",
        keywords: "zoom scale fit size magnify",
        badges: [{ label: zoomLabels[zoom] ?? zoom, tone: "neutral" }],
        keys: ["[", "]"],
        keepOpen: true,
        run: () => store().cycleZoom(1),
      },
      {
        id: "settings",
        label: "Settings",
        group: "Settings",
        icon: "gear",
        description: "Theme, motion, export/import or reset your setup",
        keywords: "settings preferences options reset data theme motion",
        keys: [mod, ","],
        run: () => {
          setSettingsView("settings");
          setSettingsNonce((value) => value + 1);
          setSettingsOpen(true);
        },
      },
      {
        id: "shortcuts",
        label: "Keyboard shortcuts",
        group: "Settings",
        icon: "keyboard",
        description: "Every shortcut — also press ? anywhere",
        keywords: "keyboard shortcuts keys help hotkeys bindings",
        keys: [mod, "/"],
        run: () => {
          setSettingsView("shortcuts");
          setSettingsNonce((value) => value + 1);
          setSettingsOpen(true);
        },
      },
    );

    // Pages — Guide / Help / Changelog / Contact / Privacy.
    const pageActions: [string, string, string, string, string][] = [
      ["guide", "Guide — how Everywidth works", "Enter a site, add widths, scroll, capture, share", "guide how tour help start learn", "help"],
      ["help", "Help — extension & blocked sites", "Install Unblock, blocked-site fixes, 10-site test list", "help extension unblock blocked install chrome", "shield"],
      ["changelog", "Changelog — what's new", "Web app and extension releases, newest first", "changelog whats new releases updates version", "link"],
      ["contact", "Contact — get in touch", "Report a bug or request a feature on GitHub", "contact bug report feature feedback github starterdev", "link"],
      ["history", "History — previews, setups & captures", "Local-only history: restore, download, pause or prune", "history previews setups captures local restore download pause", "clock"],
      ["privacy", "Privacy — private by design", "Local by default, account optional; what sync sends", "privacy private data local uploads account sync", "shield"],
    ];
    for (const [slug, label, description, keywords, icon] of pageActions) {
      actions.push({
        id: `page-${slug}`,
        label,
        group: "Pages",
        icon,
        description,
        keywords: `${keywords} page`,
        run: () => router.push(`/${slug}`),
      });
    }

    return actions;
  }, [
    router,
    toast,
    customEnabled,
    mode,
    url,
    recent,
    presetState,
    frames,
    landscape,
    pastLength,
    futureLength,
    theme,
    routerMode,
    grid,
    ruler,
    safe,
    sync,
    darkCanvas,
    density,
    zoom,
  ]);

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
          <span className="pill ok">Free — account optional</span>
          <span className="pill">Nothing gated</span>
          <span className="pill">Exact CSS viewports</span>
        </div>
        <div className="btnrow no-print">
          <button
            type="button"
            id="palette-button"
            className="btn ghost small"
            aria-keyshortcuts="Meta+K Control+K"
            title={`Command palette (${modLabel}${modLabel === "⌘" ? "" : "+"}K)`}
            onClick={() => setPaletteOpen(true)}
          >
            Command palette <kbd>{modLabel === "⌘" ? "⌘K" : "Ctrl+K"}</kbd>
          </button>
          <button
            type="button"
            id="settings-button"
            className="btn ghost small"
            aria-keyshortcuts="Meta+, Control+,"
            title={`Settings (${modLabel}${modLabel === "⌘" ? "" : "+"},)`}
            onClick={() => {
              setSettingsView("settings");
              setSettingsNonce((value) => value + 1);
              setSettingsOpen(true);
            }}
          >
            Settings <kbd>{modLabel === "⌘" ? "⌘," : "Ctrl+,"}</kbd>
          </button>
          <button
            type="button"
            id="shortcuts-button"
            className="btn ghost small"
            aria-keyshortcuts="? Meta+/ Control+/"
            title={`Keyboard shortcuts (? or ${modLabel}${modLabel === "⌘" ? "" : "+"}/)`}
            onClick={() => {
              setSettingsView("shortcuts");
              setSettingsNonce((value) => value + 1);
              setSettingsOpen(true);
            }}
          >
            Shortcuts <kbd>?</kbd>
          </button>
        </div>
      </section>

      <UrlBar onShare={() => setShareOpen(true)} />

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


      <HistoryRecorder />
      <BlockedDialog />
      <CommandPalette
        open={paletteOpen}
        actions={paletteActions}
        onClose={() => setPaletteOpen(false)}
        onRemoveRecent={(item) => {
          useEverywidthStore.getState().removeRecent(item);
          toast("Removed from recent websites.");
        }}
      />
      <SettingsPanel
        open={settingsOpen}
        view={settingsView}
        openNonce={settingsNonce}
        onClose={() => setSettingsOpen(false)}
      />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} />
      <GuidedTour startNonce={tourNonce} autoStart={initialTour} onOpenChange={setTourOpen} />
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
