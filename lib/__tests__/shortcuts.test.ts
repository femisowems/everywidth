import { describe, expect, it } from "vitest";
import { isTypingTarget, matchShortcut, SHORTCUTS } from "../shortcuts";

// Minimal HTMLElement stand-in for the node test environment.
class FakeElement {
  constructor(
    public tagName: string,
    public isContentEditable = false,
  ) {}
}
(globalThis as Record<string, unknown>).HTMLElement = FakeElement;

type EventInit = Partial<{
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  isComposing: boolean;
  keyCode: number;
  target: unknown;
}>;

const ev = (init: EventInit): KeyboardEvent =>
  ({
    key: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    keyCode: 0,
    target: null,
    ...init,
  }) as KeyboardEvent;

const input = new FakeElement("INPUT");
const textarea = new FakeElement("TEXTAREA");
const select = new FakeElement("SELECT");
const editable = new FakeElement("DIV", true);
const button = new FakeElement("BUTTON");

describe("matchShortcut — Settings & Shortcuts (#75)", () => {
  it("⌘, and Ctrl+, open Settings, including while typing", () => {
    expect(matchShortcut(ev({ key: ",", metaKey: true }))).toBe("settings");
    expect(matchShortcut(ev({ key: ",", ctrlKey: true }))).toBe("settings");
    expect(matchShortcut(ev({ key: ",", metaKey: true, target: input }))).toBe("settings");
    expect(matchShortcut(ev({ key: ",", ctrlKey: true, target: textarea }))).toBe("settings");
    expect(matchShortcut(ev({ key: ",", metaKey: true, target: editable }))).toBe("settings");
    expect(matchShortcut(ev({ key: ",", ctrlKey: true, target: select }))).toBe("settings");
  });

  it("⌘/ and Ctrl+/ open Shortcuts, including while typing; ? is kept", () => {
    expect(matchShortcut(ev({ key: "/", metaKey: true }))).toBe("shortcuts");
    expect(matchShortcut(ev({ key: "/", ctrlKey: true, target: input }))).toBe("shortcuts");
    expect(matchShortcut(ev({ key: "/", metaKey: true, target: editable }))).toBe("shortcuts");
    // ⌘/Ctrl+Shift+/ produces "?" on US layouts — same action.
    expect(matchShortcut(ev({ key: "?", metaKey: true, shiftKey: true }))).toBe("shortcuts");
    // Bare ? still works outside fields, and still pauses while typing.
    expect(matchShortcut(ev({ key: "?", shiftKey: true, target: button }))).toBe("shortcuts");
    expect(matchShortcut(ev({ key: "?", shiftKey: true, target: input }))).toBeNull();
    expect(matchShortcut(ev({ key: "?", shiftKey: true, target: editable }))).toBeNull();
  });

  it("does not steal shifted/alt/reserved combos", () => {
    // ⌘/Ctrl+Shift+, is "<" on US layouts — not Settings.
    expect(matchShortcut(ev({ key: "<", metaKey: true, shiftKey: true }))).toBeNull();
    expect(matchShortcut(ev({ key: ",", metaKey: true, altKey: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "/", ctrlKey: true, altKey: true }))).toBeNull();
    // Bare , and / type normally.
    expect(matchShortcut(ev({ key: ",", target: input }))).toBeNull();
    expect(matchShortcut(ev({ key: "/", target: button }))).toBeNull();
    // Reserved browser combos stay unbound.
    for (const key of ["t", "w", "n", "l", "r"]) {
      expect(matchShortcut(ev({ key, metaKey: true }))).toBeNull();
      expect(matchShortcut(ev({ key, ctrlKey: true }))).toBeNull();
    }
  });

  it("never fires during IME composition", () => {
    expect(matchShortcut(ev({ key: ",", metaKey: true, isComposing: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "/", ctrlKey: true, isComposing: true, target: input }))).toBeNull();
    expect(matchShortcut(ev({ key: "k", metaKey: true, keyCode: 229 }))).toBeNull();
    expect(matchShortcut(ev({ key: "?", shiftKey: true, isComposing: true }))).toBeNull();
  });

  it("key repeat does not re-toggle dialogs", () => {
    expect(matchShortcut(ev({ key: ",", metaKey: true, repeat: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "/", ctrlKey: true, repeat: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "k", metaKey: true, repeat: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "?", shiftKey: true, repeat: true }))).toBeNull();
    // Undo repeat is fine (holding ⌘Z steps back repeatedly).
    expect(matchShortcut(ev({ key: "z", metaKey: true, repeat: true }))).toBe("undo");
  });
});

describe("matchShortcut — existing bindings unchanged", () => {
  it("palette and undo/redo work while typing", () => {
    expect(matchShortcut(ev({ key: "k", metaKey: true, target: input }))).toBe("palette");
    expect(matchShortcut(ev({ key: "K", ctrlKey: true }))).toBe("palette");
    expect(matchShortcut(ev({ key: "z", metaKey: true, target: textarea }))).toBe("undo");
    expect(matchShortcut(ev({ key: "Z", ctrlKey: true, shiftKey: true }))).toBe("redo");
  });

  it("single keys pause while typing, work elsewhere", () => {
    for (const [key, action] of [
      ["]", "zoom-in"], ["[", "zoom-out"], ["r", "rotate"], ["s", "sweep"],
      ["m", "router-mode"], ["c", "share"], ["p", "capture"],
    ] as const) {
      expect(matchShortcut(ev({ key, target: button }))).toBe(action);
      expect(matchShortcut(ev({ key, target: input }))).toBeNull();
      expect(matchShortcut(ev({ key, target: editable }))).toBeNull();
    }
    expect(matchShortcut(ev({ key: "P", shiftKey: true, target: button }))).toBe("capture-sheet");
    expect(matchShortcut(ev({ key: "p", altKey: true, target: button }))).toBe("capture-fullpage");
    expect(matchShortcut(ev({ key: "Escape", target: button }))).toBe("escape");
  });

  it("shortcut reference lists Settings and Shortcuts with both modifiers", () => {
    const byId = new Map(SHORTCUTS.map((s) => [s.id, s]));
    expect(byId.get("settings")?.keys).toContain("⌘,");
    expect(byId.get("settings")?.keys).toContain("Ctrl+,");
    expect(byId.get("shortcuts")?.keys).toContain("?");
    expect(byId.get("shortcuts")?.keys).toContain("Ctrl+/");
    // ⌘S/Ctrl+S is listed for the editor but never fires workspace-wide.
    expect(byId.get("editor-save-close")?.keys).toContain("⌘S");
    expect(byId.get("editor-save-close")?.label).toContain("Save & close");
    expect(matchShortcut(ev({ key: "s", metaKey: true }))).toBeNull();
    expect(matchShortcut(ev({ key: "s", ctrlKey: true, target: textarea }))).toBeNull();
    // No duplicate ids.
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
  });
});

describe("isTypingTarget", () => {
  it("covers inputs, textareas, selects and contenteditable only", () => {
    expect(isTypingTarget(input as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget(textarea as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget(select as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget(editable as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget(button as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
