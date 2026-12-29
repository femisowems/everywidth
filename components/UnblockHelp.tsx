"use client";

import { useState } from "react";
import { EXTENSION_FILES, extensionZipEntries } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { createZipBlob } from "@/lib/zip";
import { probeExtensionVersion } from "@/lib/extension-capture";
import {
  extensionCaptureSupported,
  extensionUpdateAdvice,
  extensionUpdateMessage,
  EXTENSION_RELEASE_URL,
} from "@/lib/capture";

function downloadBlob(filename: string, blob: Blob) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

const SURFACES = [
  {
    id: "popup",
    label: "Popup",
    caption:
      "Popup: the front door. It reads only the active tab's URL on your click, previews it at every width, opens the side panel, screenshots, or pauses unblock. Paste any URL (localhost included) to preview something else. Since v0.3.12 it also checks for updates (at most once a day, opt-out in Settings): a newer release shows a banner + ! toolbar badge with direct release/zip links, Dismiss this version and Remind me in 7 days — manual install only, never auto-installed. Daily chrome.alarms check plus Check for updates in the popup, options and capture page; opt-out in Settings.",
  },
  {
    id: "panel",
    label: "Side panel",
    caption:
      "Side panel: one width at a time beside the real tab, following tab switches while open. Unblock scope is tied to the panel and drops when it closes — nothing lingers in normal browsing.",
  },
  {
    id: "workspace",
    label: "Workspace",
    caption:
      "Workspace: the full standalone preview tab — presets, custom widths, rotate, sync scroll, capture and share/export, with exact CSS viewports scaled to fit. This is what Alt+Shift+E opens.",
  },
  {
    id: "sweep",
    label: "Sweep + capture",
    caption:
      "Sweep + capture: drag or play 320 → 1920 to find the breaking width, pin it as a frame, then screenshot visible or full-page and export PNG / copy a QA checklist.",
  },
] as const;

const FEATURES: [string, string, string][] = [
  [
    "1 · Preview current tab at every width",
    "Popup, right-click page/link (“Preview this page/link at every width”) and Alt+Shift+E open the standalone workspace (preview.html) with exact-viewport frames for the current tab or any pasted URL. No Everywidth tab needed — this is the standalone core.",
    "In zip v0.3.0, carried in v0.3.12",
  ],
  [
    "2 · Side panel quick check",
    "Alt+Shift+W opens a panel beside the real tab: 360/393/768/1024/1280 widths, follows tab switches (pausable), reload, screenshot, jump to the full workspace. Scope drops when the panel closes.",
    "In zip v0.3.0, carried in v0.3.12",
  ],
  [
    "3 · Presets, custom widths & breakpoint sweep",
    "Core trio / Launch check / Mobile only / Tablet + desktop / Breakpoint edges, custom 240–2560px frames, rotate, remove — plus a 320→1920 sweep slider with play and pin-this-width, mirroring the web workspace.",
    "In zip v0.3.0, carried in v0.3.12",
  ],
  [
    "4 · Sync scroll",
    "Mirrors scroll position across frames via a relay in the background worker. Scripting is included in v0.3.12 so Scroll together and full-page capture can scroll the exact frame. Best-effort: some sites refuse injection.",
    "In zip · optional permission",
  ],
  [
    "5 · Screenshots — visible + full-page",
    "Visible-area capture of the tab or workspace, and full-page scroll-and-stitch. In Everywidth, v0.3.12 captures a device silently — no screen-share prompt — and crops in the extension; full page scrolls that exact frame and restores scroll. A visible result can download as a plain screenshot or a device mockup; a full-page result stays plain. Either can open the ✏️ Edit image editor (text, crop, shapes, blur/redact, pins); Save & close (⌘S / Ctrl+S) keeps the edits on the capture — an Edits saved ✓ pill shows while editing, Download edited is available without closing, preview/Copy edited use them after, reopening restores them, and only Discard edits removes them. (Pre-v0.3.10 installs lose edits on close — update first.) Download PNG or copy image.",
    "In zip v0.3.0, carried in v0.3.12",
  ],
  [
    "6 · Privacy pack — same-profile session controls",
    "Session warning badge (known account sites + opt-in cookie-presence check, values never read), cookie-free preview frames, per-site allowlist, Incognito preview, clear site data (confirmed, profile-wide), and a profile-wide third-party-cookie toggle. Details below — this answers “why am I logged into Google in the MacBook frame?”",
    "In zip v0.3.0, carried in v0.3.12",
  ],
  [
    "7 · Share/export + settings & privacy centre",
    "Copy a web-app link with the same URL/widths, copy a Markdown QA checklist, export setup/settings JSON. Options page: default preset, theme, unblock on/off, opt-in recents (off by default, local only), clear stored data, permissions justified in plain language.",
    "In zip v0.3.0, carried in v0.3.12",
  ],
];

/**
 * Help-page content: install the standalone
 * extension once, then blocked sites just load live — here and in any
 * tab. Also explains why the workspace used to look busy, what
 * standalone required, the 7 new features, and the same-profile
 * session answer (frames are viewport sizes in your Chrome profile,
 * not an isolated device).
 */
export function UnblockHelp() {
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const setExtensionDetected = useEverywidthStore((s) => s.setExtensionDetected);
  const [surface, setSurface] = useState<(typeof SURFACES)[number]["id"]>("popup");
  const [sweep, setSweep] = useState(768);

  const checkAgain = () => {
    void probeExtensionVersion().then((version) =>
      setExtensionDetected(Boolean(version), version),
    );
  };

  const downloadZip = () =>
    downloadBlob("everywidth-unblock.zip", createZipBlob(extensionZipEntries()));

  const docButtons = (
    <>
      {EXTENSION_FILES.filter((file) =>
        ["README.md", "PRIVACY.md", "CHANGELOG.md"].includes(file.filename),
      ).map((file) => (
        <button
          key={file.filename}
          type="button"
          className="btn ghost small"
          onClick={() =>
            downloadBlob(file.filename, new Blob([file.content], { type: file.mime }))
          }
        >
          {file.filename.replace(".md", "")}
        </button>
      ))}
    </>
  );

  return (
    <>
      <section className="unblock-install" id="install" aria-labelledby="unblock-help-title">
        <h2 id="unblock-help-title">
          Everywidth — Preview &amp; Unblock v0.3.12 (standalone) — install once, then it
          just works
        </h2>
        <p role="status">
          {extensionDetected ? (
            <>
              <b>
                Detected{extensionVersion ? ` · v${extensionVersion}` : ""}
                {extensionUpdateAdvice(extensionVersion) === "current"
                  ? " — you are done."
                  : " — please update below."}
              </b>{" "}
              Blocked sites load live automatically; the workspace just shows a small
              “Unblock on” pill. {!extensionCaptureSupported(extensionVersion)
                ? "This copy is too old for silent Capture and has no ✏️ Edit image editor: update to v0.3.12 below (replace the permanent folder, reload the extension, then reload this tab if it was already open). Editor edits won't save on close until v0.3.10+; v0.3.11 added explicit Save & close (⌘S / Ctrl+S) and v0.3.12 adds the update checker. Capture will ask you to update first — it will not start Chrome tab sharing unless you explicitly choose it."
                : extensionUpdateAdvice(extensionVersion) !== "current"
                  ? <>
                      <b>⚠ {extensionUpdateMessage(extensionVersion)}</b>{" "}
                      Download v0.3.12 below (replace the permanent folder,
                      reload the extension, then reload this tab), or get it
                      from the{" "}
                      <a href={EXTENSION_RELEASE_URL} target="_blank" rel="noopener noreferrer">
                        GitHub Release v0.3.12 ↗
                      </a>
                      . Device Capture stays silent either way — no
                      screen-share prompt.
                    </>
                  : "Device Capture is silent too — no screen-share prompt — ✏️ Edit image with Save & close (⌘S / Ctrl+S) is on every capture result, and the popup/capture page check for updates (banner/badge, dismiss/remind later, manual install only)." }
            </>
          ) : (
            <>
              <b>Not detected in this browser yet.</b> Install it once (below) and
              blocked sites preview live with no popups or confirmations.
            </>
          )}
        </p>
        <ol>
          <li>
            <b>Download everywidth-unblock.zip</b> below and unzip it into a{" "}
            <b>permanent folder</b> — e.g.{" "}
            <span className="mono">Documents/Everywidth Unblock</span>. Chrome runs a
            load-unpacked extension from that folder, so{" "}
            <b>don&apos;t delete or move it afterwards</b> (deleting it from Downloads
            breaks the extension).
          </li>
          <li>
            Open <span className="mono">chrome://extensions</span>, turn on{" "}
            <b>Developer mode</b>, choose <b>Load unpacked</b> and pick that permanent
            folder (Edge/Brave: same flow; not available in mobile Chrome/Safari).
          </li>
          <li>
            That is it. <b>Standalone:</b> click the Everywidth toolbar icon on any page
            (or right-click → <b>Preview this page at every width</b>, or{" "}
            <span className="mono">Alt+Shift+E</span>) — no Everywidth tab needed.{" "}
            <b>Here:</b> reload and Auto detects it silently; blocked sites load live on
            their own, just a small “Unblock on” pill.
          </li>
        </ol>
        <div className="btnrow">
          <button type="button" className="btn small" onClick={downloadZip}>
            ⬇ Download Everywidth — Preview &amp; Unblock v0.3.12 (.zip)
          </button>
          <a
            className="btn ghost small"
            href="https://github.com/femisowems/everywidth/releases/tag/v0.3.12"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub Release v0.3.12 ↗
          </a>
          <button type="button" className="btn ghost small" onClick={checkAgain}>
            Check again
          </button>
          {docButtons}
        </div>
        <p>
          <b>Why did this used to look so busy?</b> Some sites send{" "}
          <span className="mono">X-Frame-Options</span> / CSP{" "}
          <span className="mono">frame-ancestors</span> headers that forbid embedding,
          and the browser enforces that before any web page code runs — a normal page
          cannot override it, so Everywidth had to explain itself instead of showing
          blank frames. The confirmations were doing three jobs: proving the extension
          was really installed (the detection handshake), showing exactly what it strips
          and where (only sub-frames inside Everywidth surfaces; top-level browsing
          untouched), and being honest about what still cannot work (login/cookies, bot
          checks, DRM, mobile browsers). None of that needs to be on screen every time:
          the handshake now proves it silently, and the explanations live here in Help.
          The only confirmations left are the ones Chrome itself requires — installing
          the extension and granting its permission. Capture used the tab-share
          prompt because a web page cannot screenshot a cross-origin frame; v0.3.12
          moves that job into the extension, so the prompt is gone when it is
          detected. Guided capture remains the no-extension fallback. Without the extension, a small <b>Why?</b> button
          explains a blocked site instead of a popup interrupting you.
        </p>
        <p>
          Unblock is generic — it strips framing headers locally for{" "}
          <b>any http/https site</b> framed by Everywidth (web app, standalone workspace
          or side panel), not just the 10 test sites below. New in v0.3.1: it can also
          work quietly inside{" "}
          <b>other preview tools you explicitly enable</b> — e.g.{" "}
          <a href="https://responsivetesttool.com/" target="_blank" rel="noopener noreferrer">
            responsivetesttool.com
          </a>{" "}
          — with no UI injected there (
          <a href="#other-preview-tools">how, and what “hidden” can’t mean ↓</a>).
          Standalone scope is
          session-only: close the workspace/panel and the rule is gone. Disable or
          remove it anytime at <span className="mono">chrome://extensions</span> to
          restore normal browser behaviour.{" "}
          <a href="#standalone-extension">Standalone plan + 7 new features ↓</a>
        </p>
        <p>
          <b>Scroll together</b> (v0.3.3): in the side panel and standalone
          workspace, scrolling the preview scrolls the real tab — and scrolling
          the real tab scrolls the preview — proportionally, by percent of page
          height. v0.3.3 also ships the redesigned toolbar popup (one primary
          Preview action, footer always visible) and fixes full-page capture
          showing a stale previous site: capture is bound to the exact tab at
          click, and tall pages downscale instead of cropping.
        </p>
      </section>

      <article className="standalone" id="standalone-extension">
        <span className="pill ok">Standalone v0.3.12 · in the zip now</span>
        <h3>Making the plugin standalone — what it took, and 7 new features</h3>
        <p className="sub">
          <b>Short answer: yes, and v0.3.12 in the download above already is
          standalone.</b> v0.2.0 was a companion: it only stripped framing headers for
          frames this web page created, so without an Everywidth tab it did nothing.
          Standalone needed three things the companion never had: <b>its own surfaces</b>{" "}
          (popup, side panel, preview workspace inside the extension),{" "}
          <b>its own unblock scope</b> (a session rule tied to the open surface, since
          extension pages have no Everywidth initiator domain), and{" "}
          <b>its own entry points</b> (toolbar, right-click, keyboard) so the current tab
          can be previewed where you already are. The web app keeps working exactly as
          before — Auto still detects it silently, one quiet pill, no confirmations.
        </p>

        <div className="sa-tabs" role="group" aria-label="Standalone surface mockups">
          {SURFACES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="chip"
              aria-pressed={surface === item.id}
              onClick={() => setSurface(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="sa-mock">
          <div className={`sa-surface${surface === "popup" ? " active" : ""}`}>
            <h4>Toolbar popup</h4>
            <p>Current tab, one tap to every width.</p>
            <span className="pill ok">● Unblock on</span>{" "}
            <span className="pill warn">⚠ Same profile · may be logged in</span>{" "}
            <span className="pill">v0.3.12</span>
            <div className="sa-update-banner" role="note" aria-label="Update checker mockup">
              <b>⬆ Update available v0.3.13 — you&apos;re on v0.3.12.</b>
              <span>
                Manual install: download the zip, replace your permanent
                folder&apos;s contents, reload at chrome://extensions — never
                auto-installed.
              </span>
              <span className="sa-update-actions">
                <span className="sa-btn primary">Download v0.3.13 zip ↓</span>
                <span className="sa-btn">Release notes ↗</span>
                <span className="sa-btn">Remind me in 7 days</span>
                <span className="sa-btn">Dismiss this version</span>
              </span>
            </div>
            <span className="sa-btn primary">Preview this page at every width</span>
            <div className="sa-grid2">
              <span className="sa-btn">Side panel</span>
              <span className="sa-btn">Settings</span>
              <span className="sa-btn">Screenshot tab</span>
              <span className="sa-btn">Full-page shot</span>
            </div>
            <p style={{ marginTop: 9 }}>
              Right-click page/link and <span className="mono">Alt+Shift+E</span> do the
              same. <b>Check for updates</b> sits in the popup footer (also
              in options and on the capture page); a daily check runs on
              its own, and a newer release puts a <b>! badge</b> on the
              toolbar icon until you update, dismiss that version, or
              snooze it for 7 days. Opt out in Settings.
            </p>
          </div>
          <div className={`sa-surface${surface === "panel" ? " active" : ""}`}>
            <h4>Side panel · Alt+Shift+W</h4>
            <p>Quick check beside the real tab; follows tab switches.</p>
            <div className="chiprow">
              <span className="chip" aria-pressed={false}>360px</span>
              <span className="chip" aria-pressed>393px</span>
              <span className="chip" aria-pressed={false}>768px</span>
            </div>
            <div className="sa-frames" style={{ marginTop: 10 }}>
              <div className="sa-frame phone"><b>393 × 852</b><i /><i /><i /></div>
            </div>
            <span className="sa-btn primary">Open full workspace</span>
          </div>
          <div className={`sa-surface${surface === "workspace" ? " active" : ""}`}>
            <h4>Standalone workspace</h4>
            <p>Exact CSS viewports, presets, custom widths, rotate — in a tab the extension owns.</p>
            <div className="sa-frames">
              <div className="sa-frame phone"><b>375</b><i /><i /><i /></div>
              <div className="sa-frame tablet"><b>768</b><i /><i /><i /></div>
              <div className="sa-frame desk"><b>1440</b><i /><i /><i /></div>
            </div>
            <span className="sa-btn">Sync scroll · Capture PNG · Copy QA checklist</span>
          </div>
          <div className={`sa-surface${surface === "sweep" ? " active" : ""}`}>
            <h4>Sweep + capture</h4>
            <p>320 → 1920 play/slider, pin the breaking width; visible + full-page screenshots.</p>
            <div className="sa-frames">
              <div className="sa-frame tablet">
                <b>
                  {sweep}px · {sweep < 640 ? "phone" : sweep < 1024 ? "tablet" : "desktop"}{" "}
                  range
                </b>
                <i /><i /><i />
              </div>
            </div>
            <input
              type="range"
              min={320}
              max={1920}
              step={1}
              value={sweep}
              aria-label="Mock sweep width"
              style={{ width: "100%", marginTop: 10 }}
              onChange={(event) => setSweep(Number(event.target.value))}
            />
            <span className="sa-btn primary">Pin this width as a frame</span>
          </div>
        </div>
        <p className="sa-cap" role="status">
          {SURFACES.find((item) => item.id === surface)?.caption}
        </p>

        <h4 className="standalone-subhead">
          The 7 new features — implemented in v0.3.0, carried in the v0.3.12 zip
        </h4>
        <ol className="fix-list">
          {FEATURES.map(([title, body, status]) => (
            <li key={title}>
              <b>{title}</b>
              <p>{body}</p>
              <span className="pill ok">{status}</span>
            </li>
          ))}
        </ol>

        <div className="notice amber" id="standalone-privacy">
          <span aria-hidden="true">⚠</span>
          <p>
            <b>“Are these devices a reflection of my actual profile? I shouldn&apos;t be
            logged into Google…”</b> — Yes, in the way that matters:{" "}
            <b>frames are viewport sizes inside your same Chrome profile, not an isolated
            device, browser or account.</b> The “MacBook” is a 1512px-wide frame in your
            browser; if Chrome sends cookies in that framed context (your
            third-party-cookie settings, site exceptions, or partitioned storage), Google
            sees your existing session and shows your avatar. Everywidth itself cannot
            read cross-origin frame content, cookie values or credentials, and never
            handles sign-in — but{" "}
            <b>screenshots/captures can include logged-in account UI, so check before
            sharing</b>. The workspace now shows a small{" "}
            <b>⚠ Same profile · may be logged in</b> pill on account sites. Clean-view
            options, strongest first: <b>separate Chrome profile / Guest window</b>{" "}
            (fully separate cookie jar) → <b>Incognito preview</b> in the extension (allow
            it in Incognito once) → <b>cookie-free preview frames</b> (strips
            Cookie/Set-Cookie inside preview frames only; normal tabs unaffected) →{" "}
            <b>clear site data</b> for the host (logs it out profile-wide — confirmed,
            never silent) → <b>block third-party cookies</b> profile-wide (
            <span className="mono">chrome://settings/cookies</span> or the extension
            Settings toggle). The extension also adds a <b>per-site allowlist</b> and an
            opt-in <b>session badge</b> that reports cookie presence only — values are
            never read, shown or stored.
          </p>
        </div>

        <div className="standalone-cols">
          <div>
            <h4 className="standalone-subhead">What standalone required (architecture)</h4>
            <ul className="research-list">
              <li>
                <b>Own surfaces:</b> <span className="mono">popup.html</span>,{" "}
                <span className="mono">sidepanel.html</span>,{" "}
                <span className="mono">preview.html</span>,{" "}
                <span className="mono">options.html</span>,{" "}
                <span className="mono">capture.html</span> + shared{" "}
                <span className="mono">devices.js</span>/<span className="mono">ew.css</span>{" "}
                (system fonts, no remote code — store-clean).
              </li>
              <li>
                <b>Own unblock scope:</b> extension pages aren&apos;t initiated by
                everywidth.starterdev.com (or the everywidth-xi.vercel.app fallback), so a static rule can&apos;t cover them. While a
                workspace/panel is open, the background worker holds a{" "}
                <span className="mono">declarativeNetRequest</span> <b>session rule</b>{" "}
                (sub-frames in that tab / initiated by this extension) and removes it when
                the surface closes — proven by a port the surface holds open. The web app
                is covered by a <b>dynamic rule</b> the background worker manages, so the
                allowlist and cookie-free settings apply there too — no static rule
                bypasses them (<span className="mono">rules.json</span> in the package
                documents its shape). Top-level browsing untouched either way.
              </li>
              <li>
                <b>Entry points:</b> <span className="mono">contextMenus</span> (page +
                link), <span className="mono">commands</span> (
                <span className="mono">Alt+Shift+E/W</span>),{" "}
                <span className="mono">sidePanel</span> (Chrome 114+ floor),{" "}
                <span className="mono">activeTab</span> for the current URL on your gesture.
              </li>
              <li>
                <b>Honest ceiling stays:</b> CSP removal is wholesale (Chrome rules remove
                a header, they can&apos;t edit one directive out) — hence session/surface
                scope + pause toggle. Login/cookies, bot checks, DRM, service workers and
                mobile browsers still refuse; no credentials handled, ever.
              </li>
            </ul>
          </div>
          <div>
            <h4 className="standalone-subhead">Permissions — each one justified</h4>
            <table className="sa-table">
              <tbody>
                <tr><th>Permission</th><th>Why</th></tr>
                <tr>
                  <td><span className="mono">declarativeNetRequest</span> + host <span className="mono">&lt;all_urls&gt;</span></td>
                  <td>Strip framing headers for any site you preview; rule conditions narrow it to Everywidth frames only.</td>
                </tr>
                <tr>
                  <td><span className="mono">activeTab</span></td>
                  <td>Current tab URL on your click/menu/shortcut.</td>
                </tr>
                <tr>
                  <td><span className="mono">contextMenus</span> · commands</td>
                  <td>Right-click preview, <span className="mono">Alt+Shift+E/W</span>.</td>
                </tr>
                <tr>
                  <td><span className="mono">sidePanel</span> · <span className="mono">storage</span></td>
                  <td>Quick-check panel; settings (local) + capture (session).</td>
                </tr>
                <tr>
                  <td><span className="mono">alarms</span></td>
                  <td>Daily update check timer (v0.3.12). The GitHub latest-release request itself rides the existing host access above — no new host permission.</td>
                </tr>
                <tr>
                  <td><span className="mono">scripting</span></td>
                  <td>Scroll together, sync scroll, and full-page capture scrolling the exact frame/tab.</td>
                </tr>
                <tr>
                  <td><span className="mono">cookies</span> · <span className="mono">browsingData</span> · <span className="mono">privacy</span> (optional)</td>
                  <td>Privacy pack, click-only: cookie-presence badge (values never read), clear site data for a confirmed host, profile-wide third-party-cookie toggle.</td>
                </tr>
              </tbody>
            </table>
            <p className="sub">
              No analytics, no accounts. The only network call of our own is
              the daily update check to GitHub&apos;s latest-release API
              (credentials omitted, no identifiers, opt-out in Settings).
              URLs stored only with recents opted in. Full text ships as{" "}
              <span className="mono">PRIVACY.md</span> in the zip.
            </p>
          </div>
        </div>

        <h4 className="standalone-subhead">
          Still needed before a public / store release
        </h4>
        <ul className="research-list">
          <li>
            <b>Real-browser pass (next step, needs your Chrome):</b> load unpacked in
            Chrome + Edge + Brave, run the 10-site matrix standalone (right-click →
            Preview on each), verify side-panel scoping, sync scroll and both captures.
            This package is built and syntax/manifest-checked here; it has not been
            loaded in a real browser or store-reviewed yet — that check is deliberately
            not faked.
          </li>
          <li>
            <b>Chrome Web Store:</b> developer account, single-purpose listing
            (“responsive preview”), the permission justifications above, hosted
            privacy-policy URL (publish <span className="mono">PRIVACY.md</span>),
            data-use disclosures (no collection), 1280×800 screenshots of
            popup/workspace/panel, reviewer test instructions, staged rollout. Expect
            scrutiny on <span className="mono">&lt;all_urls&gt;</span> + header removal —
            session/surface scoping and the pause toggle are the answer; keep them.
          </li>
          <li>
            <b>Edge / Brave / Firefox:</b> Edge Add-ons takes the same Chromium package
            under a separate listing/review; Brave installs from the Chrome Web Store
            listing. Firefox needs its own build —{" "}
            <span className="mono">sidebar_action</span> instead of{" "}
            <span className="mono">sidePanel</span>, event-page background,{" "}
            <span className="mono">browser_specific_settings.gecko.id</span>, AMO signing,
            and a <span className="mono">declarativeNetRequest</span> support check
            (possible <span className="mono">webRequest</span> fallback). Mobile
            Chrome/Safari: still no.
          </li>
          <li>
            <b>Update &amp; versioning:</b> semver in{" "}
            <span className="mono">manifest.json</span> +{" "}
            <span className="mono">CHANGELOG.md</span> every release (both in the zip),
            store auto-update for store installs, manual folder-replace + reload for
            unpacked (settings survive), tagged release zip with checksum, never reuse a
            version number.
          </li>
        </ul>
        <div className="btnrow">
          <button type="button" className="btn small" onClick={downloadZip}>
            ⬇ Download Everywidth — Preview &amp; Unblock v0.3.12 (.zip)
          </button>
          {docButtons}
        </div>
        <p className="sub" style={{ marginTop: 10 }}>
          <b>Try it:</b> unzip, load unpacked, open github.com, press{" "}
          <span className="mono">Alt+Shift+E</span> — it should preview live at every
          width with no Everywidth tab open. Then{" "}
          <span className="mono">Alt+Shift+W</span> for the side panel. Tell us which of
          the 10 load standalone and which still refuse (login/DRM walls are expected on
          some).
        </p>
      </article>

      <article className="standalone" id="other-preview-tools">
        <span className="pill ok">Top presets since v0.3.4 · opt-in · quiet, not hidden</span>
        <h3>Use Unblock with Screenfly, responsivetesttool.com — or any preview tool — quietly</h3>
        <p className="sub">
          <b>Yes — generically, and only when you enable it.</b> Extension Settings
          gains an <b>Other preview tools</b> origin list, prefilled with the
          top presets — <span className="mono">screenfly.org</span>,{" "}
          <span className="mono">responsivetesttool.com</span>,{" "}
          <span className="mono">amiresponsive.co.uk</span>,{" "}
          <span className="mono">mobileviewer.io</span>,{" "}
          <span className="mono">toolgrid.io</span> and{" "}
          <span className="mono">stylizecode.com</span> (each checked live
          Dec 17, 2026: its preview iframe is initiated by that domain;
          subdomains count) — and <b>off by default</b> (the prefill does
          nothing until you tick it; updating never expands a list you
          already saved — <b>Add top presets</b> in Settings merges them
          in). Enable
          it, save, reload that tool’s tab, and header-blocked sites should load live
          in its device frames — the same local header stripping, scoped to sub-frames{" "}
          <b>initiated by</b> the origins you list. Any preview-tool origin works the
          same way; nothing is hard-coded to one site. Pause unblock, the per-site
          allowlist and cookie-free preview frames still apply, top-level browsing is
          untouched, and no credentials are handled.
        </p>
        <ol>
          <li>
            Install/update the v0.3.12 zip above (replace the unpacked folder, then
            reload it at <span className="mono">chrome://extensions</span> — settings
            survive).
          </li>
          <li>
            Open extension <b>Settings</b> →{" "}
            <b>Other preview tools — quiet unblock (opt-in)</b> → tick{" "}
            <b>Unblock frames initiated by these preview-tool origins</b> (keep
            the presets, trim them, or add your own origins, one per line) →{" "}
            <b>Save</b>.
          </li>
          <li>
            Reload{" "}
            <a href="https://responsivetesttool.com/" target="_blank" rel="noopener noreferrer">
              responsivetesttool.com
            </a>
            , paste a header-blocked URL there, and check its frames. Login/cookie,
            consent/bot-check and DRM refusals can still apply, exactly as in
            Everywidth.
          </li>
        </ol>
        <h4 className="standalone-subhead">Quiet there, not hidden — honestly</h4>
        <ul className="research-list">
          <li>
            <b>No UI injection:</b> no content script runs on that site (the manifest
            matches only Everywidth/localhost), so no DOM changes, badge, popup, toast
            or confirmation appears on its pages — just a{" "}
            <span className="mono">declarativeNetRequest</span> rule removing framing
            headers for sub-frames that origin initiates.
          </li>
          <li>
            <b>Not hidden:</b> the extension is listed in{" "}
            <span className="mono">chrome://extensions</span> with its toolbar icon and
            permissions, enabled origins are listed in Settings, and header stripping
            is inferable from network behaviour. Everywidth does not disguise itself
            or handle credentials to make involvement undetectable. Only add preview
            tools you trust — CSP removal is wholesale for frames that origin
            initiates.
          </li>
        </ul>
        <h4 className="standalone-subhead">
          Tested Dec 17, 2026 — mocked Chrome rules 51/51, live baseline blocked
        </h4>
        <ul className="research-list">
          <li>
            <b>Rule logic (51/51 checks):</b> the shipped{" "}
            <span className="mono">background.js</span>/
            <span className="mono">devices.js</span>/
            <span className="mono">manifest.json</span> loaded in Node with mocked{" "}
            <span className="mono">chrome.*</span> APIs — origin normalization, dynamic
            rule 2002 (<span className="mono">sub_frame</span> only,{" "}
            <span className="mono">initiatorDomains</span> = enabled origins, strips
            X-Frame-Options/CSP/CSP-report-only, stale-rule removal, pause/empty/
            allowlist/cookie-free behaviour), no injection, permissions unchanged, and
            a simulated blocked github.com frame matching only when initiated by the
            enabled origin.
          </li>
          <li>
            <b>Live baseline (without Unblock):</b> responsivetesttool.com previews in
            a single 1024×600 sub-frame; GitHub (“refused to connect”,{" "}
            <span className="mono">X-Frame-Options: deny</span>,{" "}
            <span className="mono">frame-ancestors ’none’</span>) and Apple (
            <span className="mono">SAMEORIGIN</span>) are blocked there today — exactly
            the request shape rule 2002 targets.
          </li>
          <li>
            <b>Presets checked Dec 17, 2026:</b> Screenfly and
            responsivetesttool.com confirmed live with Unblock on (Screenfly
            needs the full <span className="mono">https://</span> URL —{" "}
            <span className="mono">http://</span> previews stay blank);
            Am I Responsive serves four device iframes from its apex;
            MobileViewer, ToolGrid and Stylize Code serve their responsive
            testers from <span className="mono">www</span> (covered, since{" "}
            <span className="mono">initiatorDomains</span> matches subdomains).
            Two candidates were deliberately not preset:{" "}
            <span className="mono">responsivedesignchecker.com</span> retired
            its preview feature in 2026, and{" "}
            <span className="mono">viewportresizer.com</span> is a parked
            “Coming Soon” page — type either in manually if it ever serves a
            preview again.
          </li>
          <li>
            <b>Remaining check:</b> real-Chrome verification with the opt-in enabled
            (steps above; unticking should bring the refusal back). That pass is
            deliberately not faked.
          </li>
        </ul>
        <div className="btnrow">
          <button type="button" className="btn small" onClick={downloadZip}>
            ⬇ Download Everywidth — Preview &amp; Unblock v0.3.12 (.zip)
          </button>
          <a
            className="btn ghost small"
            href="https://github.com/femisowems/everywidth/releases/tag/v0.3.12"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub Release v0.3.12 ↗
          </a>
          {docButtons}
        </div>
      </article>
    </>
  );
}
