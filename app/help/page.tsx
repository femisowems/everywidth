import type { Metadata } from "next";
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
      <div className="help-body">
        <UnblockHelp />
        <BlockedSites />
      </div>
    </DocPage>
  );
}
