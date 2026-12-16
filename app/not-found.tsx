import Link from "next/link";

export default function NotFound() {
  return (
    <section className="hero">
      <h1>That width doesn&apos;t exist.</h1>
      <p className="lede">
        The page you asked for isn&apos;t here — Everywidth is just the workspace, at every width.
      </p>
      <div className="btnrow">
        <Link className="btn" href="/">
          Open the workspace
        </Link>
      </div>
    </section>
  );
}
