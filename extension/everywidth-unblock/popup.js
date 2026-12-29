/* Everywidth popup — standalone entry point.
   Reads only the active tab's URL/title (activeTab + host access),
   opens the preview workspace or side panel, and toggles unblock.
   Nothing is stored unless recents are opted in (Settings). The
   update checker (v0.3.12) runs in the background worker (daily
   alarm); this popup only renders its banner and can trigger a
   manual check — see update-check.js. */
(function () {
  var currentTab = null;
  var hint = document.getElementById("hint");
  var extVersionEl = document.getElementById("extVersion");
  if (extVersionEl && chrome.runtime && chrome.runtime.getManifest)
    extVersionEl.textContent = "v" + chrome.runtime.getManifest().version;

  function say(text) { hint.textContent = text; }

  ewLoadSettings(function (s) {
    if (s.theme !== "auto") document.documentElement.dataset.theme = s.theme;
    renderToggle(s.unblockEnabled);
    renderCookieFree(s.cookieFreePreview);
    renderScroll(s.scrollTogether);
    /* Update checker (v0.3.12): render cached banner; manual check
       button messages the background worker. */
    if (window.EwUpdateCheck)
      EwUpdateCheck.wireUpdateUi();
  });

  function renderTab(tab) {
    currentTab = tab || null;
    var url = currentTab && currentTab.url || "";
    document.getElementById("current").textContent =
      (currentTab && currentTab.title) || "Current tab";
    document.getElementById("currentUrl").textContent = url || "No previewable tab.";
    var ok = /^https?:/i.test(url);
    document.getElementById("previewBtn").disabled = !ok;
    document.getElementById("shotBtn").disabled = !ok;
    document.getElementById("fullBtn").disabled = !ok;
    if (!ok) say("This tab can't be previewed (browser/internal page). Paste a URL below instead.");
    /* Session warning: frames share this Chrome profile, they are
       not an isolated device. Known account sites always warn; with
       the optional cookies permission, cookie presence (never
       values) sharpens it for any host. */
    var pill = document.getElementById("sessionPill");
    pill.hidden = !(ok && ewKnownAccountHost(ewHostOf(url)));
    if (ok) chrome.runtime.sendMessage(
      { type: "ew-session-check", host: ewHostOf(url) }, function (res) {
        if (res && res.checked && res.present &&
            currentTab && currentTab.url === url) {
          pill.hidden = false;
          pill.textContent = "⚠ Cookies present — previews may show you logged in";
        }
      });
    return ok;
  }
  function queryActiveTab(done) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      done(tabs && tabs[0]);
    });
  }
  queryActiveTab(renderTab);

  /* Capture in progress? Show it, with a cancel. Progress also
     lives on the toolbar badge and the (inactive) capture tab. */
  chrome.runtime.sendMessage({ type: "ew-capture-status" }, function (res) {
    void chrome.runtime.lastError;
    var active = res && res.active;
    if (!active) return;
    var btn = document.getElementById("captureCancelBtn");
    btn.hidden = false;
    btn.textContent = "Cancel capture of " + ewHostOf(active.url) +
      (active.total ? " (" + active.done + "/" + active.total + " segments)" : "");
    say("Capturing " + active.url + " — stay on that tab until it finishes. " +
      "Switching tabs stops it rather than photographing the wrong site.");
    btn.addEventListener("click", function () {
      chrome.runtime.sendMessage(
        { type: "ew-capture-cancel", id: active.id }, function () {
          void chrome.runtime.lastError;
          btn.hidden = true;
          say("Capture cancelled. The capture tab shows the cancelled state — no image was saved.");
        });
    });
  });

  /* Bind capture to the tab shown in this popup, re-read at click
     time. The old flow sent no tab identity at all: the worker
     photographed whatever was active when it ran, and a failed
     storage write left the previous capture on screen. If the tab
     changed under the popup, say so and make the user click again
     on the tab they can actually see. */
  function bindCapture(kind, done) {
    var shown = currentTab;
    queryActiveTab(function (tab) {
      if (!tab || !/^https?:/i.test(tab.url || "")) {
        renderTab(tab);
        say("This tab can't be captured (browser/internal page).");
        return;
      }
      if (shown && (tab.id !== shown.id || tab.url !== shown.url)) {
        renderTab(tab);
        say("Tab changed to " + ewHostOf(tab.url) +
          " — check the title above, then tap " +
          (kind === "full-page" ? "Full page" : "Screenshot") + " again.");
        return;
      }
      renderTab(tab);
      done({ tabId: tab.id, windowId: tab.windowId,
             url: tab.url, title: tab.title || "" });
    });
  }
  function sendCapture(kind, snapshot) {
    /* Re-verify after any permission prompt: the prompt is exactly
       where a tab switch used to slip in unnoticed. */
    queryActiveTab(function (tab) {
      if (!tab || tab.id !== snapshot.tabId || tab.url !== snapshot.url) {
        renderTab(tab);
        say("Tab changed before capture started — nothing was captured. " +
          "Check the tab above and tap again.");
        return;
      }
      chrome.runtime.sendMessage(Object.assign(
        { type: kind === "full-page" ? "ew-capture-fullpage"
                                     : "ew-capture-visible" }, snapshot));
      say("Capturing " + ewHostOf(snapshot.url) +
        " — stay on this tab; progress is on the toolbar badge.");
      setTimeout(function () { window.close(); }, 450);
    });
  }

  document.getElementById("previewBtn").addEventListener("click", function () {
    if (currentTab) chrome.runtime.sendMessage(
      { type: "ew-open-preview", url: currentTab.url, sourceTabId: currentTab.id });
    window.close();
  });
  document.getElementById("urlForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var url = ewNormalizeUrl(document.getElementById("urlInput").value);
    if (!url) { say("That doesn't look like an http/https URL."); return; }
    chrome.runtime.sendMessage({ type: "ew-open-preview", url: url });
    window.close();
  });
  document.getElementById("sideBtn").addEventListener("click", function () {
    if (!currentTab || !chrome.sidePanel) {
      say("Side panel needs Chrome 114+ (Edge/Brave recent builds too).");
      return;
    }
    chrome.sidePanel.open({ tabId: currentTab.id }, function () {
      if (chrome.runtime.lastError)
        say("Could not open the side panel: " + chrome.runtime.lastError.message);
      else window.close();
    });
  });
  document.getElementById("optionsBtn").addEventListener("click", function () {
    chrome.runtime.openOptionsPage();
  });
  document.getElementById("shotBtn").addEventListener("click", function () {
    bindCapture("visible", function (snapshot) {
      sendCapture("visible", snapshot);
    });
  });
  document.getElementById("fullBtn").addEventListener("click", function () {
    bindCapture("full-page", function (snapshot) {
      /* Full-page stitching scrolls the tab, which needs the optional
         scripting permission — asked for here, on the click, only. */
      chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
        if (!granted) {
          say("Full-page capture needs the scripting permission to scroll the tab. Visible screenshot works without it.");
          return;
        }
        sendCapture("full-page", snapshot);
      });
    });
  });

  document.getElementById("incognitoBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage(
      { type: "ew-open-incognito", url: currentTab && currentTab.url },
      function (res) {
        if (res && res.ok) { window.close(); return; }
        say("Incognito preview needs one opt-in: chrome://extensions \u2192 Everywidth \u2192 Details \u2192 \u201cAllow in Incognito\u201d. Then this opens the workspace in a separate cookie jar. A separate Chrome profile or Guest window also isolates you.");
      });
  });
  var cookieFreeBtn = document.getElementById("cookieFreeBtn");
  function renderCookieFree(on) {
    cookieFreeBtn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  var scrollBtn = document.getElementById("scrollBtn");
  function renderScroll(on) {
    scrollBtn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  scrollBtn.addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var next = !s.scrollTogether;
      if (!next) {
        ewSaveSettings({ scrollTogether: false }, function () {
          renderScroll(false);
          say("Scroll together off — preview and tab scroll independently.");
        });
        return;
      }
      /* Permission is asked here, on the click; the mode itself runs
         in the side panel / workspace and is persisted. */
      chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
        if (!granted) {
          say("Scroll together needs the scripting permission to mirror scroll. Everything else works without it.");
          return;
        }
        ewSaveSettings({ scrollTogether: true }, function () {
          renderScroll(true);
          say("Scroll together on — open the side panel or preview, then scroll either one; the other follows.");
        });
      });
    });
  });
  cookieFreeBtn.addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var next = !s.cookieFreePreview;
      ewSaveSettings({ cookieFreePreview: next }, function () {
        renderCookieFree(next);
        say(next
          ? "Cookie-free on: preview frames send and store no cookies, so sites should not see your session there. Normal tabs keep their cookies. Reload open previews."
          : "Cookie-free off: preview frames may carry your existing session again.");
      });
    });
  });
  var toggleBtn = document.getElementById("toggleBtn");
  function renderToggle(enabled) {
    document.getElementById("unblockPill").textContent =
      enabled ? "● Unblock on" : "○ Unblock paused";
    document.getElementById("unblockPill").className =
      "pill small " + (enabled ? "ok" : "warn");
    toggleBtn.textContent = enabled ? "Pause unblock" : "Resume unblock";
  }
  toggleBtn.addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var next = !s.unblockEnabled;
      ewSaveSettings({ unblockEnabled: next }, function () {
        chrome.runtime.sendMessage({ type: "ew-scope-refresh" });
      renderToggle(next);
      say(next
        ? "Unblock on — blocked sites load live inside Everywidth frames."
        : "Unblock paused — normal browser framing behaviour everywhere.");
      });
    });
  });
})();
