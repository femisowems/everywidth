import { describe, expect, it } from "vitest";
import {
  blockedExplanationCopy,
  hostOf,
  shouldShowBlockedExplanation,
  showWhyButtons,
  type AutoShowInput,
} from "../blocked";
import { knownVerdict } from "../router";
import { toWorkspaceData, useEverywidthStore } from "../store";

const base: AutoShowInput = {
  mode: "url",
  url: "https://github.com/",
  verdict: "blocked",
  kind: "blocked",
  shownHosts: [],
  effectiveMode: "screenshot",
  extensionDetected: false,
  dialogAlreadyOpen: false,
  anotherDialogOpen: false,
  typingInField: false,
};

describe("blocked-site explanation copy", () => {
  it("names the host and the browser security rule for blocked sites", () => {
    for (const host of ["github.com", "wakewater.com", "www.apple.com"]) {
      const verdict = knownVerdict(`https://${host}/`);
      expect(verdict.status).toBe("blocked");
      expect(verdict.xFrameOptions).not.toBe("");
      const copy = blockedExplanationCopy(host, verdict.status, "blocked");
      expect(copy.title).toContain(host);
      expect(copy.title).toContain("can't be viewed live here right now");
      expect(copy.body).toContain("X-Frame-Options");
      expect(copy.body).toContain("frame-ancestors");
      expect(copy.body).toContain("browser security rule");
      expect(copy.pill).toBe("Blocked headers");
    }
    // Exact header values ride along in the verdict for the dialog table.
    expect(knownVerdict("https://github.com/").xFrameOptions).toBe("deny");
    expect(knownVerdict("https://github.com/").frameAncestors).toBe("'none'");
    expect(knownVerdict("https://www.apple.com/").xFrameOptions).toBe("SAMEORIGIN");
  });

  it("uses softer copy for unknown and slow sites", () => {
    const unknown = blockedExplanationCopy("unlisted.example", "unknown", "unknown");
    expect(unknown.title).toContain("might not load");
    expect(unknown.body).toContain("may be slow, block embedding");
    expect(unknown.body).toContain("Check headers");
    expect(unknown.pill).toBe("Headers unknown");

    const slowUnknown = blockedExplanationCopy("unlisted.example", "unknown", "slow");
    expect(slowUnknown.pill).toBe("Slow or blocked");

    const slowEmbeddable = blockedExplanationCopy("example.com", "embeddable", "slow");
    expect(slowEmbeddable.title).toContain("taking a while");
    expect(slowEmbeddable.body).toContain("headers allow embedding");
    expect(slowEmbeddable.pill).toBe("Slow frame");
  });
});

describe("quiet explanation rules — nothing pops up automatically", () => {
  it("automatic opens never show, with or without the extension", () => {
    expect(shouldShowBlockedExplanation(base)).toBe(false);
    expect(
      shouldShowBlockedExplanation({ ...base, url: "https://wakewater.com/" }),
    ).toBe(false);
    expect(
      shouldShowBlockedExplanation({
        ...base,
        effectiveMode: "extension",
        extensionDetected: true,
      }),
    ).toBe(false);
    expect(
      shouldShowBlockedExplanation({ ...base, kind: "slow", verdict: "unknown" }),
    ).toBe(false);
  });

  it("Why? (force) opens on demand; never for demo, never stacks", () => {
    expect(shouldShowBlockedExplanation({ ...base, force: true })).toBe(true);
    expect(
      shouldShowBlockedExplanation({ ...base, shownHosts: ["github.com"], force: true }),
    ).toBe(true);
    expect(shouldShowBlockedExplanation({ ...base, mode: "demo", url: "", force: true })).toBe(false);
    expect(
      shouldShowBlockedExplanation({ ...base, anotherDialogOpen: true, force: true }),
    ).toBe(false);
    expect(
      shouldShowBlockedExplanation({ ...base, dialogAlreadyOpen: true, force: true }),
    ).toBe(false);
  });

  it("Why? buttons only without the extension, only for affected sites", () => {
    expect(showWhyButtons({ mode: "url", verdict: "blocked", anySlow: false })).toBe(true);
    expect(
      showWhyButtons({ mode: "url", verdict: "blocked", anySlow: false, extensionDetected: true }),
    ).toBe(false);
    expect(showWhyButtons({ mode: "url", verdict: "unknown", anySlow: false })).toBe(true);
    expect(showWhyButtons({ mode: "url", verdict: "embeddable", anySlow: true })).toBe(true);
    expect(showWhyButtons({ mode: "url", verdict: "embeddable", anySlow: false })).toBe(false);
    expect(showWhyButtons({ mode: "demo", verdict: "demo", anySlow: false })).toBe(false);
  });
});

describe("blocked explanation store state", () => {
  it("automatic open stays quiet, Why? opens, and state never persists", () => {
    const store = useEverywidthStore.getState();
    store.resetAll();
    useEverywidthStore.setState({ blockedShownHosts: [], blockedDialogOpen: false });
    store.setPreview("url", "https://github.com/");

    // Automatic attempt: silent, no popup.
    expect(useEverywidthStore.getState().openBlockedExplanation("blocked")).toBe(false);
    expect(useEverywidthStore.getState().blockedDialogOpen).toBe(false);
    // Why? reopens on demand.
    expect(useEverywidthStore.getState().openBlockedExplanation("blocked", true)).toBe(true);
    useEverywidthStore.getState().closeBlockedExplanation();

    // Embeddable sites get no automatic popup trigger from the router
    // (verdict is embeddable); shown-hosts/dialog state never persist.
    store.setPreview("url", "https://example.com/");
    expect(useEverywidthStore.getState().routerVerdict.status).toBe("embeddable");
    const data = toWorkspaceData(useEverywidthStore.getState());
    expect(data).not.toHaveProperty("blockedShownHosts");
    expect(data).not.toHaveProperty("blockedDialogOpen");
    expect(hostOf("https://www.apple.com/")).toBe("www.apple.com");
    store.resetAll();
  });

  it("clearBlockedShown is harmless; only Why? ever opens", () => {
    const store = useEverywidthStore.getState();
    store.resetAll();
    useEverywidthStore.setState({ blockedShownHosts: [], blockedDialogOpen: false });
    store.setPreview("url", "https://unlisted.example/");
    expect(useEverywidthStore.getState().openBlockedExplanation("unknown", true)).toBe(true);
    useEverywidthStore.getState().closeBlockedExplanation();
    expect(useEverywidthStore.getState().openBlockedExplanation("blocked")).toBe(false);
    useEverywidthStore.getState().clearBlockedShown("unlisted.example");
    expect(useEverywidthStore.getState().openBlockedExplanation("blocked")).toBe(false);
    expect(useEverywidthStore.getState().openBlockedExplanation("blocked", true)).toBe(true);
    useEverywidthStore.getState().closeBlockedExplanation();
    store.resetAll();
  });
});
