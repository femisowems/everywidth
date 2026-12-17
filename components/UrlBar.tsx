"use client";

import { useEffect, useState } from "react";
import { encodeShareState } from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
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
  const reloadAll = useEverywidthStore((s) => s.reloadAll);
  const { toast } = useToasts();

  const [input, setInput] = useState("");
  const [error, setError] = useState("");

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

  const copyShareLink = async () => {
    const hash = encodeShareState(toWorkspaceData(useEverywidthStore.getState()));
    const link = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, "", hash);
    const ok = await copyText(link);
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
        <button type="button" className="btn ghost" onClick={copyShareLink}>
          Copy share link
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
          <span className="recent" aria-label="Recent URLs">
            <span>Recent:</span>
            {recent.map((item) => (
              <button key={item} type="button" onClick={() => preview(item)} title={item}>
                {item.replace(/^https?:\/\//, "")}
              </button>
            ))}
          </span>
        )}
      </div>

      <PreviewRouter />

    </section>
  );
}
