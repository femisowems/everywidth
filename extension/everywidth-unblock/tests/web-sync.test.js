/* Web Preview Sync scroll (v0.3.7): exact direct frames only. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const backgroundSrc = fs.readFileSync(path.join(root, "background.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

function makePort(name, sender) {
  const port = {
    name,
    sender,
    sent: [],
    _message: null,
    _disconnect: null,
    onMessage: { addListener(fn) { port._message = fn; } },
    onDisconnect: { addListener(fn) { port._disconnect = fn; } },
    postMessage(msg) { port.sent.push(msg); },
    emit(msg) { port._message(msg); },
    disconnect() { if (port._disconnect) port._disconnect(); }
  };
  return port;
}

async function loadBackground() {
  const listeners = {};
  const registered = [];
  const injected = [];
  const chrome = {
    runtime: {
      id: "test-extension-id",
      getManifest: () => manifest,
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener(fn) { listeners.message = fn; } },
      onConnect: { addListener(fn) { listeners.connect = fn; } }
    },
    storage: {
      local: {
        get(keys, cb) { cb({ ewSettings: {} }); },
        set(obj, cb) { if (cb) cb(); }
      },
      session: {
        get(k, cb) { cb({}); },
        set(o, cb) { if (cb) cb(); },
        remove(k, cb) { if (cb) cb(); }
      },
      onChanged: { addListener() {} }
    },
    declarativeNetRequest: {
      updateDynamicRules(opts, cb) { if (cb) cb(); return Promise.resolve(); },
      updateSessionRules(opts, cb) { if (cb) cb(); return Promise.resolve(); },
      getDynamicRules: () => Promise.resolve([]),
      getSessionRules: () => Promise.resolve([])
    },
    contextMenus: {
      create() {},
      removeAll(cb) { if (cb) cb(); },
      onClicked: { addListener() {} }
    },
    commands: { onCommand: { addListener() {} } },
    tabs: {
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
      onRemoved: { addListener(fn) { listeners.tabRemoved = fn; } },
      query: () => Promise.resolve([]),
      get: () => Promise.reject(new Error("no tab")),
      sendMessage(tabId, msg, opts, cb) { if (cb) cb(); }
    },
    windows: { onFocusChanged: { addListener() {} } },
    sidePanel: { setPanelBehavior: () => Promise.resolve() },
    action: { setBadgeText: () => Promise.resolve() },
    scripting: {
      getRegisteredContentScripts: () => Promise.resolve(registered),
      registerContentScripts(scripts) {
        registered.push(...scripts);
        return Promise.resolve();
      },
      updateContentScripts(scripts) {
        registered.splice(0, registered.length, ...scripts);
        return Promise.resolve();
      },
      unregisterContentScripts: () => Promise.resolve(),
      executeScript(opts) {
        injected.push(opts);
        return Promise.resolve([]);
      }
    },
    permissions: {
      contains: (o, cb) => cb(false),
      onAdded: { addListener() {} },
      onRemoved: { addListener() {} }
    }
  };
  const ctx = {
    console, URL, chrome, setTimeout, clearTimeout,
    setInterval, clearInterval, Promise, Date, Math, JSON
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.importScripts = (...files) => {
    for (const f of files)
      vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
  };
  vm.createContext(ctx);
  vm.runInContext(backgroundSrc, ctx);
  await new Promise((r) => setTimeout(r, 10));
  return { listeners, registered, injected };
}

test("manifest/content bridge: v0.3.10 sync-scroll capability, no new permission", () => {
  assert.strictEqual(manifest.version, "0.3.10");
  assert.ok(!manifest.permissions.includes("debugger"));
  const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
  assert.match(content, /"sync-scroll"/);
  assert.match(content, /everywidth-unblock:sync-start/);
  assert.match(content, /surface: "web"/);
});

test("web session joins direct frames, refuses nested/other-tab, relays ratio", async () => {
  const { listeners, registered, injected } = await loadBackground();
  const owner = makePort("ew-scroll-together-owner", {
    tab: { id: 42, windowId: 1, url: "https://everywidth.starterdev.com/" },
    frameId: 0,
    url: "https://everywidth.starterdev.com/"
  });
  listeners.connect(owner);
  owner.emit({
    type: "ew-scroll-together-start",
    surface: "web",
    previewUrl: "https://example.com/",
    token: "tok-1",
    workspaceTabId: 999 /* must be ignored; sender tab wins */
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(owner.sent.some((m) =>
    m.type === "ew-scroll-together-started" && m.ok && m.token === "tok-1"));
  assert.ok(registered.some((s) => s.matches.includes("https://example.com/*")));
  assert.ok(injected.some((o) =>
    o.target.tabId === 42 && o.target.allFrames && o.files.includes("scroll-together.js")));

  const hello = (sender, msg) => {
    let answer;
    listeners.message(
      { type: "ew-scroll-together-hello", ...msg },
      sender,
      (res) => { answer = res; }
    );
    return answer;
  };
  const direct = hello(
    { tab: { id: 42 }, frameId: 7, url: "https://example.com/" },
    {
      isTop: false,
      ancestorOrigin: "https://everywidth.starterdev.com",
      origin: "https://example.com"
    }
  );
  assert.strictEqual(direct.enabled, true);
  assert.strictEqual(direct.role, "preview");

  const nested = hello(
    { tab: { id: 42 }, frameId: 8, url: "https://example.com/embed" },
    {
      isTop: false,
      ancestorOrigin: "https://example.com",
      origin: "https://example.com"
    }
  );
  assert.strictEqual(nested.enabled, false);

  const otherTab = hello(
    { tab: { id: 43 }, frameId: 7, url: "https://example.com/" },
    {
      isTop: false,
      ancestorOrigin: "https://everywidth.starterdev.com",
      origin: "https://example.com"
    }
  );
  assert.strictEqual(otherTab.enabled, false);

  const p1 = makePort("ew-scroll-together", { tab: { id: 42 }, frameId: 7 });
  const p2 = makePort("ew-scroll-together", { tab: { id: 42 }, frameId: 9 });
  listeners.connect(p1);
  listeners.connect(p2);
  p1.emit({ type: "hello", sessionId: direct.sessionId, role: "preview", ratio: 0 });
  p2.emit({ type: "hello", sessionId: direct.sessionId, role: "preview", ratio: 0 });
  assert.ok(owner.sent.some((m) =>
    m.type === "ew-scroll-together-status" && m.participants === 2));

  p1.emit({ type: "scroll", ratio: 0.5 });
  assert.ok(p2.sent.some((m) => m.type === "apply" && m.ratio === 0.5));
  assert.ok(!p1.sent.some((m) => m.type === "apply"));

  owner.emit({ type: "ew-scroll-together-stop" });
  assert.ok(p1.sent.some((m) => m.type === "disable"));
  assert.ok(p2.sent.some((m) => m.type === "disable"));
});

test("web session refuses a non-Everywidth owner", async () => {
  const { listeners } = await loadBackground();
  const owner = makePort("ew-scroll-together-owner", {
    tab: { id: 7, windowId: 1, url: "https://evil.example/" },
    frameId: 0,
    url: "https://evil.example/"
  });
  listeners.connect(owner);
  owner.emit({
    type: "ew-scroll-together-start",
    surface: "web",
    previewUrl: "https://example.com/",
    token: "tok-x"
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(owner.sent.some((m) => m.ok === false && m.token === "tok-x"));
});
