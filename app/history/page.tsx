import type { Metadata } from "next";
import { DocPage } from "@/components/DocPage";
import { HistoryClient } from "@/components/HistoryClient";

export const metadata: Metadata = {
  title: "History",
  description:
    "Your Everywidth previews, setups and captures — stored locally in this browser, with pause, retention and export controls. Optional account sync sends metadata only.",
  alternates: { canonical: "/history" },
};

export default function HistoryPage() {
  return (
    <DocPage
      current="history"
      kicker="History"
      title="Your previews, setups & captures"
      lede="Recorded on this device only. Restore a setup, re-download a capture, or pause and prune recording — no account needed."
      wide
    >
      <HistoryClient />
    </DocPage>
  );
}
