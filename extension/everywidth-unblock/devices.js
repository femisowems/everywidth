/* exported EW_PRESETS, ewDeviceForWidth, ewNormalizeUrl, ewHostOf, ewRememberUrl, ewKnownAccountHost, ewHostAllowed */
/* Everywidth standalone — shared device presets + URL helpers.
   Loaded by popup, preview workspace, side panel and options.
   No network calls, no page content is read here. */
var EW_DEVICES = [
  { name: "iPhone 16 Pro", w: 402, h: 874, kind: "phone" },
  { name: "iPhone 15", w: 393, h: 852, kind: "phone" },
  { name: "iPhone SE", w: 375, h: 667, kind: "phone" },
  { name: "Galaxy S24", w: 360, h: 780, kind: "phone" },
  { name: "Pixel 9", w: 412, h: 915, kind: "phone" },
  { name: "iPad Mini", w: 768, h: 1024, kind: "tablet" },
  { name: "iPad Air", w: 820, h: 1180, kind: "tablet" },
  { name: "Laptop 1280", w: 1280, h: 800, kind: "laptop" },
  { name: "MacBook 1440", w: 1440, h: 900, kind: "laptop" },
  { name: "Desktop 1920", w: 1920, h: 1080, kind: "desktop" }
];
var EW_PRESETS = {
  core:   { label: "Core trio",       widths: [393, 768, 1440] },
  launch: { label: "Launch check",    widths: [375, 402, 768, 820, 1280, 1440] },
  mobile: { label: "Mobile only",     widths: [360, 375, 393, 402, 412] },
  wide:   { label: "Tablet + desktop", widths: [768, 820, 1280, 1440, 1920] },
  edges:  { label: "Breakpoint edges", widths: [639, 640, 767, 768, 1023, 1024, 1279, 1280] }
};
function ewDeviceForWidth(w) {
  for (var i = 0; i < EW_DEVICES.length; i++)
    if (EW_DEVICES[i].w === w) return EW_DEVICES[i];
  return { name: w + "px", w: w, h: Math.round(w * 0.72) + 240, kind: "custom" };
}
function ewNormalizeUrl(raw) {
  var s = String(raw || "").trim();
  if (!s) return "";
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(s)) s = "http://" + s;
  else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  try {
    var u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.href;
  } catch { return ""; }
}
function ewHostOf(url) {
  try { return new URL(url).hostname; } catch { return String(url || ""); }
}
function ewDefaults() {
  return {
    preset: "launch",
    theme: "auto",          /* auto | light | dark — extension surfaces only */
    recentsOptIn: false,    /* URLs are never stored unless this is on */
    recents: [],
    unblockEnabled: true,
    cookieFreePreview: false, /* strip Cookie/Set-Cookie in preview frames */
    allowlistOnly: false,     /* unblock only listed hosts */
    allowlist: [],
    sessionBadge: false       /* optional cookies permission, presence only */
  };
}
function ewLoadSettings(cb) {
  chrome.storage.local.get(["ewSettings"], function (got) {
    var d = ewDefaults(), s = (got && got.ewSettings) || {};
    for (var k in d) if (s[k] !== undefined) d[k] = s[k];
    cb(d);
  });
}
function ewSaveSettings(patch, cb) {
  ewLoadSettings(function (s) {
    for (var k in patch) s[k] = patch[k];
    chrome.storage.local.set({ ewSettings: s }, function () { if (cb) cb(s); });
  });
}
function ewRememberUrl(url) {
  ewLoadSettings(function (s) {
    if (!s.recentsOptIn || !url) return;
    var list = [url].concat(s.recents.filter(function (u) { return u !== url; })).slice(0, 8);
    ewSaveSettings({ recents: list });
  });
}

/* ---- privacy pack helpers ----
   Frames are viewport sizes in the SAME browser profile, not an
   isolated device. A framed site may see your existing session if
   the browser sends cookies in that framed context. Everywidth
   never reads cookie values or credentials. */
var EW_ACCOUNT_HOSTS = [
  "google.com", "youtube.com", "facebook.com", "instagram.com",
  "x.com", "twitter.com", "linkedin.com", "netflix.com",
  "github.com", "amazon.com", "apple.com", "microsoft.com",
  "live.com", "paypal.com", "bank", "chase.com", "wellsfargo.com"
];
function ewKnownAccountHost(host) {
  host = String(host || "").toLowerCase();
  return EW_ACCOUNT_HOSTS.some(function (h) {
    return host === h || host.endsWith("." + h) || host.indexOf(h) !== -1;
  });
}
function ewHostAllowed(host, settings) {
  if (!settings || !settings.allowlistOnly) return true;
  host = String(host || "").toLowerCase();
  return (settings.allowlist || []).some(function (entry) {
    entry = String(entry || "").trim().toLowerCase()
      .replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    return entry && (host === entry || host.endsWith("." + entry));
  });
}
