/* Capture viewer (v0.3.3, editor v0.3.8, prominent Edit image v0.3.9) — bound to the capture id in this page's
   URL (?id=…). The old viewer rendered whatever happened to be in
   chrome.storage.session, so when a new capture failed to store
   (quota) it cheerfully showed the PREVIOUS website. Now: a stored
   record with a different id is reported as replaced, never shown;
   progress/cancel/error states render live via storage.onChanged;
   the image element is cleared for every non-done state.
   Download/copy of the original, plus the local editor
   (editor.js) whose exports are named …-edited; nothing is
   uploaded and edits never ride onto a replaced capture. */
(function () {
  var wantedId = new URLSearchParams(location.search).get("id") || "";
  var cap = null;
  var meta = document.getElementById("meta");
  var warnings = document.getElementById("warnings");
  var img = document.getElementById("shot");
  var downloadBtn = document.getElementById("downloadBtn");
  var copyBtn = document.getElementById("copyBtn");
  var fitBtn = document.getElementById("fitBtn");
  var cancelBtn = document.getElementById("cancelBtn");
  var previewBtn = document.getElementById("previewBtn");
  var editBtn = document.getElementById("editBtn");
  var shotScroll = document.getElementById("shotScroll");
  /* Version straight from the manifest, so an old install is
     obvious at a glance (v0.3.9). */
  var extVersionEl = document.getElementById("extVersion");
  if (extVersionEl && chrome.runtime && chrome.runtime.getManifest)
    extVersionEl.textContent =
      "Extension v" + chrome.runtime.getManifest().version;
  if (window.EwEditor) EwEditor.init({ onToggle: function (open) {
    editBtn.setAttribute("aria-expanded", open ? "true" : "false");
    editBtn.textContent = open ? "✕ Close editor" : "✏️ Edit image";
    shotScroll.hidden = open;
    fitBtn.disabled = open || !cap || !cap.dataUrl;
  } });
  var progressWrap = document.getElementById("progressWrap");
  var progressBar = document.getElementById("progressBar");

  function clearImage() {
    img.hidden = true;
    img.removeAttribute("src");
    downloadBtn.disabled = true;
    copyBtn.disabled = true;
    fitBtn.disabled = true;
    editBtn.disabled = true;
  }
  function render(next) {
    if (next && wantedId && next.id !== wantedId) {
      if (window.EwEditor) EwEditor.reset();
      /* A newer capture replaced this one in session storage.
         Showing it here would be the wrong-website bug again. */
      cap = null;
      clearImage();
      progressWrap.hidden = true;
      cancelBtn.hidden = true;
      previewBtn.disabled = true;
      document.title = "Everywidth capture — replaced";
      meta.textContent = "This capture was replaced by a newer one " +
        "(" + (next.url || "unknown site") + "). It is not shown here, " +
        "so an old image is never mistaken for a new capture. " +
        "Capture again from the tab you want.";
      warnings.textContent = "";
      return;
    }
    cap = next || null;
    if (!cap) {
      if (window.EwEditor) EwEditor.reset();
      clearImage();
      progressWrap.hidden = true;
      cancelBtn.hidden = true;
      previewBtn.disabled = true;
      meta.textContent = "No capture in this session yet — use Screenshot " +
        "or Full page in the popup or side panel.";
      warnings.textContent = "";
      return;
    }
    var status = cap.status || (cap.error ? "error" : "done");
    warnings.textContent = (cap.warnings || []).join(" ");
    var previewUrl = cap.previewUrl || cap.url || "";
    previewBtn.disabled = !/^https?:/i.test(previewUrl);
    if (status === "capturing") {
      if (window.EwEditor) EwEditor.reset();
      clearImage();
      var p = cap.progress || { done: 0, total: 0, pct: 0 };
      progressWrap.hidden = false;
      progressWrap.setAttribute("aria-valuenow", String(p.pct || 0));
      progressBar.style.width = (p.pct || 0) + "%";
      cancelBtn.hidden = false;
      document.title = "Capturing " + ewHostOf(cap.url || "") +
        (p.total ? " — " + p.done + "/" + p.total : "") + " · Everywidth";
      meta.textContent = (cap.phase || "Capturing") + " — " +
        (cap.title ? cap.title + " · " : "") + (cap.url || "") +
        (p.total ? " · segment " + p.done + " of " + p.total +
          " (" + p.pct + "%)" : "") +
        ". Stay on that tab; switching away stops the capture " +
        "rather than photographing the wrong site.";
      return;
    }
    progressWrap.hidden = true;
    cancelBtn.hidden = true;
    if (status === "error" || status === "cancelled" || cap.error) {
      if (window.EwEditor) EwEditor.reset();
      clearImage();
      document.title = "Everywidth capture — " +
        (status === "cancelled" ? "cancelled" : "failed");
      meta.textContent = (cap.error || "Capture failed.") +
        (cap.url ? " (" + cap.url + ")" : "") +
        " No image was saved, and the previous capture was cleared " +
        "so it cannot be mistaken for this one.";
      return;
    }
    /* done */
    document.title = "Everywidth capture — " + ewHostOf(cap.url || "");
    var bits = [cap.label || "Capture"];
    if (cap.title) bits.push(cap.title);
    if (cap.url) bits.push(cap.url);
    if (cap.width && cap.height) bits.push(cap.width + "×" + cap.height + "px");
    if (cap.capturedHeightCss && cap.pageHeightCss)
      bits.push("page " + cap.pageHeightCss + "px tall, captured " +
        cap.capturedHeightCss + "px" + (cap.truncated ? " (truncated)" : ""));
    if (cap.at) bits.push(new Date(cap.at).toLocaleString());
    meta.textContent = bits.join(" · ");
    img.alt = "Captured screenshot of " + (cap.url || "the page");
    img.src = cap.dataUrl;
    img.hidden = false;
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
    fitBtn.disabled = !!(window.EwEditor && EwEditor.isOpen());
    editBtn.disabled = !window.EwEditor;
    downloadBtn.textContent = "Download original " +
      (cap.filename ? cap.filename.split(".").pop().toUpperCase() : "PNG");
  }

  chrome.storage.session.get(["ewCapture"], function (got) {
    render(got && got.ewCapture);
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "session" || !changes.ewCapture) return;
    render(changes.ewCapture.newValue);
  });

  cancelBtn.addEventListener("click", function () {
    if (!cap) return;
    chrome.runtime.sendMessage(
      { type: "ew-capture-cancel", id: cap.id }, function () {
        void chrome.runtime.lastError;
      });
    meta.textContent = "Cancelling capture of " + (cap.url || "") + "…";
  });
  downloadBtn.addEventListener("click", function () {
    if (!cap || !cap.dataUrl) return;
    var a = document.createElement("a");
    a.href = cap.dataUrl;
    a.download = cap.filename || EwCaptureCore.filenameFor({
      url: cap.url, kind: cap.kind, at: cap.at, ext: "png" });
    a.click();
  });
  copyBtn.addEventListener("click", function () {
    if (!cap || !cap.dataUrl) return;
    /* Clipboard wants PNG; a JPEG-stored capture is converted. */
    var toPng = fetch(cap.dataUrl).then(function (r) { return r.blob(); })
      .then(function (blob) {
        if (blob.type === "image/png") return blob;
        return createImageBitmap(blob).then(function (bmp) {
          var canvas = document.createElement("canvas");
          canvas.width = bmp.width; canvas.height = bmp.height;
          canvas.getContext("2d").drawImage(bmp, 0, 0);
          return new Promise(function (resolve) {
            canvas.toBlob(resolve, "image/png");
          });
        });
      });
    toPng.then(function (blob) {
        return navigator.clipboard.write(
          [new ClipboardItem({ "image/png": blob })]);
      })
      .then(function () { meta.textContent += " · copied"; })
      .catch(function () {
        meta.textContent += " · copy failed, use Download";
      });
  });
  editBtn.addEventListener("click", function () {
    if (!cap || !cap.dataUrl || !window.EwEditor) return;
    if (EwEditor.isOpen()) EwEditor.close(true);
    else EwEditor.open(cap);
  });
  fitBtn.addEventListener("click", function () {
    var actual = img.classList.toggle("actual");
    fitBtn.textContent = actual ? "Fit width" : "Actual size";
  });
  previewBtn.addEventListener("click", function () {
    var url = cap && (cap.previewUrl || cap.url);
    if (url && /^https?:/i.test(url))
      chrome.runtime.sendMessage({ type: "ew-open-preview", url: url });
  });
})();
