/* Mocked-chrome tests for bound capture (v0.3.3).
   Run: node --test tests/fullpage-capture.test.js
   Reproduces the reported bug: user on paypal.com/ca/home, capture
   page showed a previous "Visible area https://stripe.com/en-ca"
   image (only a footer slice). The stale record sat in
   chrome.storage.session because the new capture's storage write
   failed (quota) and the failure was ignored. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const core = require(path.join(ROOT, "capture-core.js"));

/* ---------- pure core ---------- */

test("plan: retina tall page downscales, never crops the bottom", () => {
  const plan = core.planCapture({
    pageHeight: 20000, viewportWidth: 1200, viewportHeight: 800,
    bitmapWidth: 2400, bitmapHeight: 1600 /* DPR 2 */
  });
  assert.strictEqual(plan.coveredHeight, 20000);
  assert.strictEqual(plan.truncated, false);
  assert.ok(plan.canvasHeight <= core.MAX_CANVAS_HEIGHT, plan.canvasHeight);
  assert.strictEqual(plan.downscaled, true);
  const last = plan.offsets[plan.offsets.length - 1];
  const dest = core.segmentDest(plan, last);
  assert.ok(dest.y + dest.h <= plan.canvasHeight + 1,
    `last segment ${dest.y}+${dest.h} within canvas ${plan.canvasHeight}`);
});

test("plan: offsets cover the page exactly, last pulled to bottom", () => {
  assert.deepStrictEqual(core.segmentOffsets(2400, 800), [0, 800, 1600]);
  assert.deepStrictEqual(core.segmentOffsets(2500, 800), [0, 800, 1600, 1700]);
  assert.deepStrictEqual(core.segmentOffsets(500, 800), [0]);
  const plan = core.planCapture({
    pageHeight: 999999, viewportWidth: 1000, viewportHeight: 800,
    bitmapWidth: 1000, bitmapHeight: 800
  });
  assert.strictEqual(plan.truncated, true);
  assert.ok(plan.offsets.length <= core.MAX_SEGMENTS);
});

test("verify: wrong tab / window / URL / inactive all refuse", () => {
  const expected = { tabId: 7, windowId: 1, url: "https://www.paypal.com/ca/home", title: "PayPal" };
  const tab = { id: 7, windowId: 1, url: expected.url, title: "PayPal", active: true };
  assert.strictEqual(core.verifySnapshot(expected, tab).ok, true);
  assert.strictEqual(core.verifySnapshot(expected, { ...tab, id: 8 }).ok, false);
  assert.strictEqual(core.verifySnapshot(expected, { ...tab, windowId: 2 }).ok, false);
  assert.strictEqual(core.verifySnapshot(expected,
    { ...tab, url: "https://stripe.com/en-ca" }).ok, false);
  assert.strictEqual(core.verifySnapshot(expected, { ...tab, active: false }).ok, false);
  const titled = core.verifySnapshot(expected, { ...tab, title: "PayPal (1)" });
  assert.strictEqual(titled.ok, true);
  assert.strictEqual(titled.warnings.length, 1);
});

test("filename: host, path, kind and timestamp — no silent overwrite", () => {
  const name = core.filenameFor({
    url: "https://www.paypal.com/ca/home", kind: "full-page",
    at: "2026-12-17T20:31:01.671Z", ext: "png"
  });
  assert.match(name, /^everywidth-www-paypal-com-ca-home-full-page-\d{8}-\d{6}\.png$/);
});

test("encode: oversized PNG gets JPEG fallbacks within budget", () => {
  assert.deepStrictEqual(core.encodeAttempts(1000),
    [{ type: "image/png", ext: "png", scale: 1 }]);
  const attempts = core.encodeAttempts(core.SESSION_DATA_URL_BUDGET + 1);
  assert.ok(attempts.length > 1 && attempts[0].type === "image/jpeg");
  assert.strictEqual(core.fitsSessionBudget("x".repeat(100)), true);
  assert.strictEqual(
    core.fitsSessionBudget("x".repeat(core.SESSION_DATA_URL_BUDGET + 1)), false);
});

/* ---------- mocked chrome + page ---------- */

function makeHarness(opts = {}) {
  const page = Object.assign({
    url: "https://www.paypal.com/ca/home", title: "PayPal Canada",
    vw: 1000, vh: 800, dpr: 1, pageHeight: 2400, scrollY: 300,
    scrollLock: false
  }, opts.page || {});
  const tabs = new Map();
  const addTab = (t) => { tabs.set(t.id, t); return t; };
  addTab({ id: 7, windowId: 1, url: page.url, title: page.title, active: true });
  addTab({ id: 8, windowId: 1, url: "https://stripe.com/en-ca",
           title: "Stripe", active: false });
  let nextTabId = 900;
  const sessionStore = {
    /* The stale record from the bug report. */
    ewCapture: { label: "Visible area", url: "https://stripe.com/en-ca",
                 at: "2026-12-17T20:31:01.671Z",
                 dataUrl: "data:image/png;base64,STALE-STRIPE-FOOTER" }
  };
  const sessionQuota = opts.sessionQuota || 10485760;
  const listeners = { message: [], activated: [], removed: [] };
  const calls = { captureVisibleTab: [], tabsCreate: [], tabsUpdate: [],
                  badge: [], drawImage: [] };
  let markedScroller = null;

  const scrollingElement = {
    clientHeight: page.vh,
    get scrollHeight() { return page.pageHeight; },
    get scrollTop() { return page.scrollY; },
    set scrollTop(v) { page.scrollY = v; },
    scrollLeft: 0,
    setAttribute() { markedScroller = scrollingElement; },
    removeAttribute() { markedScroller = null; }
  };
  const documentFake = {
    title: page.title,
    scrollingElement,
    documentElement: scrollingElement,
    body: { get scrollHeight() { return page.pageHeight; } },
    querySelector(sel) {
      return sel.includes("data-ew-capture-scroller") ? markedScroller : null;
    },
    querySelectorAll() { return []; }
  };
  const windowFake = {
    innerWidth: page.vw, innerHeight: page.vh, devicePixelRatio: page.dpr,
    scrollX: 0,
    get scrollY() { return page.scrollY; },
    scrollTo(o) {
      if (page.scrollLock) return;
      const max = Math.max(0, page.pageHeight - page.vh);
      page.scrollY = Math.min(Math.max(0, o.top || 0), max);
    },
    getComputedStyle() { return { position: "static", overflowY: "visible" }; }
  };

  class FakeCanvas {
    constructor(w, h) { this.width = w; this.height = h; }
    getContext() {
      const self = this;
      return { drawImage(...args) { calls.drawImage.push({ canvas: self, args }); } };
    }
    convertToBlob({ type }) {
      const factor = type === "image/jpeg" ? 0.02 : (opts.pngFactor ?? 0.05);
      const size = Math.max(64, Math.round(this.width * this.height * factor));
      const bytes = new Uint8Array(size);
      return Promise.resolve({
        type, size,
        arrayBuffer: () => Promise.resolve(bytes.buffer)
      });
    }
  }

  const chrome = {
    runtime: {
      id: "test-extension-id", lastError: null,
      getURL: (p) => "chrome-extension://test-extension-id/" + p,
      onStartup: { addListener() {} },
      onInstalled: { addListener() {} },
      onMessage: { addListener(fn) { listeners.message.push(fn); } },
      onConnect: { addListener() {} },
      sendMessage() {}
    },
    storage: {
      local: {
        get(keys, cb) { cb({}); },
        set(obj, cb) { if (cb) cb(); }
      },
      session: {
        get(keys, cb) { cb({ ewCapture: sessionStore.ewCapture }); },
        set(obj, cb) {
          const size = JSON.stringify(obj).length;
          if (size > sessionQuota) {
            chrome.runtime.lastError =
              { message: "Session storage quota bytes exceeded." };
            cb();
            chrome.runtime.lastError = null;
            return;
          }
          sessionStore.ewCapture = obj.ewCapture;
          chrome.runtime.lastError = null;
          cb();
        }
      },
      onChanged: { addListener() {} }
    },
    tabs: {
      query(q, cb) {
        const active = [...tabs.values()].filter((t) => t.active);
        cb(q && q.active ? active.slice(0, 1) : [...tabs.values()]);
      },
      get(id, cb) {
        const tab = tabs.get(id);
        chrome.runtime.lastError = tab ? null : { message: "No tab with id" };
        cb(tab ? { ...tab } : undefined);
        chrome.runtime.lastError = null;
      },
      create(props, cb) {
        const tab = addTab({ id: nextTabId++, windowId: props.windowId || 1,
                             url: props.url, title: "", active: !!props.active });
        calls.tabsCreate.push({ ...props, id: tab.id });
        if (cb) cb({ ...tab });
      },
      update(id, props, cb) {
        const tab = tabs.get(id);
        calls.tabsUpdate.push({ id, ...props });
        if (tab && props.active) {
          tabs.forEach((t) => { if (t.windowId === tab.windowId) t.active = false; });
          tab.active = true;
        }
        chrome.runtime.lastError = tab ? null : { message: "No tab" };
        if (cb) cb(tab ? { ...tab } : undefined);
        chrome.runtime.lastError = null;
      },
      sendMessage(id, msg, opts2, cb) { if (cb) cb(); },
      captureVisibleTab(windowId, captureOpts, cb) {
        const active = [...tabs.values()]
          .find((t) => t.windowId === windowId && t.active);
        calls.captureVisibleTab.push({ windowId, activeUrl: active && active.url,
                                       scrollY: page.scrollY });
        if (opts.onCapture) opts.onCapture(calls.captureVisibleTab.length, api);
        const dataUrl = "data:image/png;base64,SEG" + page.scrollY;
        chrome.runtime.lastError = null;
        queueMicrotask(() => cb(dataUrl));
      },
      onRemoved: { addListener(fn) { listeners.removed.push(fn); } },
      onUpdated: { addListener() {} },
      onActivated: { addListener(fn) { listeners.activated.push(fn); } }
    },
    windows: {
      update(id, props, cb) { if (cb) cb({}); },
      create(props, cb) { if (cb) cb({}); }
    },
    contextMenus: { removeAll(cb) { cb(); }, create() {},
                    onClicked: { addListener() {} } },
    commands: { onCommand: { addListener() {} } },
    declarativeNetRequest: {
      updateSessionRules(rules, cb) { cb(); },
      updateDynamicRules(rules, cb) { cb(); }
    },
    sidePanel: { setPanelBehavior(o, cb) { cb(); }, open(o, cb) { cb(); } },
    scripting: {
      executeScript({ func, args }) {
        return Promise.resolve(func(...(args || [])))
          .then((result) => [{ result }]);
      },
      registerContentScripts: () => Promise.resolve(),
      getRegisteredContentScripts: () => Promise.resolve([]),
      updateContentScripts: () => Promise.resolve(),
      unregisterContentScripts: () => Promise.resolve()
    },
    permissions: {
      contains(q, cb) { cb(true); },
      request(q, cb) { cb(true); }
    },
    action: {
      setBadgeText({ tabId, text }) { calls.badge.push({ tabId, text }); },
      setBadgeBackgroundColor() {}
    },
    cookies: { getAll(q, cb) { cb([]); } },
    browsingData: { remove(o, types, cb) { cb(); } },
    extension: { isAllowedIncognitoAccess(cb) { cb(false); } }
  };

  const sandbox = {
    console, URL, Date, Promise, btoa,
    setTimeout: (fn) => setTimeout(fn, 0), clearTimeout,
    chrome,
    document: documentFake,
    window: windowFake,
    location: { href: page.url },
    requestAnimationFrame: (fn) => fn(),
    OffscreenCanvas: FakeCanvas,
    fetch: (dataUrl) => Promise.resolve({
      blob: () => Promise.resolve({
        type: "image/png",
        arrayBuffer: () => Promise.resolve(new Uint8Array(8).buffer)
      })
    }),
    createImageBitmap: () => Promise.resolve({
      width: Math.round(page.vw * page.dpr),
      height: Math.round(page.vh * page.dpr)
    }),
    importScripts(...files) {
      for (const f of files)
        vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), context,
                        { filename: f });
    }
  };
  sandbox.self = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"),
                  context, { filename: "background.js" });

  const api = {
    page, tabs, calls, sessionStore, listeners, context,
    send(msg) {
      let response;
      for (const fn of listeners.message)
        fn(msg, {}, (r) => { response = r; });
      return response;
    },
    switchTo(tabId) {
      const tab = tabs.get(tabId);
      tabs.forEach((t) => { if (t.windowId === tab.windowId) t.active = false; });
      tab.active = true;
      page.url = tab.url; page.title = tab.title;
      Object.assign(sandbox.location, { href: tab.url });
      documentFake.title = tab.title;
      for (const fn of listeners.activated)
        fn({ tabId, windowId: tab.windowId });
    },
    async waitForCapture() {
      for (let i = 0; i < 500; i++) {
        const cap = sessionStore.ewCapture;
        if (cap && ["done", "error", "cancelled"].includes(cap.status))
          return cap;
        await new Promise((r) => setTimeout(r, 2));
      }
      throw new Error("capture never finished: " +
        JSON.stringify(sessionStore.ewCapture));
    }
  };
  return api;
}

const paypalSnapshot = {
  tabId: 7, windowId: 1,
  url: "https://www.paypal.com/ca/home", title: "PayPal Canada"
};

test("full-page: captures the bound PayPal tab, stale Stripe record gone", async () => {
  const h = makeHarness();
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  /* Invalidation is immediate: even mid-capture the stored record
     names PayPal, never the previous Stripe image. */
  assert.strictEqual(h.sessionStore.ewCapture.url, paypalSnapshot.url);
  assert.strictEqual(h.sessionStore.ewCapture.dataUrl, undefined);
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "done");
  assert.strictEqual(cap.url, paypalSnapshot.url);
  assert.strictEqual(cap.segments, 3);
  assert.strictEqual(cap.capturedHeightCss, 2400);
  assert.match(cap.filename, /paypal.*full-page.*\.png$/);
  assert.ok(!cap.dataUrl.includes("STALE"));
  assert.deepStrictEqual(h.calls.captureVisibleTab.map((c) => c.scrollY),
    [0, 800, 1600]);
  assert.ok(h.calls.captureVisibleTab.every(
    (c) => c.windowId === 1 && c.activeUrl === paypalSnapshot.url));
  assert.strictEqual(h.page.scrollY, 300, "scroll position restored");
  /* Progress tab opened inactive (so it can't steal the shot),
     then focused when done; badge cleared. */
  assert.strictEqual(h.calls.tabsCreate[0].active, false);
  assert.match(h.calls.tabsCreate[0].url, /capture\.html\?id=/);
  assert.ok(h.calls.tabsUpdate.some((u) => u.active === true));
  assert.strictEqual(h.calls.badge[h.calls.badge.length - 1].text, "");
});

test("visible: bound snapshot replaces the stale Stripe capture", async () => {
  const h = makeHarness();
  h.send({ type: "ew-capture-visible", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "done");
  assert.strictEqual(cap.url, paypalSnapshot.url);
  assert.strictEqual(cap.label, "Visible area");
  assert.match(cap.filename, /paypal.*visible.*\.png$/);
});

test("wrong binding at click: refuses, clears stale, shoots nothing", async () => {
  const h = makeHarness();
  h.send({ type: "ew-capture-fullpage", tabId: 7, windowId: 1,
           url: "https://stripe.com/en-ca", title: "Stripe" });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "error");
  assert.strictEqual(cap.dataUrl, undefined);
  assert.strictEqual(h.calls.captureVisibleTab.length, 0);
});

test("tab switch mid-capture: aborts instead of photographing Stripe", async () => {
  const h = makeHarness({
    onCapture(n, api) { if (n === 1) api.switchTo(8); }
  });
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.ok(["cancelled", "error"].includes(cap.status), cap.status);
  assert.strictEqual(cap.dataUrl, undefined);
  assert.strictEqual(cap.url, paypalSnapshot.url);
  assert.ok(h.calls.captureVisibleTab.every(
    (c) => c.activeUrl === paypalSnapshot.url),
    "no segment photographed the switched-to tab");
});

test("cancel message: stops, no image, stale record cleared", async () => {
  const h = makeHarness({
    page: { pageHeight: 8000 },
    onCapture(n, api) {
      if (n === 1) api.send({ type: "ew-capture-cancel" });
    }
  });
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "cancelled");
  assert.strictEqual(cap.dataUrl, undefined);
  assert.strictEqual(h.page.scrollY, 300, "scroll restored after cancel");
});

test("oversized PNG: re-encodes to fit quota instead of losing capture", async () => {
  /* PNG factor makes the stitch exceed the session budget — the
     exact failure that left the previous capture on screen. */
  const h = makeHarness({ pngFactor: 4 });
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "done");
  assert.match(cap.filename, /\.jpg$/);
  assert.ok(core.fitsSessionBudget(cap.dataUrl));
  assert.ok(cap.warnings.some((w) => /Re-encoded/.test(w)));
});

test("storage quota failure: error replaces stale, never shows it", async () => {
  const h = makeHarness({ sessionQuota: 4000 });
  h.send({ type: "ew-capture-visible", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "error");
  assert.strictEqual(cap.dataUrl, undefined);
  assert.ok(!JSON.stringify(cap).includes("STALE"));
});

test("scroll-locked page: aborts rather than stitching wrong slices", async () => {
  const h = makeHarness({ page: { scrollLock: true, scrollY: 0 } });
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "error");
  assert.match(cap.error, /did not scroll/);
  assert.strictEqual(cap.dataUrl, undefined);
});

test("status message reports the running capture for popup cancel", async () => {
  const h = makeHarness({ page: { pageHeight: 8000 } });
  h.send({ type: "ew-capture-fullpage", ...paypalSnapshot });
  const res = h.send({ type: "ew-capture-status" });
  assert.ok(res.active && res.active.url === paypalSnapshot.url);
  h.send({ type: "ew-capture-cancel", id: res.active.id });
  const cap = await h.waitForCapture();
  assert.strictEqual(cap.status, "cancelled");
});
