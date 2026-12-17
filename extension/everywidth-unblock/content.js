/* Everywidth — presence handshake for the Everywidth web app.
   Runs only on Everywidth pages (see manifest matches). Announces the
   version only; reads no page content. Standalone surfaces (popup,
   side panel, preview workspace) do not need this script. This script
   is deliberately NOT injected into other preview tools the user
   enables (e.g. responsivetesttool.com): unblocking there is a
   declarativeNetRequest header rule only — no DOM, UI or handshake. */
(function () {
  var VERSION = "0.3.3";
  function announce() {
    document.documentElement.dataset.everywidthUnblock = VERSION;
    window.postMessage({ type: "everywidth-unblock:ready", version: VERSION }, "*");
  }
  window.addEventListener("message", function (e) {
    if (e.source === window && e.data && e.data.type === "everywidth-unblock:ping") announce();
  });
  announce();
})();
