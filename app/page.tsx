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
  searchParams: Promise<{ preset?: string; add?: string; url?: string; pm?: string; guided?: string; tour?: string }>;
}

/**
 * The workspace is the product: the root route is the canvas, with
 * Guide / Help / Changelog / Contact / Privacy at their own routes.
 * Deep links may carry ?preset=, ?add=, ?url=, and ?pm= (preview
 * mode, used by the Help page's per-site routes).
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  return (
    <Suspense fallback={<p className="sub" style={{ marginTop: 32 }}>Loading the workspace…</p>}>
      <WorkspaceApp
        initialPreset={params.preset}
        initialAdd={params.add}
        initialUrl={params.url}
        initialRouterMode={params.pm}
        initialGuided={params.guided === "1"}
        initialTour={params.tour === "1"}
      />
    </Suspense>
  );
}
