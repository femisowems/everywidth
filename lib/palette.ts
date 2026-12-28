/**
 * Command palette (⌘K) logic: grouping (incl. the Pages group for
 * Guide / Help / Changelog / Contact / Privacy), fuzzy ranking, frequent-command
 * tracking and recent-website removal. Pure and framework-free so it is
 * unit-tested directly; the React component owns rendering, focus and
 * localStorage.
 *
 * Privacy: usage counts are keyed by command id only. Recent websites
 * are never tracked, logged, or put in usage storage — their rows carry
 * `noTrack`, and removal only ever edits the saved recent list.
 */

export type PaletteGroup =
  | "Presets"
  | "Frequent"
  | "Actions"
  | "Recent"
  | "Devices"
  | "Export"
  | "Settings"
  | "Pages";

/**
 * Calm first-glance order (#76): Presets (Start simple first, the
 * established default), then your Recent sites and Frequent commands —
 * the things you reopen the palette for — before the full Actions,
 * Devices, Export, Settings and Pages catalogues.
 */
export const PALETTE_GROUP_ORDER: PaletteGroup[] = [
  "Presets",
  "Recent",
  "Frequent",
  "Actions",
  "Devices",
  "Export",
  "Settings",
  "Pages",
];

export interface PaletteBadge {
  label: string;
  tone?: "current" | "neutral" | "off";
}

export interface PaletteAction {
  id: string;
  label: string;
  group: PaletteGroup;
  description?: string;
  /** Screen-reader label when the visible row stays terse (recents). */
  ariaLabel?: string;
  keywords?: string;
  /** Icon name understood by CommandPalette's inline icon set. */
  icon?: string;
  badges?: PaletteBadge[];
  /** Shortcut hint chips, e.g. ["⌘", "Z"]. */
  keys?: string[];
  /** Keep the palette open after running (toggles, clear-recents). */
  keepOpen?: boolean;
  /** Never record usage for this row (recent websites). */
  noTrack?: boolean;
  /** Set on recent-website rows: the URL the × / Delete removes. */
  recentUrl?: string;
  run: () => void;
}

export interface PaletteUsageEntry {
  n: number;
  last: number;
}

export type PaletteUsage = Record<string, PaletteUsageEntry>;

export interface PaletteSection {
  group: PaletteGroup;
  items: PaletteAction[];
}

/** Display label for a saved recent website (protocol stripped). */
export function recentLabel(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/**
 * Remove one recent website. Returns a new list; the site currently
 * previewing is untouched (this only edits the saved recents).
 */
export function removeRecent(recent: string[], url: string): string[] {
  return recent.filter((item) => item !== url);
}

/**
 * Fuzzy subsequence score: -1 = no match. Bonuses for a contiguous
 * substring, word boundaries and consecutive letters, so "iph16",
 * "strt smpl" and "shr lnk" all land where you'd expect. The gap
 * penalty keeps "recent" from matching "Reset screens to…" on stray
 * letters.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 0;
  const at = t.indexOf(q);
  if (at > -1) return 120 - Math.min(at, 40) + (at === 0 ? 30 : 0);

  // Best-alignment DP (greedy first-letter matching fails "smpl" in
  // "Preset: Start simple" — the s in Preset poisons the span).
  const charScore = (i: number) =>
    10 + (i === 0 || /[\s\-_/+·:]/.test(t[i - 1]) ? 12 : 0);
  const NEG = -1e9;
  let prev: number[] = [];
  for (let i = 0; i < t.length; i++) {
    prev.push(t[i] === q[0] ? charScore(i) - i * 0.3 : NEG);
  }
  for (let j = 1; j < q.length; j++) {
    const cur: number[] = [];
    let prefix = NEG;
    for (let i = 0; i < t.length; i++) {
      if (i >= 2 && prev[i - 2] > NEG / 2) {
        prefix = Math.max(prefix, prev[i - 2] + (i - 2) * 6);
      }
      if (t[i] !== q[j]) {
        cur.push(NEG);
        continue;
      }
      let best = NEG;
      if (prefix > NEG / 2) best = Math.max(best, prefix - (i - 1) * 6);
      if (i > 0 && prev[i - 1] > NEG / 2) best = Math.max(best, prev[i - 1] + 14);
      cur.push(best > NEG / 2 ? best + charScore(i) : NEG);
    }
    prev = cur;
  }
  const score = Math.max(...prev) - (t.length - q.length) * 0.15;
  return score > 0 ? score : -1;
}

/**
 * Score one action against a (possibly multi-token) query. Every token
 * must match somewhere: label weighs most, then keywords, description,
 * group. Frequent commands get a small boost; Start simple keeps a
 * nudge; Clear-all-recents only ranks first when the query actually
 * asks to clear/remove.
 */
export function scorePaletteAction(
  action: PaletteAction,
  query: string,
  usage: PaletteUsage,
): number {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  let total = 0;
  for (const token of tokens) {
    const best = Math.max(
      fuzzyScore(token, action.label) * 3,
      fuzzyScore(token, action.keywords ?? "") * 2,
      fuzzyScore(token, action.description ?? ""),
      fuzzyScore(token, action.group) * 0.5,
    );
    if (best < 0) return -1;
    total += best;
  }
  // An exact label prefix ("set…" → "Settings") outranks fuzzy hits.
  const labelLower = action.label.toLowerCase();
  if (tokens.some((token) => labelLower.startsWith(token))) total += 90;
  else if (tokens.some((token) => labelLower.includes(` ${token}`))) total += 40;
  const used = usage[action.id];
  if (used?.n) total += Math.min(used.n, 6) * 5;
  if (action.id === "preset-start") total += 6;
  if (
    action.id === "clear-recents" &&
    !tokens.some((token) => /^(clear|remove|delete|forget|erase)/.test(token))
  ) {
    total -= 160;
  }
  return total;
}

/** Most-used commands, cloned into the Frequent group with a ×N badge. */
export function frequentActions(
  actions: PaletteAction[],
  usage: PaletteUsage,
  limit = 4,
): PaletteAction[] {
  const byId = new Map(actions.map((action) => [action.id, action]));
  return Object.keys(usage)
    .filter((id) => byId.has(id) && usage[id].n >= 1 && !byId.get(id)?.noTrack)
    .sort(
      (a, b) =>
        usage[b].n - usage[a].n || (usage[b].last ?? 0) - (usage[a].last ?? 0),
    )
    .slice(0, limit)
    .map((id) => {
      const action = byId.get(id) as PaletteAction;
      return {
        ...action,
        group: "Frequent" as PaletteGroup,
        badges: [
          { label: `×${usage[id].n}`, tone: "neutral" as const },
          ...(action.badges ?? []),
        ],
      };
    });
}

/**
 * Order actions into display sections. With no query: Presets first
 * (Start simple is the first row), then Recent, Frequent, Actions,
 * Devices, Export, Settings, Pages — each in authored order. With a query:
 * fuzzy-ranked, grouped by each group's best hit.
 */
export function paletteSections(
  actions: PaletteAction[],
  query: string,
  usage: PaletteUsage,
): PaletteSection[] {
  const q = query.trim();
  let ordered: PaletteAction[];
  if (q) {
    ordered = actions
      .map((action) => ({ action, score: scorePaletteAction(action, q, usage) }))
      .filter((row) => row.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.action);
  } else {
    ordered = [];
    for (const group of PALETTE_GROUP_ORDER) {
      if (group === "Frequent") {
        ordered.push(...frequentActions(actions, usage));
      } else {
        ordered.push(...actions.filter((action) => action.group === group));
      }
    }
  }
  const sections: PaletteSection[] = [];
  const seen = new Map<PaletteGroup, PaletteSection>();
  for (const action of ordered) {
    let section = seen.get(action.group);
    if (!section) {
      section = { group: action.group, items: [] };
      seen.set(action.group, section);
      sections.push(section);
    }
    section.items.push(action);
  }
  return sections;
}

/** Label split into matched/unmatched segments for <mark> highlighting.
 *  Multi-token queries highlight each token's letters in turn; if any
 *  token does not appear in the label, the label stays plain. */
export function matchSegments(
  label: string,
  query: string,
): { text: string; match: boolean }[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [{ text: label, match: false }];
  const t = label.toLowerCase();
  const marked = new Array<boolean>(label.length).fill(false);
  for (const token of tokens) {
    let qi = 0;
    const hits: number[] = [];
    for (let i = 0; i < label.length && qi < token.length; i++) {
      if (t[i] === token[qi]) {
        hits.push(i);
        qi++;
      }
    }
    if (qi < token.length) return [{ text: label, match: false }];
    for (const i of hits) marked[i] = true;
  }
  const segments: { text: string; match: boolean }[] = [];
  for (let i = 0; i < label.length; i++) {
    const last = segments[segments.length - 1];
    if (last && last.match === marked[i]) last.text += label[i];
    else segments.push({ text: label[i], match: marked[i] });
  }
  return segments;
}

/** Parse stored usage defensively; anything malformed becomes empty. */
export function parsePaletteUsage(raw: string | null): PaletteUsage {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const usage: PaletteUsage = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as PaletteUsageEntry).n === "number"
      ) {
        usage[id] = {
          n: (entry as PaletteUsageEntry).n,
          last:
            typeof (entry as PaletteUsageEntry).last === "number"
              ? (entry as PaletteUsageEntry).last
              : 0,
        };
      }
    }
    return usage;
  } catch {
    return {};
  }
}
