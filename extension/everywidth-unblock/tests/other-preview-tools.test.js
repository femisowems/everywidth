/* Mocked-chrome tests for Other preview tools presets (v0.3.4).
   Run: node --test tests/other-preview-tools.test.js
   Loads the exact devices.js / background.js shipped in the zip. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const devicesSrc = fs.readFileSync(path.join(root, "devices.js"), "utf8");
const backgroundSrc = fs.readFileSync(path.join(root, "background.js"), "utf8");
const optionsHtml = fs.readFileSync(path.join(root, "options.html"), "utf8");
const optionsJs = fs.readFileSync(path.join(root, "options.js"), "utf8");
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

const PRESETS = [
  "screenfly.org",
  "responsivetesttool.com",
  "amiresponsive.co.uk",
  "mobileviewer.io",
  "toolgrid.io",
  "stylizecode.com"
];

function loadDevices() {
  const ctx = { console, URL };
  vm.createContext(ctx);
  vm.runInContext(devicesSrc, ctx);
  return ctx;
}

test("presets: exactly the verified live tools, no retired/parked domains", () => {
  const ctx = loadDevices();
  assert.deepStrictEqual([...ctx.EW_PREVIEW_TOOL_PRESETS], PRESETS);
  assert.ok(!ctx.EW_PREVIEW_TOOL_PRESETS.includes("responsivedesignchecker.com"));
  assert.ok(!ctx.EW_PREVIEW_TOOL_PRESETS.includes("viewportresizer.com"));
  for (const d of ctx.EW_PREVIEW_TOOL_PRESETS)
    assert.strictEqual(ctx.ewNormalizeOriginDomain(d), d);
});

test("defaults: presets prefilled, toggle off (inert)", () => {
  const ctx = loadDevices();
  const d = ctx.ewDefaults();
  assert.strictEqual(d.extraOriginsEnabled, false);
  assert.deepStrictEqual([...d.extraOrigins], PRESETS);
  /* mutating a defaults list must not mutate the preset constant */
  d.extraOrigins.push("example.com");
  assert.deepStrictEqual([...ctx.ewDefaults().extraOrigins], PRESETS);
});

test("merge: Add top presets keeps user origins, dedupes, caps", () => {
  const ctx = loadDevices();
  const merged = ctx.ewExtraOriginDomains({
    extraOrigins: ["responsivetesttool.com", "my-tool.example"]
      .concat(ctx.EW_PREVIEW_TOOL_PRESETS)
  });
  assert.deepStrictEqual([...merged],
    ["responsivetesttool.com", "my-tool.example",
     "screenfly.org", "amiresponsive.co.uk", "mobileviewer.io",
     "toolgrid.io", "stylizecode.com"]);
});

test("options UI: presets listed, explicit Add button, rows fit list", () => {
  for (const d of PRESETS) assert.ok(optionsHtml.includes(d), d);
  assert.ok(optionsHtml.includes('id="extraOriginsPresets"'));
  assert.ok(optionsHtml.includes("Add top presets"));
  assert.ok(optionsJs.includes("EW_PREVIEW_TOOL_PRESETS"));
  assert.ok(!optionsHtml.includes("responsivedesignchecker.com"));
});

test("manifest: v0.3.12, no injection into preset sites, scripting required for capture", () => {
  assert.strictEqual(manifest.version, "0.3.12");
  const matches = manifest.content_scripts.flatMap((c) => c.matches);
  for (const d of PRESETS)
    assert.ok(!matches.some((m) => m.includes(d)), d);
  assert.deepStrictEqual(manifest.permissions.sort(),
    ["activeTab", "alarms", "contextMenus", "declarativeNetRequest",
     "scripting", "sidePanel", "storage"]);
});

test("background: rule 2002 carries every preset as initiatorDomain", async () => {
  const rules = { dynamic: [], session: [] };
  let stored = {};
  const listeners = {};
  const chrome = {
    runtime: {
      id: "test-extension-id",
      getManifest: () => manifest,
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener(fn) { listeners.message = fn; } },
      onConnect: { addListener() {} }
    },
    storage: {
      local: {
        get(keys, cb) { cb({ ewSettings: stored }); },
        set(obj, cb) { stored = obj.ewSettings; if (cb) cb(); }
      },
      session: { get(k, cb) { cb({}); }, set(o, cb) { if (cb) cb(); },
                 remove(k, cb) { if (cb) cb(); } },
      onChanged: { addListener() {} }
    },
    declarativeNetRequest: {
      updateDynamicRules(opts, cb) {
        rules.dynamic = rules.dynamic
          .filter((r) => !opts.removeRuleIds.includes(r.id))
          .concat(opts.addRules || []);
        if (cb) cb();
        return Promise.resolve();
      },
      updateSessionRules(opts, cb) {
        rules.session = rules.session
          .filter((r) => !opts.removeRuleIds.includes(r.id))
          .concat(opts.addRules || []);
        if (cb) cb();
        return Promise.resolve();
      },
      getDynamicRules: () => Promise.resolve(rules.dynamic),
      getSessionRules: () => Promise.resolve(rules.session)
    },
    contextMenus: { create() {}, removeAll(cb) { if (cb) cb(); },
                    onClicked: { addListener() {} } },
    commands: { onCommand: { addListener() {} } },
    tabs: { onActivated: { addListener() {} },
            onUpdated: { addListener() {} },
            onRemoved: { addListener() {} },
            query: () => Promise.resolve([]),
            get: () => Promise.reject(new Error("no tab")) },
    windows: { onFocusChanged: { addListener() {} } },
    sidePanel: { setPanelBehavior: () => Promise.resolve() },
    action: { setBadgeText: () => Promise.resolve() },
    scripting: {},
    permissions: { contains: (o, cb) => cb(false),
                   onAdded: { addListener() {} },
                   onRemoved: { addListener() {} } }
  };
  const ctx = { console, URL, chrome, setTimeout, clearTimeout,
                setInterval, clearInterval, Promise, Date, Math, JSON };
  ctx.self = ctx; ctx.globalThis = ctx;
  ctx.importScripts = (...files) => {
    for (const f of files)
      vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
  };
  vm.createContext(ctx);
  vm.runInContext(backgroundSrc, ctx);
  const tick = () => new Promise((r) => setTimeout(r, 30));

  /* Default (off): no rule 2002 even though presets are prefilled. */
  stored = {};
  listeners.message({ type: "ew-scope-refresh" }, {}, () => {});
  await tick();
  assert.ok(!rules.dynamic.some((r) => r.id === 2002),
    "off by default: no rule 2002");

  /* Enabled with presets: rule 2002, sub_frame, all preset initiators. */
  stored = { extraOriginsEnabled: true, extraOrigins: PRESETS.slice() };
  listeners.message({ type: "ew-scope-refresh" }, {}, () => {});
  await tick();
  const rule = rules.dynamic.find((r) => r.id === 2002);
  assert.ok(rule, "rule 2002 present when enabled");
  assert.deepStrictEqual([...rule.condition.initiatorDomains], PRESETS);
  assert.deepStrictEqual([...rule.condition.resourceTypes], ["sub_frame"]);
  const removed = rule.action.responseHeaders.map((h) => h.header);
  assert.ok(removed.includes("x-frame-options"));
  assert.ok(removed.includes("content-security-policy"));

  /* Existing user list is honoured as-is (never auto-expanded). */
  stored = { extraOriginsEnabled: true,
             extraOrigins: ["responsivetesttool.com"] };
  listeners.message({ type: "ew-scope-refresh" }, {}, () => {});
  await tick();
  const rule2 = rules.dynamic.find((r) => r.id === 2002);
  assert.deepStrictEqual([...rule2.condition.initiatorDomains],
    ["responsivetesttool.com"]);
});
