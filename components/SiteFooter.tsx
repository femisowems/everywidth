"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_PAGES } from "@/lib/pages";

/**
 * Compact site footer on every page: brand line plus Guide / Help /
 * Changelog / Contact / Tour (replays the guided tour) / GitHub /
 * Privacy / StarterDev. On phones the
 * links become a 3-column grid of full-width tap targets.
 */
export function SiteFooter() {
  const pathname = usePathname();
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <span className="wm">
          Every<em>width</em>
        </span>
        <span>See your site at every width. Free · account optional · nothing gated.</span>
      </div>
      <nav className="footer-nav" aria-label="Footer">
        {SITE_PAGES.slice(0, 5).map((page) => (
          <Link
            key={page.slug}
            href={page.href}
            aria-current={pathname === page.href ? "page" : undefined}
          >
            {page.label}
          </Link>
        ))}
        <Link href="/?tour=1">Tour</Link>
        <a href="https://github.com/femisowems/everywidth" target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
        <Link href="/privacy" aria-current={pathname === "/privacy" ? "page" : undefined}>
          Privacy
        </Link>
        <a href="https://starterdev.com/" target="_blank" rel="noopener noreferrer">
          StarterDev
        </a>
      </nav>
    </footer>
  );
}
