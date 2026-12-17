/* Everywidth popup — standalone entry point.
   Reads only the active tab's URL/title (activeTab + host access),
   opens the preview workspace or side panel, and toggles unblock.
   Nothing is stored unless recents are opted in (Settings). */
(function () {
  var currentTab = null;
  var hint = document.getElementById("hint");

  function say(text) { hint.textContent = text; }

  ewLoadSettings(function (s) {
    if (s.theme !== "auto") document.documentElement.dataset.theme = s.theme;
    renderToggle(s.unblockEnabled);
    renderCookieFree(s.cookieFreePreview);
  });

  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    currentTab = tabs && tabs[0];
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
    if (ok && ewKnownAccountHost(ewHostOf(url))) pill.hidden = false;
    if (ok) chrome.runtime.sendMessage(
      { type: "ew-session-check", host: ewHostOf(url) }, function (res) {
        if (res && res.checked && res.present) {
          pill.hidden = false;
          pill.textContent = "⚠ Cookies present — session may carry into frames";
        }
      });
  });

  document.getElementById("previewBtn").addEventListener("click", function () {
    if (currentTab) chrome.runtime.sendMessage(
      { type: "ew-open-preview", url: currentTab.url });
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
    chrome.runtime.sendMessage({ type: "ew-capture-visible", label: "Visible area" });
    window.close();
  });
  document.getElementById("fullBtn").addEventListener("click", function () {
    /* Full-page stitching scrolls the tab, which needs the optional
       scripting permission — asked for here, on the click, only. */
    chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
      if (!granted) {
        say("Full-page capture needs the scripting permission to scroll the tab. Visible screenshot works without it.");
        return;
      }
      chrome.runtime.sendMessage({ type: "ew-capture-fullpage" });
      window.close();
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
    cookieFreeBtn.textContent = on ? "Cookie-free frames: on" : "Cookie-free frames";
  }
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
      "pill " + (enabled ? "ok" : "warn");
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
