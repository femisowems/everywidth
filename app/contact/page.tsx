import type { Metadata } from "next";
import Link from "next/link";
import { DocPage } from "@/components/DocPage";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Report a bug or request a feature for Everywidth on GitHub, or reach StarterDev for anything private.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <DocPage
      current="contact"
      kicker="Contact"
      title="Get in touch"
      lede="Bug, idea, or a site that won't preview? GitHub issues are the fastest route — everything is public and tracked there."
    >
      <div className="doc-list">
        <article>
          <h2>Report a bug or request a feature</h2>
          <p>
            Open an issue on GitHub. Including your browser, the site you previewed (if
            it&apos;s public), the widths involved and a screenshot makes it much faster to
            fix.
          </p>
          <div className="btnrow">
            <a
              className="btn small"
              href="https://github.com/femisowems/everywidth/issues"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub issues ↗
            </a>
            <a
              className="btn ghost small"
              href="https://github.com/femisowems/everywidth"
              target="_blank"
              rel="noopener noreferrer"
            >
              Repository ↗
            </a>
          </div>
        </article>
        <article>
          <h2>StarterDev</h2>
          <p>
            Everywidth is built by StarterDev. For anything private — never post passwords,
            private URLs or personal details in a public issue — reach out through
            StarterDev instead.
          </p>
          <div className="btnrow">
            <a
              className="btn ghost small"
              href="https://starterdev.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              starterdev.com ↗
            </a>
          </div>
        </article>
        <article>
          <h2>Before you report a blocked site</h2>
          <p>
            Check the <Link href="/help#blocked-fixes">blocked-sites help</Link> first: some
            sites refuse framing, login walls and DRM by design, and the 10-site test list
            shows what to expect. If a site that should work doesn&apos;t, that&apos;s
            exactly the issue to file.
          </p>
        </article>
      </div>
    </DocPage>
  );
}
