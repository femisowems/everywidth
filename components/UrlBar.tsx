"use client";

import { useEffect, useState } from "react";
import { encodeShareState } from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import { normalizeUrl, previewLabel } from "@/lib/url";
import { effectiveRouterMode, knownVerdict, routerModeLabel } from "@/lib/router";
import { showWhyButtons } from "@/lib/blocked";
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
  const verdictStatus = useEverywidthStore((s) => s.routerVerdict.status);
  const anySlow = useEverywidthStore((s) => s.slowFrameUids.length > 0);
  const openBlockedExplanation = useEverywidthStore((s) => s.openBlockedExplanation);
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
    const verdict = knownVerdict(result.url);
    const routerMode = useEverywidthStore.getState().routerMode;
    const effective = effectiveRouterMode(routerMode, "url", verdict.status);
    toast(
      result.isLocal
        ? `Previewing ${result.host} — your dev server, at every width.`
        : effective === "screenshot"
          ? `${result.host} blocks embedding — routed to Screenshot mode (guided tab capture ready: you scroll the real tab).`
          : effective === "proxy"
            ? `${result.host} · Proxy experimental is gated — frames show the gate, not a fake preview.`
            : `Previewing ${result.host} at every width (${routerModeLabel(effective)}).`,
    );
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
            toast("Built-in demo page loaded — genuinely responsive, no network needed.");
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

      {mode === "url" && (
        <div className="notice amber">
          <span aria-hidden="true">⚠</span>
          <p>
            <b>Blank frames?</b> Some sites send <span className="mono">X-Frame-Options</span> or a CSP{" "}
            <span className="mono">frame-ancestors</span> rule that forbids embedding in any other page — no
            website can override that browser security rule from a normal web page. Use “Open original”,
            preview a staging or localhost copy, or relax the header on your own dev server. The
            preview-mode router above handles this honestly: <b>Auto route</b> sends blocked sites to{" "}
            <b>Screenshot</b> mode (server-rendered exact widths once the headless service
            is configured — no user scrolling, best on mobile; guided tab capture today,
            where you scroll the real tab in another tab/window and Everywidth stitches —
            not live in every frame, and limited on mobile), <b>Extension unblock</b>{" "}
            strips those headers locally in your own browser if you install the companion
            (not in mobile Chrome/Safari), and <b>Proxy</b> stays experimental and off by
            default. <a href="#blocked-fixes">10 blocked sites · fixes &amp; mobile guidance</a>. Everywidth labels slow-or-blocked frames instead of faking a preview,
            explains why in a popup once per site, and keeps a <b>Why?</b> button on each
            affected frame to reopen that explanation.
            {showWhyButtons({ mode, verdict: verdictStatus, anySlow }) && (
              <>
                {" "}
                <button
                  type="button"
                  className="mini-btn"
                  aria-haspopup="dialog"
                  onClick={() =>
                    openBlockedExplanation(
                      verdictStatus === "blocked" ? "blocked" : anySlow ? "slow" : "unknown",
                      true,
                    )
                  }
                >
                  Why can&apos;t it be shown?
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </section>
  );
}
