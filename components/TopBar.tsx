import Link from "next/link";

/** Site header: brand only — the workspace is the sole surface. Server component. */
export function TopBar() {
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link className="brand" href="/" aria-label="Everywidth home">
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
      </div>
    </header>
  );
}
