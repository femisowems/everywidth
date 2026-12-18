"use client";

import { useEffect, useRef, useState } from "react";
import { encodeShareState } from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import { recentLabel } from "@/lib/palette";
import { normalizeUrl, previewLabel } from "@/lib/url";
import { PreviewRouter } from "./PreviewRouter";
import { copyText, useToasts } from "./Toasts";

/**
 * URL entry: full URLs, bare domains, and localhost dev servers.
 * Includes recent URLs, the demo switch, share-link copying, and honest
 * guidance for sites that block embedding.
 */
export function UrlBar() {
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const recent = useEverywidthStore((s) => s.recent);
  const setPreview = useEverywidthStore((s) => s.setPreview);
  const removeRecent = useEverywidthStore((s) => s.removeRecent);
  const clearRecents = useEverywidthStore((s) => s.clearRecents);
  const reloadAll = useEverywidthStore((s) => s.reloadAll);
  const { toast } = useToasts();

  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  useEffect(() => {
    if (mode === "url") setInput(url);
  }, [mode, url]);

  const preview = (raw: string) => {
    const result = normalizeUrl(raw);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    setInput(result.url);
    setPreview("url", result.url);
    // Silent: the one-line router pill says what happened.
  };

  const removeOneRecent = (item: string, index: number) => {
    removeRecent(item);
    toast("Removed from recent websites.");
    // Keep keyboard place: focus the next chip's ×, else the URL bar.
    requestAnimationFrame(() => {
      const buttons = document.querySelectorAll<HTMLButtonElement>(
        "[data-recent-remove]",
      );
      const next = buttons[Math.min(index, buttons.length - 1)];
      if (next) next.focus();
      else document.getElementById("url-input")?.focus();
    });
  };

  const clearAllRecents = () => {
    clearRecents();
    toast("Recent websites cleared from this browser.");
    document.getElementById("url-input")?.focus();
  };

  const copyShareLink = async () => {
    const hash = encodeShareState(toWorkspaceData(useEverywidthStore.getState()));
    const link = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, "", hash);
    const ok = await copyText(link);
    if (ok) {
      setCopied(true);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2200);
    }
    toast(
      ok
        ? "Share link copied — it restores this exact setup."
        : `Copy this share link: ${link}`,
    );
  };

  return (
    <section className="urlbar" aria-label="Preview target">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          preview(input);
        }}
      >
        <div className="field grow">
          <label htmlFor="url-input">Site to preview</label>
          <input
            id="url-input"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="example.com, https://your-site.com/page, or localhost:5173"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            aria-describedby={error ? "url-error" : "url-hint"}
            aria-invalid={error ? true : undefined}
          />
        </div>
        <button type="submit" className="btn">
          Preview
        </button>
        <button
          type="button"
          className="btn ghost"
          aria-pressed={mode === "demo"}
          onClick={() => {
            setError("");
            setPreview("demo", "");
          }}
        >
          Demo page
        </button>
        <button
          type="button"
          className={`btn ghost share-btn${copied ? " is-copied" : ""}`}
          onClick={copyShareLink}
          aria-label={copied ? "Share link copied" : "Copy share link"}
          title="Copy a link that restores this exact setup — URL, screens and options"
        >
          <span className="share-ico" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          </span>
          <span className="lbl-long">{copied ? "Copied ✓" : "Copy share link"}</span>
          <span className="lbl-short">{copied ? "Copied ✓" : "Share"}</span>
        </button>
      </form>

      {error ? (
        <p id="url-error" role="alert" style={{ color: "var(--red)", fontWeight: 700, margin: "10px 0 0" }}>
          {error}
        </p>
      ) : (
        <p id="url-hint" className="sr-only">
          Enter a full URL, a bare domain, or a localhost address with its port.
        </p>
      )}

      <div className="url-meta">
        <span aria-live="polite">
          Now previewing: <strong>{previewLabel(mode, url)}</strong>
        </span>
        {mode === "url" && url ? (
          <a href={url} target="_blank" rel="noreferrer">
            Open original ↗
          </a>
        ) : null}
        <button type="button" className="mini-btn" onClick={reloadAll}>
          Reload all frames
        </button>
        <span className="spacer" />
        {recent.length > 0 && (
          <span className="recent" aria-label="Recent websites">
            <span>Recent:</span>
            {recent.map((item, index) => (
              <span key={item} className="recent-chip">
                <button
                  type="button"
                  className="recent-open"
                  onClick={() => preview(item)}
                  title={item}
                  aria-label={`Preview recent website ${recentLabel(item)}`}
                >
                  {recentLabel(item)}
                </button>
                <button
                  type="button"
                  className="recent-remove"
                  data-recent-remove
                  onClick={() => removeOneRecent(item, index)}
                  aria-label={`Remove ${recentLabel(item)} from recent websites`}
                  title="Remove from recents"
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="recent-clear"
              onClick={clearAllRecents}
              aria-label="Clear all recent websites"
            >
              Clear all
            </button>
          </span>
        )}
      </div>

      <PreviewRouter />

    </section>
  );
}
