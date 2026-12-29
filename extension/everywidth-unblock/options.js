/* Everywidth options — real settings, saved to chrome.storage.local.
   No URLs are stored unless recents are explicitly opted in. */
(function () {
  var presetSel = document.getElementById("presetSel");
  Object.keys(EW_PRESETS).forEach(function (key) {
    var o = document.createElement("option");
    o.value = key;
    o.textContent = EW_PRESETS[key].label + " (" +
      EW_PRESETS[key].widths.join(", ") + ")";
    presetSel.appendChild(o);
  });
  var themeSel = document.getElementById("themeSel");
  var unblockChk = document.getElementById("unblockChk");
  var recentsChk = document.getElementById("recentsChk");
  var scrollChk = document.getElementById("scrollChk");
  var savedMsg = document.getElementById("savedMsg");

  function applyTheme(t) {
    if (t === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }
  function saved() {
    savedMsg.textContent = "Saved.";
    setTimeout(function () { savedMsg.textContent = ""; }, 1800);
  }
  ewLoadSettings(function (s) {
    presetSel.value = s.preset;
    themeSel.value = s.theme;
    unblockChk.checked = !!s.unblockEnabled;
    recentsChk.checked = !!s.recentsOptIn;
    scrollChk.checked = !!s.scrollTogether;
    applyTheme(s.theme);
    document.title = "Everywidth v" + chrome.runtime.getManifest().version +
      " — settings, scope & privacy";
  });
  presetSel.addEventListener("change", function () {
    ewSaveSettings({ preset: presetSel.value }, saved);
  });
  themeSel.addEventListener("change", function () {
    applyTheme(themeSel.value);
    ewSaveSettings({ theme: themeSel.value }, saved);
  });
  unblockChk.addEventListener("change", function () {
    var next = unblockChk.checked;
    ewSaveSettings({ unblockEnabled: next }, function () {
      chrome.runtime.sendMessage({ type: "ew-scope-refresh" });
      saved();
    });
  });
  scrollChk.addEventListener("change", function () {
    if (!scrollChk.checked) {
      ewSaveSettings({ scrollTogether: false }, saved);
      return;
    }
    chrome.permissions.request({ permissions: ["scripting"] }, function (granted) {
      scrollChk.checked = !!granted;
      ewSaveSettings({ scrollTogether: !!granted }, saved);
      if (!granted) savedMsg.textContent =
        "Declined — Scroll together stays off; everything else works.";
    });
  });
  var updateCheckChk = document.getElementById("updateCheckChk");
  ewLoadSettings(function (s) {
    if (updateCheckChk) updateCheckChk.checked = s.updateCheckDaily !== false;
  });
  if (updateCheckChk) updateCheckChk.addEventListener("change", function () {
    ewSaveSettings({ updateCheckDaily: updateCheckChk.checked }, saved);
  });
  if (window.EwUpdateCheck) EwUpdateCheck.wireUpdateUi();
  recentsChk.addEventListener("change", function () {
    var patch = { recentsOptIn: recentsChk.checked };
    if (!recentsChk.checked) patch.recents = [];
    ewSaveSettings(patch, saved);
  });
  /* ---- privacy pack ---- */
  var cookieFreeChk = document.getElementById("cookieFreeChk");
  var allowlistChk = document.getElementById("allowlistChk");
  var allowlistTxt = document.getElementById("allowlistTxt");
  var sessionBadgeChk = document.getElementById("sessionBadgeChk");
  ewLoadSettings(function (s) {
    cookieFreeChk.checked = !!s.cookieFreePreview;
    allowlistChk.checked = !!s.allowlistOnly;
    allowlistTxt.value = (s.allowlist || []).join("\n");
    sessionBadgeChk.checked = !!s.sessionBadge;
  });
  cookieFreeChk.addEventListener("change", function () {
    ewSaveSettings({ cookieFreePreview: cookieFreeChk.checked }, saved);
  });
  allowlistChk.addEventListener("change", function () {
    ewSaveSettings({ allowlistOnly: allowlistChk.checked }, saved);
  });
  document.getElementById("allowlistSave").addEventListener("click", function () {
    var list = allowlistTxt.value.split(/\s+/).map(function (x) {
      return x.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    }).filter(Boolean);
    ewSaveSettings({ allowlist: list }, saved);
  });
  sessionBadgeChk.addEventListener("change", function () {
    if (!sessionBadgeChk.checked) {
      ewSaveSettings({ sessionBadge: false }, saved);
      chrome.permissions.remove({ permissions: ["cookies"] }, function () {
        void chrome.runtime.lastError;
      });
      return;
    }
    chrome.permissions.request({ permissions: ["cookies"] }, function (granted) {
      sessionBadgeChk.checked = !!granted;
      ewSaveSettings({ sessionBadge: !!granted }, saved);
      if (!granted) savedMsg.textContent =
        "Declined — known account sites still warn; no cookie check runs.";
    });
  });
  /* ---- other preview tools (opt-in initiator origins) ---- */
  var extraOriginsChk = document.getElementById("extraOriginsChk");
  var extraOriginsTxt = document.getElementById("extraOriginsTxt");
  var extraOriginsMsg = document.getElementById("extraOriginsMsg");
  function extraOriginsSaved(text) {
    extraOriginsMsg.textContent = text;
    setTimeout(function () { extraOriginsMsg.textContent = ""; }, 4000);
  }
  function saveExtraOrigins() {
    var raw = extraOriginsTxt.value.split(/\s+/).filter(Boolean);
    var list = ewExtraOriginDomains({ extraOrigins: raw });
    extraOriginsTxt.value = list.join("\n");
    ewSaveSettings({
      extraOriginsEnabled: !!extraOriginsChk.checked,
      extraOrigins: list
    }, function () {
      chrome.runtime.sendMessage({ type: "ew-scope-refresh" });
      var dropped = raw.length - list.length;
      extraOriginsSaved((extraOriginsChk.checked
        ? "Saved — reload the preview tool's tab. Unblock is quiet there (no UI injected), not hidden."
        : "Saved — off. Nothing changes on those sites.") +
          (dropped > 0 ? " (" + dropped + " invalid entr" +
            (dropped === 1 ? "y" : "ies") + " dropped.)" : ""));
    });
  }
  ewLoadSettings(function (s) {
    extraOriginsChk.checked = !!s.extraOriginsEnabled;
    extraOriginsTxt.value = (s.extraOrigins || []).join("\n");
  });
  document.getElementById("extraOriginsPresets")
    .addEventListener("click", function () {
      /* Explicit merge only: an existing saved list (possibly already
         enabled) is never expanded without this click. */
      var current = ewExtraOriginDomains({
        extraOrigins: extraOriginsTxt.value.split(/\s+/).filter(Boolean)
      });
      var merged = ewExtraOriginDomains({
        extraOrigins: current.concat(EW_PREVIEW_TOOL_PRESETS)
      });
      extraOriginsTxt.value = merged.join("\n");
      saveExtraOrigins();
      if (merged.length === current.length)
        extraOriginsSaved("Top presets already in your list.");
    });
  extraOriginsChk.addEventListener("change", saveExtraOrigins);
  document.getElementById("extraOriginsSave")
    .addEventListener("click", saveExtraOrigins);
  document.getElementById("tpCookiesBtn").addEventListener("click", function () {
    var msg = document.getElementById("tpCookiesMsg");
    chrome.permissions.request({ permissions: ["privacy"] }, function (granted) {
      if (!granted || !chrome.privacy) {
        msg.textContent = "Declined — use cookie-free frames instead (preview-only).";
        return;
      }
      var setting = chrome.privacy.websites.thirdPartyCookiesAllowed;
      setting.get({}, function (details) {
        if (details.levelOfControl !== "controllable_by_this_extension" &&
            details.levelOfControl !== "controlled_by_this_extension") {
          msg.textContent = "Controlled elsewhere (" + details.levelOfControl +
            ") — change it at chrome://settings/cookies. Currently third-party cookies are " +
            (details.value ? "allowed." : "blocked.");
          return;
        }
        setting.set({ value: !details.value }, function () {
          msg.textContent = chrome.runtime.lastError
            ? "Could not change: " + chrome.runtime.lastError.message
            : "Third-party cookies now " + (!details.value ? "allowed" : "blocked") +
              " profile-wide. This affects every site, not just previews.";
        });
      });
    });
  });
  var clearArmed = false;
  document.getElementById("clearHostBtn").addEventListener("click", function (ev) {
    var host = ewHostOf(ewNormalizeUrl(document.getElementById("clearHost").value));
    var btn = ev.currentTarget;
    if (!host) { savedMsg.textContent = "Enter a host first, e.g. google.com."; return; }
    if (!clearArmed) {
      clearArmed = true;
      btn.textContent = "Really clear " + host + "?";
      savedMsg.textContent = "This logs " + host + " out in this whole profile. Tap again to confirm.";
      setTimeout(function () {
        clearArmed = false; btn.textContent = "Clear site data…";
      }, 6000);
      return;
    }
    clearArmed = false; btn.textContent = "Clear site data…";
    chrome.permissions.request({ permissions: ["browsingData"] }, function (granted) {
      if (!granted) { savedMsg.textContent = "Declined — nothing cleared."; return; }
      chrome.runtime.sendMessage(
        { type: "ew-clear-site-data", origin: "https://" + host },
        function (res) {
          savedMsg.textContent = res && res.ok
            ? "Site data cleared for " + host + " in this profile."
            : "Clear failed: " + ((res && res.error) || "unknown");
        });
    });
  });

  document.getElementById("exportBtn").addEventListener("click", function () {
    ewLoadSettings(function (s) {
      var blob = new Blob([JSON.stringify({
        app: "everywidth-standalone",
        version: chrome.runtime.getManifest().version,
        settings: s, exportedAt: new Date().toISOString()
      }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "everywidth-settings.json";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    });
  });
  document.getElementById("clearBtn").addEventListener("click", function () {
    chrome.storage.local.clear(function () {
      chrome.storage.session.clear(function () {
        savedMsg.textContent = "Stored data cleared. Reload to see defaults.";
      });
    });
  });
})();
