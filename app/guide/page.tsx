import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { DocPage } from "@/components/DocPage";

export const metadata: Metadata = {
  title: "Guide",
  description:
    "How Everywidth works — enter a site, start with Desktop + iPhone, add widths, scroll together, capture, share and revisit local history. Free, account optional.",
  alternates: { canonical: "/guide" },
};

const STEPS: [string, ReactNode][] = [
  [
    "1 · Enter a site",
    <>
      Type or paste into <b>Enter Site Url:</b> — <span className="mono">example.com</span>,{" "}
      <span className="mono">https://example.com/page</span> or{" "}
      <span className="mono">localhost:5173</span> all work — then <b>Preview</b>. No site
      handy? The <b>Demo page</b> shows the idea instantly.
    </>,
  ],
  [
    "2 · Start simple, add widths",
    <>
      You begin with two frames — <b>Desktop Full HD + iPhone 16 Pro</b>. Add devices from
      the library, pick a preset (Launch check, Mobile only, Breakpoint edges…), rotate to
      landscape, or enable <b>Custom width &amp; sweep</b> to drag through 320 → 1920px and
      pin the width where your layout breaks.
    </>,
  ],
  [
    "3 · Scroll once",
    <>
      With <b>Sync scroll</b> on, scrolling one frame moves the others to the same proportional place. Demo and same-origin frames sync directly; cross-origin frames sync through Everywidth — Preview &amp; Unblock v0.3.7+ when it is installed — quietly, with no prompt. Without it, they scroll independently and the canvas note says so.
      Grid + ruler and safe-area overlays help you check alignment and notches.
    </>,
  ],
  [
    "4 · Capture & share",
    <>
      Press <b>Capture</b> on any device and pick <b>visible</b> or <b>full page</b>{" "}
      for that screen — size, format and method are shown before anything is taken.
      With <b>Everywidth — Preview &amp; Unblock v0.3.7+</b>, capture is silent:
      the extension crops to the device and full page auto-scrolls, with no
      screen-share prompt. Without it (or with an older copy), Capture asks you
      to update the extension first and never starts Chrome tab sharing unless
      you explicitly choose “Use Chrome tab capture instead” in the sheet. Or
      capture the whole canvas or a contact sheet from the toolbar. A{" "}
      <b>visible</b> result can download as a <b>plain screenshot</b>, a{" "}
      <b>device mockup</b> (phone, laptop/browser or tablet/desktop template on
      transparent, plum or light), or both. A <b>full-page</b> result stays plain:
      the full tall screenshot, ready to download, copy or share. Either result can open <b>✏️ Edit image</b>: text, crop, shapes and arrows, highlight, blur/redact, numbered pins and freehand, with undo/redo and zoom/pan for tall shots. <b>Closing the editor saves your edits</b> onto the capture — the preview, <b>Download edited</b>, Copy and Share then use the edited image, reopening restores annotations, crop and undo history, and only <b>Discard edits</b> removes them (the original stays downloadable). Mockups inside the editor are explicit-only for visible or cropped captures. <b>Share</b> makes a
      short readable link (only what differs from the defaults) plus a QR code — both
      made on your device, nothing uploaded.
    </>,
  ],
  [
    "5 · Blocked site?",
    <>
      Some sites refuse to load in frames. Everywidth explains why, and the free{" "}
      <Link href="/help">Unblock extension</Link> makes most of them load live. Screenshot
      mode and guided capture cover the rest.
    </>,
  ],
];

const CARDS: [string, ReactNode][] = [
  [
    "Command palette — ⌘K / Ctrl+K",
    <>
      Presets first (Start simple leads), then recent sites, frequent commands, actions,
      devices, export, settings and these pages in one calm, grouped, fuzzy-searchable
      list. Recent sites can be removed one by one (× or Delete) or cleared all at once.
    </>,
  ],
  [
    "Keyboard shortcuts",
    <>
      <kbd>⌘K</kbd>/<kbd>Ctrl+K</kbd> palette · <kbd>⌘,</kbd>/<kbd>Ctrl+,</kbd> Settings ·{" "}
      <kbd>?</kbd> or <kbd>⌘/</kbd>/<kbd>Ctrl+/</kbd> shortcut list · <kbd>R</kbd> rotate ·{" "}
      <kbd>S</kbd> sweep · <kbd>M</kbd> preview mode · <kbd>C</kbd> share · <kbd>P</kbd>{" "}
      capture · <kbd>[</kbd> <kbd>]</kbd> zoom. Modifier shortcuts work while you type and
      never change your text; single keys pause while typing. Shortcuts can&apos;t fire
      while focus is inside a preview frame — click back into Everywidth first.
    </>,
  ],
  [
    "Your setup, restored",
    <>
      Reload and your exact screens, URL and preferences come back from this browser.{" "}
      <b>Reset screens</b> returns to Desktop + iPhone anytime; undo brings your layout
      back.
    </>,
  ],
  [
    "History & optional account",
    <>
      <Link href="/history">History</Link> keeps previews, setups and captures on this
      device — restore a setup, re-download a capture, pause recording, or set retention
      caps. Optional Google sign-in (when configured) can sync setups, preferences and
      history metadata between devices; preview URLs need your explicit consent,
      localhost/tokenised URLs are excluded by default, and capture images never sync.
    </>,
  ],
  [
    "Extension, standalone",
    <>
      <span className="mono">Alt+Shift+E</span> previews the current tab at every width
      without opening Everywidth first; <span className="mono">Alt+Shift+W</span> opens the
      side panel. <Link href="/help#install">Install guide →</Link>
    </>,
  ],
];

export default function GuidePage() {
  return (
    <DocPage
      current="guide"
      kicker="Guide"
      title="How Everywidth works"
      lede="Paste a URL, see it at every width. Free, account optional, nothing gated — read the short version here, or take the 30-second guided tour in the workspace."
    >
      <p className="doc-tour-cta">
        <Link className="btn" href="/?tour=1">
          Take the 30-second tour
        </Link>
      </p>
      <ol className="doc-steps">
        {STEPS.map(([title, body]) => (
          <li key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </li>
        ))}
      </ol>
      <div className="doc-grid">
        {CARDS.map(([title, body]) => (
          <article className="card" key={title}>
            <h2>{title}</h2>
            <p className="sub">{body}</p>
          </article>
        ))}
      </div>
      <p className="doc-foot-note">
        Still stuck on a site that won&apos;t preview? The{" "}
        <Link href="/help#blocked-fixes">blocked-sites help</Link> shows what to expect, and{" "}
        <Link href="/contact">Contact</Link> is where to report the rest.
      </p>
    </DocPage>
  );
}
