import type { Metadata } from "next";
import Link from "next/link";
import { BlockedSites } from "@/components/BlockedSites";
import { DocPage } from "@/components/DocPage";
import { UnblockHelp } from "@/components/UnblockHelp";

export const metadata: Metadata = {
  title: "Help — extension & blocked sites",
  description:
    "Why some sites refuse to load in frames, how to install the free Everywidth Unblock extension, and the 10-site blocked test list with per-site routes.",
  alternates: { canonical: "/help" },
};

const JUMPS: [string, string][] = [
  ["#install", "Install"],
  ["#standalone-extension", "Standalone features"],
  ["#blocked-fixes", "Blocked sites"],
  ["#other-preview-tools", "Other preview tools"],
  ["#history-account", "History & account"],
  ["#keyboard", "Keyboard"],
];

export default function HelpPage() {
  return (
    <DocPage
      current="help"
      kicker="Help"
      title="Extension & blocked sites"
      lede="Some sites refuse to load in frames. Install Unblock once and they load live — here, and in any tab. Everything else about blocked sites lives on this page, off the workspace."
      wide
    >
      <nav className="doc-nav doc-jumps" aria-label="On this page">
        {JUMPS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </nav>
      <p className="doc-tour-cta">
        New to Everywidth?{" "}
        <Link className="btn" href="/?tour=1">
          Take the 30-second tour
        </Link>
      </p>
      <div className="help-body">
        <UnblockHelp />
        <BlockedSites />
        <section id="history-account" aria-labelledby="history-account-title">
          <h2 id="history-account-title">History &amp; optional account</h2>
          <p>
            <Link href="/history">History</Link> records previews, setups and captures
            locally in your browser — search, restore, download, delete, pause recording
            or set retention caps there. If the account menu says sign-in setup is
            pending, Google sign-in simply isn&apos;t configured on this deployment yet;
            nothing is gated either way. When sign-in is available, sync is opt-in per
            section (setups / preferences / history metadata), preview URLs need explicit
            consent, localhost and tokenised URLs are excluded by default, and capture
            images never sync. Export or delete your account data from Settings or
            History.
          </p>
        </section>
        <section id="keyboard" aria-labelledby="keyboard-title">
          <h2 id="keyboard-title">Keyboard shortcuts</h2>
          <p>
            <kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> opens the command palette,{" "}
            <kbd>⌘,</kbd> / <kbd>Ctrl+,</kbd> toggles Settings, and <kbd>?</kbd> or{" "}
            <kbd>⌘/</kbd> / <kbd>Ctrl+/</kbd> shows the full shortcut list. Those three
            work while you type (including in the URL bar) and never change your text;
            single-key shortcuts like <kbd>R</kbd> rotate and <kbd>P</kbd> capture pause
            while typing. Pressing a dialog shortcut again closes it, and{" "}
            <kbd>Esc</kbd> always closes.
          </p>
          <p>
            One honest limit: shortcuts can&apos;t fire while focus is inside a preview
            frame — especially a cross-origin site, which never passes keystrokes to
            Everywidth. Click back into the workspace first.
          </p>
        </section>
      </div>
    </DocPage>
  );
}
