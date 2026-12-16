import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceApp } from "@/components/WorkspaceApp";

export const metadata: Metadata = {
  title: "Everywidth — See your site at every width · Free responsive preview",
  description:
    "Preview any website across phone, tablet, laptop and desktop viewports side by side. Free, no account, nothing gated.",
  alternates: { canonical: "/" },
};

interface HomePageProps {
  searchParams: Promise<{ preset?: string; add?: string; url?: string }>;
}

/**
 * The workspace is the whole product: the root route is the canvas.
 * Deep links may carry ?preset=, ?add=, or ?url=.
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  return (
    <Suspense fallback={<p className="sub" style={{ marginTop: 32 }}>Loading the workspace…</p>}>
      <WorkspaceApp
        initialPreset={params.preset}
        initialAdd={params.add}
        initialUrl={params.url}
      />
    </Suspense>
  );
}
