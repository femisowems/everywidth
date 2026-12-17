/* Everywidth side panel — quick width check beside the real tab.
   Registers THIS panel (tabId -1: extension-initiated frames only)
   with the background worker; the real tab beside it is never in
   scope, so its own sub-frames stay untouched. The port closing
   (panel closed) removes the scope. Follows tab switches unless
   paused. Reads only tab URLs; stores nothing. */
(function () {
  var WIDTHS = [360, 393, 768, 1024, 1280];
  var state = { url: "", tabId: null, w: 393, follow: true };
  var box = document.getElementById("box");
  var iframe = null;
  var port = chrome.runtime.connect({ name: "ew-scope" });
  var pendingLoad = null;
  port.onMessage.addListener(function (msg) {
    if (msg && msg.type === "scoped" && pendingLoad) {
      var fn = pendingLoad; pendingLoad = null; fn(msg);
    }
  });

  ewLoadSettings(function (s) {
    if (s.theme !== "auto") document.documentElement.dataset.theme = s.theme;
    if (!s.unblockEnabled) {
      var pill = document.getElementById("scopePill");
      pill.textContent = "○ Unblock paused";
      pill.className = "pill warn";
    }
  });

  var row = document.getElementById("widthRow");
  WIDTHS.forEach(function (w) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.textContent = w + "px";
    b.setAttribute("aria-pressed", w === state.w ? "true" : "false");
    b.addEventListener("click", function () {
      state.w = w;
      Array.prototype.forEach.call(row.children, function (c) {
        c.setAttribute("aria-pressed", c === b ? "true" : "false");
      });
      layout();
    });
    row.appendChild(b);
  });

  function layout() {
    if (!iframe) return;
    var d = ewDeviceForWidth(state.w);
    var avail = document.body.clientWidth - 28;
    var scale = Math.min(1, avail / d.w);
    iframe.width = d.w; iframe.height = d.h;
    iframe.style.transform = "scale(" + scale + ")";
    box.style.width = Math.round(d.w * scale) + "px";
    box.style.height = Math.round(d.h * scale) + "px";
  }
  window.addEventListener("resize", layout);

  function show(tab) {
    if (!tab || !/^https?:/i.test(tab.url || "")) {
      document.getElementById("url").textContent =
        "This tab can't be previewed (browser/internal page).";
      box.innerHTML = ""; iframe = null;
      return;
    }
    state.url = tab.url; state.tabId = tab.id;
    document.getElementById("url").textContent = tab.url;
    /* Scope first, frame second — the rule must exist before the
       framed request is made. */
    var loaded = false;
    function load() {
      if (loaded) return; loaded = true;
      box.innerHTML = "";
      iframe = document.createElement("iframe");
      iframe.title = "Side panel preview of " + ewHostOf(state.url);
      iframe.src = state.url;
      box.appendChild(iframe);
      layout();
    }
    document.getElementById("status").textContent = "";
    pendingLoad = function (msg) {
      if (msg.allowed === false)
        document.getElementById("status").textContent =
          "This host is not on your allowlist — unblock is off here. Add it in Settings or the full workspace.";
      load();
    };
    var pill = document.getElementById("sessionPill");
    pill.textContent = "⚠ Same profile · may be logged in";
    pill.hidden = !ewKnownAccountHost(ewHostOf(tab.url));
    chrome.runtime.sendMessage(
      { type: "ew-session-check", host: ewHostOf(tab.url) }, function (res) {
        if (res && res.checked && res.present) {
          var pill = document.getElementById("sessionPill");
          pill.hidden = false;
          pill.textContent = "⚠ Cookies present — may be logged in";
        }
      });
    port.postMessage({ type: "scope", tabId: -1, host: ewHostOf(tab.url) });
    setTimeout(load, 900);
  }
  function refresh() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      show(tabs && tabs[0]);
    });
  }
  refresh();

  chrome.tabs.onActivated.addListener(function () { if (state.follow) refresh(); });
  chrome.tabs.onUpdated.addListener(function (tabId, info) {
    if (state.follow && tabId === state.tabId && info.url) refresh();
  });

  document.getElementById("followBtn").addEventListener("click", function () {
    state.follow = !state.follow;
    this.setAttribute("aria-pressed", state.follow ? "true" : "false");
    this.textContent = state.follow ? "Following active tab" : "Follow paused — tap to resume";
    if (state.follow) refresh();
  });
  document.getElementById("reloadBtn").addEventListener("click", refresh);
  document.getElementById("workspaceBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "ew-open-preview", url: state.url });
  });
  document.getElementById("shotBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "ew-capture-visible", label: "Visible area" });
  });
})();
