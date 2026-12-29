import { describe, expect, it } from "vitest";
import {
  EXTENSION_FILES,
  effectiveRouterMode,
  knownVerdict,
  nextRouterMode,
  screenshotContract,
} from "../router";
import { decodeShareState, encodeShareState } from "../share-state";
import { toWorkspaceData, useEverywidthStore } from "../store";
import { DEFAULT_WORKSPACE_DATA } from "../types";

describe("hybrid preview router verdicts", () => {
  it("routes blocked sites silently: live via Unblock when detected, else Screenshot", () => {
    for (const host of ["github.com", "wakewater.com", "google.com"]) {
      const verdict = knownVerdict(`https://${host}/`);
      expect(verdict.status).toBe("blocked");
      expect(effectiveRouterMode("auto", "url", verdict.status, true)).toBe("extension");
      expect(effectiveRouterMode("auto", "url", verdict.status, false)).toBe("screenshot");
      expect(effectiveRouterMode("auto", "url", verdict.status)).toBe("screenshot");
    }
  });

  it("keeps verified embeddable sites live under Auto", () => {
    for (const host of ["example.com", "starterdev.com", "en.wikipedia.org"]) {
      const verdict = knownVerdict(`https://${host}/`);
      expect(verdict.status).toBe("embeddable");
      expect(effectiveRouterMode("auto", "url", verdict.status)).toBe("live");
    }
  });

  it("treats localhost/staging as live and unknown hosts as live-first", () => {
    expect(knownVerdict("http://localhost:5173/").status).toBe("embeddable");
    expect(knownVerdict("http://192.168.1.20:3000/").status).toBe("embeddable");
    const unknown = knownVerdict("https://some-unlisted-site.example/");
    expect(unknown.status).toBe("unknown");
    expect(effectiveRouterMode("auto", "url", unknown.status)).toBe("live");
  });

  it("explicit modes override Auto, demo never placeholders", () => {
    expect(effectiveRouterMode("live", "url", "blocked")).toBe("live");
    expect(effectiveRouterMode("extension", "url", "blocked")).toBe("extension");
    expect(effectiveRouterMode("proxy", "url", "embeddable")).toBe("proxy");
    expect(effectiveRouterMode("auto", "demo", "demo")).toBe("live");
  });

  it("cycles Auto → Live → Screenshot → Extension → Proxy → Auto", () => {
    expect(nextRouterMode("auto")).toBe("live");
    expect(nextRouterMode("live")).toBe("screenshot");
    expect(nextRouterMode("screenshot")).toBe("extension");
    expect(nextRouterMode("extension")).toBe("proxy");
    expect(nextRouterMode("proxy")).toBe("auto");
  });
});

describe("router persistence", () => {
  it("persists and shares the mode, defaulting old payloads to Auto", () => {
    const data = { ...DEFAULT_WORKSPACE_DATA, routerMode: "screenshot" as const };
    expect(decodeShareState(encodeShareState(data))?.routerMode).toBe("screenshot");

    const legacy = { v: 3, mode: "demo", url: "", frames: [] };
    const encoded = btoa(JSON.stringify(legacy))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(decodeShareState(`#s=${encoded}`)?.routerMode).toBe("auto");

    const bogus = { ...DEFAULT_WORKSPACE_DATA, routerMode: "banana" as never };
    expect(decodeShareState(encodeShareState(bogus))?.routerMode).toBe("auto");
  });

  it("never persists or shares the proxy gate; hydrate resets it", () => {
    const store = useEverywidthStore.getState();
    store.setRouterMode("proxy");
    store.setProxyEnabled(true);
    const data = toWorkspaceData(useEverywidthStore.getState());
    expect(data.routerMode).toBe("proxy");
    expect(data).not.toHaveProperty("proxyEnabled");
    expect(decodeShareState(encodeShareState(data))).not.toHaveProperty("proxyEnabled");

    useEverywidthStore.getState().hydrate({ ...data, mode: "url", url: "https://github.com/" });
    const after = useEverywidthStore.getState();
    expect(after.proxyEnabled).toBe(false);
    expect(after.routerMode).toBe("proxy");
    expect(after.routerVerdict.status).toBe("blocked");
    after.resetAll();
    expect(useEverywidthStore.getState().routerMode).toBe("auto");
    expect(useEverywidthStore.getState().proxyEnabled).toBe(false);
  });

  it("setPreview computes the instant verdict", () => {
    const store = useEverywidthStore.getState();
    store.setPreview("url", "https://wakewater.com/");
    expect(useEverywidthStore.getState().routerVerdict.status).toBe("blocked");
    store.setPreview("url", "https://starterdev.com/");
    expect(useEverywidthStore.getState().routerVerdict.status).toBe("embeddable");
    store.setPreview("demo", "");
    expect(useEverywidthStore.getState().routerVerdict.status).toBe("demo");
  });
});

describe("standalone extension + screenshot contract", () => {
  it("ships the scoped MV3 package with a handshake", () => {
    expect(EXTENSION_FILES.map((file) => file.filename)).toEqual([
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
    const rules = JSON.parse(EXTENSION_FILES[1].content) as {
      condition: { resourceTypes: string[]; initiatorDomains: string[] };
    }[];
    expect(rules[0].condition.resourceTypes).toEqual(["sub_frame"]);
    expect(rules[0].condition.initiatorDomains).toContain("everywidth.starterdev.com");
    expect(EXTENSION_FILES[2].content).toContain("everywidth-unblock:ready");
    expect(EXTENSION_FILES[2].content).toContain("everywidth-unblock:ping");
  });

  it("screenshot contract is honest about service-required", () => {
    const contract = screenshotContract("https://github.com/");
    expect(contract).toContain("POST /api/screenshot");
    expect(contract).toContain("service-required");
    expect(contract).toContain("https://github.com/");
  });
});
