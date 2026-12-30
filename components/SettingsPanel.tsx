"use client";

import { useEffect, useRef } from "react";
import { clearWorkspace, parsePersisted, serializeWorkspace } from "@/lib/persistence";
import { SHORTCUTS } from "@/lib/shortcuts";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import type { ThemePref } from "@/lib/types";
import dynamic from "next/dynamic";

const AccountSettings = dynamic(
  () => import("./AccountSettings").then((mod) => mod.AccountSettings),
  { loading: () => <p className="sub">Loading account controls…</p> },
);
import { useToasts } from "./Toasts";

export type SettingsView = "settings" | "shortcuts";

interface SettingsPanelProps {
  open: boolean;
  /** Which part to land on: Settings top, or the shortcut reference. */
  view?: SettingsView;
  /** Bumped on every open request so re-pressing ⌘/ re-focuses the list. */
  openNonce?: number;
  onClose: () => void;
}

/**
 * Settings dialog: theme, motion, state export/import/reset, and the
 * keyboard shortcut reference. Everything is local to this browser.
 * Native <dialog> showModal traps focus; focus lands on the title
 * (Settings, ⌘/Ctrl+,) or the shortcut list (Shortcuts, ? / ⌘/Ctrl+/)
 * and returns to the invoking control on close.
 */
export function SettingsPanel({ open, view = "settings", openNonce = 0, onClose }: SettingsPanelProps) {
  const theme = useEverywidthStore((s) => s.theme);
  const reduceMotion = useEverywidthStore((s) => s.reduceMotion);
  const setTheme = useEverywidthStore((s) => s.setTheme);
  const setReduceMotion = useEverywidthStore((s) => s.setReduceMotion);
  const hydrate = useEverywidthStore((s) => s.hydrate);
  const resetAll = useEverywidthStore((s) => s.resetAll);
  const resetScreensToDefault = useEverywidthStore((s) => s.resetScreensToDefault);
  const frameCount = useEverywidthStore((s) => s.frames.length);
  const { toast, confirm } = useToasts();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shortcutsRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement as HTMLElement | null;
      // Switching straight from the palette: the invoker is inside the
      // closing dialog, so fall back to the Settings button instead of
      // losing focus to <body> on close.
      returnFocusRef.current =
        active && !active.closest("dialog")
          ? active
          : document.getElementById("settings-button");
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus?.();
    }
    if (open) {
      // Land on the requested view (also when switching views while
      // already open, e.g. ⌘, then ⌘/).
      requestAnimationFrame(() => {
        if (view === "shortcuts") {
          shortcutsRef.current?.scrollIntoView({ block: "start" });
          shortcutsRef.current
            ?.querySelector<HTMLElement>("[data-shortcuts-heading]")
            ?.focus({ preventScroll: true });
        } else {
          dialog.scrollTop = 0;
          titleRef.current?.focus({ preventScroll: true });
        }
      });
    }
  }, [open, view, openNonce]);

  const exportState = () => {
    const blob = new Blob([serializeWorkspace(toWorkspaceData(useEverywidthStore.getState()))], {
      type: "application/json",
    });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "everywidth-state.json";
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(anchor.href);
      anchor.remove();
    }, 500);
    toast("Workspace state exported as JSON.");
  };

  const importState = async (file: File) => {
    const text = await file.text();
    const data = parsePersisted(text);
    if (!data) {
      toast("That file doesn't look like an Everywidth state export.");
      return;
    }
    hydrate(data);
    toast("Workspace state imported.");
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog settings-dialog"
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="settings-head">
        <h2 id="settings-title" ref={titleRef} tabIndex={-1}>
          Settings
        </h2>
        <button
          type="button"
          className="dialog-close"
          aria-label="Close settings"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <p className="sub">Stored in this browser by default. Account sync is optional and off until you turn it on; nothing is gated.</p>

      <div className="settings-grid">
        <div className="rowline">
          <div>
            <strong>Theme</strong>
            <p>Follow the system, or pin light/dark.</p>
          </div>
          <div className="toggle-row" role="group" aria-label="Theme">
            {(["system", "light", "dark"] as ThemePref[]).map((option) => (
              <button
                key={option}
                type="button"
                className="chip"
                aria-pressed={theme === option}
                onClick={() => setTheme(option)}
              >
                {option[0].toUpperCase() + option.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="rowline">
          <div>
            <strong>Reduce motion</strong>
            <p>Disables animation, including the breakpoint sweep autoplay. Your system setting is always respected too.</p>
          </div>
          <button
            type="button"
            className="chip"
            aria-pressed={reduceMotion}
            onClick={() => setReduceMotion(!reduceMotion)}
          >
            {reduceMotion ? "On" : "Off"}
          </button>
        </div>

        <div className="rowline">
          <div>
            <strong>Workspace data</strong>
            <p>Export or import the full setup — frames, canvas options and preferences.</p>
          </div>
          <div className="toggle-row">
            <button type="button" className="btn ghost small" onClick={exportState}>
              Export JSON
            </button>
            <button type="button" className="btn ghost small" onClick={() => fileRef.current?.click()}>
              Import JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Import workspace state JSON file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importState(file);
                event.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="rowline">
          <div>
            <strong>Reset screens to default</strong>
            <p>
              Back to the calm default — Desktop Full HD + iPhone 16 Pro (2 frames) — from
              your current {frameCount}{" "}
              open. URL, preview mode and preferences are kept; undo restores your screens.
              Your exact setup otherwise restores automatically on reload.
            </p>
          </div>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              resetScreensToDefault();
              toast("Screens reset to the calm default — Desktop Full HD + iPhone 16 Pro.");
              onClose();
            }}
          >
            Reset screens
          </button>
        </div>

        <div className="rowline">
          <div>
            <strong>Reset everything</strong>
            <p>Back to the demo page and the Start simple default (Desktop + iPhone). This cannot be undone.</p>
          </div>
          <button
            type="button"
            className="btn danger small"
            onClick={async () => {
              const ok = await confirm({
                title: "Reset Everywidth?",
                body: "Your saved setup and preferences in this browser will be cleared.",
                confirmLabel: "Reset everything",
              });
              if (ok) {
                clearWorkspace();
                resetAll();
                toast("Everywidth reset to the demo and the Start simple default.");
                onClose();
              }
            }}
          >
            Reset
          </button>
        </div>

        <div className="rowline">
          <div>
            <strong>Local history</strong>
            <p>Previews, setups and captures recorded on this device — restore, download, pause or prune.</p>
          </div>
          <a className="btn ghost small" href="/history">
            Open history
          </a>
        </div>

        <AccountSettings />

        <div ref={shortcutsRef} className="settings-shortcuts">
          <strong data-shortcuts-heading tabIndex={-1}>
            Keyboard shortcuts
          </strong>
          <p className="settings-shortcuts-note">
            ⌘/Ctrl+, opens Settings and ? or ⌘/Ctrl+/ jumps here — both
            work while typing and never change your text. Single keys
            pause while you type. Shortcuts can&apos;t fire while focus is
            inside a preview frame (especially a cross-origin site) —
            click back into Everywidth first.
          </p>
          <table className="shortcut-table" aria-label="Keyboard shortcuts">
            <tbody>
              {SHORTCUTS.map((shortcut) => (
                <tr key={shortcut.id}>
                  <td>
                    <kbd>{shortcut.keys}</kbd>
                  </td>
                  <td>{shortcut.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="btnrow" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn small" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
