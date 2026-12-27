/* Everywidth side panel — quick width check beside the real tab.
   Registers THIS panel (tabId -1: extension-initiated frames only)
   with the background worker; the real tab beside it is never in
   scope, so its own sub-frames stay untouched. The port closing
   (panel closed) removes the scope. Follows tab switches unless
   paused. Reads only tab URLs; stores nothing.
   Scroll together (v0.3.2): optional toggle — scrolling the preview
   scrolls the real tab and vice versa, proportionally. Persisted in
   settings; pauses with Following; uses the scripting
   permission (asked on the toggle click only). */
(function () {
  var WIDTHS = [360, 393, 768, 1024, 1280];
  var state = { url: "", title: "", tabId: null, windowId: null,
                w: 393, follow: true, scrollTogether: false };
  /* Generation guard: rapid tab switches race the async scope /
     scroll / session-check callbacks. Anything answering for an
     older show() must not load or label the newer tab's preview —
     that stale-binding race is how the previous website lingered. */
  var showGen = 0;
  var box = document.getElementById("box");
  var iframe = null;
  var port = chrome.runtime.connect({ name: "ew-scope" });
  var pendingLoad = null;
  port.onMessage.addListener(function (msg) {
    if (msg && msg.type === "scoped" && pendingLoad) {
      var fn = pendingLoad; pendingLoad = null; fn(msg);
    }
  });

  /* ---- Scroll together ---- */
  var scrollOwner = chrome.runtime.connect({ name: "ew-scroll-together-owner" });
  var scrollStartWaiter = null, scrollArmedFor = "";
  function renderScroll() {
    var btn = document.getElementById("scrollBtn");
    var pill = document.getElementById("scrollPill");
    btn.setAttribute("aria-pressed", state.scrollTogether ? "true" : "false");
    btn.textContent = "⇅ Scroll together: " + (state.scrollTogether ? "on" : "off");
    if (!state.scrollTogether) {
      pill.textContent = "⇅ Scroll together off"; pill.className = "pill";
    } else if (!state.follow) {
      pill.textContent = "⇅ Scroll together paused — follow off";
      pill.className = "pill warn";
    } else {
      pill.textContent = "⇅ Scroll together on"; pill.className = "pill ok";
    }
  }
  function startScroll(done) {
    if (!state.scrollTogether || !state.follow || !state.url ||
        typeof state.tabId !== "number") { if (done) done(false); return; }
    scrollStartWaiter = done || null;
    scrollOwner.postMessage({
      type: "ew-scroll-together-start", surface: "sidepanel",
      previewUrl: state.url, sourceUrl: state.url, sourceTabId: state.tabId
    });
    setTimeout(function () {
      if (scrollStartWaiter) { var fn = scrollStartWaiter; scrollStartWaiter = null; fn(false); }
    }, 1500);
  }
  function stopScroll() {
    scrollArmedFor = "";
    scrollOwner.postMessage({ type: "ew-scroll-together-stop" });
  }
  scrollOwner.onMessage.addListener(function (msg) {
    if (!msg) return;
    if (msg.type === "ew-scroll-together-started") {
      var key = state.tabId + "|" + state.url;
      if (scrollStartWaiter) {
        var fn = scrollStartWaiter; scrollStartWaiter = null;
        scrollArmedFor = key; fn(msg.ok);
      } else if (msg.ok && iframe && state.scrollTogether && state.follow &&
                 scrollArmedFor !== key) {
        /* Mode turned on after the preview had loaded: reload it once
           so the registered participant script runs inside it. */
        scrollArmedFor = key;
        iframe.src = state.url;
      }
      if (!msg.ok && state.scrollTogether)
        document.getElementById("status").textContent =
          "Scroll together could not start here (scripting permission or a page that refuses injection). Preview still works.";
    }
    if (msg.type === "ew-scroll-together-source-gone")
      document.getElementById("status").textContent =
        "Scroll together: the real tab closed, so the preview scrolls on its own now.";
  });
  function setScrollTogether(on, fromUser) {
    state.scrollTogether = !!on;
    renderScroll();
    if (!on) { stopScroll(); return; }
    chrome.permissions.contains({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        document.getElementById("status").textContent =
          "Scroll together is on in Settings but needs the scripting permission — tap the toggle to grant it.";
        state.scrollTogether = false; renderScroll();
        document.getElementById("scrollPill").textContent =
          "⇅ Scroll together — tap toggle to enable";
        return;
      }
      startScroll(null);
      if (fromUser)
        document.getElementById("status").textContent =
          "Scroll together on — scroll the preview or the real tab; the other follows by percent of page height.";
    });
  }
  document.getElementById("scrollBtn").addEventListener("click", function () {
    if (state.scrollTogether) {
      ewSaveSettings({ scrollTogether: false });
      setScrollTogether(false, true);
      document.getElementById("status").textContent =
        "Scroll together off — preview and tab scroll independently again.";
      return;
    }
    chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        document.getElementById("status").textContent =
          "Scroll together needs the scripting permission to mirror scroll inside the preview and the real tab. Everything else works without it.";
        return;
      }
      ewSaveSettings({ scrollTogether: true });
      setScrollTogether(true, true);
    });
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local" || !changes.ewSettings) return;
    var next = !!(changes.ewSettings.newValue || {}).scrollTogether;
    if (next !== state.scrollTogether) setScrollTogether(next, false);
  });

  ewLoadSettings(function (s) {
    if (s.theme !== "auto") document.documentElement.dataset.theme = s.theme;
    if (s.scrollTogether) setScrollTogether(true, false);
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
    var gen = ++showGen;
    if (!tab || !/^https?:/i.test(tab.url || "")) {
      /* Clear the binding too: leaving state.url/tabId set meant
         Screenshot / Open workspace still acted on the PREVIOUS
         website after switching to an internal page. */
      state.url = ""; state.title = ""; state.tabId = null;
      state.windowId = null;
      document.getElementById("url").textContent =
        "This tab can't be previewed (browser/internal page).";
      box.innerHTML = ""; iframe = null;
      if (state.scrollTogether) stopScroll();
      return;
    }
    state.url = tab.url; state.title = tab.title || "";
    state.tabId = tab.id; state.windowId = tab.windowId;
    document.getElementById("url").textContent = tab.url;
    /* Scope first, frame second — the rule must exist before the
       framed request is made. */
    var loaded = false;
    var gates = { scope: false,
                  scroll: !(state.scrollTogether && state.follow) };
    function maybeLoad() { if (gates.scope && gates.scroll) load(); }
    function load() {
      if (loaded || gen !== showGen) return; loaded = true;
      box.innerHTML = "";
      iframe = document.createElement("iframe");
      iframe.title = "Side panel preview of " + ewHostOf(state.url);
      iframe.src = state.url;
      box.appendChild(iframe);
      layout();
    }
    document.getElementById("status").textContent = "";
    pendingLoad = function (msg) {
      if (gen !== showGen) return;
      if (msg.allowed === false)
        document.getElementById("status").textContent =
          "This host is not on your allowlist — unblock is off here. Add it in Settings or the full workspace.";
      gates.scope = true; maybeLoad();
    };
    if (!gates.scroll)
      startScroll(function () {
        if (gen !== showGen) return;
        gates.scroll = true; maybeLoad();
      });
    var pill = document.getElementById("sessionPill");
    pill.textContent = "⚠ Same profile · may be logged in";
    pill.hidden = !ewKnownAccountHost(ewHostOf(tab.url));
    chrome.runtime.sendMessage(
      { type: "ew-session-check", host: ewHostOf(tab.url) }, function (res) {
        if (gen !== showGen) return;
        if (res && res.checked && res.present) {
          var pill = document.getElementById("sessionPill");
          pill.hidden = false;
          pill.textContent = "⚠ Cookies present — may be logged in";
        }
      });
    port.postMessage({ type: "scope", tabId: -1, host: ewHostOf(tab.url) });
    setTimeout(function () {
      if (gen !== showGen) return;
      gates.scope = true; maybeLoad();
    }, 900);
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
    renderScroll();
    if (!state.follow && state.scrollTogether) {
      stopScroll();
      document.getElementById("status").textContent =
        "Follow paused — Scroll together pauses with it, so it never scrolls a tab you are not previewing.";
    }
    if (state.follow) refresh();
  });
  document.getElementById("reloadBtn").addEventListener("click", refresh);
  document.getElementById("workspaceBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "ew-open-preview", url: state.url, sourceTabId: state.tabId });
  });
  /* Bound capture (v0.3.3): screenshot/full-page photograph the
     ACTIVE tab in the window, so they are only honest when the
     previewed tab is that tab. With Following paused on another
     site, refuse and name both sites instead of silently
     capturing the wrong one. The snapshot travels with the
     request; the worker re-verifies it throughout. */
  function boundCapture(kind) {
    if (typeof state.tabId !== "number" || !state.url) {
      document.getElementById("status").textContent =
        "Nothing to capture — this tab can't be previewed.";
      return;
    }
    var snapshot = { tabId: state.tabId, windowId: state.windowId,
                     url: state.url, title: state.title };
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var active = tabs && tabs[0];
      if (!active || active.id !== snapshot.tabId ||
          active.url !== snapshot.url) {
        document.getElementById("status").textContent =
          "Not captured: the preview shows " + ewHostOf(snapshot.url) +
          " but the active tab is " +
          (active ? ewHostOf(active.url || "") : "unknown") +
          ". Resume Following (or switch to the previewed tab), then capture.";
        return;
      }
      var send = function () {
        chrome.runtime.sendMessage(Object.assign(
          { type: kind === "full-page" ? "ew-capture-fullpage"
                                       : "ew-capture-visible" }, snapshot));
        document.getElementById("status").textContent =
          "Capturing " + ewHostOf(snapshot.url) +
          " — stay on that tab; progress is on the toolbar badge " +
          "and the capture tab.";
      };
      if (kind !== "full-page") { send(); return; }
      chrome.permissions.request({ permissions: ["scripting"] },
        function (granted) {
          if (!granted) {
            document.getElementById("status").textContent =
              "Full-page capture needs the scripting permission to scroll the tab. Screenshot tab works without it.";
            return;
          }
          /* Permission prompt = tab-switch window: re-verify. */
          chrome.tabs.query({ active: true, currentWindow: true },
            function (tabs2) {
              var now = tabs2 && tabs2[0];
              if (!now || now.id !== snapshot.tabId ||
                  now.url !== snapshot.url) {
                document.getElementById("status").textContent =
                  "Tab changed before capture started — nothing was captured.";
                return;
              }
              send();
            });
        });
    });
  }
  document.getElementById("shotBtn").addEventListener("click", function () {
    boundCapture("visible");
  });
  document.getElementById("fullBtn").addEventListener("click", function () {
    boundCapture("full-page");
  });
  /* Live capture progress in the panel status line. */
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "session" || !changes.ewCapture) return;
    var cap = changes.ewCapture.newValue;
    if (!cap || cap.url !== state.url) return;
    var status = document.getElementById("status");
    if (cap.status === "capturing" && cap.progress)
      status.textContent = "Capturing " + ewHostOf(cap.url) + ": " +
        cap.progress.done + "/" + (cap.progress.total || "?") +
        " segments (" + cap.progress.pct + "%) — stay on that tab.";
    else if (cap.status === "done")
      status.textContent = "Capture done: " + (cap.filename || cap.url) +
        " — see the capture tab, then ✏️ Edit image to annotate. " +
        "Closing the editor saves your edits onto the capture.";
    else if (cap.status === "error" || cap.status === "cancelled")
      status.textContent = cap.error || "Capture cancelled.";
  });
})();
