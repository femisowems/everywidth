import { readFileSync } from "node:fs";
import { join } from "node:path";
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
      expect(site.extensionNote).toContain("v0.3.12");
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

describe("Everywidth standalone extension MV3 package (v0.3.12)", () => {
  it("ships standalone surfaces, scoped session/dynamic unblock, privacy pack", () => {
    expect(EXTENSION_VERSION).toBe("0.3.12");
    const names = EXTENSION_FILES.map((file) => file.filename);
    expect(names).toEqual([
      "manifest.json",
      "rules.json",
      "content.js",
      "background.js",
      "devices.js",
      "ew.css",
      "popup.html",
      "popup.js",
      "preview.html",
      "preview.js",
      "sidepanel.html",
      "sidepanel.js",
      "options.html",
      "options.js",
      "capture.html",
      "capture.js",
      "editor-core.js",
      "editor.js",
      "editor.css",
      "scroll-together.js",
      "update-check.js",
      "README.md",
      "PRIVACY.md",
      "CHANGELOG.md",
      "capture-core.js",
      "tests/fullpage-capture.test.js",
      "tests/other-preview-tools.test.js",
      "tests/web-capture.test.js",
      "tests/web-sync.test.js",
      "tests/editor.test.js",
      "tests/update-check.test.js",
    ]);
    const manifest = JSON.parse(EXTENSION_FILES[0].content) as Record<
      string,
      unknown
    >;
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.version).toBe("0.3.12");
    expect(manifest.name).toBe("Everywidth — Preview & Unblock");
    expect(manifest.short_name).toBe("Everywidth — Preview & Unblock");
    expect(
      (manifest.action as { default_title?: string }).default_title,
    ).toBe("Everywidth — Preview & Unblock");
    expect(manifest.minimum_chrome_version).toBe("114");
    expect(manifest.icons).toMatchObject({ "128": "icons/icon128.png" });
    expect(manifest.permissions).toEqual([
      "declarativeNetRequest",
      "contextMenus",
      "storage",
      "sidePanel",
      "activeTab",
      "scripting",
      // v0.3.12 update checker: daily timer only. The GitHub
      // latest-release request rides the existing <all_urls> host
      // access — no new host permission.
      "alarms",
    ]);
    expect(manifest.host_permissions).toEqual(["<all_urls>"]);
    // Privacy permissions remain optional + click-requested only.
    expect(manifest.optional_permissions).toEqual([
      "cookies",
      "browsingData",
      "privacy",
    ]);
    expect(manifest.side_panel).toEqual({ default_path: "sidepanel.html" });
    expect(manifest.options_ui).toMatchObject({ page: "options.html" });
    const commands = manifest.commands as Record<
      string,
      { suggested_key: { default: string } }
    >;
    expect(commands["preview-current-tab"].suggested_key.default).toBe(
      "Alt+Shift+E",
    );
    expect(commands["open-side-panel"].suggested_key.default).toBe("Alt+Shift+W");
    // No static ruleset: session (standalone) + dynamic (web) rules are
    // managed by the background worker so allowlist/cookie-free apply.
    expect(manifest).not.toHaveProperty("declarative_net_request");
    const rules = JSON.parse(EXTENSION_FILES[1].content) as {
      condition: { resourceTypes: string[]; initiatorDomains: string[] };
      action: { responseHeaders: { header: string }[] };
    }[];
    expect(rules[0].condition.resourceTypes).toEqual(["sub_frame"]);
    expect(rules[0].condition.initiatorDomains).toEqual([
      "everywidth.starterdev.com",
      "everywidth-xi.vercel.app",
      "localhost",
      "127.0.0.1",
    ]);
    expect(rules[0].condition).not.toHaveProperty("urlFilter");
    expect(rules[0].condition).not.toHaveProperty("requestDomains");
    expect(rules[0].action.responseHeaders.map((h) => h.header)).toEqual([
      "x-frame-options",
      "content-security-policy",
      "content-security-policy-report-only",
    ]);

    const all = EXTENSION_FILES.map((file) => file.content).join("\n");
    // Handshake + standalone entry points + session scoping.
    expect(all).toContain("everywidth-unblock:ready");
    expect(all).toContain("everywidth-unblock:ping");
    expect(all).toContain("everywidth-unblock:sync-start");
    expect(all).toContain('"sync-scroll"');
    expect(all).toContain("updateSessionRules");
    expect(all).toContain("updateDynamicRules");
    expect(all).toContain("ew-preview-page");
    expect(all).toContain("Preview this page at every width");
    // Privacy pack: cookie-free, presence-only badge, incognito, clear.
    expect(all).toContain("cookieFreePreview");
    expect(all).toContain("Same profile");
    expect(all).toContain("values are");
    expect(all).toContain("ew-open-incognito");
    expect(all).toContain("ew-clear-site-data");
    expect(all).toContain("allowlistOnly");
    // Docs: test matrix, limits, uninstall, generic scope.
    expect(all).toContain("netflix.com");
    expect(all).toContain("mobile Chrome/Safari");
    expect(all).toContain("any http/https site");
    expect(BLOCKED_FIXES[4].status).toBe("Standalone v0.3.12");
    expect(BLOCKED_FIXES[4].body).toContain("Alt+Shift+E");
    expect(BLOCKED_FIXES[4].body).toContain("privacy pack");
    // v0.3.1 other preview tools: opt-in origin list, rule 2002 scoped
    // to sub-frames initiated by enabled origins, no injection there.
    expect(all).toContain("responsivetesttool.com");
    // v0.3.4: top preview-tool presets, still opt-in/off by default.
    for (const preset of [
      "screenfly.org",
      "amiresponsive.co.uk",
      "mobileviewer.io",
      "toolgrid.io",
      "stylizecode.com",
    ]) {
      expect(all).toContain(preset);
    }
    expect(all).toContain("EW_PREVIEW_TOOL_PRESETS");
    expect(all).toContain("extraOriginsEnabled: false");
    expect(all).toContain("Add top presets");
    expect(all).toContain("initiatorDomains");
    expect(all).toContain("extraOriginsEnabled");
    expect(all).toContain("ewExtraOriginDomains");
    const contentScripts = manifest.content_scripts as { matches: string[] }[];
    expect(contentScripts[0].matches).toEqual([
      "https://everywidth.starterdev.com/*",
      "https://everywidth-xi.vercel.app/*",
      "http://localhost/*",
      "http://127.0.0.1/*",
    ]);
    expect(manifest).not.toHaveProperty("web_accessible_resources");
    expect(manifest.homepage_url).toBe("https://everywidth.starterdev.com");
    // v0.3.3: Scroll together + bound full-page capture.
    expect(all).toContain("scroll-together");
    expect(all).toContain("Scroll together");
    // v0.3.10 silent capture bridge, no debugger permission.
    expect(all).toContain("everywidth-unblock:capture");
    expect(all).toContain("captureVisibleTab");
    expect(manifest.permissions).not.toContain("debugger");
    // v0.3.12 update checker: daily alarm + throttled wake check,
    // ETag/backoff, banner + "!" badge, manual install only.
    expect(all).toContain("ew-update-check");
    expect(all).toContain("chrome.alarms.create");
    expect(all).toContain("periodInMinutes: 24 * 60");
    expect(all).toContain(
      "api.github.com/repos/femisowems/everywidth/releases/latest",
    );
    expect(all).toContain("If-None-Match");
    expect(all).toContain("updateCheckDaily");
    expect(all).toContain("Check for updates");
    expect(all).toContain("Remind me in 7 days");
    expect(all).toContain("Dismiss this version");
    expect(all).toContain("never auto-installed");
  });

  it("embedded package is byte-identical to extension/everywidth-unblock/", () => {
    for (const file of EXTENSION_FILES) {
      const onDisk = readFileSync(
        join(process.cwd(), "extension/everywidth-unblock", file.filename),
        "utf8",
      );
      expect(onDisk, file.filename).toBe(file.content);
    }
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
