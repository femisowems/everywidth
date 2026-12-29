/**
 * Keyboard shortcuts for the workspace.
 *
 * Modifier shortcuts (⌘/Ctrl+K palette, ⌘/Ctrl+, Settings,
 * ⌘/Ctrl+/ Shortcuts, ⌘/Ctrl+Z undo/redo) work everywhere in the
 * workspace; ⌘/Ctrl+S is listed for reference but only fires inside
 * the capture editor (Save & close), never in the workspace itself.
 * workspace, including while typing — they never insert or alter text.
 * Single-key shortcuts pause while typing in inputs/textareas/selects/
 * contenteditable. Nothing fires during IME composition, and holding a
 * dialog shortcut down does not toggle it repeatedly (key-repeat guard).
 *
 * Matching is on `event.key`, so the character the user's layout
 * actually produces is what counts: on layouts where `?` is not
 * Shift+/, ⌘/Ctrl+/ still works because `/` is matched directly, and
 * ⌘/Ctrl+Shift+/ (which produces `?` on US layouts) is accepted too.
 * ⌘/Ctrl+Shift+, produces `<` on US layouts and deliberately does
 * NOT open Settings.
 *
 * Limit, documented in Settings/Guide/Help: when focus is inside a
 * preview frame (especially cross-origin), the parent page never sees
 * the keystroke, so no shortcut fires until focus returns here.
 */

export interface ShortcutDef {
  id: string;
  keys: string;
  label: string;
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: "palette", keys: "⌘K / Ctrl+K", label: "Open / close command palette" },
  { id: "settings", keys: "⌘, / Ctrl+,", label: "Open / close Settings" },
  { id: "shortcuts", keys: "? or ⌘/ / Ctrl+/", label: "Show keyboard shortcuts" },
  { id: "undo", keys: "⌘Z / Ctrl+Z", label: "Undo layout change" },
  { id: "redo", keys: "⇧⌘Z / Ctrl+Shift+Z", label: "Redo layout change" },
  { id: "zoom-in", keys: "]", label: "Zoom in" },
  { id: "zoom-out", keys: "[", label: "Zoom out" },
  { id: "rotate", keys: "R", label: "Rotate phones & tablets (landscape)" },
  { id: "sweep", keys: "S", label: "Play / pause breakpoint sweep" },
  { id: "router-mode", keys: "M", label: "Cycle preview mode (Auto → Live → Screenshot → Extension → Proxy)" },
  { id: "share", keys: "C", label: "Share setup — short link + QR code" },
  { id: "capture", keys: "P", label: "Capture canvas" },
  { id: "capture-sheet", keys: "⇧P", label: "Capture all frames as a contact sheet" },
  { id: "capture-fullpage", keys: "Alt+P", label: "Capture full page of focused frame" },
  { id: "editor-save-close", keys: "⌘S / Ctrl+S", label: "Save & close capture editor (while editing)" },
  { id: "escape", keys: "Esc", label: "Close dialog / clear focus" },
];

/** Dialog toggles: holding the keys must not flicker them open/closed. */
const TOGGLE_ACTIONS = new Set(["palette", "settings", "shortcuts"]);

export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** True while an IME composition is in progress (never steal those keys). */
export function isComposingEvent(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Map a keyboard event to a shortcut action id, or null. */
export function matchShortcut(event: KeyboardEvent): string | null {
  if (isComposingEvent(event)) return null;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();

  // Modifier shortcuts — safe while typing, never alter text.
  // Alt+modifier combos are left to the browser/OS.
  if (mod && !event.altKey) {
    let action: string | null = null;
    if (key === "k" && !event.shiftKey) action = "palette";
    else if (key === "," && !event.shiftKey) action = "settings";
    else if (key === "/" || key === "?") action = "shortcuts";
    else if (key === "z") action = event.shiftKey ? "redo" : "undo";
    if (action && event.repeat && TOGGLE_ACTIONS.has(action)) return null;
    return action;
  }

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
      return event.repeat ? null : "shortcuts";
    case "escape":
      return "escape";
    default:
      return null;
  }
}
