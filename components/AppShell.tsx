import type { ReactNode } from "react";
import { TopBar } from "./TopBar";

/**
 * Application shell: skip link, header, main landmark, footer.
 * Server component — interactivity lives in the workspace.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to workspace
      </a>
      <TopBar />
      <main id="main" className="wrap">
        {children}
      </main>
      <footer className="site-footer">
        <span>
          <span className="wm">
            Every<em>width</em>
          </span>{" "}
          — see your site at every width. Viewport simulation, not physical hardware.
        </span>
        <span className="mono">Free · no account · nothing gated</span>
      </footer>
    </>
  );
}
