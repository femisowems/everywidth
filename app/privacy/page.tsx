import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { DocPage } from "@/components/DocPage";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "Everywidth privacy: local by default, account optional, nothing gated. History stays in your browser; optional sync sends metadata only, never capture images.",
  alternates: { canonical: "/privacy" },
};

const SECTIONS: [string, ReactNode][] = [
  [
    "The web app",
    <>
      Your setup — screens, URL, preferences — is stored <b>in this browser</b> so it
      restores on reload. Recent sites stay local too, and you can remove them one by one
      or clear them all in ⌘K. Settings can export, import or reset everything. Unless you
      sign in and switch sync on (below), nothing is uploaded to Everywidth: previewed
      sites load directly from their own servers, exactly as if you visited them, so those
      sites see your visit the usual way.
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
      local. The full text ships in the extension zip as{" "}
      <span className="mono">PRIVACY.md</span> — download it from{" "}
      <Link href="/help#install">Help</Link>.
    </>,
  ],
  [
    "Local history",
    <>
      <Link href="/history">History</Link> records previews, setups and captures — images
      included — in this browser&apos;s IndexedDB only. You can search and filter it,
      restore a setup, re-download a capture, pause recording (effective immediately),
      set retention days / size / item caps, export metadata as JSON, or clear it all.
      Capture images in history never leave the device in v1, account or not.
    </>,
  ],
  [
    "Optional account & sync",
    <>
      Sign-in is optional and may not be configured on every deployment — when it
      isn&apos;t, the account menu says setup is pending and nothing changes. When it is,
      Google sign-in (openid/email/profile only) enables per-section sync toggles for
      setups, preferences and history <b>metadata</b>, all off by default. Preview URLs
      upload only with your explicit consent; localhost/private and tokenised URLs are
      excluded unless you opt them in separately, and URLs with embedded credentials
      never sync. Capture images never sync. You can export everything the account
      holds or delete the account and its synced data from Settings or History;
      deleting the account does not clear local history, and vice versa.
    </>,
  ],
  [
    "What Everywidth never does",
    <>
      No required account, no analytics profile of the sites you preview, no credential
      forwarding, and no open proxy. Login-walled and private content stays between you
      and that site.
    </>,
  ],
];

export default function PrivacyPage() {
  return (
    <DocPage
      current="privacy"
      kicker="Privacy"
      title="Private by design"
      lede="Local by default, account optional, nothing gated. Everywidth runs in your browser; the extension works locally on your machine."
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
