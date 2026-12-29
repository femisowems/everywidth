import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { DocPage } from "@/components/DocPage";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "Everywidth privacy: no account, no uploads, nothing gated. Your setup stays in your browser and the Unblock extension works locally.",
  alternates: { canonical: "/privacy" },
};

const SECTIONS: [string, ReactNode][] = [
  [
    "The web app",
    <>
      Your setup — screens, URL, preferences — is stored <b>in this browser only</b> so it
      restores on reload. Recent sites stay local too, and you can remove them one by one
      or clear them all in ⌘K. Settings can export, import or reset everything. Nothing is
      uploaded to Everywidth: previewed sites load directly from their own servers, exactly
      as if you visited them, so those sites see your visit the usual way.
    </>,
  ],
  [
    "Share links & QR codes",
    <>
      A share link carries your setup in the link itself — only what differs from the
      defaults — and the QR code is drawn on your device. No shortener, no server copy,
      nothing to expire or leak. Anyone you send the link to can see the site and widths in
      it, so treat it like the URL it contains.
    </>,
  ],
  [
    "Frames share your profile",
    <>
      Preview frames are viewport sizes inside your own browser profile, not an isolated
      device — a site may show you logged in. The extension&apos;s privacy pack offers
      cookie-free preview frames, an incognito preview, a per-site allowlist and confirmed
      clear-site-data when you want a clean check. See{" "}
      <Link href="/help#standalone-privacy">Help</Link> for the details.
    </>,
  ],
  [
    "The Unblock extension",
    <>
      Unblock strips framing headers <b>locally</b>, only for sub-frames inside Everywidth
      surfaces — and, only if you opt in, inside other preview tools you explicitly enable,
      with no UI injected there. Top-level browsing is untouched and the scope ends when
      the workspace or panel closes. The optional session badge checks cookie{" "}
      <i>presence</i> only; values are never read. Recents in the extension are opt-in and
      local. Its only network call of its own is the update check: a daily
      (opt-out in Settings) request to GitHub&apos;s latest-release API for
      this repo — credentials omitted, no identifiers or tracking, result
      cached on your machine. The full text ships in the extension zip as{" "}
      <span className="mono">PRIVACY.md</span> — download it from{" "}
      <Link href="/help#install">Help</Link>.
    </>,
  ],
  [
    "What Everywidth never does",
    <>
      No account, no analytics profile of the sites you preview, no credential forwarding,
      and no open proxy. Login-walled and private content stays between you and that site.
    </>,
  ],
];

export default function PrivacyPage() {
  return (
    <DocPage
      current="privacy"
      kicker="Privacy"
      title="Private by design"
      lede="No account, no uploads, nothing gated. Everywidth runs in your browser; the extension works locally on your machine."
    >
      <div className="doc-list">
        {SECTIONS.map(([title, body]) => (
          <article key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </DocPage>
  );
}
