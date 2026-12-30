/**
 * The pages around the workspace. The workspace itself stays
 * devices-first; Guide / Help / Changelog / Contact / Privacy live
 * at their own routes, linked from the header, the footer, the
 * command palette and the sitemap — all reading this one list.
 */
export interface SitePage {
  slug: "guide" | "history" | "help" | "changelog" | "contact" | "privacy";
  label: string;
  href: string;
  description: string;
}

export const SITE_PAGES: SitePage[] = [
  {
    slug: "guide",
    label: "Guide",
    href: "/guide",
    description: "How Everywidth works — enter a site, add widths, scroll, capture, share.",
  },
  {
    slug: "history",
    label: "History",
    href: "/history",
    description:
      "Previews, setups and captures recorded locally in this browser — restore, download, pause or prune.",
  },
  {
    slug: "help",
    label: "Help",
    href: "/help",
    description:
      "Blocked sites, the standalone Unblock extension and the 10-site test list.",
  },
  {
    slug: "changelog",
    label: "Changelog",
    href: "/changelog",
    description: "What's new in the Everywidth web app and Unblock extension.",
  },
  {
    slug: "contact",
    label: "Contact",
    href: "/contact",
    description: "Report a bug, request a feature, or reach StarterDev.",
  },
  {
    slug: "privacy",
    label: "Privacy",
    href: "/privacy",
    description: "Local by default, account optional — what stays on your device and what sync sends.",
  },
];
