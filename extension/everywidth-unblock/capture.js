/* Capture viewer (v0.3.3, editor v0.3.8, prominent Edit image
   v0.3.9, editor persistence v0.3.10) — bound to the capture id in
   this page's URL (?id=…). A stored record with a different id is
   reported as replaced, never shown; progress/cancel/error states
   render live via storage.onChanged; the image element is cleared
   for every non-done state.
   Closing the editor SAVES: edits autosave as a small vector doc
   (annotations + crop + mockup + undo history) in
   chrome.storage.session under a key bound to this capture id —
   never a rendered image, so a 2606x16384 full-page capture stays
   quota-safe. The closed preview shows the edited composite
   (flattened on demand into an object URL), Download edited is
   primary, Copy/Share use the edited image, Download original
   stays secondary, and only explicit Discard edits removes them.
   A replaced capture clears the old doc and inherits nothing. */
(function () {
  var wantedId = new URLSearchParams(location.search).get("id") || "";
  var cap = null;
  var savedBundle = null;
  var editedPreviewUrl = null;
  var editedPreviewFor = 0;
  var meta = document.getElementById("meta");
  var warnings = document.getElementById("warnings");
  var editsNote = document.getElementById("editsNote");
  var img = document.getElementById("shot");
  var downloadBtn = document.getElementById("downloadBtn");
  var originalBtn = document.getElementById("originalBtn");
  var copyBtn = document.getElementById("copyBtn");
  var shareBtn = document.getElementById("shareBtn");
  var discardBtn = document.getElementById("discardBtn");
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
  function core() { return window.EwEditorCore || null; }
  function docKey(id) {
    return core() ? core().docStorageKey(id) : "ewEditorDoc:" + id;
  }
  function hasEdits() {
    return !!(core() && core().bundleHasEdits(savedBundle));
  }
  function originalExt() {
    return cap && cap.filename
      ? cap.filename.split(".").pop().toUpperCase() : "PNG";
  }
  /* Persist the vector doc only. Quota fallback: drop undo history
     and retry once; marks stay in memory even if storage refuses. */
  function saveDoc(bundle) {
    if (!bundle || !cap || bundle.captureId !== cap.id || !core()) return;
    var parsed = core().parseDocBundle(bundle, cap.id);
    if (!parsed) return;
    savedBundle = parsed;
    var payload = {};
    payload[docKey(cap.id)] = core().fitDocBundle(parsed);
    chrome.storage.session.set(payload, function () {
      if (chrome.runtime.lastError) {
        var stripped = {};
        stripped[docKey(cap.id)] = {
          v: 1, captureId: parsed.captureId, doc: parsed.doc,
          past: [], future: [], updatedAt: parsed.updatedAt
        };
        chrome.storage.session.set(stripped, function () {
          void chrome.runtime.lastError;
        });
      }
    });
    syncEditedUi();
  }
  function clearDoc(id) {
    if (id) chrome.storage.session.remove(docKey(id), function () {
      void chrome.runtime.lastError;
    });
    if (!id || (cap && id === cap.id) || id === wantedId) {
      savedBundle = null;
      editedPreviewFor = 0;
      if (editedPreviewUrl) {
        URL.revokeObjectURL(editedPreviewUrl);
        editedPreviewUrl = null;
      }
    }
  }
  function discardDoc(id) {
    /* Clear the editor's in-memory doc as well as storage, or
       reopening would resurrect discarded edits. */
    if (window.EwEditor && EwEditor.discard) EwEditor.discard();
    clearDoc(id || (cap && cap.id) || wantedId);
    syncEditedUi();
    if (cap && cap.dataUrl) { img.src = cap.dataUrl; img.hidden = false; }
  }
  /* Closed-state UI: edited preview + edited-primary actions when a
     saved doc has edits; original otherwise. */
  function syncEditedUi() {
    var edited = hasEdits();
    var done = !!(cap && cap.dataUrl &&
      (cap.status || "done") === "done" && !cap.error);
    downloadBtn.textContent = edited
      ? "Download edited PNG" : "Download original " + originalExt();
    originalBtn.hidden = !edited || !done;
    originalBtn.textContent = "Download original " + originalExt();
    copyBtn.textContent = edited ? "Copy edited" : "Copy original";
    discardBtn.hidden = !edited || !done;
    shareBtn.hidden = !(edited && done && navigator.share &&
      navigator.canShare);
    if (editsNote) {
      editsNote.hidden = !edited || !done;
      editsNote.textContent = edited
        ? "Edits saved ✓ — this preview, Download, Copy and Share " +
          "use the edited image. Download original keeps the " +
          "untouched capture."
        : "";
    }
    if (!done) return;
    if (!edited) {
      if (editedPreviewUrl) {
        URL.revokeObjectURL(editedPreviewUrl);
        editedPreviewUrl = null;
        editedPreviewFor = 0;
      }
      if (img.getAttribute("src") !== cap.dataUrl) img.src = cap.dataUrl;
      img.hidden = false;
      return;
    }
    if (editedPreviewUrl &&
        editedPreviewFor >= (savedBundle.updatedAt || 0)) {
      if (img.getAttribute("src") !== editedPreviewUrl)
        img.src = editedPreviewUrl;
      img.hidden = false;
      return;
    }
    if (!window.EwEditor || !EwEditor.previewBlob) return;
    var forUpdatedAt = savedBundle.updatedAt || Date.now();
    var snapshot = savedBundle;
    EwEditor.previewBlob(cap, snapshot).then(function (blob) {
      if (!hasEdits() || !cap || snapshot.captureId !== cap.id) return;
      if (editedPreviewUrl) URL.revokeObjectURL(editedPreviewUrl);
      editedPreviewUrl = URL.createObjectURL(blob);
      editedPreviewFor = forUpdatedAt;
      img.src = editedPreviewUrl;
      img.hidden = false;
      img.alt = "Edited capture of " + (cap.url || "the page");
    }).catch(function () {
      img.src = cap.dataUrl;
      img.hidden = false;
    });
  }
  if (window.EwEditor) EwEditor.init({
    onToggle: function (open) {
      editBtn.setAttribute("aria-expanded", open ? "true" : "false");
      editBtn.textContent = open
        ? "✕ Close editor — edits saved"
        : hasEdits() ? "✏️ Edit image (edits saved)" : "✏️ Edit image";
      shotScroll.hidden = open;
      fitBtn.disabled = open || !cap || !cap.dataUrl;
      if (!open) syncEditedUi();
    },
    onDocChange: saveDoc,
    onDiscard: discardDoc
  });
  var progressWrap = document.getElementById("progressWrap");
  var progressBar = document.getElementById("progressBar");

  function clearImage() {
    img.hidden = true;
    img.removeAttribute("src");
    downloadBtn.disabled = true;
    copyBtn.disabled = true;
    fitBtn.disabled = true;
    editBtn.disabled = true;
    originalBtn.hidden = true;
    shareBtn.hidden = true;
    discardBtn.hidden = true;
    if (editsNote) editsNote.hidden = true;
  }
  function render(next) {
    if (next && wantedId && next.id !== wantedId) {
      if (window.EwEditor) EwEditor.reset();
      /* Replaced: old edits are cleared, never inherited. */
      clearDoc(wantedId);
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
    img.alt = hasEdits()
      ? "Edited capture of " + (cap.url || "the page")
      : "Captured screenshot of " + (cap.url || "the page");
    img.src = cap.dataUrl;
    img.hidden = false;
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
    fitBtn.disabled = !!(window.EwEditor && EwEditor.isOpen());
    editBtn.disabled = !window.EwEditor;
    editBtn.textContent = window.EwEditor && EwEditor.isOpen()
      ? "✕ Close editor — edits saved"
      : hasEdits() ? "✏️ Edit image (edits saved)" : "✏️ Edit image";
    syncEditedUi();
  }

  function loadDocFor(id) {
    if (!id || !core()) return;
    chrome.storage.session.get([docKey(id)], function (got) {
      var parsed = core().parseDocBundle(got && got[docKey(id)], id);
      if (parsed && (!savedBundle ||
          (parsed.updatedAt || 0) >= (savedBundle.updatedAt || 0))) {
        savedBundle = parsed;
        syncEditedUi();
        if (cap && cap.dataUrl && hasEdits())
          editBtn.textContent = window.EwEditor && EwEditor.isOpen()
            ? "✕ Close editor — edits saved"
            : "✏️ Edit image (edits saved)";
      }
    });
  }
  var initialKeys = ["ewCapture"];
  if (wantedId) initialKeys.push(docKey(wantedId));
  chrome.storage.session.get(initialKeys, function (got) {
    if (wantedId && core())
      savedBundle = core().parseDocBundle(
        got && got[docKey(wantedId)], wantedId);
    render(got && got.ewCapture);
    if (cap && cap.id && cap.id !== wantedId) loadDocFor(cap.id);
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "session") return;
    if (changes.ewCapture) {
      render(changes.ewCapture.newValue);
      if (cap && cap.id && cap.id !== wantedId) loadDocFor(cap.id);
    }
    var key = docKey(wantedId || (cap && cap.id) || "");
    if (key && changes[key] && core()) {
      var next = changes[key].newValue;
      if (!next) {
        if (savedBundle) { savedBundle = null; syncEditedUi(); }
      } else {
        var parsed = core().parseDocBundle(
          next, wantedId || (cap && cap.id));
        if (parsed && (!savedBundle ||
            (parsed.updatedAt || 0) !== (savedBundle.updatedAt || 0))) {
          savedBundle = parsed;
          syncEditedUi();
        }
      }
    }
  });

  cancelBtn.addEventListener("click", function () {
    if (!cap) return;
    chrome.runtime.sendMessage(
      { type: "ew-capture-cancel", id: cap.id }, function () {
        void chrome.runtime.lastError;
      });
    meta.textContent = "Cancelling capture of " + (cap.url || "") + "…";
  });
  function downloadOriginal() {
    if (!cap || !cap.dataUrl) return;
    var a = document.createElement("a");
    a.href = cap.dataUrl;
    a.download = cap.filename || EwCaptureCore.filenameFor({
      url: cap.url, kind: cap.kind, at: cap.at, ext: "png" });
    a.click();
  }
  function downloadEdited() {
    if (!cap || !window.EwEditor) return;
    downloadBtn.disabled = true;
    EwEditor.exportFor(cap, savedBundle, "png").then(function (out) {
      var url = URL.createObjectURL(out.blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = out.filename;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      meta.textContent += " · downloaded " + out.filename;
    }).catch(function () {
      meta.textContent += " · edited download failed — original below";
    }).then(function () { downloadBtn.disabled = false; });
  }
  downloadBtn.addEventListener("click", function () {
    if (hasEdits()) downloadEdited();
    else downloadOriginal();
  });
  originalBtn.addEventListener("click", downloadOriginal);
  shareBtn.addEventListener("click", function () {
    if (!cap || !hasEdits() || !window.EwEditor) return;
    EwEditor.exportFor(cap, savedBundle, "png").then(function (out) {
      var file = new File([out.blob], out.filename,
                          { type: out.blob.type });
      if (!navigator.canShare({ files: [file] }))
        throw new Error("share-unsupported");
      return navigator.share({ files: [file],
        title: "Everywidth capture (edited)" });
    }).then(function () {
      meta.textContent += " · shared edited image";
    }).catch(function (err) {
      if (!err || err.name !== "AbortError")
        meta.textContent += " · sharing unavailable, download or copy instead";
    });
  });
  discardBtn.addEventListener("click", function () {
    if (!hasEdits()) return;
    if (!window.confirm(
      "Discard edits? Your annotations, crop and mockup choice for " +
      "this capture will be removed. The original capture is " +
      "unchanged. This cannot be undone.")) return;
    if (window.EwEditor && EwEditor.isOpen()) EwEditor.close(false);
    discardDoc(cap && cap.id);
    editBtn.textContent = "✏️ Edit image";
    meta.textContent += " · edits discarded, original shown";
  });
  copyBtn.addEventListener("click", function () {
    if (!cap || !cap.dataUrl) return;
    if (hasEdits() && window.EwEditor) {
      EwEditor.exportFor(cap, savedBundle, "png").then(function (out) {
        return navigator.clipboard.write(
          [new ClipboardItem({ "image/png": out.blob })]);
      }).then(function () {
        meta.textContent += " · edited image copied";
      }).catch(function () {
        meta.textContent += " · copy failed, use Download edited";
      });
      return;
    }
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
    else EwEditor.open(cap, savedBundle);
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
