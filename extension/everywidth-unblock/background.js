/* Everywidth Unblock service worker (MV3).
   Intentionally minimal: header stripping is declarative
   (rules.json), the handshake is the content script, and the popup
   toggles the ruleset. No network calls, no storage, no page data. */
chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason === "install") {
    console.info(
      "Everywidth Unblock installed. Open Everywidth, choose Extension " +
        "unblock, tap Check again, then reload frames."
    );
  }
});
