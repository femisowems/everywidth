"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  matchSegments,
  paletteSections,
  parsePaletteUsage,
  type PaletteAction,
  type PaletteUsage,
} from "@/lib/palette";

export type { PaletteAction } from "@/lib/palette";

interface CommandPaletteProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
  /** Remove one recent website (× button / Delete on a Recent row). */
  onRemoveRecent?: (url: string) => void;
}

const USAGE_KEY = "everywidth-cmdk-usage-v1";
const SUGGESTIONS = ["preset", "iphone", "share", "dark", "recent"];

/** Inline stroke icons (24×24), keyed by PaletteAction.icon. */
const ICONS: Record<string, ReactNode> = {
  preset: (
    <>
      <rect x="3" y="5" width="12" height="14" rx="2" />
      <rect x="15" y="9" width="6" height="10" rx="2" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  tablet: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  laptop: (
    <>
      <rect x="5" y="5" width="14" height="10" rx="1.5" />
      <path d="M3 19h18l-1.5-3h-15z" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  custom: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8 6 4-6 4z" />
    </>
  ),
  reload: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 3v4h-4" />
    </>
  ),
  rotate: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M3 12a9 9 0 0 1 3-6.7M21 12a9 9 0 0 1-3 6.7" />
    </>
  ),
  plus: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  sweep: (
    <>
      <path d="M4 18V6M4 18h16" />
      <path d="M7 14l4-5 3 3 5-6" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5A2.5 2.5 0 1 1 12 12v1" />
      <path d="M12 17h.01" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  undo: (
    <>
      <path d="M8 5 4 9l4 4" />
      <path d="M4 9h9a7 7 0 0 1 0 14h-3" />
    </>
  ),
  redo: (
    <>
      <path d="m16 5 4 4-4 4" />
      <path d="M20 9h-9a7 7 0 0 0 0 14h3" />
    </>
  ),
  reset: (
    <>
      <path d="M4 12a8 8 0 1 0 2.3-5.6" />
      <path d="M4 3v4h4" />
    </>
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="18" cy="18" r="3" />
      <path d="m8.6 10.6 6.8-3.2M8.6 13.4l6.8 3.2" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  fullpage: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7 11l5 5 5-5" />
      <path d="M4 20h16" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
    </>
  ),
  theme: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  keyboard: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M17 10h.01M7 14h10" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  star: <path d="m12 4 2.3 4.9 5.2.7-3.8 3.6 1 5.3L12 16l-4.7 2.5 1-5.3L4.5 9.6l5.2-.7z" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  sync: <path d="M7 4v13M4 14l3 3 3-3M17 20V7M14 10l3-3 3 3" />,
  pause: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8v8M14 8v8" />
    </>
  ),
  ruler: (
    <>
      <rect x="3" y="9" width="18" height="6" rx="1" />
      <path d="M7 9v3M11 9v3M15 9v3" />
    </>
  ),
  safe: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M10 6h4M10 18h4" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="19" r="2.5" />
      <circle cx="18" cy="5" r="2.5" />
      <path d="M6 16.5v-4a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3" />
    </>
  ),
  puzzle: (
    <path d="M9 4h4v3a2 2 0 1 0 4 0h3v4h-3a2 2 0 1 0 0 4h3v5H9v-3a2 2 0 1 1 0-4H4V9h3a2 2 0 1 0 2-2z" />
  ),
  density: <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />,
  zoom: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8M11 8v6M8 11h6" />
    </>
  ),
};

function PaletteIcon({ name }: { name?: string }) {
  return (
    <span className="cmdk-ico" aria-hidden="true">
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[name ?? ""] ?? ICONS.preset}
      </svg>
    </span>
  );
}

function loadUsage(): PaletteUsage {
  try {
    return parsePaletteUsage(window.localStorage.getItem(USAGE_KEY));
  } catch {
    return {};
  }
}

/**
 * ⌘K command palette, calmed (#76): Presets (Start simple first) →
 * Recent → Frequent → Actions → Devices → Export → Settings → Pages,
 * compact one-line rows, quiet badges, count in the footer. Fuzzy
 * multi-token search over label + description + keywords with match
 * highlighting; every command stays reachable. Recent websites each
 * carry a remove × (click, touch, Tab, or Delete on the selected row)
 * plus Clear all; removal persists immediately and URLs are never
 * tracked. Frequent is a local per-command count — recent-site rows
 * are excluded from it. Focus moves to the input on open and returns
 * to the invoker on close; native <dialog> traps focus while open.
 */
export function CommandPalette({
  open,
  actions,
  onClose,
  onRemoveRecent,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const pendingSelectRef = useRef<{ id: string; group: string } | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [usage, setUsage] = useState<PaletteUsage>({});

  const sections = useMemo(
    () => paletteSections(actions, query, usage),
    [actions, query, usage],
  );
  const flat = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );
  const selectedAction = flat[selected];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement as HTMLElement | null;
      returnFocusRef.current =
        active && !active.closest("dialog")
          ? active
          : document.getElementById("palette-button");
      setQuery("");
      setSelected(0);
      setUsage(loadUsage());
      dialog.showModal();
      if (listRef.current) listRef.current.scrollTop = 0;
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus?.();
    }
  }, [open]);

  // Keep the selection valid (and, after a keep-open run, on the same
  // row) as actions change underneath us — e.g. a recent site removed.
  useEffect(() => {
    const pending = pendingSelectRef.current;
    if (pending) {
      pendingSelectRef.current = null;
      const index = flat.findIndex(
        (action) => action.id === pending.id && action.group === pending.group,
      );
      if (index >= 0) {
        setSelected(index);
        return;
      }
    }
    setSelected((value) =>
      flat.length === 0 ? 0 : Math.min(Math.max(value, 0), flat.length - 1),
    );
  }, [flat]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`cmdk-opt-${selected}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, selected]);

  const recordUse = (action: PaletteAction) => {
    if (action.noTrack) return; // recent sites: never tracked
    const entry = usage[action.id] ?? { n: 0, last: 0 };
    const next = {
      ...usage,
      [action.id]: { n: entry.n + 1, last: Date.now() },
    };
    setUsage(next);
    try {
      window.localStorage.setItem(USAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode etc. — Frequent just won't persist.
    }
  };

  const runAction = (action: PaletteAction | undefined) => {
    if (!action) return;
    recordUse(action);
    if (action.keepOpen) {
      pendingSelectRef.current = { id: action.id, group: action.group };
      action.run();
      inputRef.current?.focus();
      return;
    }
    onClose();
    action.run();
  };

  const removeRecent = (action: PaletteAction | undefined) => {
    if (!action?.recentUrl || !onRemoveRecent) return;
    onRemoveRecent(action.recentUrl);
    inputRef.current?.focus();
  };

  let flatIndex = -1;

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
      <div className="cmdk-head">
        <h2>Command palette</h2>
        <span className="sr-only" role="status" aria-live="polite">
          {flat.length
            ? `${flat.length} ${query.trim() ? (flat.length === 1 ? "match" : "matches") : flat.length === 1 ? "command" : "commands"}`
            : query.trim()
              ? "No commands match"
              : ""}
        </span>
        <button
          type="button"
          className="cmdk-close"
          aria-label="Close command palette"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="cmdk-search">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.8-3.8" />
        </svg>
        <label htmlFor="cmdk-input" className="sr-only">
          Command palette
        </label>
        <input
          ref={inputRef}
          id="cmdk-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdk-list"
          aria-describedby="cmdk-foot"
          aria-activedescendant={
            selectedAction ? `cmdk-opt-${selected}` : undefined
          }
          placeholder="Search commands — preset, device, export, theme…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            const n = flat.length;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (n) setSelected((value) => (value + 1) % n);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              if (n) setSelected((value) => (value - 1 + n) % n);
            } else if (event.key === "PageDown") {
              event.preventDefault();
              if (n) setSelected((value) => Math.min(n - 1, value + 8));
            } else if (event.key === "PageUp") {
              event.preventDefault();
              if (n) setSelected((value) => Math.max(0, value - 8));
            } else if (event.key === "Home") {
              event.preventDefault();
              setSelected(0);
            } else if (event.key === "End") {
              event.preventDefault();
              if (n) setSelected(n - 1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              runAction(selectedAction);
            } else if (event.key === "Delete" && selectedAction?.recentUrl) {
              event.preventDefault();
              removeRecent(selectedAction);
            }
          }}
        />
        {query ? (
          <button
            type="button"
            className="cmdk-clear"
            onClick={() => {
              setQuery("");
              setSelected(0);
              inputRef.current?.focus();
            }}
          >
            Clear
          </button>
        ) : null}
      </div>

      <div
        ref={listRef}
        className="cmdk-list"
        id="cmdk-list"
        role="listbox"
        aria-label="Commands"
      >
        {flat.length === 0 ? (
          <div className="cmdk-empty">
            <b>No commands match “{query.trim()}”</b>
            Try a device (“iphone”), an action (“share”, “capture”) or “preset” — or clear the search to see everything.
            <div className="btnrow">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="btn ghost small"
                  onClick={() => {
                    setQuery(suggestion);
                    setSelected(0);
                    inputRef.current?.focus();
                  }}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          sections.map((section) => (
            <div
              key={section.group}
              className="cmdk-group"
              role="group"
              aria-label={section.group}
            >
              <h3>
                {section.group}
                {section.group === "Recent" ? (
                  <span>saved in this browser only</span>
                ) : null}
              </h3>
              {section.items.map((action) => {
                flatIndex++;
                const index = flatIndex;
                return (
                  <div
                    key={`${section.group}-${action.id}`}
                    id={`cmdk-opt-${index}`}
                    className="cmdk-row"
                    role="option"
                    aria-selected={index === selected}
                    aria-posinset={index + 1}
                    aria-setsize={flat.length}
                    title={
                      action.description
                        ? `${action.label} — ${action.description}`
                        : action.label
                    }
                    aria-label={
                      action.ariaLabel ??
                      (action.description
                        ? `${action.label}. ${action.description}`
                        : action.label)
                    }
                    onMouseEnter={() => setSelected(index)}
                    onClick={() => runAction(action)}
                  >
                    <PaletteIcon name={action.icon} />
                    <span className="cmdk-main">
                      <span className="cmdk-label">
                        {matchSegments(action.label, query).map((segment, i) =>
                          segment.match ? (
                            <mark key={i}>{segment.text}</mark>
                          ) : (
                            <span key={i}>{segment.text}</span>
                          ),
                        )}
                      </span>
                      {action.description ? (
                        <span className="cmdk-desc">{action.description}</span>
                      ) : null}
                    </span>
                    <span className="cmdk-meta">
                      {(action.badges ?? []).map((badge) => (
                        <span
                          key={badge.label}
                          className={`cmdk-badge${badge.tone && badge.tone !== "current" ? ` ${badge.tone}` : ""}`}
                        >
                          {badge.label}
                        </span>
                      ))}
                      {action.keys?.length ? (
                        <span className="cmdk-keys" aria-hidden="true">
                          {action.keys.map((key) => (
                            <kbd key={key}>{key}</kbd>
                          ))}
                        </span>
                      ) : null}
                    </span>
                    {action.recentUrl && onRemoveRecent ? (
                      <button
                        type="button"
                        className="cmdk-remove"
                        aria-label={`Remove ${action.label} from recent websites`}
                        title="Remove from recent websites"
                        onFocus={() => setSelected(index)}
                        onClick={(event) => {
                          event.stopPropagation();
                          removeRecent(action);
                        }}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      <p className="cmdk-foot" id="cmdk-foot">
        <span className="cmdk-hint-keys">
          <kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> run
          {selectedAction?.recentUrl ? (
            <>
              {" "}
              · <kbd>Del</kbd> removes this recent site
            </>
          ) : null}{" "}
          · <kbd>Esc</kbd> close
        </span>
        <span className="cmdk-count">
          {flat.length
            ? `${flat.length} ${query.trim() ? (flat.length === 1 ? "match" : "matches") : flat.length === 1 ? "command" : "commands"}`
            : ""}
        </span>
      </p>
    </dialog>
  );
}
