"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}

/**
 * ⌘K command palette: filterable, arrow-key navigable, Escape to close.
 * Focus moves to the input on open and returns to the invoker on close.
 */
export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (action) =>
        action.label.toLowerCase().includes(q) || action.hint.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setSelected(0);
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus?.();
    }
  }, [open]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const runSelected = () => {
    const action = filtered[selected];
    if (!action) return;
    onClose();
    action.run();
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog cmdk"
      aria-label="Command palette"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="field">
        <label htmlFor="cmdk-input">Command palette</label>
        <input
          ref={inputRef}
          id="cmdk-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdk-list"
          aria-activedescendant={filtered[selected] ? `cmdk-${filtered[selected].id}` : undefined}
          placeholder="Type a command — preset, device, export, theme…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setSelected((value) => Math.min(filtered.length - 1, value + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setSelected((value) => Math.max(0, value - 1));
            } else if (event.key === "Enter") {
              event.preventDefault();
              runSelected();
            }
          }}
        />
      </div>
      <div className="cmdk-list" id="cmdk-list" role="listbox" aria-label="Commands">
        {filtered.length === 0 && <p className="sub">No commands match “{query}”.</p>}
        {filtered.map((action, index) => (
          <button
            key={action.id}
            id={`cmdk-${action.id}`}
            type="button"
            role="option"
            aria-selected={index === selected}
            onMouseEnter={() => setSelected(index)}
            onClick={() => {
              onClose();
              action.run();
            }}
          >
            <span>{action.label}</span>
            <small>{action.hint}</small>
          </button>
        ))}
      </div>
      <p className="sub" style={{ marginTop: 12, fontSize: "0.85rem" }}>
        <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to run · <kbd>Esc</kbd> to close
      </p>
    </dialog>
  );
}
