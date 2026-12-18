import type { MetadataRoute } from "next";
import { SITE_PAGES } from "@/lib/pages";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://everywidth.starterdev.com").replace(/\/$/, "");
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    ...SITE_PAGES.map((page) => ({
      url: `${base}${page.href}`,
      changeFrequency: "monthly" as const,
      priority: page.slug === "guide" || page.slug === "help" ? 0.8 : 0.5,
    })),
  ];
}
