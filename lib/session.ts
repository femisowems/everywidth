/**
 * Same-profile session honesty.
 *
 * Device frames are viewport sizes inside the SAME browser profile —
 * not an isolated device, browser or account. If the browser sends
 * cookies in the framed context, a site may show the user logged in
 * (e.g. their Google avatar inside the "MacBook" frame). Everywidth
 * cannot read cross-origin frame content, cookie values or
 * credentials; the workspace surfaces a small
 * "⚠ Same profile · may be logged in" pill on known account sites,
 * and the standalone extension's privacy pack (cookie-free preview
 * frames, per-site allowlist, Incognito preview, clear site data,
 * third-party-cookie toggle, opt-in cookie-presence badge) provides
 * the clean-view controls.
 */

export const ACCOUNT_HOSTS = [
  "google.com",
  "youtube.com",
  "facebook.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "netflix.com",
  "github.com",
  "amazon.com",
  "apple.com",
  "microsoft.com",
  "live.com",
  "paypal.com",
  "chase.com",
  "wellsfargo.com",
] as const;

/** True for known account hosts (incl. subdomains) and bank hosts. */
export function isAccountHost(host: string): boolean {
  const h = String(host || "").toLowerCase();
  if (!h) return false;
  if (h.includes("bank")) return true;
  return ACCOUNT_HOSTS.some((known) => h === known || h.endsWith(`.${known}`));
}
