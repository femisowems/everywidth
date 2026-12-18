import Link from "next/link";
import type { ReactNode } from "react";
import { SITE_PAGES, type SitePage } from "@/lib/pages";

interface DocPageProps {
  current: SitePage["slug"];
  kicker: string;
  title: string;
  lede: string;
  /** Help carries the wide extension/blocked-sites content. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * Shared shell for the pages around the workspace: back link,
 * heading, and a nav across Guide / Help / Changelog / Contact /
 * Privacy so each page is reachable from the others. Server
 * component — the workspace keeps all the interactivity.
 */
export function DocPage({ current, kicker, title, lede, wide, children }: DocPageProps) {
  return (
    <div className={`doc-page${wide ? " doc-wide" : ""}`}>
      <div className="doc-head">
        <Link className="back-link" href="/">
          ← Back to workspace
        </Link>
        <p className="doc-kicker">{kicker}</p>
        <h1>{title}</h1>
        <p className="doc-lede">{lede}</p>
        <nav className="doc-nav" aria-label="Everywidth pages">
          {SITE_PAGES.map((page) => (
            <Link
              key={page.slug}
              href={page.href}
              aria-current={page.slug === current ? "page" : undefined}
            >
              {page.label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
