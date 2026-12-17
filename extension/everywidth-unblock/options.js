/* Options page is static documentation; this script only stamps the
   installed version into the title for support screenshots. */
(function () {
  var manifest = chrome.runtime.getManifest();
  document.title =
    "Everywidth Unblock v" + manifest.version + " — scope, privacy & testing";
})();
