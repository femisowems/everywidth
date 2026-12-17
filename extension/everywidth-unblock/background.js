/* Everywidth Unblock service worker (MV3).
   Intentionally minimal: header stripping is declarative
   (rules.json), the handshake is the content script, and the popup
   toggles the ruleset. No network calls, no storage, no page data. */
chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason === "install") {
    console.info(
      "Everywidth Unblock installed. Reload Everywidth — Auto detects " +
        "unblock silently — blocked sites load live on their own."
    );
  }
});
