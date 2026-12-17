/* Everywidth standalone — MV3 service worker.
 *
 * What runs here:
 *  1. Entry points: context menus (page + link) and keyboard commands
 *     open the standalone preview workspace / side panel for the
 *     current tab. No Everywidth web tab is needed.
 *  2. Scoped unblock for standalone surfaces: while a preview tab or
 *     the side panel is open, a declarativeNetRequest SESSION rule
 *     removes framing headers for sub-frames in that tab (and for
 *     sub-frames initiated by this extension). The rule is removed
 *     when the surface closes. Top-level browsing is never touched.
 *     A dynamic rule keeps the Everywidth web app working and honours
 *     the per-site allowlist + cookie-free preview settings.
 *  2c. Other preview tools (opt-in, off by default): a second dynamic
 *     rule unblocks sub-frames INITIATED BY origins the user explicitly
 *     enables in Settings (prefilled example: responsivetesttool.com).
 *     Quiet there by construction — declarativeNetRequest only, no
 *     content script, DOM, badge, popup or toast on that site. Quiet
 *     is not hidden: the extension is listed in chrome://extensions,
 *     the origin shows in Settings, and header stripping is inferable
 *     from network behaviour. No stealth, no credentials.
 *  2b. Privacy pack: frames share this Chrome profile (not an
 *     isolated device), so a site may show you logged in. Cookie-free
 *     preview strips Cookie/Set-Cookie inside preview frames only;
 *     the session badge reports cookie PRESENCE only (values are
 *     never read, returned or stored); clear-site-data and incognito
 *     preview are explicit, click-only actions.
 *  3. Sync-scroll relay (only after the user grants the optional
 *     "scripting" permission in the preview workspace).
 *  4. Screenshot helpers: visible-tab capture and a capped,
 *     scroll-and-stitch full-page capture of the current tab.
 *
 * No analytics, no network calls of our own, no credentials, no page
 * content stored. Settings live in chrome.storage.local; the current
 * capture lives in chrome.storage.session and dies with the browser.
 */
importScripts("devices.js");

var SESSION_RULE_TAB = 1001;
var SESSION_RULE_EXT = 1002;
var WEB_RULE = 2001;
var EXTRA_ORIGIN_RULE = 2002;
var scopedTabs = {};      /* preview tabId -> refcount (side panel has no tab) */
var scopedSurfaces = 0;   /* open preview/panel surfaces holding scope */
var syncFrames = {};      /* tabId -> { frameId: true } */

function unblockAction(settings) {
  var action = {
    type: "modifyHeaders",
    responseHeaders: [
      { header: "x-frame-options", operation: "remove" },
      { header: "content-security-policy", operation: "remove" },
      { header: "content-security-policy-report-only", operation: "remove" }
    ]
  };
  if (settings.cookieFreePreview) {
    /* Cookie-free preview: no session cookie is sent into preview
       frames and none is stored from them. Scoped to the same
       sub-frames as unblock; normal browsing keeps its cookies.
       (Storage partitioning/fingerprinting are separate — this is
       not full isolation; incognito/separate profile is.) */
    action.requestHeaders = [{ header: "cookie", operation: "remove" }];
    action.responseHeaders.push({ header: "set-cookie", operation: "remove" });
  }
  return action;
}

function allowlistDomains(settings) {
  return (settings.allowlist || []).map(function (e) {
    return String(e || "").trim().toLowerCase()
      .replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }).filter(Boolean);
}
function sessionRules(tabIds, settings) {
  var action = unblockAction(settings);
  var rules = [];
  /* Allowlist-only narrows the session rule itself, so a second open
     surface can never unblock a host the user did not list. */
  var domains = settings.allowlistOnly ? allowlistDomains(settings) : null;
  if (domains && !domains.length) return []; /* on + empty = nothing */
  if (tabIds.length) {
    var tabCond = { resourceTypes: ["sub_frame"], tabIds: tabIds };
    if (domains) tabCond.requestDomains = domains;
    rules.push({ id: SESSION_RULE_TAB, priority: 2, action: action,
                 condition: tabCond });
  }
  /* Extension-initiated sub-frames (preview workspace + side panel).
     The initiator host of an extension page is the extension id.
     This is the side panel's only scope: the real tab beside it is
     never added, so its own sub-frames stay untouched. */
  var extCond = { resourceTypes: ["sub_frame"],
                  initiatorDomains: [chrome.runtime.id] };
  if (domains) extCond.requestDomains = domains;
  rules.push({ id: SESSION_RULE_EXT, priority: 2, action: action,
               condition: extCond });
  return rules;
}

/* Everywidth web-app rule: dynamic (not static rules.json) so the
   per-site allowlist and cookie-free setting apply there too.
   Dynamic rules persist across browser restarts; re-asserted on
   install, startup and every settings change. */
function webRule(settings) {
  if (!settings.unblockEnabled) return [];
  var condition = {
    resourceTypes: ["sub_frame"],
    initiatorDomains: ["everywidth-xi.vercel.app", "localhost", "127.0.0.1"]
  };
  if (settings.allowlistOnly) {
    var domains = allowlistDomains(settings);
    if (!domains.length) return []; /* allowlist on + empty = unblock nothing */
    condition.requestDomains = domains;
  }
  return [{ id: WEB_RULE, priority: 1,
            action: unblockAction(settings), condition: condition }];
}

/* Other preview tools the user explicitly enabled (Settings ->
   "Other preview tools"): same header stripping, but only for
   sub-frames initiated by those origins. Off by default; the
   prefilled responsivetesttool.com entry is inert until the toggle
   is turned on. The per-site allowlist (requestDomains) and the
   cookie-free setting apply here too, and Pause unblock disables
   this rule with everything else. No content script runs on those
   origins (see manifest matches) — nothing is injected or shown
   there. Only add preview tools you trust: CSP removal is wholesale
   for frames that origin initiates. */
function extraOriginRule(settings) {
  if (!settings.unblockEnabled || !settings.extraOriginsEnabled) return [];
  var origins = ewExtraOriginDomains(settings);
  if (!origins.length) return []; /* enabled + empty/invalid = nothing */
  var condition = {
    resourceTypes: ["sub_frame"],
    initiatorDomains: origins
  };
  if (settings.allowlistOnly) {
    var domains = allowlistDomains(settings);
    if (!domains.length) return []; /* allowlist on + empty = unblock nothing */
    condition.requestDomains = domains;
  }
  return [{ id: EXTRA_ORIGIN_RULE, priority: 1,
            action: unblockAction(settings), condition: condition }];
}

function refreshSessionRules(done) {
  ewLoadSettings(function (s) {
    var tabIds = Object.keys(scopedTabs).map(Number).filter(function (id) {
      return scopedTabs[id] > 0;
    });
    var add = (s.unblockEnabled && scopedSurfaces > 0) ? sessionRules(tabIds, s) : [];
    chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [SESSION_RULE_TAB, SESSION_RULE_EXT],
      addRules: add
    }, function () {
      void chrome.runtime.lastError; /* a rejected rule must not break preview */
      chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [WEB_RULE, EXTRA_ORIGIN_RULE],
        addRules: webRule(s).concat(extraOriginRule(s))
      }, function () {
        void chrome.runtime.lastError;
        if (done) done();
      });
    });
  });
}

function scopeAdd(tabId, host, isNewSurface, done) {
  ewLoadSettings(function (s) {
    var allowed = ewHostAllowed(host, s);
    if (isNewSurface) scopedSurfaces += 1;
    if (typeof tabId === "number" && tabId >= 0)
      scopedTabs[tabId] = (scopedTabs[tabId] || 0) + 1;
    refreshSessionRules(function () { if (done) done(allowed); });
  });
}
function scopeRemove(tabId, surfaceClosed) {
  if (surfaceClosed && scopedSurfaces > 0) scopedSurfaces -= 1;
  if (typeof tabId === "number" && scopedTabs[tabId]) {
    scopedTabs[tabId] -= 1;
    if (scopedTabs[tabId] <= 0) delete scopedTabs[tabId];
  }
  refreshSessionRules();
}
function scopeCheck(host, done) {
  ewLoadSettings(function (s) {
    refreshSessionRules(function () { if (done) done(ewHostAllowed(host, s)); });
  });
}

function openPreview(url) {
  var target = ewNormalizeUrl(url);
  var page = chrome.runtime.getURL("preview.html") +
    (target ? "?url=" + encodeURIComponent(target) : "");
  chrome.tabs.create({ url: page });
  if (target) ewRememberUrl(target);
}
function openSidePanel(tab) {
  if (!chrome.sidePanel || !tab) return;
  chrome.sidePanel.open({ tabId: tab.id }, function () {
    void chrome.runtime.lastError;
  });
}
function activeTab(cb) {
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    cb(tabs && tabs[0]);
  });
}

/* ---- install / entry points ---- */
chrome.runtime.onStartup.addListener(function () { refreshSessionRules(); });
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area === "local" && changes.ewSettings) refreshSessionRules();
});
chrome.runtime.onInstalled.addListener(function () {
  refreshSessionRules();
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: "ew-preview-page", title: "Preview this page at every width",
      contexts: ["page"]
    });
    chrome.contextMenus.create({
      id: "ew-preview-link", title: "Preview link at every width",
      contexts: ["link"]
    });
    chrome.contextMenus.create({
      id: "ew-side-panel", title: "Open Everywidth side panel",
      contexts: ["page", "action"]
    });
  });
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior)
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false },
      function () { void chrome.runtime.lastError; });
});

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === "ew-preview-page")
    openPreview(info.pageUrl || (tab && tab.url));
  else if (info.menuItemId === "ew-preview-link")
    openPreview(info.linkUrl);
  else if (info.menuItemId === "ew-side-panel")
    openSidePanel(tab);
});

chrome.commands.onCommand.addListener(function (command) {
  activeTab(function (tab) {
    if (!tab) return;
    if (command === "preview-current-tab") openPreview(tab.url);
    else if (command === "open-side-panel") openSidePanel(tab);
  });
});

chrome.tabs.onRemoved.addListener(function (tabId) {
  delete scopedTabs[tabId];
  delete syncFrames[tabId];
  refreshSessionRules();
});

/* Surfaces hold a port open for their lifetime; closing the preview
   tab or side panel drops its scope automatically. */
chrome.runtime.onConnect.addListener(function (port) {
  if (port.name !== "ew-scope") return;
  var tabId = null, counted = false;
  port.onMessage.addListener(function (msg) {
    if (!msg) return;
    if (msg.type === "scope" && typeof msg.tabId === "number") {
      var reply = function (allowed) {
        try { port.postMessage(
          { type: "scoped", tabId: msg.tabId, allowed: allowed }); } catch {}
      };
      if (counted && tabId === msg.tabId) {
        /* Same surface, new host (URL change / tab follow): re-check
           the allowlist, never double-count the scope. */
        scopeCheck(msg.host || "", reply);
        return;
      }
      if (counted) scopeRemove(tabId, false);
      tabId = msg.tabId;
      scopeAdd(tabId, msg.host || "", !counted, reply);
      counted = true;
    }
  });
  port.onDisconnect.addListener(function () {
    if (counted) scopeRemove(tabId, true);
  });
});

/* ---- captures ---- */
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function showCapture(payload) {
  chrome.storage.session.set({ ewCapture: payload }, function () {
    chrome.tabs.create({ url: chrome.runtime.getURL("capture.html") });
  });
}

function captureVisible(tab, label) {
  chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }, function (dataUrl) {
    if (chrome.runtime.lastError || !dataUrl) {
      showCapture({ error: "Visible capture failed: " +
        ((chrome.runtime.lastError || {}).message || "unknown error"),
        url: tab.url, label: label });
      return;
    }
    showCapture({ dataUrl: dataUrl, url: tab.url, label: label,
      at: new Date().toISOString() });
  });
}

function blobToDataUrl(blob) {
  return blob.arrayBuffer().then(function (buf) {
    var bytes = new Uint8Array(buf), bin = "", i;
    for (i = 0; i < bytes.length; i += 32768)
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return "data:image/png;base64," + btoa(bin);
  });
}

/* Full-page capture of the CURRENT top-level tab: scroll, capture,
   stitch. Needs the optional "scripting" permission (requested by
   the popup on the button click). Caps: 60 segments, 30,000 CSS px.
   Sticky/fixed elements may repeat per segment — labelled as such
   on the capture page. Scroll position is restored. */
function captureFullPage(tab) {
  var MAX_SEGMENTS = 60, MAX_HEIGHT = 30000;
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: function () {
      return {
        h: Math.max(document.documentElement.scrollHeight,
                    document.body ? document.body.scrollHeight : 0),
        vh: window.innerHeight, vw: window.innerWidth,
        y: window.scrollY
      };
    }
  }).then(function (res) {
    var m = res && res[0] && res[0].result;
    if (!m || !m.vh) throw new Error("Could not measure the page.");
    var total = Math.min(m.h, MAX_HEIGHT);
    var segments = Math.min(Math.ceil(total / m.vh), MAX_SEGMENTS);
    var shots = [], chain = Promise.resolve(), i;
    for (i = 0; i < segments; i++) {
      (function (idx) {
        chain = chain.then(function () {
          return chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: function (y) { window.scrollTo(0, y); },
            args: [Math.min(idx * m.vh, Math.max(total - m.vh, 0))]
          });
        }).then(function () { return wait(560); }) /* capture quota: 2/sec */
          .then(function () {
            return chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
          })
          .then(function (dataUrl) { shots.push(dataUrl); });
      })(i);
    }
    return chain.then(function () {
      return chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: function (y) { window.scrollTo(0, y); }, args: [m.y]
      }).catch(function () {});
    }).then(function () { return { m: m, total: total, shots: shots }; });
  }).then(function (out) {
    return Promise.all(out.shots.map(function (d) {
      return fetch(d).then(function (r) { return r.blob(); })
        .then(function (b) { return createImageBitmap(b); });
    })).then(function (bitmaps) {
      var scale = bitmaps[0].width / out.m.vw;
      var canvas = new OffscreenCanvas(
        bitmaps[0].width, Math.min(Math.round(out.total * scale), 30000));
      var ctx = canvas.getContext("2d");
      bitmaps.forEach(function (bmp, idx) {
        var y = Math.min(idx * out.m.vh, Math.max(out.total - out.m.vh, 0));
        ctx.drawImage(bmp, 0, Math.round(y * scale));
      });
      return canvas.convertToBlob({ type: "image/png" });
    }).then(blobToDataUrl).then(function (dataUrl) {
      showCapture({ dataUrl: dataUrl, url: tab.url,
        label: "Full page (stitched, " + out.shots.length + " segments)",
        at: new Date().toISOString() });
    });
  }).catch(function (err) {
    showCapture({ error: "Full-page capture failed: " + err.message +
      " Try the visible-area screenshot instead.", url: tab.url,
      label: "Full page" });
  });
}

/* ---- messages from popup / preview / side panel / injected sync ---- */
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg) return;
  if (msg.type === "ew-open-preview") { openPreview(msg.url); return; }
  if (msg.type === "ew-scope-refresh") { refreshSessionRules(); return; }
  if (msg.type === "ew-capture-visible") {
    activeTab(function (tab) { if (tab) captureVisible(tab, msg.label || "Visible area"); });
    return;
  }
  if (msg.type === "ew-capture-fullpage") {
    activeTab(function (tab) { if (tab) captureFullPage(tab); });
    return;
  }
  if (msg.type === "ew-sync-register" && sender.tab) {
    var t = sender.tab.id;
    syncFrames[t] = syncFrames[t] || {};
    syncFrames[t][sender.frameId] = true;
    return;
  }
  if (msg.type === "ew-sync-scroll" && sender.tab) {
    var tabId = sender.tab.id, frames = syncFrames[tabId] || {};
    Object.keys(frames).forEach(function (fid) {
      if (Number(fid) === sender.frameId) return;
      chrome.tabs.sendMessage(tabId,
        { type: "ew-sync-apply", ratio: msg.ratio },
        { frameId: Number(fid) },
        function () { void chrome.runtime.lastError; });
    });
    return;
  }
  if (msg.type === "ew-session-check") {
    /* Cookie PRESENCE only, and only if the user granted the
       optional cookies permission for the session badge. Values and
       names are never read into a response, logged or stored. */
    ewLoadSettings(function (s) {
    if (!s.sessionBadge) {
      sendResponse({ checked: false, present: false }); return;
    }
    chrome.permissions.contains({ permissions: ["cookies"] }, function (granted) {
      if (!granted || !chrome.cookies) {
        sendResponse({ checked: false, present: false }); return;
      }
      chrome.cookies.getAll({ domain: msg.host || "" }, function (cookies) {
        void chrome.runtime.lastError;
        sendResponse({ checked: true, present: !!(cookies && cookies.length) });
      });
    });
    });
    return true;
  }
  if (msg.type === "ew-clear-site-data") {
    /* Explicit click only; caller requested browsingData permission
       and confirmed. This clears the site for the WHOLE profile
       (logs it out everywhere here), not just the preview. */
    var origin = msg.origin || "";
    if (!/^https?:\/\//.test(origin) || !chrome.browsingData) {
      sendResponse({ ok: false, error: "browsingData unavailable" }); return true;
    }
    chrome.browsingData.remove({ origins: [origin] }, {
      cookies: true, localStorage: true, indexedDB: true,
      cacheStorage: true, serviceWorkers: true
    }, function () {
      sendResponse({ ok: !chrome.runtime.lastError,
        error: (chrome.runtime.lastError || {}).message || "" });
    });
    return true;
  }
  if (msg.type === "ew-open-incognito") {
    /* Isolated preview: separate cookie jar. The extension must be
       allowed in Incognito by the user first
       (chrome://extensions -> Details -> Allow in Incognito). */
    chrome.extension.isAllowedIncognitoAccess(function (allowed) {
      if (!allowed) { sendResponse({ ok: false, allowed: false }); return; }
      var target = ewNormalizeUrl(msg.url);
      chrome.windows.create({
        url: chrome.runtime.getURL("preview.html") +
          (target ? "?url=" + encodeURIComponent(target) : ""),
        incognito: true
      }, function () {
        sendResponse({ ok: !chrome.runtime.lastError, allowed: true,
          error: (chrome.runtime.lastError || {}).message || "" });
      });
    });
    return true;
  }
  if (msg.type === "ew-ping") { sendResponse({ version: "0.3.1" }); return true; }
});
