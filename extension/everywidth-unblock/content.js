/* Everywidth — presence + capture bridge for the Everywidth web app.
   Runs only on Everywidth pages (see manifest matches). Announces the
   version/capabilities and relays bound capture requests from that
   page to the service worker. The worker crops in the extension, so
   only the requested device frame returns to the page. Standalone
   surfaces (popup, side panel, preview workspace) do not need this
   script. It is deliberately NOT injected into other preview tools
   the user enables: unblocking there is a declarativeNetRequest
   header rule only — no DOM, UI or handshake. */
(function () {
  var VERSION = "0.3.12";
  /* Idempotent across re-injection into already-open tabs (v0.3.6+
     injects on install/update because Chrome only runs manifest
     content scripts on new navigations). A second copy of this
     version in the same isolated world must not double-relay
     captures; an orphaned older copy has no live runtime id and
     its handler below stands down. */
  var guardKey = "__everywidthBridge_" + VERSION;
  if (window[guardKey]) return;
  window[guardKey] = true;
  var CAPABILITIES = ["capture-visible", "capture-fullpage", "sync-scroll"];
  function announce() {
    document.documentElement.dataset.everywidthUnblock = VERSION;
    window.postMessage({
      type: "everywidth-unblock:ready",
      version: VERSION,
      capabilities: CAPABILITIES
    }, window.location.origin);
  }
  function post(type, payload) {
    var msg = { type: type };
    Object.keys(payload || {}).forEach(function (key) { msg[key] = payload[key]; });
    window.postMessage(msg, window.location.origin);
  }
  /* Sync scroll owner port: the page asks this bridge to start/stop
     a proportional scroll session for its direct device frames. The
     worker derives the tab from this port's sender, injects only
     direct sub-frames of this Everywidth tab, and reports participant
     count back — no prompt, no page content. */
  var syncPort = null;
  function ensureSyncPort() {
    if (syncPort) return syncPort;
    syncPort = chrome.runtime.connect({ name: "ew-scroll-together-owner" });
    syncPort.onMessage.addListener(function (msg) {
      if (!msg) return;
      if (msg.type === "ew-scroll-together-started" ||
          msg.type === "ew-scroll-together-status") {
        post("everywidth-unblock:sync-status", {
          token: String(msg.token || ""),
          ok: !!msg.ok,
          participants: Number(msg.participants) || 0
        });
      }
    });
    syncPort.onDisconnect.addListener(function () { syncPort = null; });
    return syncPort;
  }
  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || msg.type !== "ew-web-capture-progress") return;
    post("everywidth-unblock:capture-progress", {
      requestId: msg.requestId,
      segment: msg.segment,
      totalSegments: msg.totalSegments,
      percent: msg.percent,
      message: msg.message
    });
  });
  window.addEventListener("message", function (e) {
    if (!chrome.runtime || !chrome.runtime.id) return; /* orphaned */
    if (e.source !== window || e.origin !== window.location.origin) return;
    var data = e.data || {};
    if (data.type === "everywidth-unblock:ping") { announce(); return; }
    if (data.type === "everywidth-unblock:sync-start") {
      try {
        ensureSyncPort().postMessage({
          type: "ew-scroll-together-start",
          surface: "web",
          previewUrl: String(data.previewUrl || ""),
          token: String(data.token || "")
        });
      } catch (e) {
        post("everywidth-unblock:sync-status", {
          token: String(data.token || ""), ok: false, participants: 0
        });
      }
      return;
    }
    if (data.type === "everywidth-unblock:sync-stop") {
      if (syncPort) {
        try { syncPort.postMessage({ type: "ew-scroll-together-stop" }); }
        catch (e) {}
      }
      return;
    }
    if (data.type === "everywidth-unblock:capture-cancel") {
      chrome.runtime.sendMessage({
        type: "ew-web-capture-cancel",
        requestId: String(data.requestId || "")
      }, function () { void chrome.runtime.lastError; });
      return;
    }
    if (data.type !== "everywidth-unblock:capture") return;
    var requestId = String(data.requestId || "");
    chrome.runtime.sendMessage({
      type: "ew-web-capture",
      requestId: requestId,
      scope: data.scope === "full" ? "full" : "visible",
      rect: data.rect,
      viewport: data.viewport,
      targetUrl: String(data.targetUrl || ""),
      deviceWidth: Number(data.deviceWidth) || 0,
      deviceHeight: Number(data.deviceHeight) || 0,
      frameName: String(data.frameName || "")
    }, function (response) {
      var err = chrome.runtime.lastError;
      if (err || !response) {
        post("everywidth-unblock:capture-result", {
          requestId: requestId,
          ok: false,
          error: "The Everywidth extension did not answer. Reload the " +
            "extension and this tab, then try again."
        });
        return;
      }
      response.type = "everywidth-unblock:capture-result";
      response.requestId = requestId;
      post(response.type, response);
    });
  });
  announce();
})();
