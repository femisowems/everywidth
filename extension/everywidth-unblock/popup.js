/* Everywidth Unblock popup: ruleset status + enable/disable toggle.
   No page data is read; declarativeNetRequest state only. */
(function () {
  var statusEl = document.getElementById("status");
  var toggleEl = document.getElementById("toggle");
  function render(enabled) {
    statusEl.textContent = enabled
      ? "Unblock ruleset: ON — Everywidth frames can preview blocked sites live."
      : "Unblock ruleset: OFF — normal browser framing behaviour.";
    statusEl.style.color = enabled ? "#067647" : "#b54708";
    toggleEl.textContent = enabled ? "Disable unblock" : "Enable unblock";
  }
  function refresh() {
    chrome.declarativeNetRequest.getEnabledRulesets(function (ids) {
      render(ids.indexOf("unblock") !== -1);
    });
  }
  toggleEl.addEventListener("click", function () {
    chrome.declarativeNetRequest.getEnabledRulesets(function (ids) {
      var enabled = ids.indexOf("unblock") !== -1;
      chrome.declarativeNetRequest.updateEnabledRulesets(
        enabled ? { disableRulesetIds: ["unblock"] } : { enableRulesetIds: ["unblock"] },
        refresh
      );
    });
  });
  document.getElementById("options").addEventListener("click", function () {
    chrome.runtime.openOptionsPage();
  });
  refresh();
})();
