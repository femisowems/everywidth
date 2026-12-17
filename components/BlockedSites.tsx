"use client";

import {
  BLOCKED_FIXES,
  BLOCKED_SITES,
  BLOCKED_SITES_CHECKED_AT,
  type BlockedSite,
} from "@/lib/blocked-sites";
import { useEverywidthStore } from "@/lib/store";
import { useCapture } from "./Capture";
import { useToasts } from "./Toasts";

/**
 * "10 websites not working live — and the fixes that make them work"
 * (EOD list, re-verified Dec 17, 2026). Every card routes one-click
 * into the workspace above: Screenshot route (guided tab capture
 * today; server-rendered exact widths once the headless service is
 * configured), Extension route (true live preview via the companion),
 * Guided capture (opens the real site in a new tab and starts the
 * stitch flow), or Open original. Live iframe stays honestly
 * "blocked" — no fake frames.
 */
export function BlockedSites() {
  const { toast } = useToasts();
  const capture = useCapture();

  const scrollToWorkspace = () => {
    document
      .getElementById("router-panel")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const route = (site: BlockedSite, mode: "screenshot" | "extension") => {
    const store = useEverywidthStore.getState();
    store.setPreview("url", site.url);
    store.setRouterMode(mode);
    scrollToWorkspace();
    toast(
      mode === "screenshot"
        ? `${site.host} → Screenshot route. Guided tab capture works today (you scroll the real tab; Everywidth stitches). Server-rendered exact widths need the headless service — service-required, never faked.`
        : `${site.host} → Extension unblock route. Download everywidth-unblock.zip (v0.2.0) in the preview-mode panel, unzip, chrome://extensions → Developer mode → Load unpacked, Check again, then reload frames.`,
    );
  };

  /**
   * One-click guided capture for a blocked site: load it in Screenshot
   * mode, open the real site in its own tab for the user to scroll,
   * then start the guided stitch flow (browser picker → share that
   * tab → scroll → capture next segment → finish → export). This
   * does not live-render the tab inside every device frame.
   */
  const guidedCapture = (site: BlockedSite) => {
    const store = useEverywidthStore.getState();
    store.setPreview("url", site.url);
    store.setRouterMode("screenshot");
    const opened = window.open(site.url, "_blank", "noopener,noreferrer");
    scrollToWorkspace();
    toast(
      opened
        ? `Guided capture for ${site.host}: share the ${site.host} tab you just opened, scroll it yourself one screen at a time, and capture each next segment here. Everywidth stitches one image — it does not live-render that tab in every frame.`
        : `Guided capture for ${site.host}: open ${site.url} in another tab first (popup blocked), then share that tab in the picker and scroll it yourself.`,
    );
    // Let the mode switch settle so capture sees Screenshot mode.
    window.setTimeout(() => capture.captureFullPageFocused(), 60);
  };

  return (
    <section
      className="blocked-sites card"
      id="blocked-fixes"
      aria-labelledby="blocked-fixes-title"
    >
      <span className="pill warn">EOD plan · re-verified {BLOCKED_SITES_CHECKED_AT}</span>
      <h2 id="blocked-fixes-title">
        10 websites not working live — and the fixes that make them work
      </h2>
      <p className="sub">
        <b>The honest headline:</b> github.com, google.com, wakewater.com, youtube.com,
        facebook.com, instagram.com, x.com, linkedin.com, netflix.com and apple.com all
        still send framing-block headers (exact values on each card below).{" "}
        <b>Live iframe cannot be fixed from a normal web page for these sites</b> — the
        browser enforces <span className="mono">X-Frame-Options</span> / CSP{" "}
        <span className="mono">frame-ancestors</span> before any page code runs, and no
        script, service worker or fetch trick overrides it cross-origin. So “working by
        end of day” means each site has a real, labelled route in Everywidth — Screenshot
        visual QA, Extension live unblock, guided capture/export and the blocked popup —
        not fake live frames. One exception proves the rule: wakewater.com is your own
        site, so relaxing its headers (or previewing staging/localhost) makes Live iframe
        work for everyone.
      </p>
      <p className="sub blocked-clarify">
        <b>Two routes, kept unambiguous:</b> <b>#3 Screenshot / headless service</b> is{" "}
        <b>server-rendered at exact device widths — no user scrolling</b>, no tab sharing
        (service pending: <span className="mono">service-required</span>, never faked).{" "}
        <b>#4 Guided tab capture</b> is <b>you scrolling the real tab</b> in another
        tab/window while Everywidth stitches the segments and shows/exports one image —
        it does <b>not</b> live-render that tab inside every device frame simultaneously.
      </p>

      <div className="notice amber blocked-mobile" role="note">
        <span aria-hidden="true">📱</span>
        <p>
          <b>On mobile:</b> <b>Screenshot / headless (#3) works best</b> — the server
          renders exact widths, images land in the frames, and you export/share from
          your phone with no scrolling or tab switching (once the service is
          configured; today it is <span className="mono">service-required</span>).{" "}
          <b>Guided tab capture (#4) is limited on mobile</b> by tab switching and
          display-capture support — desktop Chrome is usually recommended. The{" "}
          <b>Unblock extension (#5) is not available in mobile Chrome/Safari</b>; use
          desktop Chrome/Edge/Brave, or Android Firefox/Kiwi where supported.{" "}
          <b>Live iframe stays blocked</b> on mobile too, while{" "}
          <b>Open original / staging / localhost (#7) works</b> as normal.
        </p>
      </div>

      <h3 className="blocked-subhead">The fixes, in order</h3>
      <ol className="fix-list">
        {BLOCKED_FIXES.map((fix) => (
          <li key={fix.n}>
            <b>
              {fix.n} · {fix.title}
            </b>
            <p>{fix.body}</p>
            <span
              className={
                fix.statusKind === "ok"
                  ? "pill ok"
                  : fix.statusKind === "warn"
                    ? "pill warn"
                    : "pill"
              }
            >
              {fix.status}
            </span>
          </li>
        ))}
      </ol>

      <h3 className="blocked-subhead">Per-site status — the 10 blocked sites</h3>
      <p className="sub">
        Headers re-checked live {BLOCKED_SITES_CHECKED_AT} following redirects. Screenshot
        = guided tab capture today (you scroll the real tab; Everywidth stitches/exports)
        plus the server-rendered headless-service contract for exact widths (no user
        scrolling). Extension = load-unpacked prototype v0.2.0, scoped to Everywidth
        sub-frames; login, consent, bot-check and DRM limits are noted per site and are
        not worked around. Use <b>Screenshot route</b>, <b>Extension route</b> or{" "}
        <b>Guided capture</b> for a one-click jump into that mode in the workspace above.
      </p>
      <div className="status-grid">
        {BLOCKED_SITES.map((site, index) => (
          <article className="status-card" key={site.host}>
            <h4>
              {index + 1}. {site.host}
            </h4>
            <p className="status-hdrs mono">
              X-Frame-Options: {site.xFrameOptions} · frame-ancestors:{" "}
              {site.frameAncestors}
            </p>
            <dl>
              <div>
                <dt>Live iframe</dt>
                <dd>
                  <b>Blocked</b> — browser-enforced; cannot be fixed from a normal web
                  page.
                </dd>
              </div>
              <div>
                <dt>Screenshot</dt>
                <dd>{site.screenshotNote}</dd>
              </div>
              <div>
                <dt>Extension</dt>
                <dd>{site.extensionNote}</dd>
              </div>
              <div>
                <dt>Proxy</dt>
                <dd>{site.proxyNote}</dd>
              </div>
            </dl>
            <div className="status-acts">
              <button
                type="button"
                className="btn small"
                onClick={() => route(site, "screenshot")}
                aria-label={`Screenshot route for ${site.host}: guided tab capture today, server-rendered exact widths when the headless service is configured`}
              >
                Screenshot route
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => route(site, "extension")}
                aria-label={`Extension unblock route for ${site.host}: true live preview via the companion`}
              >
                Extension route
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => guidedCapture(site)}
                aria-label={`Guided capture for ${site.host}: opens the real site in a new tab for you to scroll; Everywidth stitches the segments`}
              >
                Guided capture — you scroll
              </button>
              <a
                className="btn ghost small"
                href={site.url}
                target="_blank"
                rel="noreferrer"
              >
                Open original ↗
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
