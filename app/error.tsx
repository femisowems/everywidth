"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="hero">
      <h1>Something hiccuped.</h1>
      <p className="lede">
        Your saved setup lives in this browser and should be untouched. Try again, or head back to
        the workspace.
      </p>
      <div className="btnrow">
        <button type="button" className="btn" onClick={reset}>
          Try again
        </button>
        <Link className="btn ghost" href="/">
          Open the workspace
        </Link>
      </div>
    </section>
  );
}
