/* Capture viewer — image arrives via chrome.storage.session from
   the background worker or preview workspace. Download/copy only;
   nothing is uploaded. */
(function () {
  var cap = null;
  chrome.storage.session.get(["ewCapture"], function (got) {
    cap = got && got.ewCapture;
    var meta = document.getElementById("meta");
    if (!cap) {
      meta.textContent = "No capture in this session yet — use Screenshot in the popup, side panel or workspace.";
      return;
    }
    if (cap.error) {
      meta.textContent = cap.error;
      document.getElementById("shot").hidden = true;
      return;
    }
    meta.textContent = (cap.label || "Capture") + " · " + (cap.url || "") +
      (cap.at ? " · " + cap.at : "");
    document.getElementById("shot").src = cap.dataUrl;
  });
  document.getElementById("downloadBtn").addEventListener("click", function () {
    if (!cap || !cap.dataUrl) return;
    var a = document.createElement("a");
    a.href = cap.dataUrl;
    a.download = "everywidth-" + ewHostOf(cap.url || "capture") + ".png";
    a.click();
  });
  document.getElementById("copyBtn").addEventListener("click", function () {
    if (!cap || !cap.dataUrl) return;
    fetch(cap.dataUrl).then(function (r) { return r.blob(); })
      .then(function (blob) {
        return navigator.clipboard.write(
          [new ClipboardItem({ "image/png": blob })]);
      })
      .then(function () {
        document.getElementById("meta").textContent += " · copied";
      })
      .catch(function () {
        document.getElementById("meta").textContent +=
          " · copy failed, use Download PNG";
      });
  });
  document.getElementById("previewBtn").addEventListener("click", function () {
    if (cap && cap.url)
      chrome.runtime.sendMessage({ type: "ew-open-preview", url: cap.url });
  });
})();
