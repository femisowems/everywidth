"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "./AccountMenu";

/**
 * Site header: brand plus Guide / Help. Everything else lives in
 * the footer, so the workspace stays devices-first.
 */
export function TopBar() {
  const pathname = usePathname();
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link className="brand" href="/" aria-label="Everywidth workspace">
          <svg width="30" height="23" viewBox="0 0 34 26" aria-hidden="true">
            <rect x="1" y="4" width="10" height="18" rx="2.5" fill="none" stroke="#a78bfa" strokeWidth="2.4" />
            <rect x="8" y="2" width="15" height="22" rx="2.5" fill="none" stroke="#8b5cf6" strokeWidth="2.4" />
            <rect x="16" y="6" width="17" height="14" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
          <span className="wm">
            Every<em>width</em>
          </span>
          <span className="free">Free</span>
        </Link>
        <nav className="top-nav" aria-label="Everywidth pages">
          <Link href="/guide" aria-current={pathname === "/guide" ? "page" : undefined}>
            Guide
          </Link>
          <Link href="/history" aria-current={pathname === "/history" ? "page" : undefined}>
            History
          </Link>
          <Link href="/help" aria-current={pathname === "/help" ? "page" : undefined}>
            Help
          </Link>
          <AccountMenu />
        </nav>
      </div>
    </header>
  );
}
