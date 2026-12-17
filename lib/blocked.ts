/**
 * Blocked-site explanation — pure logic, on demand only.
 *
 * Quiet by design: nothing pops up automatically. When Unblock is
 * detected, Auto loads blocked sites live silently. Without it, a
 * small Why? button (and Get Unblock) is the only affordance; tapping
 * it opens the plain-language explanation with exact header values
 * and the honest alternatives. Unknown/slow sites get softer copy.
 */

import type { EffectiveMode, EmbedVerdict } from "./router";

export type BlockedKind = "blocked" | "unknown" | "slow";

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export interface BlockedCopy {
  title: string;
  /** Plain-language body; header names are rendered in <b> by the dialog. */
  body: string;
  pill: string;
  pillClass: "pill bad" | "pill warn";
}

export function blockedExplanationCopy(
  host: string,
  verdict: EmbedVerdict,
  kind: BlockedKind,
): BlockedCopy {
  const name = host || "This site";
  if (verdict === "blocked") {
    return {
      title: `${name} can't be viewed live here right now`,
      body:
        "This site can't be viewed live here right now because it blocks " +
        "embedding with X-Frame-Options / CSP frame-ancestors. " +
        "This is a browser security rule Everywidth can't override from a web page.",
      pill: "Blocked headers",
      pillClass: "pill bad",
    };
  }
  if (kind === "slow" && verdict === "embeddable") {
    return {
      title: `${name} is taking a while to load`,
      body:
        "This site's headers allow embedding, so the frame may just be slow — " +
        "or it may require login, a bot check, or a network Everywidth can't reach. " +
        "Give it a moment, reload the frame, or use one of the alternatives below.",
      pill: "Slow frame",
      pillClass: "pill warn",
    };
  }
  return {
    title: `${name} might not load in frames`,
    body:
      "Everywidth hasn't confirmed this site's framing headers yet. If frames " +
      "stay blank, it may be slow, block embedding with X-Frame-Options / " +
      "CSP frame-ancestors, or require login or a bot check. " +
      "Tap Check headers for a definite answer, or use an alternative below.",
    pill: kind === "slow" ? "Slow or blocked" : "Headers unknown",
    pillClass: "pill warn",
  };
}

export interface AutoShowInput {
  mode: "demo" | "url";
  url: string;
  verdict: EmbedVerdict;
  kind: BlockedKind;
  /** Hosts already explained this session (lowercase). */
  shownHosts: readonly string[];
  effectiveMode: EffectiveMode;
  extensionDetected: boolean;
  dialogAlreadyOpen: boolean;
  /** Another modal is open — never stack popups; Why? remains. */
  anotherDialogOpen: boolean;
  /** Slow popups never steal focus mid-typing. */
  typingInField: boolean;
  force?: boolean;
}

/**
 * Whether the explanation may open. Only forced opens (Why? buttons,
 * palette) ever open it — automatic popups are gone. Forced opens
 * still never stack on another dialog or open for the demo.
 */
export function shouldShowBlockedExplanation(input: AutoShowInput): boolean {
  if (input.mode !== "url" || !input.url) return false;
  if (input.dialogAlreadyOpen || input.anotherDialogOpen) return false;
  return input.force === true;
}

/** Whether Why? affordances belong on screen for the current site. */
export function showWhyButtons(input: {
  mode: "demo" | "url";
  verdict: EmbedVerdict;
  anySlow: boolean;
  extensionDetected?: boolean;
}): boolean {
  // With Unblock on, blocked sites just load live — no Why? needed.
  if (input.extensionDetected) return false;
  return (
    input.mode === "url" &&
    (input.verdict === "blocked" || input.verdict === "unknown" || input.anySlow)
  );
}
