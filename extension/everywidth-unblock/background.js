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
 *     enables in Settings (top presets prefilled, off by default).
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
 *  3b. Scroll together (v0.3.2): the same optional permission lets
 *     the side panel / workspace mirror scroll position between the
 *     preview frame(s) and the real tab, proportionally (percent of
 *     scrollable height), both ways. Participants hold ports; the
 *     session dies with its surface. See scroll-together.js.
 *  4. Screenshot helpers (v0.3.3): visible-tab and scroll-and-stitch
 *     full-page capture BOUND to the tab the user clicked on. The
 *     snapshot (tabId/windowId/URL/title) is verified before, during
 *     and after capture; switching tabs or navigating aborts instead
 *     of photographing the wrong website. The previous capture is
 *     cleared up front and storage failures are checked, so a stale
 *     image can never be shown as the new one. Progress shows on the
 *     toolbar badge + an inactive capture tab; cancel from either
 *     the popup or that tab. Scroll position is always restored.
 *
 * 5. Update checker (v0.3.12): an unpacked install cannot update
 *    itself, so a daily chrome.alarms check (plus a throttled
 *    install/startup check) asks GitHub's latest-release API for
 *    femisowems/everywidth — the only network call of our own, no
 *    identifiers/credentials, ETag-cached, rate-limit backoff,
 *    opt-out in Settings. A newer release sets a "!" badge and the
 *    popup/capture banner; installing stays manual (replace the
 *    folder + reload). See update-check.js.
 *
 * No analytics, no credentials, no page content stored. Settings
 * live in chrome.storage.local; the current capture lives in
 * chrome.storage.session and dies with the browser.
 */
importScripts("devices.js", "capture-core.js", "update-check.js");

/* ---- update checker (v0.3.12) ---- */
var ewUpdateChecker = EwUpdateCheck.createChecker({
  fetchFn: typeof fetch === "function" ? fetch.bind(self) : null,
  currentVersion: chrome.runtime.getManifest
    ? chrome.runtime.getManifest().version : "",
  readState: function () {
    return new Promise(function (resolve) {
      chrome.storage.local.get([EwUpdateCheck.STORAGE_KEY], function (got) {
        void chrome.runtime.lastError;
        resolve((got && got[EwUpdateCheck.STORAGE_KEY]) || {});
      });
    });
  },
  writeState: function (state) {
    return new Promise(function (resolve) {
      var payload = {};
      payload[EwUpdateCheck.STORAGE_KEY] = state;
      chrome.storage.local.set(payload, function () {
        void chrome.runtime.lastError;
        resolve();
      });
    });
  },
  isEnabled: function () {
    return new Promise(function (resolve) {
      ewLoadSettings(function (s) {
        resolve(s.updateCheckDaily !== false);
      });
    });
  }
});
/* "!" badge while a newer, undismissed, unsnoozed release exists and
   automatic checks are on. Global badge, so per-tab capture progress
   still overrides it on the capturing tab; tab badges we may have
   set are reconciled too (except a tab mid-capture). */
function refreshUpdateBadge() {
  if (!chrome.action || !chrome.action.setBadgeText) return;
  ewUpdateChecker.status().then(function (out) {
    var show = !!out.newer;
    try {
      chrome.action.setBadgeText({ text: show ? "!" : "" });
      if (show && chrome.action.setBadgeBackgroundColor)
        chrome.action.setBadgeBackgroundColor({ color: "#6d28d9" });
      if (chrome.action.setTitle)
        chrome.action.setTitle({ title: show
          ? "Everywidth — Preview & Unblock · update v" +
            out.latestVersion + " available (manual install)"
          : "Everywidth — Preview & Unblock" });
    } catch (e) { /* badge is decoration; never break the worker */ }
    if (chrome.tabs && chrome.tabs.query) {
      try {
        chrome.tabs.query({}, function (tabs) {
          void chrome.runtime.lastError;
          (tabs || []).forEach(function (tab) {
            if (!tab || typeof tab.id !== "number") return;
            if (typeof activeCaptureByTab !== "undefined" &&
                activeCaptureByTab[tab.id]) return;
            try {
              chrome.action.setBadgeText(
                { tabId: tab.id, text: show ? "!" : "" });
            } catch (e) { /* decoration only */ }
          });
        });
      } catch (e) { /* decoration only */ }
    }
  }).catch(function () { /* badge is decoration */ });
}
function runUpdateCheck(manual) {
  return ewUpdateChecker.check({ manual: !!manual })
    .then(function (out) { refreshUpdateBadge(); return out; })
    .catch(function () { return null; });
}
/* Daily alarm while automatic checks are on; cleared on opt-out.
   The install/startup check below covers "first run today"; the
   alarm covers browsers left open for days. Both are throttled to
   one attempt per 24h inside the checker. */
function ensureUpdateAlarm() {
  if (!chrome.alarms) return;
  ewLoadSettings(function (s) {
    if (s.updateCheckDaily === false) {
      chrome.alarms.clear(EwUpdateCheck.ALARM_NAME, function () {
        void chrome.runtime.lastError;
      });
      refreshUpdateBadge();
      return;
    }
    chrome.alarms.get(EwUpdateCheck.ALARM_NAME, function (existing) {
      void chrome.runtime.lastError;
      if (!existing)
        chrome.alarms.create(EwUpdateCheck.ALARM_NAME, {
          delayInMinutes: 24 * 60,
          periodInMinutes: 24 * 60
        });
    });
  });
}
if (chrome.alarms && chrome.alarms.onAlarm)
  chrome.alarms.onAlarm.addListener(function (alarm) {
    if (alarm && alarm.name === EwUpdateCheck.ALARM_NAME)
      runUpdateCheck(false);
  });
function updateCheckOnWake() {
  ensureUpdateAlarm();
  refreshUpdateBadge(); /* cached answer first, no waiting on network */
  runUpdateCheck(false); /* throttled: at most one attempt a day */
}

var SESSION_RULE_TAB = 1001;
var SESSION_RULE_EXT = 1002;
var WEB_RULE = 2001;
var EXTRA_ORIGIN_RULE = 2002;
var scopedTabs = {};      /* preview tabId -> refcount (side panel has no tab) */
var scopedSurfaces = 0;   /* open preview/panel surfaces holding scope */
var syncFrames = {};      /* tabId -> { frameId: true } */
var scrollSessions = {};  /* Scroll together: sessionId -> session */
var scrollSeq = 0;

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
    initiatorDomains: ["everywidth.starterdev.com", "everywidth-xi.vercel.app", "localhost", "127.0.0.1"]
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
   prefilled top-preset entries are inert until the toggle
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

function openPreview(url, sourceTabId) {
  var target = ewNormalizeUrl(url);
  var page = chrome.runtime.getURL("preview.html") +
    (target ? "?url=" + encodeURIComponent(target) : "") +
    (typeof sourceTabId === "number"
      ? (target ? "&" : "?") + "sourceTabId=" + sourceTabId : "");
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
/* Chrome runs manifest content scripts only on new navigations, so a
   tab that was already open during an update/reload keeps the old
   (orphaned) bridge and reports the old version — Capture then
   looked like silent capture "didn't work". Re-inject the bridge
   into open Everywidth tabs on install/update/startup; content.js
   is idempotent and the page takes the highest announced version. */
var EW_BRIDGE_MATCHES = [
  "https://everywidth.starterdev.com/*",
  "https://everywidth-xi.vercel.app/*",
  "http://localhost/*",
  "http://127.0.0.1/*"
];
function reinjectBridgeIntoOpenTabs() {
  if (!chrome.scripting || !chrome.scripting.executeScript) return;
  chrome.tabs.query({ url: EW_BRIDGE_MATCHES }, function (tabs) {
    void chrome.runtime.lastError;
    (tabs || []).forEach(function (tab) {
      if (!tab || typeof tab.id !== "number") return;
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      }, function () { void chrome.runtime.lastError; });
    });
  });
}
chrome.runtime.onStartup.addListener(function () {
  refreshSessionRules();
  reinjectBridgeIntoOpenTabs();
  updateCheckOnWake();
});
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== "local") return;
  if (changes.ewSettings) {
    refreshSessionRules();
    /* Opt-out clears the alarm + badge; opting back in re-arms and
       checks (still throttled to one attempt a day). */
    ensureUpdateAlarm();
    runUpdateCheck(false);
  }
  if (changes[EwUpdateCheck.STORAGE_KEY]) refreshUpdateBadge();
});
chrome.runtime.onInstalled.addListener(function () {
  refreshSessionRules();
  reinjectBridgeIntoOpenTabs();
  updateCheckOnWake();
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
    openPreview(info.pageUrl || (tab && tab.url), tab && tab.id);
  else if (info.menuItemId === "ew-preview-link")
    openPreview(info.linkUrl);
  else if (info.menuItemId === "ew-side-panel")
    openSidePanel(tab);
});

chrome.commands.onCommand.addListener(function (command) {
  activeTab(function (tab) {
    if (!tab) return;
    if (command === "preview-current-tab") openPreview(tab.url, tab.id);
    else if (command === "open-side-panel") openSidePanel(tab);
  });
});

chrome.tabs.onRemoved.addListener(function (tabId) {
  Object.keys(captureJobs).forEach(function (id) {
    var job = captureJobs[id];
    if (job.snapshot.tabId === tabId && !job.finished)
      cancelCaptureJob(job, "The tab being captured was closed.");
    if (job.captureTabId === tabId) job.captureTabId = null;
  });
  delete scopedTabs[tabId];
  delete syncFrames[tabId];
  Object.keys(scrollSessions).forEach(function (id) {
    var session = scrollSessions[id];
    if (session.sourceTabId === tabId) {
      session.sourceTabId = null;
      scrollNotifyOwner(session, { type: "ew-scroll-together-source-gone" });
    }
    if (session.workspaceTabId === tabId) scrollStop(session);
  });
  refreshSessionRules();
});
/* Switching away mid-capture would make captureVisibleTab
   photograph the newly active tab. Abort the job instead — this is
   also what happens if the user clicks the progress capture tab,
   which is the visible way to cancel. Activations after the job
   finishes (we focus the capture tab ourselves) don't count. */
chrome.tabs.onActivated.addListener(function (info) {
  Object.keys(captureJobs).forEach(function (id) {
    var job = captureJobs[id];
    if (job.finished || job.snapshot.tabId === info.tabId) return;
    if (job.snapshot.windowId === info.windowId)
      cancelCaptureJob(job,
        "You switched away from the tab being captured, so it was " +
        "stopped rather than photographing the tab you switched to. " +
        "Switch back and capture again.");
  });
});
/* Source tab navigated: re-register + re-inject so Scroll together
   survives same-site navigation (and follows cross-origin moves of
   the real tab; the side panel also rebinds via Following). */
chrome.tabs.onUpdated.addListener(function (tabId, info, tab) {
  if (info.status !== "complete" || !tab || !/^https?:/i.test(tab.url || ""))
    return;
  Object.keys(scrollSessions).forEach(function (id) {
    var session = scrollSessions[id];
    if (session.sourceTabId !== tabId) return;
    session.sourceOrigin = scrollOriginOf(tab.url);
    scrollRegister(session, function () { scrollInjectSource(session); });
  });
});

/* Surfaces hold a port open for their lifetime; closing the preview
   tab or side panel drops its scope automatically. */
chrome.runtime.onConnect.addListener(function (port) {
  if (port.name === "ew-scroll-together-owner") {
    port.onMessage.addListener(function (msg) {
      if (!msg) return;
      if (msg.type === "ew-scroll-together-start") scrollStart(port, msg);
      else if (msg.type === "ew-scroll-together-stop") {
        var session = port.__ewScrollSessionId &&
          scrollSessions[port.__ewScrollSessionId];
        port.__ewScrollSessionId = null;
        scrollStop(session);
      }
    });
    port.onDisconnect.addListener(function () {
      var session = port.__ewScrollSessionId &&
        scrollSessions[port.__ewScrollSessionId];
      scrollStop(session);
    });
    return;
  }
  if (port.name === "ew-scroll-together") {
    var joined = null;
    port.onMessage.addListener(function (msg) {
      if (!msg) return;
      if (msg.type === "hello" && !joined) {
        var session = scrollSessions[msg.sessionId];
        if (!session) return;
        joined = { port: port, role: msg.role, session: session };
        session.participants.push(joined);
        if (msg.role === "tab" && typeof msg.ratio === "number") {
          session.lastTabRatio = msg.ratio;
          session.lastRatio = msg.ratio;
          /* Align previews that joined before the tab did. */
          scrollRelay(session, port, msg.ratio);
        }
        scrollNotifyStatus(session);
        return;
      }
      if (msg.type === "scroll" && joined) {
        if (joined.role === "tab") joined.session.lastTabRatio = msg.ratio;
        if (typeof msg.ratio === "number" && isFinite(msg.ratio))
          joined.session.lastRatio = Math.min(1, Math.max(0, msg.ratio));
        scrollRelay(joined.session, port, msg.ratio);
      }
    });
    port.onDisconnect.addListener(function () {
      if (!joined) return;
      var list = joined.session.participants;
      var i = list.indexOf(joined);
      if (i !== -1) list.splice(i, 1);
      var session = joined.session;
      joined = null;
      scrollNotifyStatus(session);
    });
    return;
  }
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


/* ---- Scroll together (v0.3.2) ----
 * One session per open surface (side panel or workspace). The
 * surface holds an owner port; closing it stops the session,
 * disables participants and unregisters the dynamic script.
 * Participants (real tab top frame + preview frames) hold their
 * own ports and report scroll RATIO (0..1 of scrollable height);
 * the relay forwards each report to the other participants. The
 * loop guard lives in scroll-together.js (echoes of an applied
 * position are never relayed back). */
function scrollOriginOf(url) {
  try { return new URL(url).origin; } catch (e) { return ""; }
}
function scrollPatternOf(url) {
  try {
    var u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.protocol + "//" + u.hostname + "/*";
  } catch (e) { return null; }
}
function scrollNotifyOwner(session, msg) {
  try { if (session.owner) session.owner.postMessage(msg); } catch (e) {}
}
function scrollNotifyStatus(session) {
  if (!session || session.surface !== "web") return;
  scrollNotifyOwner(session, {
    type: "ew-scroll-together-status",
    token: session.token || "",
    ok: true,
    participants: session.participants.length
  });
}
function scrollRegister(session, done) {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) {
    if (done) done(false); return;
  }
  var patterns = [];
  [session.previewUrl, session.sourceUrl].forEach(function (url) {
    var pat = url && scrollPatternOf(url);
    if (pat && patterns.indexOf(pat) === -1) patterns.push(pat);
  });
  if (!patterns.length) { if (done) done(false); return; }
  var script = {
    id: session.regId,
    js: ["scroll-together.js"],
    matches: patterns,
    allFrames: true,
    runAt: "document_idle",
    persistAcrossSessions: false
  };
  /* Scoped to the previewed origin(s) only, only while the mode is
     on. The script hellos the background and stays dormant in any
     frame the session does not accept (nested frames, other tabs). */
  chrome.scripting.getRegisteredContentScripts({ ids: [session.regId] })
    .then(function (existing) {
      return existing && existing.length
        ? chrome.scripting.updateContentScripts([script])
        : chrome.scripting.registerContentScripts([script]);
    })
    .then(function () { if (done) done(true); })
    .catch(function () { if (done) done(false); });
}
function scrollUnregister(session) {
  if (!chrome.scripting || !chrome.scripting.unregisterContentScripts) return;
  chrome.scripting.unregisterContentScripts({ ids: [session.regId] })
    .catch(function () {});
}
function scrollInjectSource(session) {
  if (typeof session.sourceTabId !== "number" || !chrome.scripting) return;
  chrome.scripting.executeScript({
    target: { tabId: session.sourceTabId, frameIds: [0] },
    files: ["scroll-together.js"]
  }).catch(function () { /* internal/refusing page: mode stays preview-only */ });
}
function scrollInjectWorkspace(session) {
  if (typeof session.workspaceTabId !== "number" || !chrome.scripting) return;
  chrome.scripting.executeScript({
    target: { tabId: session.workspaceTabId, allFrames: true },
    files: ["scroll-together.js"]
  }).catch(function () {});
}
function scrollDisableParticipants(session) {
  session.participants.forEach(function (part) {
    try { part.port.postMessage({ type: "disable" }); } catch (e) {}
  });
  session.participants = [];
}
function scrollStop(session) {
  if (!session) return;
  scrollDisableParticipants(session);
  scrollUnregister(session);
  delete scrollSessions[session.id];
}
function scrollStart(owner, msg) {
  var previewUrl = ewNormalizeUrl(msg.previewUrl || "");
  var sender = owner.sender || {};
  var isWeb = msg.surface === "web";
  /* Web sessions are bound to the sender tab/origin by the worker —
     the page cannot name another tab. Standalone surfaces are
     extension pages and name their workspace/source explicitly. */
  if (isWeb && (!sender.tab || typeof sender.tab.id !== "number" ||
      sender.frameId !== 0 || !ewAllowedWebOrigin(sender.url))) {
    try {
      owner.postMessage({
        type: "ew-scroll-together-started", token: String(msg.token || ""),
        ok: false, participants: 0
      });
    } catch (e) {}
    return;
  }
  var existing = owner.__ewScrollSessionId &&
    scrollSessions[owner.__ewScrollSessionId];
  var session = existing || {
    id: "st" + (++scrollSeq) + "-" + Date.now().toString(36),
    participants: [],
    lastTabRatio: null,
    lastRatio: null
  };
  var surface = isWeb ? "web"
    : msg.surface === "workspace" ? "workspace" : "sidepanel";
  var workspaceTabId = isWeb ? sender.tab.id
    : typeof msg.workspaceTabId === "number" ? msg.workspaceTabId : null;
  var sourceTabId = isWeb ? null
    : typeof msg.sourceTabId === "number" ? msg.sourceTabId : null;
  /* Same binding (a frame finished loading / was added): keep the
     participants already scrolling together and just inject the new
     document. Rebind only on surface/URL/tab change. */
  var sameBinding = !!existing && session.surface === surface &&
    session.previewUrl === previewUrl &&
    session.workspaceTabId === workspaceTabId &&
    session.sourceTabId === sourceTabId;
  session.regId = "ew-scroll-together-" + session.id;
  session.owner = owner;
  session.surface = surface;
  session.token = String(msg.token || "");
  session.ownerOrigin = isWeb ? scrollOriginOf(sender.url) : "";
  session.previewUrl = previewUrl;
  session.previewOrigin = scrollOriginOf(previewUrl);
  session.sourceTabId = sourceTabId;
  session.sourceUrl = isWeb ? previewUrl : (msg.sourceUrl || previewUrl);
  session.sourceOrigin = scrollOriginOf(session.sourceUrl);
  session.workspaceTabId = workspaceTabId;
  if (!sameBinding) {
    session.lastTabRatio = null;
    session.lastRatio = null;
    scrollDisableParticipants(session);
  }
  scrollSessions[session.id] = session;
  owner.__ewScrollSessionId = session.id;
  scrollRegister(session, function (registered) {
    scrollInjectSource(session);
    scrollInjectWorkspace(session);
    scrollNotifyOwner(session, {
      type: "ew-scroll-together-started",
      token: session.token || "",
      ok: !!registered,
      sessionId: session.id,
      participants: session.participants.length,
      hasSource: typeof session.sourceTabId === "number"
    });
  });
}
function scrollRelay(session, fromPort, ratio) {
  if (typeof ratio !== "number" || !isFinite(ratio)) return;
  /* While a full-page capture is scrolling the real tab, Scroll
     together must not fight it: relayed positions would move the
     tab between segments and stitch the wrong slices. */
  if (typeof session.sourceTabId === "number" &&
      activeCaptureByTab[session.sourceTabId]) return;
  /* Same for web full-page capture: it scrolls one exact device
     frame segment by segment; sync must not mirror those steps. */
  if (session.surface === "web" &&
      Object.keys(webCaptureJobs).some(function (id) {
        return webCaptureJobs[id].tabId === session.workspaceTabId;
      })) return;
  ratio = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
  session.participants.forEach(function (part) {
    if (part.port === fromPort) return;
    try { part.port.postMessage({ type: "apply", ratio: ratio }); } catch (e) {}
  });
}

/* ---- captures (v0.3.3: bound to the clicked tab) ----
 * The bug this replaces: capture requests carried no tab identity,
 * so the worker re-queried "the active tab in the current window"
 * whenever it got around to it, and showCapture() ignored
 * chrome.runtime.lastError from storage.session.set(). A full-page
 * (or large retina visible) PNG data URL exceeds the ~10MB session
 * quota, the set failed silently, and the capture page opened
 * showing the PREVIOUS capture — a different website, often only
 * the visible slice of it. Now:
 *  - the click sends a snapshot {tabId, windowId, url, title};
 *  - it is verified before the first shot, between segments and
 *    after the last one (id/window/URL strict, title = warning);
 *  - the stored capture is invalidated (replaced by a "capturing"
 *    record for THIS tab/URL) before any shot is taken, and the
 *    capture page is bound to the capture id in its URL, so it can
 *    never render a stale image as the new result;
 *  - storage writes are checked; oversized images are re-encoded
 *    (JPEG / downscale) to fit the quota instead of failing;
 *  - stitching downscales to fit canvas caps instead of cropping
 *    the bottom off at devicePixelRatio > 1 (capture-core.js);
 *  - progress (badge + inactive capture tab + popup) and cancel;
 *  - scroll position, fixed-element visibility and the scroller
 *    marker are restored in a finally path, even on cancel. */
var captureJobs = {};        /* captureId -> job */
var activeCaptureByTab = {}; /* tabId -> captureId */
var captureSeq = 0;

function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function snapshotOf(tab) {
  return { tabId: tab.id, windowId: tab.windowId,
           url: tab.url || "", title: tab.title || "" };
}
function captureError(message) {
  var e = new Error(message); e.isCaptureError = true; return e;
}
function getTab(tabId) {
  return new Promise(function (resolve) {
    chrome.tabs.get(tabId, function (tab) {
      void chrome.runtime.lastError;
      resolve(tab || null);
    });
  });
}
/* Resolve the tab a capture request is bound to. Requests from the
   popup/side panel carry the snapshot taken at click time; anything
   else (older surface) falls back to the active tab, snapshotted
   immediately and then verified like any other binding. */
function resolveBoundTab(msg) {
  var bound = (msg && typeof msg.tabId === "number")
    ? getTab(msg.tabId)
    : new Promise(function (resolve) { activeTab(resolve); });
  return bound.then(function (tab) {
    if (!tab) throw captureError("That tab is gone — nothing was captured.");
    var expected = (msg && typeof msg.tabId === "number")
      ? { tabId: msg.tabId, windowId: msg.windowId,
          url: msg.url || "", title: msg.title || "" }
      : snapshotOf(tab);
    var verdict = EwCaptureCore.verifySnapshot(expected, tab);
    if (!verdict.ok) throw captureError(verdict.message);
    if (!/^https?:/i.test(tab.url || ""))
      throw captureError("This tab can't be captured (browser/internal page).");
    return { tab: tab, snapshot: snapshotOf(tab), warnings: verdict.warnings };
  });
}
function verifyBoundTab(job) {
  if (job.cancelled) throw captureError(job.cancelReason || "Capture cancelled.");
  return getTab(job.snapshot.tabId).then(function (tab) {
    var verdict = EwCaptureCore.verifySnapshot(job.snapshot, tab);
    if (!verdict.ok) throw captureError(verdict.message);
    verdict.warnings.forEach(function (w) {
      if (job.warnings.indexOf(w) === -1) job.warnings.push(w);
    });
    return tab;
  });
}

var lastStoredCaptureId = null;
function setStoredCapture(payload) {
  /* A new capture replaces the old one: clear the old capture's
     saved editor doc so edits never ride onto a different image
     (v0.3.10). The doc is keyed by capture id; progress updates
     for the same capture skip this. */
  if (payload && payload.id && payload.id !== lastStoredCaptureId) {
    var previousId = lastStoredCaptureId;
    lastStoredCaptureId = payload.id;
    chrome.storage.session.get(["ewCapture"], function (got) {
      var old = got && got.ewCapture;
      var oldId = (old && old.id) || previousId;
      if (oldId && oldId !== payload.id)
        chrome.storage.session.remove("ewEditorDoc:" + oldId, function () {
          void chrome.runtime.lastError;
        });
    });
  }
  return new Promise(function (resolve, reject) {
    chrome.storage.session.set({ ewCapture: payload }, function () {
      var err = chrome.runtime.lastError;
      if (err) reject(captureError(
        "Could not store the capture (" + err.message + "). " +
        "The previous capture was cleared, so nothing stale is shown."));
      else resolve();
    });
  });
}
function capturePageUrl(id) {
  return chrome.runtime.getURL("capture.html") + "?id=" + encodeURIComponent(id);
}
function openCaptureTab(job, activate) {
  var done = function (tab) {
    if (tab) job.captureTabId = tab.id;
    if (activate && job.captureTabId) focusCaptureTab(job);
  };
  if (job.captureTabId) { if (activate) focusCaptureTab(job); return; }
  /* Inactive while capturing: activating it would switch away from
     the target tab and invalidate captureVisibleTab. Its title
     carries progress; clicking it cancels (tab-switch abort). */
  chrome.tabs.create({ url: capturePageUrl(job.id), active: !!activate,
                       windowId: job.snapshot.windowId }, function (tab) {
    void chrome.runtime.lastError;
    if (!tab) { /* window may be gone: retry without it */
      chrome.tabs.create({ url: capturePageUrl(job.id), active: !!activate },
        function (t2) { void chrome.runtime.lastError; done(t2); });
      return;
    }
    done(tab);
  });
}
function focusCaptureTab(job) {
  if (!job.captureTabId) { openCaptureTab(job, true); return; }
  chrome.tabs.update(job.captureTabId, { active: true }, function (tab) {
    void chrome.runtime.lastError;
    if (!tab) { job.captureTabId = null; openCaptureTab(job, true); return; }
    chrome.windows.update(tab.windowId, { focused: true }, function () {
      void chrome.runtime.lastError;
    });
  });
}
function setCaptureBadge(job, text) {
  if (!chrome.action || !chrome.action.setBadgeText) return;
  try {
    chrome.action.setBadgeText({ tabId: job.snapshot.tabId, text: text || "" });
    if (text && chrome.action.setBadgeBackgroundColor)
      chrome.action.setBadgeBackgroundColor(
        { tabId: job.snapshot.tabId, color: "#6d28d9" });
  } catch (e) { /* badge is decoration; capture must not die for it */ }
}
function jobPayload(job, extra) {
  var payload = {
    id: job.id, kind: job.kind,
    url: job.snapshot.url, title: job.snapshot.title,
    tabId: job.snapshot.tabId, windowId: job.snapshot.windowId,
    at: job.startedAt, warnings: job.warnings.slice()
  };
  for (var k in extra) payload[k] = extra[k];
  return payload;
}
function reportProgress(job, phase) {
  var pct = job.totalSegments
    ? Math.round(100 * job.doneSegments / job.totalSegments) : 0;
  setCaptureBadge(job, job.kind === "full-page" ? pct + "%" : "…");
  setStoredCapture(jobPayload(job, {
    status: "capturing", phase: phase || "Capturing",
    progress: { done: job.doneSegments, total: job.totalSegments, pct: pct },
    label: job.kind === "full-page" ? "Full page" : "Visible area"
  })).catch(function () { /* progress is best-effort; result is checked */ });
}
function cancelCaptureJob(job, reason) {
  if (!job || job.finished || job.cancelled) return;
  job.cancelled = true;
  job.cancelReason = reason || "Capture cancelled.";
}
function finishCaptureJob(job, payload) {
  job.finished = true;
  delete activeCaptureByTab[job.snapshot.tabId];
  setCaptureBadge(job, "");
  refreshUpdateBadge(); /* "!" returns if an update is waiting */
  return setStoredCapture(payload)
    .then(function () { focusCaptureTab(job); })
    .catch(function (err) {
      /* Even the error record must replace whatever was stored. */
      return setStoredCapture(jobPayload(job, {
        status: "error", error: err.message,
        label: job.kind === "full-page" ? "Full page" : "Visible area"
      })).catch(function () {}).then(function () { focusCaptureTab(job); });
    })
    .then(function () { delete captureJobs[job.id]; });
}
function failCaptureJob(job, err) {
  return finishCaptureJob(job, jobPayload(job, {
    status: job.cancelled ? "cancelled" : "error",
    error: err && err.message ? err.message : String(err),
    label: job.kind === "full-page" ? "Full page" : "Visible area"
  }));
}
function startCaptureJob(kind, resolved) {
  var existingId = activeCaptureByTab[resolved.snapshot.tabId];
  if (existingId && captureJobs[existingId] && !captureJobs[existingId].finished)
    throw captureError("A capture of this tab is already running — " +
      "watch the toolbar badge, or open the popup to cancel it.");
  var job = {
    id: "cap" + (++captureSeq) + "-" + Date.now().toString(36),
    kind: kind, snapshot: resolved.snapshot,
    warnings: (resolved.warnings || []).slice(),
    startedAt: new Date().toISOString(),
    doneSegments: 0, totalSegments: kind === "full-page" ? 0 : 1,
    cancelled: false, cancelReason: "", finished: false,
    captureTabId: null, restore: null
  };
  captureJobs[job.id] = job;
  activeCaptureByTab[job.snapshot.tabId] = job.id;
  return job;
}
/* Invalidate the stored capture BEFORE shooting: from here on the
   capture page can only ever show this job (progress, then its
   result or its error) — never the previous website. */
function beginCaptureJob(job) {
  setCaptureBadge(job, "…");
  openCaptureTab(job, false);
  return setStoredCapture(jobPayload(job, {
    status: "capturing", phase: "Starting",
    progress: { done: 0, total: job.totalSegments, pct: 0 },
    label: job.kind === "full-page" ? "Full page" : "Visible area"
  }));
}

function blobToDataUrl(blob) {
  return blob.arrayBuffer().then(function (buf) {
    var bytes = new Uint8Array(buf), bin = "", i;
    for (i = 0; i < bytes.length; i += 32768)
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return "data:" + (blob.type || "image/png") + ";base64," + btoa(bin);
  });
}
function dataUrlToBitmap(dataUrl) {
  return fetch(dataUrl).then(function (r) { return r.blob(); })
    .then(function (b) { return createImageBitmap(b); });
}
/* Encode a canvas so the data URL fits the session-storage budget:
   PNG first, then JPEG quality/scale steps. Returns the data URL,
   its extension, and whether fidelity was reduced (labelled). */
function encodeCanvasForSession(canvas) {
  return canvas.convertToBlob({ type: "image/png" }).then(blobToDataUrl)
    .then(function (pngUrl) {
      if (EwCaptureCore.fitsSessionBudget(pngUrl))
        return { dataUrl: pngUrl, ext: "png", reencoded: false };
      var attempts = EwCaptureCore.encodeAttempts(pngUrl.length);
      var chain = Promise.resolve(null);
      attempts.forEach(function (attempt) {
        chain = chain.then(function (found) {
          if (found) return found;
          var source = canvas;
          if (attempt.scale < 1) {
            source = new OffscreenCanvas(
              Math.max(1, Math.round(canvas.width * attempt.scale)),
              Math.max(1, Math.round(canvas.height * attempt.scale)));
            source.getContext("2d").drawImage(canvas, 0, 0,
              source.width, source.height);
          }
          return source.convertToBlob(
            { type: attempt.type, quality: attempt.quality })
            .then(blobToDataUrl)
            .then(function (url) {
              return EwCaptureCore.fitsSessionBudget(url)
                ? { dataUrl: url, ext: attempt.ext, reencoded: true,
                    width: source.width, height: source.height }
                : null;
            });
        });
      });
      return chain.then(function (found) {
        if (!found) throw captureError(
          "The capture is too large to store even after re-encoding. " +
          "Try a smaller window or the visible-area screenshot.");
        return found;
      });
    });
}
function shootVisible(job) {
  return new Promise(function (resolve, reject) {
    chrome.tabs.captureVisibleTab(job.snapshot.windowId,
      { format: "png" }, function (dataUrl) {
        var err = chrome.runtime.lastError;
        if (err || !dataUrl)
          reject(captureError("Visible capture failed: " +
            ((err || {}).message || "unknown error")));
        else resolve(dataUrl);
      });
  });
}

/* Create + begin the job SYNCHRONOUSLY from the click snapshot, so
   the stored capture is invalidated the moment the request arrives
   — no async window where the previous website still sits in
   session storage waiting to be shown. Verification against the
   real tab follows immediately; failure lands on this job's own
   error record. A duplicate request for a tab already capturing
   just surfaces the running job instead of overwriting it. */
function prepareCapture(kind, msg) {
  if (msg && typeof msg.tabId === "number") {
    var existingId = activeCaptureByTab[msg.tabId];
    var existing = existingId && captureJobs[existingId];
    if (existing && !existing.finished) {
      openCaptureTab(existing, false);
      return Promise.resolve(null);
    }
    var job = startCaptureJob(kind, {
      snapshot: { tabId: msg.tabId, windowId: msg.windowId,
                  url: msg.url || "", title: msg.title || "" },
      warnings: []
    });
    return beginCaptureJob(job)
      .then(function () { return verifyBoundTab(job); })
      .then(function (tab) {
        if (!/^https?:/i.test(tab.url || ""))
          throw captureError(
            "This tab can't be captured (browser/internal page).");
        job.snapshot = snapshotOf(tab);
        return job;
      })
      .catch(function (err) { err.job = job; throw err; });
  }
  return resolveBoundTab(msg).then(function (resolved) {
    var legacyJob = startCaptureJob(kind, resolved);
    return beginCaptureJob(legacyJob).then(function () { return legacyJob; })
      .catch(function (err) { err.job = legacyJob; throw err; });
  });
}
function failPreparedCapture(kind, msg, err) {
  if (err && err.job) return failCaptureJob(err.job, err);
  var job = {
    id: "cap" + (++captureSeq) + "-" + Date.now().toString(36),
    kind: kind,
    snapshot: { tabId: msg && msg.tabId, windowId: msg && msg.windowId,
                url: (msg && msg.url) || "", title: (msg && msg.title) || "" },
    warnings: [], startedAt: new Date().toISOString(),
    doneSegments: 0, totalSegments: kind === "full-page" ? 0 : 1,
    finished: false, cancelled: false, captureTabId: null
  };
  captureJobs[job.id] = job;
  return failCaptureJob(job, err);
}

function captureVisibleBound(msg) {
  return prepareCapture("visible", msg).then(function (job) {
    if (!job) return null; /* already capturing this tab */
    return verifyBoundTab(job)
      .then(function () { return shootVisible(job); })
      .then(function (dataUrl) {
        job.doneSegments = 1;
        return verifyBoundTab(job).then(function () { return dataUrl; });
      })
      .then(function (dataUrl) {
        return dataUrlToBitmap(dataUrl).then(function (bmp) {
          var canvas = new OffscreenCanvas(bmp.width, bmp.height);
          canvas.getContext("2d").drawImage(bmp, 0, 0);
          return encodeCanvasForSession(canvas).then(function (enc) {
            if (enc.reencoded) job.warnings.push(
              "Re-encoded as JPEG to fit session storage (the PNG " +
              "exceeded the quota that used to lose this capture).");
            return finishCaptureJob(job, jobPayload(job, {
              status: "done", dataUrl: enc.dataUrl,
              label: "Visible area",
              filename: EwCaptureCore.filenameFor({
                url: job.snapshot.url, kind: "visible",
                at: job.startedAt, ext: enc.ext }),
              width: enc.width || bmp.width,
              height: enc.height || bmp.height
            }));
          });
        });
      })
      .catch(function (err) { return failCaptureJob(job, err); });
  }).catch(function (err) {
    return failPreparedCapture("visible", msg, err);
  });
}

/* --- injected page functions (self-contained; run in the tab) --- */
function ewMeasurePage(jobId) {
  var doc = document, root = doc.scrollingElement || doc.documentElement;
  var vw = window.innerWidth, vh = window.innerHeight;
  var docHeight = Math.max(root ? root.scrollHeight : 0,
    doc.body ? doc.body.scrollHeight : 0);
  var scroller = null, crop = { x: 0, y: 0, w: vw, h: vh };
  var pageHeight = docHeight, kind = "document";
  if (!root || docHeight <= vh + 1) {
    /* App-shell pages scroll an inner container, not the document —
       measuring only the document captured "only a portion". Find
       the largest visible scrollable region and crop segments to it. */
    var best = null, bestScore = 0, els = doc.querySelectorAll("*"), i, el;
    for (i = 0; i < els.length; i++) {
      el = els[i];
      if (el.scrollHeight <= el.clientHeight + 50 || el.clientHeight < 120)
        continue;
      var style = window.getComputedStyle(el);
      if (!/(auto|scroll)/.test(style.overflowY)) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 200 || rect.height < 120) continue;
      var score = el.scrollHeight * rect.width;
      if (score > bestScore) { best = el; bestScore = score; }
    }
    if (best) {
      scroller = best; kind = "element";
      var r = best.getBoundingClientRect();
      crop = { x: Math.max(0, Math.round(r.left)),
               y: Math.max(0, Math.round(r.top)),
               w: Math.min(vw, Math.round(r.width)),
               h: Math.min(vh, Math.round(r.height)) };
      pageHeight = best.scrollHeight;
    }
  }
  var target = scroller || root;
  if (target && target.setAttribute)
    target.setAttribute("data-ew-capture-scroller", jobId);
  return {
    url: document.URL, title: doc.title,
    vw: vw, vh: vh, dpr: window.devicePixelRatio || 1,
    pageHeight: pageHeight, crop: crop, scrollerKind: kind,
    scrollX: target ? target.scrollLeft : window.scrollX,
    scrollY: target ? target.scrollTop : window.scrollY,
    windowScrollX: window.scrollX, windowScrollY: window.scrollY
  };
}
function ewScrollPage(jobId, y, hideFixed) {
  var doc = document;
  var target = doc.querySelector(
    '[data-ew-capture-scroller="' + jobId + '"]') ||
    doc.scrollingElement || doc.documentElement;
  /* Instant, not the page's CSS scroll-behavior:smooth — an animated
     scroll was still travelling when the shot was taken. */
  if (target === doc.scrollingElement || target === doc.documentElement ||
      target === doc.body)
    window.scrollTo({ left: window.scrollX, top: y, behavior: "instant" });
  else if (target) target.scrollTo({ top: y, behavior: "instant" });
  if (hideFixed) {
    /* Sticky/fixed chrome would repeat in every segment. Hide it
       after the first shot; ewRestorePage puts it back. */
    var els = doc.querySelectorAll("*"), i, el, pos;
    for (i = 0; i < els.length; i++) {
      el = els[i];
      if (el.hasAttribute && el.hasAttribute("data-ew-capture-hidden"))
        continue;
      pos = window.getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") {
        el.setAttribute("data-ew-capture-hidden",
          el.style.visibility || "");
        el.style.visibility = "hidden";
      }
    }
  }
  var root = doc.scrollingElement || doc.documentElement;
  var isDoc = !target || target === root || target === doc.body;
  return new Promise(function (resolve) {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        resolve({
          url: document.URL, title: doc.title,
          actualY: isDoc ? window.scrollY : target.scrollTop,
          pageHeight: isDoc
            ? Math.max(root ? root.scrollHeight : 0,
                       doc.body ? doc.body.scrollHeight : 0)
            : target.scrollHeight,
          vh: window.innerHeight, vw: window.innerWidth
        });
      });
    });
  });
}
function ewRestorePage(jobId, x, y, windowX, windowY) {
  var doc = document, i, els;
  els = doc.querySelectorAll("[data-ew-capture-hidden]");
  for (i = 0; i < els.length; i++) {
    els[i].style.visibility =
      els[i].getAttribute("data-ew-capture-hidden") || "";
    els[i].removeAttribute("data-ew-capture-hidden");
  }
  var target = doc.querySelector(
    '[data-ew-capture-scroller="' + jobId + '"]');
  if (target) {
    target.removeAttribute("data-ew-capture-scroller");
    if (target !== doc.scrollingElement && target !== doc.documentElement &&
        target !== doc.body)
      target.scrollTo({ left: x, top: y, behavior: "instant" });
  }
  window.scrollTo({ left: windowX, top: windowY, behavior: "instant" });
  return { url: document.URL, title: doc.title };
}
function execInTab(job, func, args) {
  return chrome.scripting.executeScript({
    target: { tabId: job.snapshot.tabId }, func: func, args: args || []
  }).then(function (res) {
    var out = res && res[0] && res[0].result;
    if (!out) throw captureError("Could not run in the tab being captured.");
    if (out.url && out.url !== job.snapshot.url)
      throw captureError("The page navigated during capture (" +
        job.snapshot.url + " → " + out.url + "). Nothing was saved.");
    return out;
  });
}

function captureFullPageBound(msg) {
  return prepareCapture("full-page", msg).then(function (job) {
    if (!job) return null; /* already capturing this tab */
    var measure = null, plan = null, shots = [];
    var work = verifyBoundTab(job)
      .then(function () {
        reportProgress(job, "Measuring page");
        return execInTab(job, ewMeasurePage, [job.id]);
      })
      .then(function (m) {
        measure = m;
        job.restore = { x: m.scrollX, y: m.scrollY,
                        windowX: m.windowScrollX, windowY: m.windowScrollY };
        if (!m.crop || !m.crop.h)
          throw captureError("Could not measure the page height.");
        plan = EwCaptureCore.planCapture({
          pageHeight: m.pageHeight,
          viewportWidth: m.vw, viewportHeight: m.vh, crop: m.crop,
          bitmapWidth: Math.round(m.vw * m.dpr),
          bitmapHeight: Math.round(m.vh * m.dpr)
        });
        job.totalSegments = plan.offsets.length;
        reportProgress(job, "Capturing " + plan.offsets.length + " segments");
        var chain = Promise.resolve(), prevCovered = 0;
        var runSegment = function (idx) {
          if (idx >= plan.offsets.length) return Promise.resolve();
          var wantedY = plan.offsets[idx];
          var scrollAttempt = function (attempt) {
            return execInTab(job, ewScrollPage, [job.id, wantedY, idx > 0])
              .then(function (scrolled) {
                var maxY = Math.max(0, scrolled.pageHeight - plan.crop.h);
                var expectedY = Math.min(wantedY, maxY);
                if (Math.abs(scrolled.actualY - expectedY) <= 3)
                  return scrolled;
                if (attempt < 1)
                  return wait(300).then(function () {
                    return scrollAttempt(attempt + 1);
                  });
                throw captureError(
                  "The page did not scroll to segment " + (idx + 1) +
                  " (at " + Math.round(scrolled.actualY) + "px, expected " +
                  expectedY + "px) — a scroll lock, sticky shell or " +
                  "Scroll together refused. Nothing was saved rather " +
                  "than stitching the wrong slice.");
              });
          };
          return verifyBoundTab(job)
            .then(function () { return scrollAttempt(0); })
            .then(function (scrolled) {
              /* Lazy content can grow the page mid-capture: extend
                 the plan instead of stopping at the first measure. */
              if (scrolled.pageHeight > plan.pageHeight &&
                  !plan.truncated) {
                var grown = EwCaptureCore.planCapture({
                  pageHeight: scrolled.pageHeight,
                  viewportWidth: measure.vw, viewportHeight: measure.vh,
                  crop: measure.crop,
                  bitmapWidth: Math.round(measure.vw * measure.dpr),
                  bitmapHeight: Math.round(measure.vh * measure.dpr)
                });
                if (grown.offsets.length > plan.offsets.length) {
                  plan = grown;
                  job.totalSegments = plan.offsets.length;
                }
              }
              var actualY = Math.round(scrolled.actualY);
              if (actualY > prevCovered + 2 && idx > 0)
                throw captureError(
                  "The page did not scroll to segment " + (idx + 1) +
                  " (stuck at " + actualY + "px, expected " + wantedY +
                  "px) — a scroll lock or inner container refused. " +
                  "Nothing was saved rather than stitching a gap.");
              return wait(560) /* captureVisibleTab quota: 2/sec + paint */
                .then(function () { return verifyBoundTab(job); })
                .then(function () { return shootVisible(job); })
                .then(function (dataUrl) {
                  return verifyBoundTab(job).then(function () {
                    shots.push({ dataUrl: dataUrl, offset: actualY });
                    prevCovered = Math.max(prevCovered,
                      actualY + plan.crop.h);
                    job.doneSegments = shots.length;
                    reportProgress(job, "Segment " + shots.length +
                      " of " + job.totalSegments);
                  });
                });
            })
            .then(function () { return runSegment(idx + 1); });
        };
        return runSegment(0);
      })
      .then(function () {
        if (!shots.length) throw captureError("No segments were captured.");
        reportProgress(job, "Stitching " + shots.length + " segments");
        return Promise.all(shots.map(function (s) {
          return dataUrlToBitmap(s.dataUrl);
        })).then(function (bitmaps) {
          /* Re-plan with the real bitmap size (zoom/DPR/scrollbar
             make it differ from the estimate): the covered height
             is downscaled to fit canvas caps, never cropped. */
          var covered = Math.min(plan.coveredHeight,
            shots[shots.length - 1].offset + plan.crop.h);
          var finalPlan = EwCaptureCore.planCapture({
            pageHeight: covered,
            viewportWidth: measure.vw, viewportHeight: measure.vh,
            crop: measure.crop,
            bitmapWidth: bitmaps[0].width, bitmapHeight: bitmaps[0].height
          });
          var canvas = new OffscreenCanvas(
            finalPlan.canvasWidth, finalPlan.canvasHeight);
          var ctx = canvas.getContext("2d");
          bitmaps.forEach(function (bmp, i) {
            var src = EwCaptureCore.segmentSource(
              finalPlan, bmp.width, bmp.height);
            var dest = EwCaptureCore.segmentDest(finalPlan, shots[i].offset);
            ctx.drawImage(bmp, src.x, src.y, src.w, src.h,
                          dest.x, dest.y, dest.w, dest.h);
          });
          if (plan.truncated) job.warnings.push(
            "Page is " + plan.pageHeight + "px tall; captured the " +
            "first " + covered + "px (safety cap " +
            EwCaptureCore.MAX_CSS_HEIGHT + "px / " +
            EwCaptureCore.MAX_SEGMENTS + " segments). " +
            "The bottom of the page is not in this image.");
          if (finalPlan.downscaled) job.warnings.push(
            "Downscaled to " + Math.round(finalPlan.outputScale * 100) +
            "% so the full height fits one image instead of cropping it.");
          if (measure.scrollerKind === "element") job.warnings.push(
            "This page scrolls an inner container; the capture is " +
            "that container's full height, cropped to its region.");
          return encodeCanvasForSession(canvas).then(function (enc) {
            if (enc.reencoded) job.warnings.push(
              "Re-encoded as JPEG to fit session storage (the PNG " +
              "exceeded the quota that used to lose this capture).");
            return finishCaptureJob(job, jobPayload(job, {
              status: "done", dataUrl: enc.dataUrl,
              label: "Full page (stitched, " + shots.length + " segments)",
              filename: EwCaptureCore.filenameFor({
                url: job.snapshot.url, kind: "full-page",
                at: job.startedAt, ext: enc.ext }),
              width: enc.width || canvas.width,
              height: enc.height || canvas.height,
              segments: shots.length,
              pageHeightCss: plan.pageHeight,
              capturedHeightCss: covered,
              truncated: plan.truncated
            }));
          });
        });
      });
    return work.catch(function (err) {
      return failCaptureJob(job, err);
    }).then(function () {
      /* Restore scroll/fixed visibility/marker whatever happened —
         but only if the tab still shows the captured page. */
      if (!measure || !job.restore) return;
      return getTab(job.snapshot.tabId).then(function (tab) {
        if (!tab || tab.url !== job.snapshot.url) return;
        return chrome.scripting.executeScript({
          target: { tabId: job.snapshot.tabId },
          func: ewRestorePage,
          args: [job.id, job.restore.x, job.restore.y,
                 job.restore.windowX, job.restore.windowY]
        }).catch(function () {});
      });
    });
  }).catch(function (err) {
    return failPreparedCapture("full-page", msg, err);
  });
}
function activeCaptureSummary() {
  var ids = Object.keys(captureJobs);
  for (var i = 0; i < ids.length; i++) {
    var job = captureJobs[ids[i]];
    if (!job.finished) return {
      id: job.id, kind: job.kind, url: job.snapshot.url,
      title: job.snapshot.title, tabId: job.snapshot.tabId,
      done: job.doneSegments, total: job.totalSegments
    };
  }
  return null;
}


/* ---- web workspace capture (v0.3.5) ----
   Everywidth page -> content bridge -> here. captureVisibleTab is an
   extension API, so Chrome shows no screen-share prompt. The request
   is bound to the sender tab (the Everywidth tab itself), the crop
   happens here, and only the device frame returns to the page. */
var webCaptureJobs = {}; /* requestId -> {cancelled, tabId} */
var lastVisibleCaptureAt = 0;

function ewAllowedWebOrigin(url) {
  try {
    var u = new URL(url || "");
    return u.origin === "https://everywidth.starterdev.com" ||
      u.origin === "https://everywidth-xi.vercel.app" ||
      ((u.hostname === "localhost" || u.hostname === "127.0.0.1") &&
        (u.protocol === "http:" || u.protocol === "https:"));
  } catch (e) { return false; }
}
function webCaptureProgress(job, segment, total, message) {
  chrome.tabs.sendMessage(job.tabId, {
    type: "ew-web-capture-progress", requestId: job.requestId,
    segment: segment, totalSegments: total,
    percent: total ? Math.round(100 * segment / total) : 45,
    message: message
  }, { frameId: 0 }, function () { void chrome.runtime.lastError; });
}
function shootWindow(windowId) {
  var waitMs = Math.max(0, 550 - (Date.now() - lastVisibleCaptureAt));
  return wait(waitMs).then(function () {
    lastVisibleCaptureAt = Date.now();
    return new Promise(function (resolve, reject) {
      chrome.tabs.captureVisibleTab(windowId, { format: "png" },
        function (dataUrl) {
          var err = chrome.runtime.lastError;
          if (err || !dataUrl) reject(captureError(
            "Extension capture failed: " + ((err || {}).message || "unknown error")));
          else resolve(dataUrl);
        });
    });
  });
}
function cropBitmap(bitmap, crop) {
  var canvas = new OffscreenCanvas(crop.w, crop.h);
  canvas.getContext("2d").drawImage(bitmap,
    crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  return canvas;
}
function verifyWebTab(job) {
  if (job.cancelled) {
    var e = captureError("Capture cancelled."); e.cancelled = true; throw e;
  }
  return getTab(job.tabId).then(function (tab) {
    if (!tab || tab.active === false || tab.windowId !== job.windowId ||
        tab.url !== job.pageUrl)
      throw captureError("The Everywidth tab changed during capture, so nothing was saved. Switch back and try again.");
    return tab;
  });
}
function ewIdentifyFrame(frameName) {
  return {
    url: document.URL, name: window.name || "",
    innerWidth: window.innerWidth, innerHeight: window.innerHeight,
    isTop: window === window.top,
    tokenMatch: !!frameName && window.name === frameName
  };
}
function execInFrame(job, frameId, func, args) {
  return chrome.scripting.executeScript({
    target: { tabId: job.tabId, frameIds: [frameId] },
    func: func, args: args || []
  }).then(function (res) {
    var out = res && res[0] && res[0].result;
    if (!out) throw captureError("Could not run inside that device frame.");
    return out;
  });
}
function findWebFrame(job, msg) {
  if (!chrome.scripting || !chrome.scripting.executeScript)
    throw captureError("Full-page extension capture needs the updated Everywidth extension. Reload it, then try again.");
  return chrome.scripting.executeScript({
    target: { tabId: job.tabId, allFrames: true },
    func: ewIdentifyFrame, args: [msg.frameName || ""]
  }).then(function (results) {
    var frames = (results || []).filter(function (r) {
      return r && r.result && !r.result.isTop;
    });
    var exact = frames.filter(function (r) { return r.result.tokenMatch; });
    if (exact.length === 1) return exact[0].frameId;
    var matches = frames.filter(function (r) {
      return r.result.url === msg.targetUrl &&
        Math.abs(r.result.innerWidth - msg.deviceWidth) <= 2 &&
        Math.abs(r.result.innerHeight - msg.deviceHeight) <= 2;
    });
    if (matches.length === 1) return matches[0].frameId;
    if (matches.length > 1)
      throw captureError("Several identical device frames are open, so full page could not tell them apart. Focus this device and try again.");
    throw captureError("That device frame could not be found. Let it finish loading and try again.");
  });
}

function captureWebWorkspace(msg, sender) {
  var requestId = String(msg.requestId || "");
  if (!requestId || webCaptureJobs[requestId])
    return Promise.resolve({ ok: false, error: "A capture is already running." });
  if (!sender.tab || sender.frameId !== 0 || !ewAllowedWebOrigin(sender.url))
    return Promise.resolve({ ok: false, error: "Capture is only available from Everywidth." });
  var verdict = EwCaptureCore.validateWebCapture(msg);
  if (!verdict.ok) return Promise.resolve({ ok: false, error: verdict.message });

  var job = {
    requestId: requestId, tabId: sender.tab.id,
    windowId: sender.tab.windowId, pageUrl: sender.tab.url,
    cancelled: false
  };
  webCaptureJobs[requestId] = job;
  var restore = null, frameId = null, measure = null;

  var work = verifyWebTab(job).then(function () {
    if (msg.scope !== "full") {
      webCaptureProgress(job, 0, 1, "Capturing with the extension…");
      return shootWindow(job.windowId).then(dataUrlToBitmap)
        .then(function (bitmap) {
          var crop = EwCaptureCore.webCropRect(
            msg.rect, msg.viewport, bitmap.width, bitmap.height);
          if (!crop) throw captureError("That device frame is not visible. Scroll it into view and try again.");
          var canvas = cropBitmap(bitmap, crop);
          return encodeCanvasForSession(canvas).then(function (enc) {
            return {
              ok: true, dataUrl: enc.dataUrl, width: canvas.width,
              height: canvas.height, capturedHeight: msg.deviceHeight,
              segments: 1, truncated: crop.truncated,
              notes: [
                "Captured by Everywidth — Preview & Unblock with captureVisibleTab and cropped to this device in the extension; no screen-share prompt was shown and the rest of the tab was not returned to the page."
              ].concat(crop.truncated ? [
                "Part of the device was outside the visible tab; zoom out or focus it and retake for the whole frame."
              ] : []).concat(enc.reencoded ? [
                "Re-encoded to keep the capture within browser message limits."
              ] : [])
            };
          });
        });
    }

    webCaptureProgress(job, 0, 0, "Measuring full page…");
    return findWebFrame(job, msg).then(function (foundFrameId) {
      frameId = foundFrameId;
      return execInFrame(job, frameId, ewMeasurePage, [requestId]);
    }).then(function (m) {
      measure = m;
      restore = { x: m.scrollX, y: m.scrollY,
        windowX: m.windowScrollX, windowY: m.windowScrollY };
      if (m.url !== msg.targetUrl)
        throw captureError("That frame navigated before capture, so nothing was saved. Capture the new page explicitly.");
      var cropCss = m.crop || { x: 0, y: 0, w: m.vw, h: m.vh };
      var workspaceRect = {
        left: msg.rect.left + cropCss.x * msg.rect.width / Math.max(1, msg.deviceWidth),
        top: msg.rect.top + cropCss.y * msg.rect.height / Math.max(1, msg.deviceHeight),
        width: cropCss.w * msg.rect.width / Math.max(1, msg.deviceWidth),
        height: cropCss.h * msg.rect.height / Math.max(1, msg.deviceHeight)
      };
      var offsets = EwCaptureCore.segmentOffsets(
        Math.min(m.pageHeight, EwCaptureCore.MAX_CSS_HEIGHT), cropCss.h);
      var truncated = m.pageHeight > EwCaptureCore.MAX_CSS_HEIGHT;
      if (offsets.length > EwCaptureCore.MAX_SEGMENTS) {
        offsets = offsets.slice(0, EwCaptureCore.MAX_SEGMENTS);
        truncated = true;
      }
      var covered = Math.min(m.pageHeight,
        offsets[offsets.length - 1] + cropCss.h);
      var canvas = null, plan = null, firstCrop = null;
      var chain = Promise.resolve();
      offsets.forEach(function (offset, idx) {
        chain = chain.then(function () {
          return verifyWebTab(job).then(function () {
            return execInFrame(job, frameId, ewScrollPage,
              [requestId, offset, idx > 0]);
          }).then(function (scrolled) {
            if (scrolled.url !== msg.targetUrl)
              throw captureError("That frame navigated during capture, so nothing was saved.");
            return wait(140);
          }).then(function () {
            webCaptureProgress(job, idx, offsets.length,
              "Capturing full page · segment " + (idx + 1) + " of " + offsets.length + "…");
            return shootWindow(job.windowId);
          }).then(dataUrlToBitmap).then(function (bitmap) {
            var crop = EwCaptureCore.webCropRect(
              workspaceRect, msg.viewport, bitmap.width, bitmap.height);
            if (!crop || crop.truncated)
              throw captureError("Zoom out or focus this device so the whole frame fits, then capture full page again.");
            if (!canvas) {
              firstCrop = crop;
              plan = EwCaptureCore.planCapture({
                pageHeight: covered, viewportWidth: cropCss.w,
                viewportHeight: cropCss.h,
                crop: { x: 0, y: 0, w: cropCss.w, h: cropCss.h },
                bitmapWidth: crop.w, bitmapHeight: crop.h
              });
              canvas = new OffscreenCanvas(plan.canvasWidth, plan.canvasHeight);
            }
            var dest = EwCaptureCore.segmentDest(plan, offset);
            canvas.getContext("2d").drawImage(bitmap,
              crop.x, crop.y, crop.w, crop.h,
              dest.x, dest.y, dest.w, dest.h);
            webCaptureProgress(job, idx + 1, offsets.length,
              "Capturing full page · segment " + (idx + 1) + " of " + offsets.length + "…");
          });
        });
      });
      return chain.then(function () {
        return verifyWebTab(job).then(function () {
          return encodeCanvasForSession(canvas).then(function (enc) {
            return {
              ok: true, dataUrl: enc.dataUrl, width: canvas.width,
              height: canvas.height, capturedHeight: covered,
              segments: offsets.length, truncated: truncated,
              notes: [
                "Full page captured by Everywidth — Preview & Unblock: the extension scrolled this exact device frame, photographed each segment with captureVisibleTab, cropped in the extension and stitched locally. No screen-share prompt was shown; scroll position was restored."
              ].concat(truncated ? [
                "Stopped at the safety cap; captured " + covered + " of " + m.pageHeight + " CSS px."
              ] : []).concat(plan && plan.downscaled ? [
                "Downscaled to fit browser canvas limits; the whole covered page is included."
              ] : []).concat(enc.reencoded ? [
                "Re-encoded to keep the capture within browser message limits."
              ] : [])
            };
          });
        });
      });
    });
  });

  return work.catch(function (err) {
    return {
      ok: false, cancelled: !!(job.cancelled || (err && err.cancelled)),
      error: err && err.message ? err.message : String(err)
    };
  }).then(function (result) {
    var finish = function () {
      delete webCaptureJobs[requestId];
      return result;
    };
    if (frameId === null || !restore || !chrome.scripting) return finish();
    return execInFrame(job, frameId, ewRestorePage,
      [requestId, restore.x, restore.y, restore.windowX, restore.windowY])
      .catch(function () {}).then(finish);
  });
}

/* ---- messages from popup / preview / side panel / injected sync ---- */
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg) return;
  if (msg.type === "ew-open-preview") { openPreview(msg.url, msg.sourceTabId); return; }
  if (msg.type === "ew-scope-refresh") { refreshSessionRules(); return; }
  if (msg.type === "ew-web-capture") {
    captureWebWorkspace(msg, sender).then(sendResponse);
    return true;
  }
  if (msg.type === "ew-web-capture-cancel") {
    var webJob = webCaptureJobs[String(msg.requestId || "")];
    if (webJob && sender.tab && webJob.tabId === sender.tab.id)
      webJob.cancelled = true;
    sendResponse({ ok: !!webJob });
    return true;
  }
  if (msg.type === "ew-capture-visible") { captureVisibleBound(msg); return; }
  if (msg.type === "ew-capture-fullpage") { captureFullPageBound(msg); return; }
  if (msg.type === "ew-capture-cancel") {
    var job = msg.id ? captureJobs[msg.id] : null;
    if (!job) { /* cancel whatever is running (popup button) */
      var summary = activeCaptureSummary();
      job = summary && captureJobs[summary.id];
    }
    if (job) cancelCaptureJob(job, "Capture cancelled.");
    sendResponse({ ok: !!job });
    return true;
  }
  if (msg.type === "ew-capture-status") {
    sendResponse({ active: activeCaptureSummary() });
    return true;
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
  if (msg.type === "ew-scroll-together-hello") {
    /* Accept only: the session's real tab (top frame), or a direct
       preview frame of an Everywidth surface (ancestor is the
       extension). Nested site frames and unrelated tabs are
       refused and stay dormant. */
    var answer = { enabled: false };
    Object.keys(scrollSessions).some(function (id) {
      var session = scrollSessions[id];
      var senderTabId = sender.tab && sender.tab.id;
      if (msg.isTop && typeof session.sourceTabId === "number" &&
          senderTabId === session.sourceTabId) {
        answer = { enabled: true, sessionId: session.id, role: "tab" };
        return true;
      }
      if (!msg.isTop && session.surface === "web" &&
          senderTabId === session.workspaceTabId &&
          (msg.ancestorOrigin || "") === session.ownerOrigin) {
        /* Direct device frame of this Everywidth tab only: nested
           site frames have the site as ancestor, other tabs have a
           different tab id. Origin may differ after in-frame
           navigation — the direct-frame binding is the scope. */
        answer = { enabled: true, sessionId: session.id, role: "preview",
                   alignRatio: session.lastRatio };
        return true;
      }
      if (!msg.isTop && /^chrome-extension:/.test(msg.ancestorOrigin || "")) {
        if (session.surface === "workspace" &&
            typeof session.workspaceTabId === "number" &&
            senderTabId === session.workspaceTabId) {
          answer = { enabled: true, sessionId: session.id, role: "preview",
                     alignRatio: session.lastRatio != null
                       ? session.lastRatio : session.lastTabRatio };
          return true;
        }
        if (session.surface === "sidepanel" &&
            msg.origin === session.previewOrigin &&
            senderTabId !== session.workspaceTabId) {
          answer = { enabled: true, sessionId: session.id, role: "preview",
                     alignRatio: session.lastTabRatio };
          return true;
        }
      }
      return false;
    });
    sendResponse(answer);
    return true;
  }
  if (msg.type === "ew-update-status" || msg.type === "ew-update-check" ||
      msg.type === "ew-update-dismiss" || msg.type === "ew-update-remind") {
    /* Extension surfaces only (popup/options/capture/side panel) —
       never a web page or content script. */
    if (!/^chrome-extension:\/\//.test(String(sender.url || ""))) {
      sendResponse(null);
      return true;
    }
    var pending = msg.type === "ew-update-status"
      ? ewUpdateChecker.status()
      : msg.type === "ew-update-check"
        ? ewUpdateChecker.check({ manual: true })
        : msg.type === "ew-update-dismiss"
          ? ewUpdateChecker.dismiss(msg.version)
          : ewUpdateChecker.remindLater(msg.version);
    pending.then(function (out) {
      refreshUpdateBadge();
      sendResponse(out);
    }).catch(function () { sendResponse(null); });
    return true;
  }
  if (msg.type === "ew-ping") {
    sendResponse({ version: chrome.runtime.getManifest
      ? chrome.runtime.getManifest().version : "0.3.12" });
    return true;
  }
});
