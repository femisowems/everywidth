"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EXTENSION_FILES,
  extensionZipEntries,
  ROUTER_MODES,
  effectiveRouterMode,
  isLocalRouterHost,
  knownVerdict,
  routerModeLabel,
  screenshotContract,
  type RouterVerdict,
} from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { showWhyButtons } from "@/lib/blocked";
import type { RouterMode } from "@/lib/types";
import { createZipBlob } from "@/lib/zip";
import { useCapture } from "./Capture";
import { copyText, useToasts } from "./Toasts";

/**
 * Hybrid preview router panel (see lib/router.ts).
 *
 * Auto route is the default: Live iframe for embeddable / localhost /
 * staging / demo, Screenshot placeholders + guided capture when the
 * header verdict says the site forbids framing. Every mode can be
 * picked explicitly (M cycles); the choice persists and shares —
 * except the experimental proxy gate, which is per-session only.
 */

interface EmbedCheckResponse {
  verdict?: string;
  xFrameOptions?: string | null;
  frameAncestors?: string | null;
  recommendedMode?: string;
  checkedAt?: string;
  message?: string;
}

function downloadBlob(filename: string, blob: Blob) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function downloadText(filename: string, content: string, mime: string) {
  downloadBlob(filename, new Blob([content], { type: mime }));
}

/** One-click zip of the exact prototype files (generated locally). */
function downloadExtensionZip() {
  downloadBlob(
    "everywidth-unblock.zip",
    createZipBlob(extensionZipEntries()),
  );
}

export function PreviewRouter() {
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const setRouterMode = useEverywidthStore((s) => s.setRouterMode);
  const proxyEnabled = useEverywidthStore((s) => s.proxyEnabled);
  const setProxyEnabled = useEverywidthStore((s) => s.setProxyEnabled);
  const verdict = useEverywidthStore((s) => s.routerVerdict);
  const setRouterVerdict = useEverywidthStore((s) => s.setRouterVerdict);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const setExtensionDetected = useEverywidthStore((s) => s.setExtensionDetected);
  const reloadAll = useEverywidthStore((s) => s.reloadAll);
  const openBlockedExplanation = useEverywidthStore((s) => s.openBlockedExplanation);
  const anySlow = useEverywidthStore((s) => s.slowFrameUids.length > 0);
  const headerCheckRequest = useEverywidthStore((s) => s.headerCheckRequest);
  const { toast } = useToasts();
  const capture = useCapture();
  const [checking, setChecking] = useState(false);
  const checkedForRef = useRef<string>("");

  const effective = effectiveRouterMode(routerMode, mode, verdict.status);
  const host = (() => {
    try {
      return url ? new URL(url).hostname : "";
    } catch {
      return "";
    }
  })();

  const checkHeaders = useCallback(
    async (announce: boolean) => {
      const store = useEverywidthStore.getState();
      if (store.mode !== "url" || !store.url) {
        if (announce) toast("Load a URL first — the demo page needs no header check.");
        return;
      }
      let targetHost = "";
      try {
        targetHost = new URL(store.url).hostname;
      } catch {
        /* verdict already unknown */
      }
      if (isLocalRouterHost(targetHost)) {
        if (announce) {
          toast(`${targetHost} is local — Live iframe is the right mode; no server check needed.`);
        }
        return;
      }
      setChecking(true);
      try {
        const response = await fetch(
          `/api/embed-check?url=${encodeURIComponent(store.url)}`,
          { headers: { accept: "application/json" } },
        );
        const data = (await response.json()) as EmbedCheckResponse;
        if (
          data.verdict !== "embeddable" &&
          data.verdict !== "blocked" &&
          data.verdict !== "unknown"
        ) {
          throw new Error(data.message || "bad verdict");
        }
        // The user may have navigated away while checking.
        if (useEverywidthStore.getState().url !== store.url) return;
        const next: RouterVerdict = {
          status: data.verdict,
          source: `live header check · ${data.checkedAt ?? "just now"}`,
          xFrameOptions: data.xFrameOptions ?? "(none)",
          frameAncestors: data.frameAncestors ?? "(none)",
          detail:
            `${targetHost} live check: X-Frame-Options: ${data.xFrameOptions ?? "(none)"}; ` +
            `frame-ancestors: ${data.frameAncestors ?? "(none)"} → ${data.verdict}` +
            (data.recommendedMode
              ? `. Recommended: ${routerModeLabel(data.recommendedMode as RouterMode)}.`
              : "."),
        };
        setRouterVerdict(next);
        // A definite blocked verdict explains itself once per site;
        // a manual check that stays unknown opens the softer copy.
        if (next.status === "blocked") {
          useEverywidthStore.getState().openBlockedExplanation("blocked");
        } else if (next.status === "unknown" && announce) {
          useEverywidthStore.getState().openBlockedExplanation("unknown", true);
        }
        if (announce) {
          const eff = effectiveRouterMode(
            useEverywidthStore.getState().routerMode,
            "url",
            next.status,
          );
          toast(`Header verdict for ${targetHost}: ${next.status} → ${routerModeLabel(eff)}.`);
        }
      } catch {
        if (useEverywidthStore.getState().url !== store.url) return;
        const fallback = knownVerdict(store.url);
        setRouterVerdict(fallback);
        if (fallback.status === "blocked") {
          useEverywidthStore.getState().openBlockedExplanation("blocked");
        }
        if (announce) {
          toast(
            `Header check unavailable — using the verified embed test list verdict: ${fallback.status}.`,
          );
        }
      } finally {
        setChecking(false);
      }
    },
    [setRouterVerdict, toast],
  );

  // Unknown hosts get one automatic live check per URL, so Auto route
  // can route blocked sites to Screenshot without a manual step.
  useEffect(() => {
    if (mode !== "url" || !url) return;
    if (verdict.status !== "unknown") return;
    if (checkedForRef.current === url) return;
    checkedForRef.current = url;
    void checkHeaders(false);
  }, [mode, url, verdict.status, checkHeaders]);

  // Blocked sites explain themselves once per site per session —
  // on preview, on restore, and when a live check turns blocked.
  // Embeddable sites never see the popup; Why? reopens it on demand.
  useEffect(() => {
    if (mode === "url" && url && verdict.status === "blocked") {
      openBlockedExplanation("blocked");
    }
  }, [mode, url, verdict.status, openBlockedExplanation]);

  // The blocked dialog's Check headers action routes through here.
  const lastCheckRequestRef = useRef(0);
  useEffect(() => {
    if (headerCheckRequest === 0) return;
    if (lastCheckRequestRef.current === headerCheckRequest) return;
    lastCheckRequestRef.current = headerCheckRequest;
    void checkHeaders(true);
  }, [headerCheckRequest, checkHeaders]);

  // Everywidth Unblock handshake: the content script announces itself
  // (version only) and answers pings.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { type?: string; version?: string } | null;
      if (data?.type === "everywidth-unblock:ready") {
        setExtensionDetected(true, String(data.version ?? ""));
      }
    };
    window.addEventListener("message", onMessage);
    const datasetVersion = document.documentElement.dataset.everywidthUnblock;
    if (datasetVersion) setExtensionDetected(true, datasetVersion);
    window.postMessage({ type: "everywidth-unblock:ping" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [setExtensionDetected]);

  const pickMode = (next: RouterMode) => {
    setRouterMode(next);
    if (verdict.status === "blocked" && (next === "live" || next === "extension")) {
      // Once-per-site still applies; Why? remains if already explained.
      window.setTimeout(() => openBlockedExplanation("blocked"), 0);
    }
    const eff = effectiveRouterMode(next, mode, verdict.status);
    toast(
      `Preview mode: ${routerModeLabel(next)}${next === "auto" ? ` → ${routerModeLabel(eff)}` : ""}.`,
    );
  };

  const checkExtension = () => {
    const datasetVersion = document.documentElement.dataset.everywidthUnblock;
    if (datasetVersion) setExtensionDetected(true, datasetVersion);
    window.postMessage({ type: "everywidth-unblock:ping" }, "*");
    window.setTimeout(() => {
      const detected = useEverywidthStore.getState().extensionDetected;
      toast(
        detected
          ? "Everywidth Unblock detected — reload frames to preview blocked sites live."
          : "Everywidth Unblock not detected yet — install the prototype, then check again.",
      );
    }, 350);
  };

  const pill =
    verdict.status === "blocked"
      ? { text: `Blocked headers → ${routerModeLabel(effective)}`, className: "pill bad" }
      : verdict.status === "embeddable"
        ? { text: `Embeddable · ${routerModeLabel(effective)}`, className: "pill ok" }
        : verdict.status === "demo"
          ? { text: `Demo · ${routerModeLabel(effective)}`, className: "pill ok" }
          : { text: `Headers unknown · ${routerModeLabel(effective)}`, className: "pill warn" };

  return (
    <div className="router" id="router-panel" aria-labelledby="router-title">
      <div className="router-head">
        <strong id="router-title">Preview mode</strong>
        <span className={pill.className}>{pill.text}</span>
        <span className="router-verdict" role="status" aria-live="polite">
          {verdict.detail} ({verdict.source})
        </span>
        <span className="spacer" />
        {showWhyButtons({ mode, verdict: verdict.status, anySlow }) && (
          <button
            type="button"
            id="blocked-why-btn"
            className="btn ghost small"
            aria-haspopup="dialog"
            aria-label={`Why ${host || "this site"} can't be viewed live here`}
            onClick={() => openBlockedExplanation(verdict.status === "blocked" ? "blocked" : anySlow ? "slow" : "unknown", true)}
          >
            {verdict.status === "blocked" ? "Why can't this be shown?" : "Why might frames be blank?"}
          </button>
        )}
        <button
          type="button"
          className="btn ghost small"
          onClick={() => void checkHeaders(true)}
          disabled={checking}
        >
          {checking ? "Checking…" : "Check headers"}
        </button>
      </div>

      <div className="router-modes" role="group" aria-label="Preview mode router">
        {ROUTER_MODES.map((candidate) => (
          <button
            key={candidate}
            type="button"
            className="chip"
            data-preview-mode={candidate}
            aria-pressed={routerMode === candidate}
            title={
              candidate === "auto"
                ? "Route by header verdict: live when embeddable, screenshot when blocked (M cycles modes)"
                : undefined
            }
            onClick={() => pickMode(candidate)}
          >
            {routerModeLabel(candidate)}
          </button>
        ))}
      </div>

      <div className="router-detail">
        {routerMode === "auto" && (
          <p>
            <b>Auto route → {routerModeLabel(effective)}.</b> Live iframe is the default;
            only a blocked header verdict routes away from it. Pick a mode explicitly to
            override.
          </p>
        )}

        {effective === "live" && (
          <>
            <p>
              <b>Live iframe.</b> Real interactive frames at exact CSS viewports — the right
              mode for embeddable sites, localhost, staging and the demo.
            </p>
            {verdict.status === "blocked" ? (
              <>
                <p>
                  This site&apos;s headers forbid embedding, so live frames will stay blank.
                  Screenshot mode or the Extension companion are the honest routes.
                </p>
                <div className="btnrow">
                  <button type="button" className="btn small" onClick={() => pickMode("screenshot")}>
                    Switch to Screenshot
                  </button>
                  <button type="button" className="btn ghost small" onClick={() => pickMode("extension")}>
                    Try Extension unblock
                  </button>
                </div>
              </>
            ) : (
              <div className="btnrow">
                <button type="button" className="btn ghost small" onClick={reloadAll}>
                  Reload all frames
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => void checkHeaders(true)}
                  disabled={checking}
                >
                  Check headers
                </button>
              </div>
            )}
          </>
        )}

        {effective === "screenshot" && (
          <>
            <p>
              <b>Screenshot mode — two different routes.</b>{" "}
              {mode === "demo"
                ? "The demo page renders directly, so captures here are exact; load a blocked site to see the guided flow. "
                : ""}
              <b>#3 Screenshot / headless service</b> is{" "}
              <b>server-rendered at exact device widths — no user scrolling</b>, no tab
              sharing, and it works best on mobile (images in frames, export/share from
              the phone). That service (<span className="mono">POST /api/screenshot</span>)
              is <b>not configured on this deployment</b> (it answers{" "}
              <span className="mono">service-required</span>), so no image is faked.
            </p>
            <p>
              <b>#4 Guided tab capture</b> works today and is different:{" "}
              <b>you open the real site in another tab/window and scroll it yourself</b>{" "}
              one screen at a time; Everywidth stitches the segments you capture and
              shows/exports one image (PNG / JPG / WebP / PDF), labelled guided. It does{" "}
              <b>not</b> live-render that tab inside every device frame simultaneously —
              frames stay labelled placeholders and the image is at that tab&apos;s own
              size, not exact device viewports. On mobile guided capture is limited by
              tab switching and display-capture support; desktop Chrome is usually
              recommended.
            </p>
            <div className="btnrow">
              {mode === "url" && url && (
                <a className="btn small" href={url} target="_blank" rel="noreferrer">
                  1 · Open original ↗
                </a>
              )}
              <button
                type="button"
                className="btn small"
                onClick={() => capture.captureFullPageFocused()}
              >
                2 · Guided capture — you scroll the real tab
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={async () => {
                  const ok = await copyText(screenshotContract(url));
                  toast(ok ? "Screenshot API contract copied." : screenshotContract(url));
                }}
              >
                Copy screenshot API contract
              </button>
            </div>
          </>
        )}

        {effective === "extension" && (
          <>
            <p>
              <b>Extension unblock.</b> A separate companion install — not part of the web
              page. <b>Everywidth Unblock</b> removes{" "}
              <span className="mono">X-Frame-Options</span> / CSP framing rules locally in
              your browser for <b>any http/https site</b> framed by Everywidth — generic,
              not a 10-site allowlist (the 10 below are only the test matrix) — only for
              sub-frame requests initiated by Everywidth, so blocked sites preview live.
              Top-level browsing is never touched, no credentials are handled, and
              nothing is stripped for other initiators or other people.
            </p>
            <p>
              Status (detection handshake):{" "}
              <b>
                {extensionDetected
                  ? `detected${extensionVersion ? ` · v${extensionVersion}` : ""} — frames should load live.`
                  : "not detected in this browser yet."}
              </b>{" "}
              Header stripping is scoped:{" "}
              <span className="mono">declarativeNetRequest</span> removes{" "}
              <span className="mono">X-Frame-Options</span> /{" "}
              <span className="mono">Content-Security-Policy</span> only for{" "}
              <span className="mono">sub_frame</span> requests initiated by Everywidth
              (production, localhost, 127.0.0.1; add a self-hosted/artifact-preview
              origin to <span className="mono">initiatorDomains</span> + content-script
              matches if needed — Chrome allows no wildcard initiators).
            </p>
            <ol className="ext-steps">
              <li>
                <b>Download everywidth-unblock.zip</b> (v0.2.0) below and unzip it — you
                get one folder with manifest, rules, scripts, popup, options, icons and README.
              </li>
              <li>
                In <b>desktop Chrome</b> open <span className="mono">chrome://extensions</span>,
                enable <b>Developer mode</b> (top right).
              </li>
              <li>
                <b>Load unpacked</b> → choose the unzipped folder. (Edge/Brave: same flow
                via their extensions page. Not available in mobile Chrome/Safari;
                Android Firefox/Kiwi only where supported.)
              </li>
              <li>
                Come back here, tap <b>Check again</b> — status should flip to{" "}
                <b>detected · v0.2.0</b> — then <b>Reload frames</b>.
              </li>
              <li>
                Test the 10 blocked sites from the{" "}
                <a href="#blocked-fixes">per-site cards below</a> (Extension route each):
                github, google, wakewater, youtube, facebook, instagram, x, linkedin,
                netflix, apple. Expect the public page live in frames.
              </li>
            </ol>
            <p>
              Impossible cases (record, don&apos;t work around): login/auth and
              third-party cookies, consent/bot checks, DRM video (Netflix/YouTube
              playback), CSP beyond framing, service workers / strict site policies,
              and mobile browsers (no install in mobile Chrome/Safari). Removing CSP
              wholesale is broad — narrow before any public release. Popup toggles the
              ruleset; options page documents scope/privacy; disable or remove the
              extension to restore normal browser behaviour.
            </p>
            <div className="btnrow">
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  downloadExtensionZip();
                  toast(
                    "everywidth-unblock.zip downloaded — unzip, then chrome://extensions → Developer mode → Load unpacked.",
                  );
                }}
              >
                ⬇ Download everywidth-unblock.zip (v0.2.0)
              </button>
              <button type="button" className="btn ghost small" onClick={checkExtension}>
                Check again (handshake)
              </button>
              <button type="button" className="btn ghost small" onClick={reloadAll}>
                Reload frames
              </button>
              {EXTENSION_FILES.map((file) => (
                <button
                  key={file.filename}
                  type="button"
                  className="btn ghost small"
                  onClick={() => downloadText(file.filename, file.content, file.mime)}
                >
                  {file.filename === "everywidth-unblock-README.md" ? "README" : file.filename}
                </button>
              ))}
            </div>
          </>
        )}

        {effective === "proxy" && (
          <>
            <p>
              <b>Proxy · experimental.</b> A server proxy could fetch a public page, strip
              framing headers and rewrite asset URLs — and would break on auth, cookies,
              checkout, WebSockets and bot checks, while creating an abuse and SSRF surface.
              Everywidth therefore ships <b>no open public proxy</b>
              {host ? (
                <>
                  {" "}
                  for {host} or anyone else
                </>
              ) : null}
              .
            </p>
            <label className="proxy-gate">
              <input
                type="checkbox"
                id="proxy-gate"
                checked={proxyEnabled}
                onChange={(event) => {
                  setProxyEnabled(event.target.checked);
                  toast(
                    event.target.checked
                      ? "Experimental proxy gate enabled for this session — endpoint required, no open proxy is run here."
                      : "Experimental proxy gate off.",
                  );
                }}
              />
              <span>
                Enable experimental proxy for this session only. I understand it needs a
                strict allowlist, SSRF guards, timeouts and size caps, forwards no cookies
                or credentials, and is not run on this deployment — frames will show the
                endpoint-required state.
              </span>
            </label>
            <div className="btnrow">
              <button type="button" className="btn ghost small" onClick={() => pickMode("screenshot")}>
                Use Screenshot instead
              </button>
              <button type="button" className="btn ghost small" onClick={() => pickMode("extension")}>
                Use Extension unblock
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
