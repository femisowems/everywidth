/* Update checker (v0.3.12): semver, mocked fetch (ETag / 403 / 429 /
   offline / throttle / opt-out), dismiss + 7-day snooze, and the
   background worker's daily alarm + "!" badge with mocked chrome.
   Run: node --test tests/update-check.test.js */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const uc = require(path.join(ROOT, "update-check.js"));
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

function releaseJson(version, extra) {
  return {
    tag_name: "v" + version,
    html_url:
      "https://github.com/femisowems/everywidth/releases/tag/v" + version,
    published_at: "2026-12-30T00:00:00Z",
    assets: [{
      name: "everywidth-unblock.zip",
      browser_download_url:
        "https://github.com/femisowems/everywidth/releases/download/v" +
        version + "/everywidth-unblock.zip",
    }],
    ...(extra || {}),
  };
}
function fakeResponse({ status = 200, json = null, headers = {} } = {}) {
  const lower = {};
  for (const k of Object.keys(headers)) lower[k.toLowerCase()] = headers[k];
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => lower[String(n).toLowerCase()] || null },
    json: async () => json,
  };
}
function makeChecker({ fetchImpl, enabled = true, now = NOW, state = {} }) {
  let stored = { ...state };
  let clock = now;
  const checker = uc.createChecker({
    fetchFn: fetchImpl,
    currentVersion: "0.3.12",
    now: () => clock,
    readState: async () => stored,
    writeState: async (s) => { stored = { ...s }; },
    isEnabled: async () => enabled,
  });
  return { checker, stored: () => stored, setNow: (t) => { clock = t; } };
}

test("semver: parse/compare incl. prerelease, junk sorts below", () => {
  assert.strictEqual(uc.parseVersion("v0.3.12").version, "0.3.12");
  assert.strictEqual(uc.parseVersion("0.3"), null);
  assert.strictEqual(uc.parseVersion("latest"), null);
  assert.ok(uc.compareVersions("0.3.12", "0.3.9") > 0);
  assert.ok(uc.compareVersions("0.10.0", "0.9.9") > 0, "numeric, not lexical");
  assert.strictEqual(uc.compareVersions("v0.3.12", "0.3.12"), 0);
  assert.ok(uc.compareVersions("1.0.0", "1.0.0-beta.1") > 0);
  assert.ok(uc.compareVersions("1.0.0-beta.2", "1.0.0-beta.10") < 0);
  assert.ok(uc.compareVersions("bad", "0.3.12") < 0);
});

test("latest release: stable only, this repo's URLs, direct zip", () => {
  const rel = uc.parseLatestRelease(releaseJson("0.3.13"));
  assert.strictEqual(rel.version, "0.3.13");
  assert.match(rel.zipUrl, /releases\/download\/v0\.3\.13\/everywidth-unblock\.zip$/);
  assert.strictEqual(uc.parseLatestRelease(releaseJson("0.3.13", { draft: true })), null);
  assert.strictEqual(uc.parseLatestRelease(releaseJson("0.3.13", { prerelease: true })), null);
  assert.strictEqual(uc.parseLatestRelease({ tag_name: "v0.3.13-beta.1" }), null);
  assert.strictEqual(uc.parseLatestRelease({ tag_name: "nightly" }), null);
  assert.strictEqual(uc.parseLatestRelease(null), null);
  const foreign = uc.parseLatestRelease({
    tag_name: "v0.3.13",
    html_url: "https://evil.example/x",
    assets: [{ name: "everywidth-unblock.zip",
               browser_download_url: "https://evil.example/x.zip" }],
  });
  assert.strictEqual(foreign.releaseUrl,
    "https://github.com/femisowems/everywidth/releases/tag/v0.3.13");
  assert.strictEqual(foreign.zipUrl, "", "foreign zip URL dropped");
});

test("banner: newer only, dismiss per-version, snooze 7 days", () => {
  const base = { latestVersion: "0.3.13" };
  assert.strictEqual(uc.shouldShow(base, "0.3.12", NOW), true);
  assert.strictEqual(uc.shouldShow(base, "0.3.13", NOW), false);
  assert.strictEqual(uc.shouldShow(
    { ...base, dismissedVersion: "0.3.13" }, "0.3.12", NOW), false);
  assert.strictEqual(uc.shouldShow(
    { latestVersion: "0.3.14", dismissedVersion: "0.3.13" },
    "0.3.12", NOW), true, "still-newer re-shows after dismiss");
  const snoozed = { ...base, remindVersion: "0.3.13",
                    remindAfter: NOW + uc.REMIND_MS };
  assert.strictEqual(uc.shouldShow(snoozed, "0.3.12", NOW), false);
  assert.strictEqual(
    uc.shouldShow(snoozed, "0.3.12", NOW + uc.REMIND_MS + 1), true);
  assert.strictEqual(uc.shouldShow({}, "0.3.12", NOW), false);
  assert.strictEqual(uc.shouldShow(null, "0.3.12", NOW), false);
});

test("check: newer cached with ETag; daily throttle; manual bypass", async () => {
  let calls = 0;
  const seen = [];
  const { checker, stored, setNow } = makeChecker({
    fetchImpl: async (url, opts) => {
      calls += 1;
      seen.push({ url, opts });
      return fakeResponse({
        json: releaseJson("0.3.13"), headers: { etag: 'W/"abc"' },
      });
    },
  });
  const out = await checker.check({ manual: false });
  assert.strictEqual(out.status, "update-available");
  assert.strictEqual(out.newer, true);
  assert.strictEqual(seen[0].url, uc.LATEST_API);
  assert.strictEqual(seen[0].opts.credentials, "omit");
  assert.strictEqual(seen[0].opts.referrerPolicy, "no-referrer");
  assert.strictEqual(stored().etag, 'W/"abc"');
  assert.strictEqual(stored().checkedAt, NOW);
  assert.match(stored().zipUrl, /everywidth-unblock\.zip$/);
  setNow(NOW + 60 * 60 * 1000);
  assert.strictEqual((await checker.check({ manual: false })).status, "throttled");
  assert.strictEqual(calls, 1, "no second fetch within 24h");
  const manual = await checker.check({ manual: true });
  assert.strictEqual(manual.status, "update-available");
  assert.strictEqual(calls, 2, "manual tap bypasses the throttle");
  assert.strictEqual(seen[1].opts.headers["If-None-Match"], 'W/"abc"',
    "conditional request with cached ETag");
});

test("check: 304 keeps cached answer; up-to-date clears newer", async () => {
  const { checker, stored } = makeChecker({
    state: { etag: 'W/"abc"', latestVersion: "0.3.13",
             latestUrl: uc.RELEASES_URL + "/tag/v0.3.13",
             attemptedAt: NOW - DAY },
    fetchImpl: async () => fakeResponse({ status: 304 }),
  });
  const out = await checker.check({ manual: false });
  assert.strictEqual(out.status, "not-modified");
  assert.strictEqual(out.newer, true);
  assert.strictEqual(stored().checkedAt, NOW);
  const current = makeChecker({
    fetchImpl: async () => fakeResponse({ json: releaseJson("0.3.12") }),
  });
  const done = await current.checker.check({ manual: true });
  assert.strictEqual(done.status, "up-to-date");
  assert.strictEqual(done.newer, false);
});

test("check: 403/429 back off, no retry storm, manual respects it", async () => {
  let calls = 0;
  const { checker, stored, setNow } = makeChecker({
    fetchImpl: async () => {
      calls += 1;
      return fakeResponse({ status: 403, headers: { "retry-after": "3600" } });
    },
  });
  const out = await checker.check({ manual: false });
  assert.strictEqual(out.status, "rate-limited");
  assert.strictEqual(out.retryAfter, NOW + 60 * 60 * 1000);
  assert.strictEqual(stored().backoffUntil, NOW + 60 * 60 * 1000);
  setNow(NOW + 10 * 60 * 1000);
  assert.strictEqual((await checker.check({ manual: true })).status, "backoff");
  assert.strictEqual((await checker.check({ manual: false })).status, "backoff");
  assert.strictEqual(calls, 1, "backoff means zero extra requests");
  const reset = makeChecker({
    fetchImpl: async () => fakeResponse({
      status: 429,
      headers: { "x-ratelimit-reset": String(NOW / 1000 + 7200) },
    }),
  });
  const out2 = await reset.checker.check({ manual: true });
  assert.strictEqual(out2.retryAfter, NOW + 2 * 60 * 60 * 1000);
  assert.strictEqual(
    uc.backoffUntil({ "retry-after": "99999999" }, NOW), NOW + DAY,
    "absurd Retry-After clamped to a day");
});

test("check: offline silent, throttles automatic, manual may retry", async () => {
  let calls = 0;
  const { checker, setNow } = makeChecker({
    fetchImpl: async () => { calls += 1; throw new Error("offline"); },
  });
  const out = await checker.check({ manual: false });
  assert.strictEqual(out.status, "offline");
  assert.strictEqual(out.newer, false);
  setNow(NOW + 60 * 1000);
  assert.strictEqual((await checker.check({ manual: false })).status, "throttled");
  assert.strictEqual(calls, 1);
  assert.strictEqual((await checker.check({ manual: true })).status, "offline");
  assert.strictEqual(calls, 2);
});

test("check: opt-out stops automatic + nagging; manual still checks", async () => {
  let calls = 0;
  const { checker } = makeChecker({
    enabled: false,
    state: { latestVersion: "0.3.13" },
    fetchImpl: async () => {
      calls += 1;
      return fakeResponse({ json: releaseJson("0.3.13") });
    },
  });
  assert.strictEqual((await checker.check({ manual: false })).status, "disabled");
  assert.strictEqual(calls, 0);
  const status = await checker.status();
  assert.strictEqual(status.enabled, false);
  assert.strictEqual(status.newer, false, "no banner/badge nagging when off");
  const manual = await checker.check({ manual: true });
  assert.strictEqual(manual.status, "update-available");
  assert.strictEqual(calls, 1);
});

test("check: concurrent taps share one in-flight request", async () => {
  let calls = 0;
  const { checker } = makeChecker({
    fetchImpl: async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return fakeResponse({ json: releaseJson("0.3.13") });
    },
  });
  const [a, b] = await Promise.all([
    checker.check({ manual: true }), checker.check({ manual: true }),
  ]);
  assert.strictEqual(calls, 1);
  assert.strictEqual(a.status, "update-available");
  assert.strictEqual(b.status, "update-available");
});

test("dismiss / remindLater persist per version", async () => {
  const { checker, stored } = makeChecker({
    state: { latestVersion: "0.3.13" },
    fetchImpl: async () => fakeResponse({ json: releaseJson("0.3.13") }),
  });
  await checker.remindLater("0.3.13");
  assert.strictEqual(stored().remindAfter, NOW + uc.REMIND_MS);
  assert.strictEqual((await checker.status()).newer, false);
  await checker.dismiss("0.3.13");
  assert.strictEqual(stored().dismissedVersion, "0.3.13");
  assert.strictEqual(stored().remindAfter, 0);
  assert.strictEqual((await checker.status()).newer, false);
});

test("background: daily alarm, install check, ! badge, opt-out clears", async () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.strictEqual(manifest.version, "0.3.12");
  assert.ok(manifest.permissions.includes("alarms"));
  assert.deepStrictEqual(manifest.host_permissions, ["<all_urls>"],
    "existing host access covers api.github.com; no new host permission");
  const listeners = {};
  const badges = [];
  const alarmsCreated = [];
  const alarmsCleared = [];
  let fetchCalls = 0;
  let storedSettings = {};
  let storedUpdate = {};
  const chrome = {
    runtime: {
      id: "test-extension-id",
      getManifest: () => manifest,
      getURL: (p) => "chrome-extension://test-extension-id/" + p,
      onInstalled: { addListener: (fn) => { listeners.installed = fn; } },
      onStartup: { addListener: (fn) => { listeners.startup = fn; } },
      onMessage: { addListener: (fn) => { listeners.message = fn; } },
      onConnect: { addListener() {} },
    },
    storage: {
      local: {
        get(keys, cb) {
          const out = {};
          for (const k of keys) {
            if (k === "ewSettings") out.ewSettings = storedSettings;
            if (k === uc.STORAGE_KEY) out[uc.STORAGE_KEY] = storedUpdate;
          }
          cb(out);
        },
        set(obj, cb) {
          if (obj.ewSettings) storedSettings = obj.ewSettings;
          if (obj[uc.STORAGE_KEY]) storedUpdate = obj[uc.STORAGE_KEY];
          if (cb) cb();
        },
      },
      session: { get: (k, cb) => cb({}), set: (o, cb) => cb && cb(),
                 remove: (k, cb) => cb && cb() },
      onChanged: { addListener: (fn) => { listeners.storage = fn; } },
    },
    alarms: {
      get: (name, cb) => cb(undefined),
      create: (name, info) => alarmsCreated.push({ name, info }),
      clear: (name, cb) => { alarmsCleared.push(name); if (cb) cb(true); },
      onAlarm: { addListener: (fn) => { listeners.alarm = fn; } },
    },
    action: {
      setBadgeText: (o) => badges.push(o),
      setBadgeBackgroundColor() {},
      setTitle() {},
    },
    declarativeNetRequest: {
      updateDynamicRules: (o, cb) => cb && cb(),
      updateSessionRules: (o, cb) => cb && cb(),
    },
    contextMenus: { create() {}, removeAll: (cb) => cb(),
                    onClicked: { addListener() {} } },
    commands: { onCommand: { addListener() {} } },
    tabs: {
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
      onRemoved: { addListener() {} },
      query: (q, cb) => { if (cb) cb([]); return Promise.resolve([]); },
      create() {},
    },
    windows: { onFocusChanged: { addListener() {} } },
    sidePanel: { setPanelBehavior: (o, cb) => cb && cb() },
    scripting: { executeScript: (o, cb) => cb && cb() },
    permissions: { contains: (o, cb) => cb(false),
                   onAdded: { addListener() {} },
                   onRemoved: { addListener() {} } },
  };
  const ctx = {
    console, URL, chrome, setTimeout, clearTimeout,
    setInterval, clearInterval, Promise, Date, Math, JSON,
    AbortController,
    fetch: async () => {
      fetchCalls += 1;
      return fakeResponse({
        json: releaseJson("0.3.13"), headers: { etag: 'W/"bg"' },
      });
    },
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.importScripts = (...files) => {
    for (const f of files)
      vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx);
  };
  vm.createContext(ctx);
  vm.runInContext(read("background.js"), ctx);
  const tick = () => new Promise((r) => setTimeout(r, 30));
  listeners.installed();
  await tick();
  assert.strictEqual(alarmsCreated.length, 1, "daily alarm armed on install");
  assert.strictEqual(alarmsCreated[0].name, uc.ALARM_NAME);
  assert.strictEqual(alarmsCreated[0].info.delayInMinutes, 1440);
  assert.strictEqual(alarmsCreated[0].info.periodInMinutes, 1440);
  assert.strictEqual(fetchCalls, 1, "install check ran once");
  assert.ok(badges.some((b) => b.text === "!" && b.tabId === undefined),
    '"!" badge set for the newer release');
  assert.strictEqual(storedUpdate.latestVersion, "0.3.13");
  assert.strictEqual(storedUpdate.etag, 'W/"bg"');
  listeners.alarm({ name: uc.ALARM_NAME });
  await tick();
  assert.strictEqual(fetchCalls, 1, "alarm within 24h is throttled");
  const ask = (msg, sender) => new Promise((resolve) => {
    listeners.message(msg, sender, resolve);
  });
  const ext = { url: "chrome-extension://test-extension-id/popup.html" };
  const status = await ask({ type: "ew-update-status" }, ext);
  assert.strictEqual(status.newer, true);
  assert.strictEqual(status.latestVersion, "0.3.13");
  const refused = await ask({ type: "ew-update-check", manual: true },
    { url: "https://example.com/", tab: { id: 1 } });
  assert.strictEqual(refused, null, "web pages cannot trigger checks");
  assert.strictEqual(fetchCalls, 1);
  await ask({ type: "ew-update-dismiss", version: "0.3.13" }, ext);
  await tick();
  assert.strictEqual(badges[badges.length - 1].text, "",
    "dismiss clears the badge");
  storedSettings = { updateCheckDaily: false };
  listeners.storage({ ewSettings: {} }, "local");
  await tick();
  assert.deepStrictEqual(alarmsCleared, [uc.ALARM_NAME],
    "opt-out clears the daily alarm");
  assert.strictEqual(fetchCalls, 1, "opt-out check does not fetch");
});

test("surfaces: banner + manual button + opt-out toggle, honest copy", () => {
  for (const f of ["popup.html", "capture.html", "options.html"]) {
    const html = read(f);
    assert.match(html, /id="updateBanner"/, f);
    assert.match(html, /id="updateCheckBtn"[^>]*>Check for updates</, f);
    assert.match(html, /id="updateRemindBtn"[^>]*>Remind me in 7 days</, f);
    assert.match(html, /id="updateDismissBtn"[^>]*>Dismiss this version</, f);
    assert.match(html, /ever auto-installed/, f);
    assert.match(html, /replace the contents of your permanent/, f);
    assert.match(html, /update-check\.js/, f);
  }
  assert.match(read("popup.js"), /wireUpdateUi/);
  assert.match(read("capture.js"), /wireUpdateUi/);
  assert.match(read("options.html"), /id="updateCheckChk"/);
  assert.match(read("options.html"), /chrome\.alarms/);
  assert.match(read("options.js"), /updateCheckDaily/);
  assert.match(read("devices.js"), /updateCheckDaily: true/);
  const bg = read("background.js");
  assert.match(bg, /chrome\.alarms\.create/);
  assert.match(bg, /periodInMinutes: 24 \* 60/);
  assert.match(bg, /text: show \? "!" : ""/);
  assert.doesNotMatch(read("update-check.js"),
    /document\.cookie|location\.href/, "checker reads no page data");
});
