import { describe, expect, it } from "vitest";
import { BLOCKED_FIXES, BLOCKED_SITES } from "../blocked-sites";
import {
  EXTENSION_FILES,
  EXTENSION_VERSION,
  extensionZipEntries,
} from "../extension";
import { extensionIconPng } from "../png-icon";
import { EMBED_KNOWN, knownVerdict, screenshotContract } from "../router";
import { createZipBytes, crc32 } from "../zip";

describe("10 blocked sites · EOD fixes", () => {
  it("lists exactly the 10 re-verified sites in order, all blocked", () => {
    expect(BLOCKED_SITES.map((site) => site.host)).toEqual([
      "github.com",
      "google.com",
      "wakewater.com",
      "youtube.com",
      "facebook.com",
      "instagram.com",
      "x.com",
      "linkedin.com",
      "netflix.com",
      "apple.com",
    ]);
    for (const site of BLOCKED_SITES) {
      expect(knownVerdict(site.url).status).toBe("blocked");
      expect(site.xFrameOptions).not.toBe("");
      expect(site.screenshotNote).toContain("Guided tab capture");
      expect(site.screenshotNote).toContain("server-rendered");
      expect(site.extensionNote).toContain("v0.2.0");
      expect(site.proxyNote).toContain("Gated experimental, off");
    }
    // Exact Dec 17 headers spot-checks.
    expect(EMBED_KNOWN["github.com"]).toEqual({
      verdict: "blocked",
      xfo: "deny",
      fa: "'none'",
    });
    expect(EMBED_KNOWN["x.com"].fa).toContain("https://x.com:443");
    expect(BLOCKED_SITES[7].frameAncestors).toContain("bot-challenge");
  });

  it("keeps #3 headless vs #4 guided unambiguous, with mobile limits", () => {
    const headless = BLOCKED_FIXES[2];
    const guided = BLOCKED_FIXES[3];
    expect(headless.title).toContain("server-rendered, no scrolling");
    expect(headless.body).toContain("you do not scroll");
    expect(headless.body).toContain("service-required");
    expect(guided.title).toContain("you scroll the real tab");
    expect(guided.body).toContain("another tab/window");
    expect(guided.body).toContain("does not live-render that tab inside every device frame");
    expect(BLOCKED_FIXES).toHaveLength(8);
    expect(BLOCKED_FIXES[4].body).toContain("everywidth-unblock.zip");
    expect(BLOCKED_FIXES[4].body).toContain("mobile Chrome/Safari");
    const contract = screenshotContract("https://github.com/");
    expect(contract).toContain("no user scrolling");
    expect(contract).toContain("service-required");
  });
});

describe("Everywidth Unblock MV3 package", () => {
  it("ships manifest/icons/popup/options/rules/handshake, scoped only", () => {
    expect(EXTENSION_VERSION).toBe("0.2.0");
    const names = EXTENSION_FILES.map((file) => file.filename);
    expect(names).toEqual([
      "manifest.json",
      "rules.json",
      "content.js",
      "background.js",
      "popup.html",
      "popup.js",
      "options.html",
      "options.js",
      "everywidth-unblock-README.md",
    ]);
    const manifest = JSON.parse(EXTENSION_FILES[0].content) as Record<
      string,
      unknown
    >;
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.version).toBe("0.2.0");
    expect(manifest.icons).toMatchObject({ "128": "icons/icon128.png" });
    expect(manifest.options_page).toBe("options.html");
    const rules = JSON.parse(EXTENSION_FILES[1].content) as {
      condition: { resourceTypes: string[]; initiatorDomains: string[] };
    }[];
    expect(rules[0].condition.resourceTypes).toEqual(["sub_frame"]);
    expect(rules[0].condition.initiatorDomains).toEqual([
      "everywidth-xi.vercel.app",
      "localhost",
      "127.0.0.1",
    ]);
    const all = EXTENSION_FILES.map((file) => file.content).join("\n");
    expect(all).toContain("everywidth-unblock:ready");
    expect(all).toContain("everywidth-unblock:ping");
    expect(all).toContain("Test matrix");
    expect(all).toContain("netflix.com");
    expect(all).toContain("mobile Chrome/Safari");
    expect(all).toContain("Disable / uninstall");
    // Generic for any target site, not a 10-site allowlist.
    expect(all).toContain("any http/https site");
    const rule = (
      JSON.parse(EXTENSION_FILES[1].content) as {
        condition: Record<string, unknown>;
        action: { responseHeaders: { header: string }[] };
      }[]
    )[0];
    expect(rule.condition).not.toHaveProperty("urlFilter");
    expect(rule.condition).not.toHaveProperty("requestDomains");
    expect(rule.action.responseHeaders.map((h) => h.header)).toEqual([
      "x-frame-options",
      "content-security-policy",
      "content-security-policy-report-only",
    ]);
  });

  it("zip entries include README + 4 PNG icons and form a valid zip", () => {
    const entries = extensionZipEntries();
    expect(entries.map((entry) => entry.filename)).toContain("README.md");
    expect(entries.map((entry) => entry.filename)).toContain("icons/icon128.png");
    const zip = createZipBytes(entries);
    // Local header + end-of-central-directory signatures.
    expect([...zip.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const tail = zip.subarray(zip.length - 22);
    expect([...tail.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    expect(new DataView(tail.buffer, tail.byteOffset).getUint16(10, true)).toBe(
      entries.length,
    );
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("generates real PNG icons at each size", () => {
    for (const size of [16, 32, 48, 128]) {
      const png = extensionIconPng(size);
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const view = new DataView(png.buffer, png.byteOffset);
      expect(view.getUint32(16)).toBe(size); // IHDR width
      expect(view.getUint32(20)).toBe(size); // IHDR height
    }
  });
});
