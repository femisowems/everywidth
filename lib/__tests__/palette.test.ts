import { describe, expect, it } from "vitest";
import {
  frequentActions,
  fuzzyScore,
  matchSegments,
  paletteSections,
  parsePaletteUsage,
  recentLabel,
  removeRecent,
  scorePaletteAction,
  type PaletteAction,
} from "../palette";

const noop = () => {};
const action = (partial: Partial<PaletteAction>): PaletteAction => ({
  id: "x",
  label: "X",
  group: "Actions",
  run: noop,
  ...partial,
});

const ACTIONS: PaletteAction[] = [
  action({
    id: "preset-start",
    label: "Preset: Start simple",
    group: "Presets",
    description: "Desktop Full HD + iPhone 16 Pro · 2 screens",
    keywords: "calm default desktop iphone two screens",
  }),
  action({
    id: "preset-launch",
    label: "Preset: Launch check",
    group: "Presets",
    description: "8 screens",
    keywords: "full sweep release qa",
  }),
  action({
    id: "copy-share",
    label: "Copy share link",
    group: "Export",
    description: "A link that restores this exact setup",
    keywords: "share copy link url send restore",
  }),
  action({
    id: "add-iphone16pro",
    label: "Add iPhone 16 Pro",
    group: "Devices",
    description: "402 × 874 CSS px · DPR 3 · phone",
    keywords: "add device phone iphone 402x874",
  }),
  action({
    id: "recent-0",
    label: "example.com/pricing",
    group: "Recent",
    description: "Preview this recent website again · × or Del removes it",
    keywords: "recent website history site example.com/pricing",
    noTrack: true,
    recentUrl: "https://example.com/pricing",
  }),
  action({
    id: "clear-recents",
    label: "Clear all recent websites",
    group: "Recent",
    description: "Remove all saved sites from this browser",
    keywords: "clear remove delete all recent websites history forget privacy",
    noTrack: true,
    keepOpen: true,
  }),
  action({
    id: "reset-screens",
    label: "Reset screens to default",
    group: "Actions",
    description: "Desktop Full HD + iPhone 16 Pro",
    keywords: "reset default screens start simple calm two",
  }),
];

describe("fuzzyScore", () => {
  it("matches subsequences and rejects non-matches", () => {
    expect(fuzzyScore("smpl", "Preset: Start simple")).toBeGreaterThan(0);
    expect(fuzzyScore("iph16", "Add iPhone 16 Pro")).toBeGreaterThan(0);
    expect(fuzzyScore("zzz", "Preset: Start simple")).toBe(-1);
    expect(fuzzyScore("", "anything")).toBe(0);
  });

  it("ranks a contiguous substring above scattered letters", () => {
    expect(fuzzyScore("share", "Copy share link")).toBeGreaterThan(
      fuzzyScore("shr", "Copy share link"),
    );
  });
});

describe("scorePaletteAction", () => {
  it("requires every token to match somewhere", () => {
    const share = ACTIONS[2];
    expect(scorePaletteAction(share, "shr lnk", {})).toBeGreaterThan(0);
    expect(scorePaletteAction(share, "shr zzz", {})).toBe(-1);
  });

  it("keeps Clear-all below generic recent searches, first when asked", () => {
    const clear = ACTIONS[5];
    const recent = ACTIONS[4];
    expect(scorePaletteAction(clear, "recent", {})).toBeLessThan(
      scorePaletteAction(recent, "recent", {}),
    );
    expect(scorePaletteAction(clear, "clear recent", {})).toBeGreaterThan(
      scorePaletteAction(recent, "clear recent", {}),
    );
  });
});

describe("scorePaletteAction ranking", () => {
  it("an exact label prefix outranks a fuzzy description hit", () => {
    const settings = action({
      id: "settings",
      label: "Settings",
      group: "Settings",
      description: "Theme and data",
    });
    const other = action({
      id: "other",
      label: "Reset screens",
      description: "Settings are kept",
    });
    expect(scorePaletteAction(settings, "set", {})).toBeGreaterThan(
      scorePaletteAction(other, "set", {}),
    );
    const sections = paletteSections([other, settings], "set", {});
    expect(sections.flatMap((s) => s.items)[0].id).toBe("settings");
  });
});

describe("paletteSections", () => {
  it("opens with Presets — Start simple first — Recent before Actions (#76)", () => {
    const sections = paletteSections(ACTIONS, "", {});
    expect(sections.map((s) => s.group)).toEqual([
      "Presets",
      "Recent",
      "Actions",
      "Devices",
      "Export",
    ]);
    expect(sections[0].items[0].id).toBe("preset-start");
    // Recent sites lead the catalogue groups; Clear all stays with them.
    expect(sections[1].items.map((a) => a.id)).toEqual([
      "recent-0",
      "clear-recents",
    ]);
  });

  it("inserts Frequent after Recent and never tracks recent sites", () => {
    const usage = {
      "copy-share": { n: 3, last: 10 },
      "recent-0": { n: 9, last: 99 },
    };
    const sections = paletteSections(ACTIONS, "", usage);
    expect(sections.map((s) => s.group)).toEqual([
      "Presets",
      "Recent",
      "Frequent",
      "Actions",
      "Devices",
      "Export",
    ]);
    const frequent = sections.find((s) => s.group === "Frequent");
    expect(frequent?.items.map((a) => a.id)).toEqual(["copy-share"]);
    expect(frequent?.items[0].badges?.[0].label).toBe("×3");
  });

  it("keeps every command reachable with no query (nothing dropped)", () => {
    const sections = paletteSections(ACTIONS, "", {});
    const ids = sections.flatMap((s) => s.items.map((a) => a.id)).sort();
    expect(ids).toEqual(ACTIONS.map((a) => a.id).sort());
  });

  it("fuzzy-searches across groups, best group first", () => {
    const sections = paletteSections(ACTIONS, "iph16", {});
    const flat = sections.flatMap((s) => s.items.map((a) => a.id));
    expect(flat[0]).toBe("add-iphone16pro");
    expect(flat).not.toContain("copy-share");
  });

  it("returns nothing for a query with no matches", () => {
    expect(paletteSections(ACTIONS, "qqqq", {})).toEqual([]);
  });
});

describe("frequentActions", () => {
  it("orders by count, then recency, capped at the limit", () => {
    const usage = {
      "preset-launch": { n: 2, last: 5 },
      "copy-share": { n: 2, last: 9 },
      "preset-start": { n: 7, last: 1 },
    };
    expect(frequentActions(ACTIONS, usage, 2).map((a) => a.id)).toEqual([
      "preset-start",
      "copy-share",
    ]);
  });
});

describe("recent websites", () => {
  it("labels strip the protocol", () => {
    expect(recentLabel("https://example.com/a")).toBe("example.com/a");
    expect(recentLabel("http://localhost:5173/")).toBe("localhost:5173/");
  });

  it("removing one keeps the rest, in order, without mutating", () => {
    const recent = ["https://a.com/", "https://b.com/", "https://c.com/"];
    expect(removeRecent(recent, "https://b.com/")).toEqual([
      "https://a.com/",
      "https://c.com/",
    ]);
    expect(recent).toHaveLength(3);
    expect(removeRecent(recent, "https://missing.com/")).toEqual(recent);
  });
});

describe("matchSegments", () => {
  it("marks the matched letters of a single-token query", () => {
    const segments = matchSegments("Copy share link", "shr");
    expect(segments.filter((s) => s.match).map((s) => s.text).join("")).toBe("shr");
    expect(segments.map((s) => s.text).join("")).toBe("Copy share link");
  });

  it("highlights every token of a multi-token query", () => {
    const segments = matchSegments("Copy share link", "shr lnk");
    expect(segments.filter((s) => s.match).map((s) => s.text).join("")).toBe("shrlnk");
    expect(segments.map((s) => s.text).join("")).toBe("Copy share link");
  });

  it("leaves the label plain for unmatched queries", () => {
    expect(matchSegments("Copy share link", "zzz")).toEqual([
      { text: "Copy share link", match: false },
    ]);
    expect(matchSegments("Copy share link", "shr zzz")).toEqual([
      { text: "Copy share link", match: false },
    ]);
    expect(matchSegments("Copy share link", "")).toEqual([
      { text: "Copy share link", match: false },
    ]);
  });
});

describe("parsePaletteUsage", () => {
  it("accepts well-formed usage and rejects anything else", () => {
    expect(parsePaletteUsage('{"copy-share":{"n":2,"last":5}}')).toEqual({
      "copy-share": { n: 2, last: 5 },
    });
    expect(parsePaletteUsage(null)).toEqual({});
    expect(parsePaletteUsage("not json")).toEqual({});
    expect(parsePaletteUsage('{"x":{"n":"many"}}')).toEqual({});
    expect(parsePaletteUsage("[1,2]")).toEqual({});
  });
});
