/**
 * Keyboard shortcuts for the workspace. Shortcuts pause while typing in
 * form fields (except the command palette and undo/redo, which are
 * safe everywhere), and every action is also reachable by pointer.
 */

export interface ShortcutDef {
  id: string;
  keys: string;
  label: string;
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: "palette", keys: "⌘K / Ctrl+K", label: "Open command palette" },
  { id: "undo", keys: "⌘Z / Ctrl+Z", label: "Undo layout change" },
  { id: "redo", keys: "⇧⌘Z / Ctrl+Shift+Z", label: "Redo layout change" },
  { id: "zoom-in", keys: "]", label: "Zoom in" },
  { id: "zoom-out", keys: "[", label: "Zoom out" },
  { id: "rotate", keys: "R", label: "Rotate phones & tablets (landscape)" },
  { id: "sweep", keys: "S", label: "Play / pause breakpoint sweep" },
  { id: "router-mode", keys: "M", label: "Cycle preview mode (Auto → Live → Screenshot → Extension → Proxy)" },
  { id: "share", keys: "C", label: "Share setup — short link + QR code" },
  { id: "capture", keys: "P", label: "Capture canvas as PNG" },
  { id: "capture-sheet", keys: "⇧P", label: "Capture all frames as a contact sheet" },
  { id: "capture-fullpage", keys: "Alt+P", label: "Capture full page of focused frame" },
  { id: "help", keys: "?", label: "Show keyboard shortcuts" },
  { id: "escape", keys: "Esc", label: "Close dialog / clear focus" },
];

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Map a keyboard event to a shortcut action id, or null. */
export function matchShortcut(event: KeyboardEvent): string | null {
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && key === "k") return "palette";
  if (mod && key === "z") return event.shiftKey ? "redo" : "undo";
  if (isTypingTarget(event.target)) return null;
  if (event.altKey && !mod && key === "p") return "capture-fullpage";
  if (mod || event.altKey) return null;
  switch (key) {
    case "]":
      return "zoom-in";
    case "[":
      return "zoom-out";
    case "r":
      return "rotate";
    case "s":
      return "sweep";
    case "m":
      return "router-mode";
    case "c":
      return "share";
    case "p":
      return event.shiftKey ? "capture-sheet" : "capture";
    case "?":
      return "help";
    case "escape":
      return "escape";
    default:
      return null;
  }
}
