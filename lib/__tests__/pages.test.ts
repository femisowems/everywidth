import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { SITE_PAGES } from "@/lib/pages";
import { PALETTE_GROUP_ORDER } from "@/lib/palette";

describe("site pages", () => {
  it("lists Guide, History, Help, Changelog, Contact and Privacy once each", () => {
    expect(SITE_PAGES.map((page) => page.href)).toEqual([
      "/guide",
      "/history",
      "/help",
      "/changelog",
      "/contact",
      "/privacy",
    ]);
  });

  it("sitemap carries the workspace plus every page", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toEqual([
      "https://everywidth.starterdev.com/",
      "https://everywidth.starterdev.com/guide",
      "https://everywidth.starterdev.com/history",
      "https://everywidth.starterdev.com/help",
      "https://everywidth.starterdev.com/changelog",
      "https://everywidth.starterdev.com/contact",
      "https://everywidth.starterdev.com/privacy",
    ]);
  });

  it("command palette has a Pages group, after Settings", () => {
    expect(PALETTE_GROUP_ORDER).toContain("Pages");
    expect(PALETTE_GROUP_ORDER.indexOf("Pages")).toBeGreaterThan(
      PALETTE_GROUP_ORDER.indexOf("Settings"),
    );
    // Start simple stays the first preset group.
    expect(PALETTE_GROUP_ORDER[0]).toBe("Presets");
  });
});
