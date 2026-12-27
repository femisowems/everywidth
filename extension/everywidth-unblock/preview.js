/* Everywidth standalone preview workspace.
   Opens from the popup, context menu or Alt+Shift+E with ?url=…
   Before any frame loads, this page registers its tab with the
   background worker so the session unblock rule is active first;
   closing the tab removes the scope. Frames are exact CSS
   viewports, scaled to fit the workspace. */
(function () {
  var params = new URLSearchParams(location.search);
  var state = {
    url: ewNormalizeUrl(params.get("url") || ""),
    widths: EW_PRESETS.launch.widths.slice(),
    landscape: false,
    sync: false,
    scrollTogether: false,
    sourceTabId: (function () {
      var n = parseInt(params.get("sourceTabId"), 10);
      return isFinite(n) ? n : null;
    })(),
    sweepW: 768,
    sweepPlaying: false,
    allowed: true
  };
  var framesEl = document.getElementById("frames");
  var statusEl = document.getElementById("status");
  var sweepTimer = null;

  function say(t) { statusEl.textContent = t; }

  /* ---- scoped unblock handshake (must precede frame loads) ---- */
  var port = chrome.runtime.connect({ name: "ew-scope" });
  var myTabId = -1, scopeWaiter = null;
  port.onMessage.addListener(function (msg) {
    if (msg && msg.type === "scoped") {
      state.allowed = msg.allowed !== false;
      if (scopeWaiter) { var fn = scopeWaiter; scopeWaiter = null; fn(); }
    }
  });
  function requestScope(done) {
    var finished = false;
    scopeWaiter = function () { if (!finished) { finished = true; done(); } };
    setTimeout(function () {
      if (!finished) { finished = true; scopeWaiter = null; done(); }
    }, 900);
    port.postMessage({ type: "scope", tabId: myTabId,
      host: ewHostOf(state.url) });
  }
  var scoped = new Promise(function (resolve) {
    chrome.tabs.getCurrent(function (tab) {
      myTabId = tab ? tab.id : -1;
      requestScope(resolve);
    });
  });

  ewLoadSettings(function (s) {
    if (s.theme !== "auto") document.documentElement.dataset.theme = s.theme;
    if (EW_PRESETS[s.preset]) state.widths = EW_PRESETS[s.preset].widths.slice();
    if (!s.unblockEnabled) {
      var pill = document.getElementById("scopePill");
      pill.textContent = "○ Unblock paused in Settings";
      pill.className = "pill warn";
    }
    var list = document.getElementById("recentList");
    (s.recents || []).forEach(function (u) {
      var o = document.createElement("option"); o.value = u; list.appendChild(o);
    });
    renderPresets(s.preset);
    renderCookieFree(s.cookieFreePreview);
    if (s.scrollTogether) setScrollTogether(true, false);
    updateSessionPill();
    scoped.then(render);
  });

  /* ---- presets ---- */
  function renderPresets(active) {
    var row = document.getElementById("presetRow");
    row.innerHTML = "";
    Object.keys(EW_PRESETS).forEach(function (key) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip";
      b.textContent = EW_PRESETS[key].label;
      b.setAttribute("aria-pressed", key === active ? "true" : "false");
      b.addEventListener("click", function () {
        state.widths = EW_PRESETS[key].widths.slice();
        renderPresets(key);
        ewSaveSettings({ preset: key });
        render();
      });
      row.appendChild(b);
    });
  }

  /* ---- frames ---- */
  function dims(w) {
    var d = ewDeviceForWidth(w);
    return state.landscape ? { name: d.name, w: d.h, h: d.w }
                           : { name: d.name, w: d.w, h: d.h };
  }
  function render() {
    document.getElementById("urlInput").value = state.url || "";
    var open = document.getElementById("openOriginal");
    open.hidden = !state.url;
    if (state.url) open.href = state.url;
    framesEl.innerHTML = "";
    if (!state.url) {
      say("Paste a URL above — or right-click any page and choose “Preview this page at every width”.");
      return;
    }
    updateSessionPill();
    document.getElementById("allowBtn").hidden = state.allowed;
    if (state.allowed) {
      var okPill = document.getElementById("scopePill");
      okPill.textContent = "● Unblock scoped to this tab";
      okPill.className = "pill ok";
    }
    if (!state.allowed) {
      var pill = document.getElementById("scopePill");
      pill.textContent = "○ Not on your allowlist — unblock off for this host";
      pill.className = "pill warn";
    }
    say("Previewing " + state.url + " at " + state.widths.length +
        " widths." + (state.allowed
          ? " Blocked sites load live here while this tab is open."
          : " This host is not on your allowlist, so framing headers are NOT stripped — add it below or turn allowlist-only off in Settings."));
    state.widths.forEach(function (w) {
      var d = dims(w);
      var card = document.createElement("div");
      card.className = "frame-card";
      card.dataset.w = d.w; card.dataset.h = d.h;
      var head = document.createElement("div");
      head.className = "frame-head";
      var name = document.createElement("b"); name.textContent = d.name;
      var size = document.createElement("span");
      size.textContent = d.w + " × " + d.h + " CSS px";
      var rm = document.createElement("button");
      rm.type = "button"; rm.className = "chip"; rm.textContent = "Remove";
      rm.style.minHeight = "32px"; rm.style.padding = "2px 10px";
      rm.addEventListener("click", function () {
        state.widths = state.widths.filter(function (x) { return x !== w; });
        render();
      });
      head.appendChild(name); head.appendChild(size); head.appendChild(rm);
      var box = document.createElement("div");
      box.className = "frame-box";
      var iframe = document.createElement("iframe");
      iframe.title = d.name + " preview of " + ewHostOf(state.url);
      iframe.width = d.w; iframe.height = d.h;
      iframe.src = state.url;
      iframe.addEventListener("load", function () {
        if (state.sync) injectSync();
        if (state.scrollTogether) injectScrollFrames();
      });
      box.appendChild(iframe);
      card.appendChild(head); card.appendChild(box);
      framesEl.appendChild(card);
    });
    layout();
    renderSweep();
    if (state.scrollTogether) startScroll();
  }
  function layout() {
    var avail = framesEl.clientWidth || 1200;
    Array.prototype.forEach.call(framesEl.children, function (card) {
      var w = +card.dataset.w, h = +card.dataset.h;
      var shownW = Math.min(w, avail);
      var scale = shownW / w;
      card.style.width = shownW + "px";
      var box = card.querySelector(".frame-box");
      box.style.width = shownW + "px";
      box.style.height = Math.round(h * scale) + "px";
      card.querySelector("iframe").style.transform = "scale(" + scale + ")";
    });
  }
  window.addEventListener("resize", function () { layout(); renderSweep(); });

  /* ---- sweep ---- */
  var sweepView = document.getElementById("sweepView");
  var sweepFrame = null;
  function renderSweep() {
    if (document.getElementById("sweepPanel").hidden || !state.url) return;
    if (!sweepFrame) {
      sweepFrame = document.createElement("iframe");
      sweepFrame.title = "Breakpoint sweep preview";
      sweepFrame.height = 720;
      sweepFrame.src = state.url;
      sweepFrame.addEventListener("load", function () {
        if (state.scrollTogether) injectScrollFrames();
      });
      sweepView.appendChild(sweepFrame);
    }
    if (sweepFrame.src !== state.url) sweepFrame.src = state.url;
    var w = state.sweepW;
    sweepFrame.width = w;
    var avail = sweepView.parentElement.clientWidth - 28;
    var scale = Math.min(1, avail / w);
    sweepView.style.width = Math.round(w * scale) + "px";
    sweepView.style.height = Math.round(720 * scale) + "px";
    sweepFrame.style.transform = "scale(" + scale + ")";
    document.getElementById("sweepReadout").textContent =
      w + "px · " + (w < 640 ? "phone" : w < 1024 ? "tablet" :
                     w < 1440 ? "laptop" : "desktop") + " range";
    document.getElementById("sweepRange").value = w;
  }
  document.getElementById("sweepBtn").addEventListener("click", function () {
    var panel = document.getElementById("sweepPanel");
    panel.hidden = !panel.hidden;
    this.setAttribute("aria-pressed", panel.hidden ? "false" : "true");
    this.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
    renderSweep();
  });
  document.getElementById("sweepRange").addEventListener("input", function () {
    state.sweepW = +this.value; renderSweep();
  });
  document.getElementById("sweepPinBtn").addEventListener("click", function () {
    if (state.widths.indexOf(state.sweepW) === -1) state.widths.push(state.sweepW);
    render();
    say("Pinned " + state.sweepW + "px as a frame.");
  });
  document.getElementById("sweepPlayBtn").addEventListener("click", function () {
    state.sweepPlaying = !state.sweepPlaying;
    this.textContent = state.sweepPlaying ? "⏸ Pause sweep" : "▶ Play 320 → 1920";
    this.setAttribute("aria-pressed", state.sweepPlaying ? "true" : "false");
    if (!state.sweepPlaying) { clearInterval(sweepTimer); return; }
    if (state.sweepW >= 1920) state.sweepW = 320;
    sweepTimer = setInterval(function () {
      state.sweepW += 8;
      if (state.sweepW >= 1920) {
        state.sweepW = 1920;
        document.getElementById("sweepPlayBtn").click();
      }
      renderSweep();
    }, 40);
  });

  /* ---- sync scroll (scripting permission, on click) ---- */
  function injectSync() {
    chrome.tabs.getCurrent(function (tab) {
      if (!tab || !chrome.scripting) return;
      chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: function () {
          if (window.__ewSync) return;
          window.__ewSync = true;
          var guard = 0;
          chrome.runtime.sendMessage({ type: "ew-sync-register" });
          window.addEventListener("scroll", function () {
            if (Date.now() - guard < 120) return;
            var max = document.documentElement.scrollHeight - window.innerHeight;
            chrome.runtime.sendMessage({
              type: "ew-sync-scroll",
              ratio: max > 0 ? window.scrollY / max : 0
            });
          }, { passive: true });
          chrome.runtime.onMessage.addListener(function (msg) {
            if (!msg || msg.type !== "ew-sync-apply") return;
            guard = Date.now();
            var max = document.documentElement.scrollHeight - window.innerHeight;
            window.scrollTo(0, Math.round(msg.ratio * Math.max(max, 0)));
          });
        }
      }).catch(function () { /* some frames refuse injection; sync stays best-effort */ });
    });
  }
  document.getElementById("syncBtn").addEventListener("click", function (ev) {
    var btn = ev.currentTarget;
    if (state.sync) {
      state.sync = false;
      btn.setAttribute("aria-pressed", "false");
      say("Sync scroll off. Reload frames to drop the injected listener.");
      return;
    }
    chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        say("Sync scroll needs the scripting permission to mirror scroll inside frames. Everything else works without it.");
        return;
      }
      state.sync = true;
      btn.setAttribute("aria-pressed", "true");
      if (state.scrollTogether) {
        ewSaveSettings({ scrollTogether: false });
        setScrollTogether(false, false);
      }
      injectSync();
      say("Sync scroll on — scrolling one frame mirrors the others (best-effort; some sites refuse injection).");
    });
  });


  /* ---- Scroll together (v0.3.2) ----
     Scrolling any preview frame scrolls the real tab this workspace
     was opened from, and scrolling that tab scrolls every frame —
     proportionally (percent of scrollable height), both ways, with
     a loop guard in the participant script. Supersets Sync scroll,
     so the two are mutually exclusive here. Persisted in settings;
     needs the scripting permission (toggle click only).
     If the workspace was opened by pasting a URL, we look for an
     open tab showing that exact URL to pair with. */
  var scrollOwner = chrome.runtime.connect({ name: "ew-scroll-together-owner" });
  function renderScroll() {
    var btn = document.getElementById("scrollBtn");
    var pill = document.getElementById("scrollPill");
    btn.setAttribute("aria-pressed", state.scrollTogether ? "true" : "false");
    btn.textContent = state.scrollTogether
      ? "⇅ Scroll together: on" : "⇅ Scroll together";
    pill.textContent = state.scrollTogether
      ? (typeof state.sourceTabId === "number"
          ? "⇅ Scroll together on — paired with the real tab"
          : "⇅ Scroll together on — frames only, no source tab found")
      : "⇅ Scroll together off";
    pill.className = "pill" + (state.scrollTogether ? " ok" : "");
  }
  function injectScrollFrames() {
    if (!chrome.scripting || myTabId < 0) return;
    chrome.scripting.executeScript({
      target: { tabId: myTabId, allFrames: true },
      files: ["scroll-together.js"]
    }).catch(function () {});
  }
  function findSourceTab(done) {
    if (typeof state.sourceTabId === "number") {
      chrome.tabs.get(state.sourceTabId, function (tab) {
        if (chrome.runtime.lastError || !tab) state.sourceTabId = null;
        done();
      });
      return;
    }
    if (!state.url) { done(); return; }
    chrome.tabs.query({ currentWindow: true }, function (tabs) {
      var match = (tabs || []).filter(function (t) {
        return t.id !== myTabId && t.url === state.url;
      })[0];
      if (match) state.sourceTabId = match.id;
      done();
    });
  }
  function startScroll() {
    if (!state.scrollTogether || !state.url) return;
    findSourceTab(function () {
      renderScroll();
      scrollOwner.postMessage({
        type: "ew-scroll-together-start", surface: "workspace",
        previewUrl: state.url, sourceUrl: state.url,
        sourceTabId: state.sourceTabId, workspaceTabId: myTabId
      });
      injectScrollFrames();
    });
  }
  function stopScroll() {
    scrollOwner.postMessage({ type: "ew-scroll-together-stop" });
  }
  scrollOwner.onMessage.addListener(function (msg) {
    if (!msg) return;
    if (msg.type === "ew-scroll-together-started" && !msg.ok &&
        state.scrollTogether)
      say("Scroll together could not start (scripting permission or a page that refuses injection). Frames still preview normally.");
    if (msg.type === "ew-scroll-together-source-gone") {
      state.sourceTabId = null; renderScroll();
      say("Scroll together: the real tab closed — frames now scroll together without it.");
    }
  });
  function setScrollTogether(on, fromUser) {
    state.scrollTogether = !!on;
    renderScroll();
    if (!on) { stopScroll(); return; }
    if (state.sync) {
      state.sync = false;
      document.getElementById("syncBtn").setAttribute("aria-pressed", "false");
    }
    chrome.permissions.contains({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        state.scrollTogether = false; renderScroll();
        document.getElementById("scrollPill").textContent =
          "⇅ Scroll together — tap the toggle to enable";
        say("Scroll together is on in Settings but needs the scripting permission — tap ⇅ Scroll together to grant it.");
        return;
      }
      startScroll();
      if (fromUser)
        say(typeof state.sourceTabId === "number"
          ? "Scroll together on — scroll a frame or the real tab; everything follows by percent of page height."
          : "Scroll together on — frames scroll together. Open the workspace from the real tab (popup / Alt+Shift+E) to pair with it too.");
    });
  }
  document.getElementById("scrollBtn").addEventListener("click", function () {
    if (state.scrollTogether) {
      ewSaveSettings({ scrollTogether: false });
      setScrollTogether(false, true);
      say("Scroll together off — frames and the real tab scroll independently again.");
      return;
    }
    chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        say("Scroll together needs the scripting permission to mirror scroll inside frames and the real tab. Everything else works without it.");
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

  /* ---- privacy pack ---- */
  function updateSessionPill() {
    var pill = document.getElementById("sessionPill");
    pill.textContent = "⚠ Same profile · may be logged in";
    if (!state.url) { pill.hidden = true; return; }
    pill.hidden = !ewKnownAccountHost(ewHostOf(state.url));
    chrome.runtime.sendMessage(
      { type: "ew-session-check", host: ewHostOf(state.url) },
      function (res) {
        if (res && res.checked && res.present) {
          pill.hidden = false;
          pill.textContent = "⚠ Cookies present — session may carry into frames";
        }
      });
  }
  var cookieFreeBtn = document.getElementById("cookieFreeBtn");
  function renderCookieFree(on) {
    cookieFreeBtn.setAttribute("aria-pressed", on ? "true" : "false");
    cookieFreeBtn.textContent = on ? "Cookie-free frames: on" : "Cookie-free frames";
  }
  cookieFreeBtn.addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var next = !s.cookieFreePreview;
      ewSaveSettings({ cookieFreePreview: next }, function () {
        renderCookieFree(next);
        say(next
          ? "Cookie-free on — reloading frames without cookies, so sites should not see your session here. Normal tabs are unaffected."
          : "Cookie-free off — frames may carry your existing session again. Reloading.");
        setTimeout(render, 350); /* let the background rebuild rules first */
      });
    });
  });
  document.getElementById("incognitoBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage(
      { type: "ew-open-incognito", url: state.url }, function (res) {
        if (res && res.ok) { say("Opened an Incognito preview — separate cookie jar, no session carry-over."); return; }
        say("Incognito preview needs one opt-in: chrome://extensions \u2192 Everywidth \u2192 Details \u2192 \u201cAllow in Incognito\u201d. Alternatives: a separate Chrome profile or Guest window for full isolation.");
      });
  });
  var clearArmed = false;
  document.getElementById("clearDataBtn").addEventListener("click", function (ev) {
    if (!state.url) { say("Preview a URL first."); return; }
    var btn = ev.currentTarget, origin = new URL(state.url).origin;
    if (!clearArmed) {
      clearArmed = true;
      btn.textContent = "Really clear " + ewHostOf(state.url) + " data?";
      say("Clearing site data logs " + ewHostOf(state.url) +
        " out in this WHOLE Chrome profile, not just the preview. Tap again to confirm, or ignore to cancel.");
      setTimeout(function () {
        clearArmed = false; btn.textContent = "Clear site data…";
      }, 6000);
      return;
    }
    clearArmed = false; btn.textContent = "Clear site data…";
    chrome.permissions.request({ permissions: ["browsingData"] }, function (granted) {
      if (!granted) { say("Clearing needs the optional browsingData permission — declined, nothing cleared."); return; }
      chrome.runtime.sendMessage(
        { type: "ew-clear-site-data", origin: origin }, function (res) {
          say(res && res.ok
            ? "Site data cleared for " + origin + " in this profile. Reloading frames logged-out."
            : "Clear failed: " + ((res && res.error) || "unknown"));
          if (res && res.ok) setTimeout(render, 350);
        });
    });
  });
  document.getElementById("allowBtn").addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var host = ewHostOf(state.url);
      var list = (s.allowlist || []).concat([host]);
      ewSaveSettings({ allowlist: list }, function () {
        state.allowed = true;
        say(host + " added to your allowlist — reloading with unblock on.");
        setTimeout(function () { location.reload(); }, 400);
      });
    });
  });

  /* ---- toolbar actions ---- */
  document.getElementById("urlForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var url = ewNormalizeUrl(document.getElementById("urlInput").value);
    if (!url) { say("That doesn't look like an http/https URL."); return; }
    state.url = url;
    history.replaceState(null, "", "?url=" + encodeURIComponent(url));
    ewRememberUrl(url);
    sweepFrame = null; sweepView.innerHTML = "";
    /* New host: re-check allowlist/scope before any frame loads. */
    requestScope(render);
  });
  document.getElementById("reloadBtn").addEventListener("click", render);
  document.getElementById("rotateBtn").addEventListener("click", function () {
    state.landscape = !state.landscape;
    this.setAttribute("aria-pressed", state.landscape ? "true" : "false");
    this.textContent = state.landscape ? "Rotate portrait" : "Rotate landscape";
    render();
  });
  document.getElementById("addCustomBtn").addEventListener("click", function () {
    var w = Math.round(+document.getElementById("customW").value);
    if (!(w >= 240 && w <= 2560)) { say("Custom width must be 240–2560px."); return; }
    if (state.widths.indexOf(w) === -1) state.widths.push(w);
    render();
  });
  document.getElementById("optionsBtn").addEventListener("click", function () {
    chrome.runtime.openOptionsPage();
  });
  document.getElementById("captureBtn").addEventListener("click", function () {
    /* This photographs the WORKSPACE tab itself. It used to be
       labelled with the previewed site's URL, so the capture page
       claimed the image was that website. Label it as the
       workspace, keep the previewed URL separate, invalidate any
       previous capture first, and check the storage write. */
    var id = "cap-ws-" + Date.now().toString(36);
    var at = new Date().toISOString();
    var base = { id: id, kind: "workspace", url: document.URL,
                 title: document.title, previewUrl: state.url, at: at,
                 label: "Standalone workspace (visible area)",
                 warnings: [] };
    /* Replacing the previous capture clears its saved editor doc
       (v0.3.10) — edits never inherit onto a new image. */
    chrome.storage.session.get(["ewCapture"], function (got) {
      var old = got && got.ewCapture;
      if (old && old.id && old.id !== id)
        chrome.storage.session.remove("ewEditorDoc:" + old.id, function () {
          void chrome.runtime.lastError;
        });
    });
    chrome.storage.session.set({ ewCapture: Object.assign(
      { status: "capturing", phase: "Capturing workspace",
        progress: { done: 0, total: 1, pct: 0 } }, base) }, function () {
      void chrome.runtime.lastError;
      chrome.tabs.captureVisibleTab(null, { format: "png" }, function (dataUrl) {
        if (chrome.runtime.lastError || !dataUrl) {
          say("Capture failed: " + ((chrome.runtime.lastError || {}).message || "unknown"));
          chrome.storage.session.set({ ewCapture: Object.assign(
            { status: "error",
              error: "Workspace capture failed. No image was saved." },
            base) }, function () { void chrome.runtime.lastError; });
          return;
        }
        var img = new Image();
        img.onload = function () {
          chrome.storage.session.set({ ewCapture: Object.assign(
            { status: "done", dataUrl: dataUrl,
              width: img.naturalWidth, height: img.naturalHeight,
              filename: EwCaptureCore.filenameFor({
                url: state.url || document.URL, kind: "workspace",
                at: at, ext: "png" }) }, base) }, function () {
            if (chrome.runtime.lastError) {
              say("Capture too large to store (" +
                chrome.runtime.lastError.message +
                "). The previous capture was cleared; try a smaller window.");
              return;
            }
            chrome.tabs.create({ url: chrome.runtime.getURL("capture.html") +
              "?id=" + encodeURIComponent(id) });
          });
        };
        img.onerror = function () { say("Capture failed to decode."); };
        img.src = dataUrl;
      });
    });
  });
  function copyText(text, okMsg) {
    navigator.clipboard.writeText(text).then(function () { say(okMsg); },
      function () { say("Copy failed — clipboard permission denied."); });
  }
  document.getElementById("webAppBtn").addEventListener("click", function () {
    if (!state.url) { say("Preview a URL first."); return; }
    window.open("https://everywidth.starterdev.com/?url=" +
      encodeURIComponent(state.url) + "&widths=" + state.widths.join(","),
      "_blank", "noopener");
    say("Opened the same site and widths in Everywidth online.");
  });
  document.getElementById("qaBtn").addEventListener("click", function () {
    if (!state.url) { say("Preview a URL first."); return; }
    var lines = ["## Responsive QA — " + state.url, ""];
    state.widths.forEach(function (w) {
      var d = dims(w);
      lines.push("- [ ] " + d.name + " (" + d.w + "×" + d.h + ") — layout, nav, tap targets, overflow");
    });
    lines.push("", "Checked with Everywidth standalone v0.3.8 · " +
      new Date().toISOString().slice(0, 10));
    copyText(lines.join("\n"), "QA checklist copied as Markdown.");
  });
  document.getElementById("exportBtn").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify({
      app: "everywidth-standalone", version: "0.3.8",
      url: state.url, widths: state.widths, landscape: state.landscape,
      exportedAt: new Date().toISOString()
    }, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "everywidth-setup.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    say("Setup exported as everywidth-setup.json.");
  });
})();
