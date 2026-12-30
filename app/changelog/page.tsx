import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DocPage } from "@/components/DocPage";

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "What's new in Everywidth — web app and Unblock extension releases, newest first.",
  alternates: { canonical: "/changelog" },
};

const ENTRIES: [string, string, ReactNode][] = [
  [
    "Unreleased · Web app",
    "Local history + optional Google account",
    <>
      <b>History</b> records previews, setups and captures on this device only —
      search, restore, re-download, pause recording instantly, or set retention
      caps. Optional Google sign-in can sync setups, preferences and history
      metadata between devices when a deployment configures it (until then the
      account menu says setup is pending and nothing is gated). Preview URLs
      need explicit consent, localhost/tokenised URLs are excluded by default,
      and capture images never sync.
    </>,
  ],
  [
    "Dec 29, 2026 · Web app + Extension v0.3.12",
    "Update checker — banner/badge, manual install",
    <>
      The extension can now tell you when a newer release exists:{" "}
      <b>Check for updates</b> in the popup, capture page and Settings,
      plus at most one daily check when the popup/capture page opens
      (opt-out in Settings). A newer version shows a banner and an{" "}
      <b>↑ toolbar badge</b> with <b>Get update</b>,{" "}
      <b>Remind me later</b> (7 days) and <b>Dismiss</b> — and
      installing stays manual: download the zip, replace the folder,
      reload. Never auto-installed. The check asks GitHub only for the
      latest version number (credentials omitted, no tab data). The Help
      popup mockup mirrors the banner.
    </>,
  ],
  [
    "Dec 29, 2026 · Web app + Extension v0.3.11",
    "Save & close you can actually see",
    <>
      Closing the capture editor already saved your edits, but nothing
      said so obviously. The editor now has a primary{" "}
      <b>Save &amp; close</b> button, a visible <b>✓ Edits saved</b>{" "}
      pill while you edit, <b>Download edited</b> in the header too,
      and <b>⌘S / Ctrl+S</b> saves and closes. The tour and Help also
      warn if your extension is older than v0.3.11 — on pre-v0.3.10
      installs, editor edits don&apos;t save on close, so update
      (replace the permanent folder, reload the extension).
    </>,
  ],
  [
    "Dec 28, 2026 · Web app",
    "30-second guided tour",
    <>
      New here? A slim <b>New here? 30-second tour</b> pill now offers six
      spotlight steps — enter a site, the calm Desktop + iPhone start,
      Sync scroll, Capture + <b>✏️ Edit image</b>, Share link + QR, and a
      quiet extension check. That last step branches: <b>Check now</b>{" "}
      shows the detected Unblock version or offers <b>Get extension</b>{" "}
      (no prompt if it is absent), while <b>Continue without</b> explains
      what already works without it. Dismissal and completion are
      remembered; replay anytime from the footer <b>Tour</b> link, Guide,
      Help, or <b>⌘K</b>.
    </>,
  ],
  [
    "Dec 27, 2026 · Web app",
    "Settings & Shortcuts shortcuts + a calmer command palette",
    <>
      <b>⌘,</b> / <b>Ctrl+,</b> now toggles Settings and <b>?</b> or{" "}
      <b>⌘/</b> / <b>Ctrl+/</b> opens the shortcut list — both work while
      you type and never change your text. The <b>⌘K</b> palette is
      calmer too: compact one-line rows, quieter badges, recent sites
      and frequent commands up front, and sharper search. Every command
      is still there, recent-site removal included.
    </>,
  ],
  [
    "Dec 27, 2026 · Web app + Extension v0.3.10",
    "Closing the editor saves your edits",
    <>
      Annotate a capture, close the editor, and the edits now{" "}
      <b>stay on the capture</b>: the preview shows the edited image,{" "}
      <b>Download edited</b> is the main download (Download original
      stays available), Copy and Share use the edited image, and
      reopening <b>✏️ Edit image</b> restores your annotations, crop
      and undo history. Edits autosave as you work; only the explicit{" "}
      <b>Discard edits</b> button removes them. This fixes edits
      disappearing from the preview/download when the editor closed —
      in web capture results and on the extension capture page,
      tall full-page captures included.
    </>,
  ],
  [
    "Dec 27, 2026 · Web app + Extension v0.3.9",
    "✏️ Edit image you can actually find",
    <>
      The capture editor button is now a prominent <b>✏️ Edit image</b>,
      second beside Download, on the extension capture page and in web
      capture results — it was a small ghost <b>Edit</b>, and missing
      entirely on pre-v0.3.8 installs. The extension capture page and
      popup now show the installed version with a{" "}
      <b>Check for updates</b> link, and update prompts name the editor,
      so an old install is obvious at a glance.
    </>,
  ],
  [
    "Dec 26, 2026 · Web app",
    "Preview to Demo page no longer crashes",
    <>
      Switching from a live site preview to the <b>Demo page</b> could
      show <b>Something hiccuped</b>. Fixed — the switch is safe, demo
      scroll-sync still works, and your saved setup is untouched.
    </>,
  ],
  [
    "Dec 25, 2026 · Web app",
    "Dropdowns look like dropdowns",
    <>
      The collapsed <b>Device library</b> banner on phones read as plain
      text. It is now a proper button — plus icon,{" "}
      <b>23 devices · how many are open · tap to add</b>, and a chevron
      that rotates when open. The same chevron and full-size tap target
      now apply to <b>Preview options</b>, <b>Export options</b>,{" "}
      <b>Why permission?</b>, download-format and capture details, editor
      marks and the Share dialog — every collapsible row, light and dark.
    </>,
  ],
  [
    "Dec 25, 2026 · Web app + Extension v0.3.8",
    "Capture image editor — annotate before you share",
    <>
      Every capture result now has an <b>Edit</b> step, in the web app and on
      the extension capture page: text, crop, rectangle/circle/line/arrow,
      highlight, blur/redact, numbered pins and freehand, with undo/redo and
      zoom/pan for tall full-page shots. Download the edited PNG/JPG/PDF,
      copy or share it — the original stays downloadable too. Device
      mockups are explicit-only for visible/cropped captures; full-page
      stays plain by default. All editing is local, nothing is uploaded.
    </>,
  ],
  [
    "Dec 25, 2026 · Extension v0.3.7",
    "Sync scroll works in Preview at every width",
    <>
      Scrolling one device frame now mirrors the others proportionally —
      demo and same-origin directly, cross-origin through Everywidth —
      Preview &amp; Unblock v0.3.7, quietly and with no prompt. Update the
      extension (replace the permanent folder, reload it, reload
      Everywidth) and turn <b>Sync scroll</b> on. Without v0.3.7,
      cross-origin frames scroll independently and the canvas says so.
    </>,
  ],
  [
    "Dec 23, 2026 · Web app",
    "Full-page captures stay plain",
    <>
      The <b>Device mockup</b> option now belongs to <b>visible</b> captures only.
      A full-page result shows just the plain tall screenshot — Download, Copy,
      Share and Retake, with download-format options collapsed below — no
      Plain/Device mockup tabs, templates, backgrounds or Download both. Visible
      captures keep the mockup exactly as before.
    </>,
  ],
  [
    "Dec 20, 2026 · Extension v0.3.6",
    "Capture asks to update — never silently screen-shares",
    <>
      If the detected extension is older than v0.3.5 (or missing), Capture now
      shows <b>Update Everywidth extension</b> first. Chrome tab sharing runs only
      after you explicitly choose it in the sheet. v0.3.6 also re-injects into
      Everywidth tabs that were already open during an update, so they stop
      reporting the old version.
    </>,
  ],
  [
    "Dec 20, 2026 · Extension v0.3.5",
    "Silent capture — no screen-share prompt",
    <>
      With Everywidth — Preview &amp; Unblock v0.3.5+, pressing Capture on a device
      no longer asks “Allow this site to see this tab?” The extension photographs the
      frame, crops it locally, and full page auto-scrolls and stitches. The sheet stays
      calm: <b>Visible</b> or <b>Full page</b>, one line. Without the extension, Chrome
      still asks once — that fallback is unchanged.
    </>,
  ],
  [
    "Dec 20, 2026 · Web app",
    "Device mockup downloads",
    <>
      The capture result now offers <b>Plain screenshot | Device mockup</b>: three
      templates — Phone, Laptop/browser, Tablet/desktop — auto-matched to the captured
      device, on transparent, deep-plum or light backgrounds. Download the mockup, the
      plain screenshot, or both as PNG, JPG, WebP or PDF; copy and share follow the tab
      you are on. (Full-page captures were included at first; since Dec 23 they stay
      plain — see above.)
    </>,
  ],
  [
    "Dec 18, 2026 · Web app",
    "Per-device capture, one decision",
    <>
      Pressing Capture on a device opens a sheet for that device (a bottom sheet on
      phones) built around one tap: <b>Capture visible</b> or <b>Capture full page</b>,
      each labelled with its size, output estimate and the honest method for that frame —
      exact render, tab permission, guided, paused or unavailable. Format, scale,
      quality, filename and labels sit collapsed under Export options, the device card
      itself shows Capturing… with progress and cancel, and the result puts Download /
      Copy / Share first with details collapsed. ⌘K also lists Capture for each open
      device by name. Failures reopen the sheet for that device with the reason and the
      same choice ready to retry. For cross-origin sites the sheet explains Chrome&apos;s
      “Allow this site to see this tab?” prompt before it appears — permission cannot be
      bypassed, so visible capture is one click + Allow, auto-cropped to the device with
      sharing stopped immediately, and guided full page walks you segment by segment.
      Your format, scale and last scope are remembered.
    </>,
  ],
  [
    "Dec 18, 2026 · Web app",
    "Help gets its own pages + footer",
    <>
      The busy Help section moved off the workspace into separate Guide, Help, Changelog,
      Contact and Privacy pages, with a compact footer. Devices come first again,
      especially on phones.
    </>,
  ],
  [
    "Dec 18, 2026 · Web app",
    "Short share links + QR",
    <>
      Share links are short and readable — only what differs from the defaults, e.g.{" "}
      <span className="mono">?u=google.com&amp;p=start</span> (55 characters, down from
      573). The Share dialog adds a scannable QR code drawn on your device. Old long links
      still restore.
    </>,
  ],
  [
    "Dec 18, 2026 · Web app",
    "⌘K command palette rebuilt",
    <>
      Grouped commands with icons and descriptions, fuzzy search, Start simple first — and
      recent websites you can remove individually or clear all at once.
    </>,
  ],
  [
    "Dec 17, 2026 · Web app",
    "Calm 2-frame default, quiet workspace",
    <>
      Desktop Full HD + iPhone 16 Pro only on a fresh start (stale 7-device layouts reset
      once, URL and mode kept). When Unblock is detected, blocked sites load live silently
      — just a small “Unblock on” pill.
    </>,
  ],
  [
    "Dec 17, 2026 · Extension v0.3.4",
    "Top preview-tool presets",
    <>
      Screenfly, responsivetesttool.com, Am I Responsive, MobileViewer, ToolGrid and
      Stylize Code prefilled for Other preview tools — still opt-in and off by default.
      Published as the Latest GitHub Release.
    </>,
  ],
  [
    "Dec 17, 2026 · Extension v0.3.3",
    "Scroll together + bound capture",
    <>
      Preview and real tab scroll each other proportionally; the popup was redesigned
      around one Preview action; full-page capture is bound to the tab you clicked and
      stitches tall pages instead of cropping.
    </>,
  ],
  [
    "Dec 17, 2026 · Extension v0.3.0–v0.3.1",
    "Standalone, then other tools",
    <>
      The extension no longer needs an Everywidth tab: toolbar popup, right-click,{" "}
      <span className="mono">Alt+Shift+E</span> workspace and{" "}
      <span className="mono">Alt+Shift+W</span> side panel. v0.3.1 added opt-in unblocking
      inside other preview tools you explicitly enable.
    </>,
  ],
  [
    "Dec 16, 2026 · Web app",
    "Capture, router & exact restore",
    <>
      Canvas / frame / contact-sheet / full-page capture, the hybrid preview router (Auto /
      Live / Screenshot / Extension / Proxy), custom width &amp; breakpoint sweep, and exact
      session restore on reload.
    </>,
  ],
];

export default function ChangelogPage() {
  return (
    <DocPage
      current="changelog"
      kicker="Changelog"
      title="What's new"
      lede="Web app and Unblock extension, newest first. Full release notes and downloads are on GitHub."
    >
      <div className="btnrow doc-actions">
        <a
          className="btn small"
          href="https://github.com/femisowems/everywidth/releases/tag/v0.3.12"
          target="_blank"
          rel="noopener noreferrer"
        >
          Latest release · v0.3.12 ↗
        </a>
        <a
          className="btn ghost small"
          href="https://github.com/femisowems/everywidth/blob/main/CHANGELOG.md"
          target="_blank"
          rel="noopener noreferrer"
        >
          Full CHANGELOG.md ↗
        </a>
        <a
          className="btn ghost small"
          href="https://github.com/femisowems/everywidth"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub repo ↗
        </a>
      </div>
      <ol className="changelog-list">
        {ENTRIES.map(([meta, title, body]) => (
          <li key={title}>
            <p className="change-meta">{meta}</p>
            <h2>{title}</h2>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </DocPage>
  );
}
