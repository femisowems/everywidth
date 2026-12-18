import type { ReactNode } from "react";
import { SiteFooter } from "./SiteFooter";
import { TopBar } from "./TopBar";

/**
 * Application shell: skip link, header, main landmark, footer.
 * The workspace is the root route; Guide / Help / Changelog /
 * Contact / Privacy are their own routes inside the same shell.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <TopBar />
      <main id="main" className="wrap">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
