/* Everywidth capture editor (v0.3.8, issue #74; persistence
   v0.3.10; explicit Save & close v0.3.11) — calm local editor on
   the capture page. Annotations are
   vectors in original image pixels (editor-core.js), so a
   2606×16384 full-page stitch pans/zooms without a second
   full-size canvas; flattening happens on demand at export/preview.
   Closing the editor SAVES: every edit autosaves the vector doc
   (bound to the capture id, small JSON in chrome.storage.session —
   never a rendered image) via capture.js, the closed preview /
   Download / Copy / Share use the edited composite, and reopening
   restores annotations, crop, mockup and undo history. Only the
   explicit Discard edits button removes edits. The sticky header
   keeps a primary Save & close button, an Edits saved ✓ pill and
   Download edited visible while editing (tall captures included),
   and ⌘S / Ctrl+S saves & closes — never the browser Save dialog —
   even while typing a label. Everything is
   on-device: no network calls, no new permissions, and the
   original capture stays downloadable untouched. */
(function () {
  "use strict";
  var C = window.EwEditorCore;
  if (!C) return;

  var ICONS = {
    select: '<path d="M6 3l7 18 2.5-7.5L23 11z" transform="scale(.82)"/>',
    pan: '<path d="M12 3v18M3 12h18M12 3L9 6m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3M3 12l3 3M21 12l-3-3m3 3-3 3"/>',
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
    text: '<path d="M5 5V4h14v1M12 4v16M9 20h6"/>',
    rect: '<rect x="3" y="6" width="18" height="12" rx="1"/>',
    ellipse: '<circle cx="12" cy="12" r="8.5"/>',
    line: '<path d="M4 20L20 4"/>',
    arrow: '<path d="M4 20L19 5M10 5h9v9"/>',
    highlight: '<path d="M4 20h16M6 16l7.5-9.5a2.1 2.1 0 0 1 3 3L9 19H6z"/>',
    blur: '<path d="M4 8h4M10 8h4M16 8h4M4 12h4M10 12h4M16 12h4M4 16h4M10 16h4M16 16h4"/>',
    redact: '<rect x="3" y="7" width="18" height="10" fill="currentColor" stroke="none"/>',
    pin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
    freehand: '<path d="M3 18c4-1 5-9 9-9s3 6 9 3"/>'
  };
  function icon(id) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' + ICONS[id] + "</svg>";
  }

  var section = document.getElementById("editor");
  if (!section) return;

  /* ---------- state ---------- */
  var cap = null, img = null, imgW = 0, imgH = 0, isOpen = false;
  var hist = C.makeHistory(), doc = hist.present;
  var tool = "select", color = C.COLORS[0], strokeStep = 1, textStep = 1;
  var selectedId = null, seq = 0;
  var view = { scale: 1, tx: 0, ty: 0 };
  var draft = null, cropDraft = null, cropPending = false;
  var drag = null, pointers = new Map(), pinch = null, spaceDown = false;
  var textEdit = null, arrowBurstBefore = null, arrowBurstTimer = 0;
  var onToggle = function () {};
  var onDocChange = function () {};
  var onDiscard = function () {};
  var onDirty = function () {};
  var saveTimer = 0, discarded = false;
  var blurCache = new Map(), miniThumb = null, exporting = false;

  /* ---------- DOM ---------- */
  section.innerHTML =
    '<div class="ed-head"><h2>Edit capture</h2>' +
    '<span class="ed-saved-pill" id="edSaved" role="status">Autosave on</span>' +
    '<span class="muted" id="edDims"></span>' +
    '<span class="muted ed-save-hint"><kbd>⌘S</kbd> / <kbd>Ctrl+S</kbd> saves &amp; closes</span>' +
    '<span class="spacer"></span>' +
    '<button type="button" class="btn ghost small" id="edDownloadTop" ' +
    'title="Download the edited PNG now, without closing the editor">Download edited PNG</button>' +
    '<button type="button" class="btn small" id="edClose" ' +
    'aria-keyshortcuts="Meta+S Control+S" ' +
    'title="Save &amp; close (⌘S / Ctrl+S) — edits stay on the capture">Save &amp; close</button></div>' +
    '<div class="ed-bar" role="toolbar" aria-label="Editor tools" id="edTools"></div>' +
    '<div class="ed-row">' +
      '<div class="ed-group" role="group" aria-label="Colour">' +
        '<span class="lbl">Colour</span><span id="edSwatches"></span>' +
        '<input type="color" class="ed-color" id="edColorPick" value="' + color +
        '" aria-label="Custom colour"></div>' +
      '<div class="ed-group"><span class="lbl" id="edStrokeLbl">Stroke</span>' +
        '<span class="ed-seg" role="group" aria-labelledby="edStrokeLbl" id="edStroke"></span></div>' +
      '<div class="ed-group"><span class="lbl" id="edTextLbl">Text / pin</span>' +
        '<span class="ed-seg" role="group" aria-labelledby="edTextLbl" id="edTextSize"></span></div>' +
      '<div class="ed-group">' +
        '<button type="button" class="ed-tool" id="edUndo">Undo</button>' +
        '<button type="button" class="ed-tool" id="edRedo">Redo</button>' +
        '<button type="button" class="ed-tool" id="edDup" disabled>Duplicate</button>' +
        '<button type="button" class="ed-tool" id="edDelete" disabled>Delete</button></div>' +
    "</div>" +
    '<div class="ed-row" id="edCropRow">' +
      '<div class="ed-group"><span class="lbl">Crop (px)</span>' +
      ["X", "Y", "W", "H"].map(function (k) {
        return '<label class="muted">' + k +
          ' <input type="number" min="0" id="edCrop' + k +
          '" style="width:84px" aria-label="Crop ' + k + ' in pixels"></label>';
      }).join("") +
      '<button type="button" class="btn small" id="edCropApply">Apply crop</button>' +
      '<button type="button" class="btn ghost small" id="edCropCancel">Cancel</button>' +
      '<button type="button" class="btn ghost small" id="edCropReset" disabled>Reset crop</button>' +
      "</div></div>" +
    '<div class="ed-stage" id="edStage">' +
      '<canvas class="ed-canvas" id="edCanvas" tabindex="0" role="img" ' +
      'aria-label="Capture being edited. Use the tool buttons, then draw here. ' +
      'Keyboard: bracket keys select an annotation, arrow keys move it, ' +
      'Delete removes it, plus and minus zoom, 0 fits the whole image."></canvas>' +
      '<canvas class="ed-mini" id="edMini" tabindex="0" role="img" ' +
      'aria-label="Overview map. Click or drag to jump to that part of the capture."></canvas>' +
    "</div>" +
    '<div class="ed-row">' +
      '<div class="ed-group" role="group" aria-label="Zoom">' +
        '<span class="lbl">Zoom</span>' +
        '<button type="button" class="ed-tool" id="edZoomOut" aria-label="Zoom out">−</button>' +
        '<button type="button" class="ed-tool" id="edZoomLabel" ' +
        'aria-label="Zoom level; activate to fit width">100%</button>' +
        '<button type="button" class="ed-tool" id="edZoomIn" aria-label="Zoom in">+</button>' +
        '<button type="button" class="ed-tool" id="edFit">Fit</button>' +
        '<button type="button" class="ed-tool" id="edActual">100%</button></div>' +
      '<div class="ed-group"><label class="lbl" for="edMockup">Device mockup</label>' +
        '<select id="edMockup">' +
        C.MOCKUPS.map(function (m) {
          return '<option value="' + m.id + '">' + m.label + "</option>";
        }).join("") + "</select>" +
        '<span class="muted" id="edMockupHint"></span></div>' +
    "</div>" +
    '<p class="ed-status" id="edStatus" role="status" aria-live="polite"></p>' +
    '<div class="ed-export">' +
      '<button type="button" class="btn" id="edPng">Download edited PNG</button>' +
      '<button type="button" class="btn ghost" id="edJpg">JPG</button>' +
      '<button type="button" class="btn ghost" id="edPdf">PDF</button>' +
      '<button type="button" class="btn ghost" id="edCopy">Copy edited</button>' +
      '<button type="button" class="btn ghost" id="edShare">Share…</button>' +
      '<button type="button" class="btn ghost" id="edDiscard" hidden>Discard edits</button>' +
      '<span class="hint">Edited files are named <b>…-edited</b>. ' +
      "The original download above is unchanged.</span></div>" +
    '<details class="ed-help"><summary>Keyboard, touch &amp; honest limits</summary>' +
    "<p>Tools: " + C.TOOLS.map(function (t) {
        return "<kbd>" + t.key.toUpperCase() + "</kbd> " + t.label;
      }).join(" · ") + ".</p>" +
    "<p><kbd>⌘S</kbd> / <kbd>Ctrl+S</kbd> <b>Save &amp; close</b> " +
    "(works while typing a label; never opens the browser Save " +
    "dialog) · <kbd>Ctrl/⌘ Z</kbd> undo · <kbd>Ctrl/⌘ ⇧ Z</kbd> redo · " +
    "<kbd>[</kbd> <kbd>]</kbd> select annotation · arrows move it " +
    "(<kbd>⇧</kbd> faster) · <kbd>Delete</kbd> removes it · " +
    "<kbd>Enter</kbd> edits selected text · <kbd>+</kbd>/<kbd>−</kbd> zoom · " +
    "<kbd>0</kbd> fit whole · <kbd>W</kbd> fit width · <kbd>1</kbd> actual size · " +
    "<kbd>PageUp</kbd>/<kbd>PageDown</kbd> pan · hold <kbd>Space</kbd> and drag to pan · " +
    "<kbd>Esc</kbd> cancels. Touch: one finger draws/moves, two fingers pinch-zoom; " +
    "the overview strip jumps around tall captures.</p>" +
    "<p>Blur pixelates and redact covers solid — both are baked into " +
    "edited exports, but the <b>original</b> download still shows everything, " +
    "so share the edited file. Device mockups are explicit and only for " +
    "visible-area or cropped captures; full-page stays plain until cropped. " +
    "<b>Save &amp; close saves your edits</b> onto this capture: the " +
    "preview, Download, Copy and Share then use the edited image, and " +
    "reopening restores everything (undo history included). Edits " +
    "autosave as a small vector doc in session storage — nothing is " +
    "uploaded, a new capture never inherits them, and only " +
    "<b>Discard edits</b> removes them.</p></details>";

  function $(id) { return document.getElementById(id); }
  var canvas = $("edCanvas"), ctx = canvas.getContext("2d");
  var mini = $("edMini"), miniCtx = mini.getContext("2d");
  var stage = $("edStage"), statusEl = $("edStatus");

  var toolBtns = {};
  C.TOOLS.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ed-tool";
    b.dataset.tool = t.id;
    b.setAttribute("aria-pressed", t.id === tool ? "true" : "false");
    b.setAttribute("aria-keyshortcuts", t.key);
    b.title = t.label + " (" + t.key.toUpperCase() + ")";
    b.innerHTML = icon(t.id) + "<span>" + t.label + "</span>";
    b.addEventListener("click", function () { setTool(t.id); });
    $("edTools").appendChild(b);
    toolBtns[t.id] = b;
  });
  var swatchBtns = {};
  C.COLORS.forEach(function (hex) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ed-swatch";
    b.style.background = hex;
    b.setAttribute("aria-label", "Colour " + hex);
    b.setAttribute("aria-pressed", hex === color ? "true" : "false");
    b.addEventListener("click", function () { setColor(hex, true); });
    $("edSwatches").appendChild(b);
    swatchBtns[hex] = b;
  });
  function seg(el, labels, current, onPick) {
    var btns = labels.map(function (label, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.setAttribute("aria-pressed", i === current ? "true" : "false");
      b.addEventListener("click", function () { onPick(i); });
      el.appendChild(b);
      return b;
    });
    return function (i) {
      btns.forEach(function (b, j) {
        b.setAttribute("aria-pressed", j === i ? "true" : "false");
      });
    };
  }
  var paintStrokeSeg = seg($("edStroke"), ["S", "M", "L", "XL"], strokeStep,
    function (i) { setStrokeStep(i); });
  var paintTextSeg = seg($("edTextSize"), ["S", "M", "L", "XL"], textStep,
    function (i) { setTextStep(i); });

  function status(msg) { statusEl.textContent = msg; }
  function layout() {
    var v = C.viewRect(doc, imgW, imgH);
    return C.mockupLayout(doc.mockup, v.w, v.h);
  }
  function selected() {
    return doc.items.filter(function (it) { return it.id === selectedId; })[0] || null;
  }
  function snapshot() { return C.clone(doc); }
  function pushHistory(before) {
    hist.past.push(before);
    if (hist.past.length > C.HISTORY_CAP) hist.past.shift();
    hist.present = doc;
    hist.future = [];
    syncChrome();
    scheduleSave();
  }
  /* Autosave the vector doc (debounced); flushSave is synchronous
     hand-off to capture.js, which writes chrome.storage.session. */
  function currentBundle() {
    return cap && cap.id ? C.makeDocBundle(cap.id, hist) : null;
  }
  /* The pill near the title is always visible while editing:
     Autosave on → Saving edits… → Edits saved ✓. */
  function paintSaved() {
    var el = $("edSaved");
    if (!el) return;
    var dirty = C.isDirty(doc);
    el.textContent = dirty
      ? (saveTimer ? "Saving edits…" : "Edits saved ✓")
      : "Autosave on";
    el.classList.toggle("is-saved", dirty && !saveTimer);
  }
  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (discarded || !cap || !cap.id) { paintSaved(); return; }
    var bundle = currentBundle();
    if (bundle) onDocChange(bundle);
    onDirty(C.isDirty(doc), false);
    paintSaved();
  }
  function scheduleSave() {
    if (discarded || !cap || !cap.id) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 250);
    onDirty(C.isDirty(doc), true);
    paintSaved();
  }
  function mutate(fn) {
    var before = snapshot();
    fn(doc);
    pushHistory(before);
    render();
  }

  /* ---------- chrome (buttons/selects) sync ---------- */
  function syncChrome() {
    $("edUndo").disabled = !hist.past.length;
    $("edRedo").disabled = !hist.future.length;
    $("edDelete").disabled = !selected();
    $("edDup").disabled = !selected();
    var allow = C.mockupAllowed(cap && cap.kind, doc);
    var sel = $("edMockup");
    sel.value = doc.mockup || "none";
    sel.disabled = !allow.ok;
    $("edMockupHint").textContent = allow.ok
      ? (cap && cap.kind === "full-page"
          ? "Cropped — a mockup can be added explicitly."
          : "Plain unless you choose a frame.")
      : allow.reason;
    /* Crop row is always present: showing/hiding it shifted the
       stage mid-drag (Chromium check caught a crop landing ~180px
       from where it was drawn). Disabled state carries meaning. */
    $("edCropReset").disabled = !doc.crop;
    $("edDiscard").hidden = !C.isDirty(doc);
    $("edCropCancel").disabled = !cropPending;
    $("edZoomLabel").textContent = Math.round(view.scale * 100) + "%";
    /* Live dirty signal: the capture top bar's Download flips to
       Download edited the moment an annotation exists, without
       waiting for the autosave debounce. */
    onDirty(C.isDirty(doc), !!saveTimer);
    canvas.classList.toggle("panning", tool === "pan" || spaceDown);
    var v = C.viewRect(doc, imgW, imgH);
    $("edDims").textContent = imgW
      ? (doc.crop
          ? "Cropped " + v.w + "×" + v.h + " of " + imgW + "×" + imgH + "px"
          : imgW + "×" + imgH + "px") +
        (doc.items.length ? " · " + doc.items.length +
          (doc.items.length === 1 ? " annotation" : " annotations") : "")
      : "";
  }
  function syncCropInputs(rect) {
    var r = rect || doc.crop || { x: 0, y: 0, w: imgW, h: imgH };
    $("edCropX").value = Math.round(r.x);
    $("edCropY").value = Math.round(r.y);
    $("edCropW").value = Math.round(r.w);
    $("edCropH").value = Math.round(r.h);
  }
  function setTool(next) {
    tool = next;
    C.TOOLS.forEach(function (t) {
      toolBtns[t.id].setAttribute("aria-pressed",
        t.id === tool ? "true" : "false");
    });
    if (tool === "highlight" && color === C.COLORS[0]) setColor("#fdb022", false);
    if (tool === "redact" && (color === "#fdb022" || color === "#ffffff"))
      setColor("#17141f", false);
    if (tool === "crop") syncCropInputs(cropDraft);
    syncChrome();
    render();
  }
  function setColor(hex, applyToSelected) {
    color = hex;
    $("edColorPick").value = hex;
    Object.keys(swatchBtns).forEach(function (k) {
      swatchBtns[k].setAttribute("aria-pressed", k === hex ? "true" : "false");
    });
    var it = selected();
    if (applyToSelected && it && it.type !== "blur") {
      mutate(function () { it.color = hex; });
      status("Colour applied to the selected " + it.type + ".");
    }
  }
  function setStrokeStep(i) {
    strokeStep = i;
    paintStrokeSeg(i);
    var it = selected();
    if (it && it.stroke !== undefined)
      mutate(function () { it.stroke = C.strokeFor(imgW, i); });
  }
  function setTextStep(i) {
    textStep = i;
    paintTextSeg(i);
    var it = selected();
    if (it && it.type === "text")
      mutate(function () { it.size = C.textSizeFor(imgW, i); });
    else if (it && it.type === "pin")
      mutate(function () { it.r = C.pinRadiusFor(imgW, i); });
  }

  /* ---------- view: zoom / pan ---------- */
  function stageSize() {
    return { w: Math.max(50, canvas.clientWidth),
             h: Math.max(50, canvas.clientHeight) };
  }
  function clampPan() {
    var lay = layout(), s = stageSize(), keep = 72;
    view.tx = C.clamp(view.tx, keep - lay.W * view.scale, s.w - keep);
    view.ty = C.clamp(view.ty, keep - lay.H * view.scale, s.h - keep);
  }
  function fitView(mode) {
    var lay = layout(), s = stageSize();
    var whole = C.fitScale(lay.W, lay.H, s.w - 24, s.h - 24, "whole");
    var byWidth = C.fitScale(lay.W, lay.H, s.w - 24, s.h - 24, "width");
    if (mode === "whole") view.scale = C.clampZoom(whole);
    else if (mode === "width") view.scale = C.clampZoom(byWidth);
    else /* opening: tall captures fit width at the top, readable */
      view.scale = C.clampZoom(whole < byWidth * 0.55 ? byWidth : whole);
    view.tx = (s.w - lay.W * view.scale) / 2;
    view.ty = lay.H * view.scale <= s.h
      ? (s.h - lay.H * view.scale) / 2 : 12;
    clampPan();
    syncChrome();
    render();
  }
  function zoomAt(cx, cy, factor) {
    var next = C.clampZoom(view.scale * factor);
    var k = next / view.scale;
    view.tx = cx - (cx - view.tx) * k;
    view.ty = cy - (cy - view.ty) * k;
    view.scale = next;
    clampPan();
    syncChrome();
    render();
  }
  function centerOnScene(sx, sy) {
    var s = stageSize();
    view.tx = s.w / 2 - sx * view.scale;
    view.ty = s.h / 2 - sy * view.scale;
    clampPan();
    syncChrome();
    render();
  }
  /* screen (canvas CSS px) -> original image px */
  function toImage(cx, cy) {
    var lay = layout(), v = C.viewRect(doc, imgW, imgH);
    var sx = (cx - view.tx) / view.scale;
    var sy = (cy - view.ty) / view.scale;
    return { x: sx - lay.imgX + v.x, y: sy - lay.imgY + v.y, sx: sx, sy: sy };
  }
  function toScreen(ix, iy) {
    var lay = layout(), v = C.viewRect(doc, imgW, imgH);
    return { x: (lay.imgX + ix - v.x) * view.scale + view.tx,
             y: (lay.imgY + iy - v.y) * view.scale + view.ty };
  }

  /* ---------- painting ---------- */
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function isLight(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return false;
    var n = parseInt(m[1], 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) +
            0.114 * (n & 255)) > 170;
  }
  function drawItem(g, it) {
    g.save();
    g.strokeStyle = it.color || "#d92d20";
    g.fillStyle = it.color || "#d92d20";
    g.lineWidth = it.stroke || 4;
    g.lineCap = "round";
    g.lineJoin = "round";
    var b;
    switch (it.type) {
      case "rect":
        b = C.boundsOf(it); g.strokeRect(b.x, b.y, b.w, b.h); break;
      case "ellipse":
        b = C.boundsOf(it);
        g.beginPath();
        g.ellipse(b.x + b.w / 2, b.y + b.h / 2,
                  Math.max(1, b.w / 2), Math.max(1, b.h / 2), 0, 0, 7);
        g.stroke(); break;
      case "line": case "arrow": {
        g.beginPath(); g.moveTo(it.x1, it.y1); g.lineTo(it.x2, it.y2);
        g.stroke();
        if (it.type === "arrow") {
          var wings = C.arrowHead(it.x1, it.y1, it.x2, it.y2, it.stroke);
          g.beginPath();
          g.moveTo(it.x2, it.y2);
          g.lineTo(wings[0][0], wings[0][1]);
          g.lineTo(wings[1][0], wings[1][1]);
          g.closePath(); g.fill();
        }
        break;
      }
      case "highlight":
        b = C.boundsOf(it);
        g.globalAlpha = 0.38;
        g.fillRect(b.x, b.y, b.w, b.h);
        break;
      case "redact":
        b = C.boundsOf(it); g.fillRect(b.x, b.y, b.w, b.h); break;
      case "blur": {
        b = C.boundsOf(it);
        var block = C.blurBlock(b.w, b.h);
        var key = [it.id, Math.round(b.x), Math.round(b.y),
                   Math.round(b.w), Math.round(b.h), block].join(":");
        var small = blurCache.get(key);
        if (!small) {
          small = document.createElement("canvas");
          small.width = Math.max(1, Math.ceil(b.w / block));
          small.height = Math.max(1, Math.ceil(b.h / block));
          small.getContext("2d").drawImage(img, b.x, b.y, b.w, b.h,
            0, 0, small.width, small.height);
          if (blurCache.size > 40) blurCache.clear();
          blurCache.set(key, small);
        }
        g.imageSmoothingEnabled = false;
        g.drawImage(small, b.x, b.y, b.w, b.h);
        g.imageSmoothingEnabled = true;
        break;
      }
      case "pin": {
        var r = it.r || 24;
        g.beginPath(); g.arc(it.x, it.y, r, 0, 7); g.fill();
        g.lineWidth = Math.max(2, r / 9);
        g.strokeStyle = isLight(it.color) ? "#17141f" : "#ffffff";
        g.stroke();
        g.fillStyle = isLight(it.color) ? "#17141f" : "#ffffff";
        g.font = "800 " + Math.round(r * 1.05) + "px system-ui, sans-serif";
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(String(it.n), it.x, it.y + r * 0.04);
        break;
      }
      case "text": {
        var size = it.size || 32;
        g.font = "700 " + size + "px system-ui, -apple-system, sans-serif";
        g.textAlign = "left"; g.textBaseline = "top";
        g.lineWidth = Math.max(2, size / 6);
        g.strokeStyle = isLight(it.color)
          ? "rgba(23,20,31,.85)" : "rgba(255,255,255,.9)";
        String(it.text || "").split("\n").forEach(function (line, i) {
          var y = it.y + i * size * 1.25;
          g.strokeText(line, it.x, y);
          g.fillText(line, it.x, y);
        });
        break;
      }
      case "freehand": {
        if (!it.points.length) break;
        g.beginPath();
        g.moveTo(it.points[0][0], it.points[0][1]);
        for (var i = 1; i < it.points.length - 1; i++) {
          var mx = (it.points[i][0] + it.points[i + 1][0]) / 2;
          var my = (it.points[i][1] + it.points[i + 1][1]) / 2;
          g.quadraticCurveTo(it.points[i][0], it.points[i][1], mx, my);
        }
        var last = it.points[it.points.length - 1];
        g.lineTo(last[0], last[1]);
        g.stroke();
        break;
      }
    }
    g.restore();
  }
  /* Paint the whole scene in scene coordinates (1 unit = 1 scene
     px). `visible` (scene rect) lets the preview draw only the
     slice of a tall image that is on screen. */
  function drawScene(g, visible, forExport) {
    var lay = layout(), v = C.viewRect(doc, imgW, imgH);
    if (lay.mockup === "none") {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, lay.W, lay.H);
    } else {
      var grad = g.createLinearGradient(0, 0, lay.W, lay.H);
      grad.addColorStop(0, "#efe9fd");
      grad.addColorStop(1, "#e3e0ee");
      g.fillStyle = grad;
      g.fillRect(0, 0, lay.W, lay.H);
    }
    /* frame behind the image */
    if (lay.mockup === "phone" || lay.mockup === "tablet" ||
        lay.mockup === "laptop") {
      g.save();
      g.shadowColor = "rgba(23,20,31,.28)";
      g.shadowBlur = lay.pad * 0.7;
      g.shadowOffsetY = lay.pad * 0.35;
      g.fillStyle = "#17141f";
      rr(g, lay.pad, lay.pad, lay.W - 2 * lay.pad,
         lay.imgY + lay.imgH - lay.pad + lay.bezel, lay.radius);
      g.fill();
      g.restore();
      if (lay.mockup === "laptop") {
        g.fillStyle = "#2a2538";
        rr(g, lay.pad * 0.45, lay.imgY + lay.imgH + lay.bezel,
           lay.W - lay.pad * 0.9, lay.baseH, lay.baseH / 2);
        g.fill();
        g.fillStyle = "#17141f";
        var notchW = lay.W * 0.14;
        rr(g, (lay.W - notchW) / 2, lay.imgY + lay.imgH + lay.bezel,
           notchW, lay.baseH * 0.45, lay.baseH * 0.22);
        g.fill();
      }
    } else if (lay.mockup === "browser") {
      g.save();
      g.shadowColor = "rgba(23,20,31,.25)";
      g.shadowBlur = lay.pad * 0.7;
      g.shadowOffsetY = lay.pad * 0.35;
      g.fillStyle = "#ffffff";
      rr(g, lay.pad, lay.pad, lay.W - 2 * lay.pad,
         lay.H - 2 * lay.pad, lay.radius);
      g.fill();
      g.restore();
      g.save();
      rr(g, lay.pad, lay.pad, lay.W - 2 * lay.pad, lay.barH + lay.radius,
         lay.radius);
      g.clip();
      g.fillStyle = "#ececf1";
      g.fillRect(lay.pad, lay.pad, lay.W - 2 * lay.pad, lay.barH);
      g.restore();
      ["#f04438", "#fdb022", "#32d583"].forEach(function (dot, i) {
        g.fillStyle = dot;
        g.beginPath();
        g.arc(lay.pad + lay.barH * (0.55 + i * 0.62),
              lay.pad + lay.barH / 2, lay.barH * 0.17, 0, 7);
        g.fill();
      });
      var host = "";
      try { host = new URL(cap && cap.url || "").hostname; } catch (e) {}
      if (host) {
        var pillX = lay.pad + lay.barH * 2.6;
        var pillW = Math.min(lay.W - pillX - lay.pad - lay.barH * 0.4,
                             lay.barH * 9);
        g.fillStyle = "#ffffff";
        rr(g, pillX, lay.pad + lay.barH * 0.22, pillW, lay.barH * 0.56,
           lay.barH * 0.28);
        g.fill();
        g.fillStyle = "#5d5a6b";
        g.font = "600 " + Math.round(lay.barH * 0.34) +
          "px system-ui, sans-serif";
        g.textAlign = "left"; g.textBaseline = "middle";
        g.fillText(host, pillX + lay.barH * 0.35,
                   lay.pad + lay.barH / 2 + 1, pillW - lay.barH * 0.6);
      }
    }
    /* image (visible slice only, when previewing) */
    g.save();
    if (lay.mockup === "phone" || lay.mockup === "tablet" ||
        lay.mockup === "laptop")
      rr(g, lay.imgX, lay.imgY, lay.imgW, lay.imgH,
         Math.max(2, lay.radius - lay.bezel));
    else if (lay.mockup === "browser")
      rr(g, lay.imgX, lay.imgY, lay.imgW, lay.imgH, 2);
    else g.beginPath(), g.rect(lay.imgX, lay.imgY, lay.imgW, lay.imgH);
    g.clip();
    var sx = v.x, sy = v.y, sw = v.w, sh = v.h;
    var dx = lay.imgX, dy = lay.imgY;
    if (visible) {
      var vx0 = Math.max(lay.imgX, visible.x);
      var vy0 = Math.max(lay.imgY, visible.y);
      var vx1 = Math.min(lay.imgX + lay.imgW, visible.x + visible.w);
      var vy1 = Math.min(lay.imgY + lay.imgH, visible.y + visible.h);
      if (vx1 > vx0 && vy1 > vy0) {
        sx = v.x + (vx0 - lay.imgX); sy = v.y + (vy0 - lay.imgY);
        sw = vx1 - vx0; sh = vy1 - vy0; dx = vx0; dy = vy0;
      } else { sw = 0; sh = 0; }
    }
    if (sw > 0 && sh > 0 && img)
      g.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
    /* annotations, in original image coordinates */
    g.translate(lay.imgX - v.x, lay.imgY - v.y);
    doc.items.forEach(function (it) {
      if (visible && !forExport) {
        var b = C.boundsOf(it);
        if (b) {
          var bx = b.x - v.x + lay.imgX, by = b.y - v.y + lay.imgY;
          if (bx + b.w < visible.x || bx > visible.x + visible.w ||
              by + b.h < visible.y || by > visible.y + visible.h) return;
        }
      }
      drawItem(g, it);
    });
    if (draft && !forExport) drawItem(g, draft);
    g.restore();
    /* phone island / tablet camera, over the image top */
    if (lay.mockup === "phone") {
      var iw = Math.min(lay.imgW * 0.28, lay.bezel * 6);
      g.fillStyle = "#17141f";
      rr(g, lay.imgX + (lay.imgW - iw) / 2, lay.imgY + lay.bezel * 0.55,
         iw, lay.bezel * 1.1, lay.bezel * 0.55);
      g.fill();
    } else if (lay.mockup === "tablet") {
      g.fillStyle = "#3a3550";
      g.beginPath();
      g.arc(lay.W / 2, lay.pad + lay.bezel / 2,
            Math.max(3, lay.bezel * 0.16), 0, 7);
      g.fill();
    }
    if (!forExport) drawOverlays(g, lay, v);
  }
  function drawOverlays(g, lay, v) {
    var unit = 1 / Math.max(0.02, view.scale);
    var sel = selected();
    if (sel) {
      var b = C.boundsOf(sel);
      if (b) {
        g.save();
        g.strokeStyle = "#6d28d9";
        g.lineWidth = 2 * unit;
        g.setLineDash([7 * unit, 5 * unit]);
        var pad = 6 * unit;
        g.strokeRect(lay.imgX + b.x - v.x - pad, lay.imgY + b.y - v.y - pad,
                     b.w + pad * 2, b.h + pad * 2);
        g.restore();
      }
    }
    if (cropDraft) {
      var r = cropDraft;
      var x = lay.imgX + r.x - v.x, y = lay.imgY + r.y - v.y;
      g.save();
      g.fillStyle = "rgba(23,20,31,.45)";
      g.beginPath();
      g.rect(lay.imgX, lay.imgY, lay.imgW, lay.imgH);
      g.rect(x, y, r.w, r.h);
      g.fill("evenodd");
      g.strokeStyle = "#ffffff";
      g.lineWidth = 2 * unit;
      g.setLineDash([8 * unit, 6 * unit]);
      g.strokeRect(x, y, r.w, r.h);
      g.setLineDash([]);
      g.fillStyle = "#6d28d9";
      [[x, y], [x + r.w, y], [x, y + r.h], [x + r.w, y + r.h]]
        .forEach(function (p) {
          g.beginPath();
          g.arc(p[0], p[1], 5 * unit, 0, 7);
          g.fill();
        });
      g.restore();
    }
  }
  function render() {
    if (!isOpen || !img) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var s = stageSize();
    if (canvas.width !== Math.round(s.w * dpr) ||
        canvas.height !== Math.round(s.h * dpr)) {
      canvas.width = Math.round(s.w * dpr);
      canvas.height = Math.round(s.h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--canvas") || "#e7e7ee";
    ctx.fillRect(0, 0, s.w, s.h);
    ctx.translate(view.tx, view.ty);
    ctx.scale(view.scale, view.scale);
    var visible = { x: -view.tx / view.scale, y: -view.ty / view.scale,
                    w: s.w / view.scale, h: s.h / view.scale };
    drawScene(ctx, visible, false);
    renderMini();
  }
  function renderMini() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var mw = mini.clientWidth, mh = mini.clientHeight;
    if (!mw || !mh) return;
    if (mini.width !== Math.round(mw * dpr) ||
        mini.height !== Math.round(mh * dpr)) {
      mini.width = Math.round(mw * dpr);
      mini.height = Math.round(mh * dpr);
      miniThumb = null;
    }
    var lay = layout(), v = C.viewRect(doc, imgW, imgH);
    var key = [doc.crop ? [v.x, v.y, v.w, v.h].join(",") : "full",
               doc.mockup, mw, mh].join("|");
    if (!miniThumb || miniThumb.key !== key) {
      var thumb = document.createElement("canvas");
      thumb.width = Math.max(2, Math.round(mw * dpr));
      thumb.height = Math.max(2, Math.round(mh * dpr));
      var tg = thumb.getContext("2d");
      var ts = Math.min(thumb.width / lay.W, thumb.height / lay.H);
      tg.translate((thumb.width - lay.W * ts) / 2,
                   (thumb.height - lay.H * ts) / 2);
      tg.scale(ts, ts);
      var keepItems = doc.items;
      doc.items = [];
      drawScene(tg, null, true);
      doc.items = keepItems;
      miniThumb = { key: key, canvas: thumb, scale: ts };
    }
    miniCtx.setTransform(1, 0, 0, 1, 0, 0);
    miniCtx.clearRect(0, 0, mini.width, mini.height);
    miniCtx.drawImage(miniThumb.canvas, 0, 0);
    var ts2 = miniThumb.scale;
    var ox = (mini.width - lay.W * ts2) / 2;
    var oy = (mini.height - lay.H * ts2) / 2;
    var s = stageSize();
    var vx = -view.tx / view.scale, vy = -view.ty / view.scale;
    miniCtx.strokeStyle = "#6d28d9";
    miniCtx.lineWidth = 2 * dpr;
    miniCtx.strokeRect(ox + vx * ts2, oy + vy * ts2,
      Math.min(lay.W, s.w / view.scale) * ts2,
      Math.min(lay.H, s.h / view.scale) * ts2);
    mini.dataset.sceneScale = String(ts2 / dpr);
    mini.dataset.ox = String(ox / dpr);
    mini.dataset.oy = String(oy / dpr);
  }

  /* ---------- pointer input ---------- */
  function canvasPoint(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function newItem(type, p) {
    var base = { id: "it" + (++seq) + "-" + Date.now().toString(36),
                 type: type, color: color, stroke: C.strokeFor(imgW, strokeStep) };
    if (type === "rect" || type === "ellipse" || type === "highlight" ||
        type === "blur" || type === "redact") {
      base.x = p.x; base.y = p.y; base.w = 0; base.h = 0;
      if (type === "blur" || type === "highlight") delete base.stroke;
    } else if (type === "line" || type === "arrow") {
      base.x1 = p.x; base.y1 = p.y; base.x2 = p.x; base.y2 = p.y;
    } else if (type === "freehand") {
      base.points = [[p.x, p.y]];
    } else if (type === "pin") {
      base.x = p.x; base.y = p.y;
      base.n = C.nextPinNumber(doc.items);
      base.r = C.pinRadiusFor(imgW, textStep);
      delete base.stroke;
    }
    return base;
  }
  function updateDraft(p, shift) {
    if (!draft) return;
    var start = drag.startImage;
    if (draft.type === "freehand") {
      var last = draft.points[draft.points.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) >= 2 / view.scale)
        draft.points.push([p.x, p.y]);
      return;
    }
    if (draft.type === "line" || draft.type === "arrow") {
      var end = shift ? C.snapAngle(start.x, start.y, p.x, p.y)
                      : [p.x, p.y];
      draft.x2 = end[0]; draft.y2 = end[1];
      return;
    }
    var x2 = p.x, y2 = p.y;
    if (shift && (draft.type === "rect" || draft.type === "ellipse")) {
      var side = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
      x2 = start.x + side * Math.sign(p.x - start.x || 1);
      y2 = start.y + side * Math.sign(p.y - start.y || 1);
    }
    var r = C.normRect(start.x, start.y, x2, y2);
    draft.x = r.x; draft.y = r.y; draft.w = r.w; draft.h = r.h;
  }
  function draftBigEnough() {
    if (!draft) return false;
    var min = 4 / view.scale;
    if (draft.type === "freehand") return draft.points.length > 1;
    if (draft.type === "line" || draft.type === "arrow")
      return Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= min;
    return draft.w >= min && draft.h >= min;
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (!img) return;
    /* Without this, the mousedown default focus change lands
       after our handler and steals focus from the text box the
       Text tool just opened (found in the Chromium check). */
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    var pt = canvasPoint(e);
    pointers.set(e.pointerId, pt);
    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
                mid: { x: (pts[0].x + pts[1].x) / 2,
                       y: (pts[0].y + pts[1].y) / 2 } };
      draft = null; drag = null;
      render();
      return;
    }
    if (pointers.size > 2) return;
    var p = toImage(pt.x, pt.y);
    var wantPan = tool === "pan" || spaceDown || e.button === 1 ||
                  e.button === 2;
    if (wantPan) {
      drag = { kind: "pan", start: pt, tx: view.tx, ty: view.ty };
      return;
    }
    if (tool === "select") {
      var hit = C.topmostAt(doc.items, p.x, p.y, 10 / view.scale);
      if (hit) {
        selectedId = hit.id;
        drag = { kind: "move", id: hit.id, startImage: p,
                 before: snapshot(), orig: C.clone(hit), moved: false };
        syncChrome(); render();
      } else {
        selectedId = null;
        drag = { kind: "pan", start: pt, tx: view.tx, ty: view.ty };
        syncChrome(); render();
      }
      return;
    }
    if (tool === "text") { openTextBox(p, null); return; }
    if (tool === "pin") {
      var pin = newItem("pin", p);
      mutate(function () { doc.items.push(pin); });
      selectedId = pin.id;
      syncChrome(); render();
      status("Pin " + pin.n + " placed. Pins keep their numbers " +
             "if others are deleted.");
      return;
    }
    if (tool === "crop") {
      cropPending = false;
      cropDraft = { x: p.x, y: p.y, w: 0, h: 0 };
      drag = { kind: "crop", startImage: p };
      syncChrome(); render();
      return;
    }
    draft = newItem(tool, p);
    drag = { kind: "draw", startImage: p };
    render();
  });
  canvas.addEventListener("pointermove", function (e) {
    var pt = canvasPoint(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt);
    if (pinch && pointers.size >= 2) {
      var pts = Array.from(pointers.values());
      var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      var mid = { x: (pts[0].x + pts[1].x) / 2,
                  y: (pts[0].y + pts[1].y) / 2 };
      view.tx += mid.x - pinch.mid.x;
      view.ty += mid.y - pinch.mid.y;
      if (pinch.dist > 0) zoomAt(mid.x, mid.y, dist / pinch.dist);
      pinch = { dist: dist, mid: mid };
      return;
    }
    if (!drag) return;
    var p = toImage(pt.x, pt.y);
    if (drag.kind === "pan") {
      view.tx = drag.tx + (pt.x - drag.start.x);
      view.ty = drag.ty + (pt.y - drag.start.y);
      clampPan(); render();
    } else if (drag.kind === "move") {
      var dx = p.x - drag.startImage.x, dy = p.y - drag.startImage.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
      var moved = C.clampMove(C.translate(drag.orig, dx, dy), imgW, imgH);
      doc.items = doc.items.map(function (it) {
        return it.id === drag.id ? moved : it;
      });
      render();
    } else if (drag.kind === "crop") {
      cropDraft = C.normRect(drag.startImage.x, drag.startImage.y, p.x, p.y);
      render();
    } else if (drag.kind === "draw") {
      updateDraft(p, e.shiftKey);
      render();
    }
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag) return;
    var finished = drag;
    drag = null;
    if (finished.kind === "move") {
      if (finished.moved) { pushHistory(finished.before); status("Moved."); }
      render();
    } else if (finished.kind === "crop") {
      var clamped = C.clampCrop(cropDraft, imgW, imgH);
      if (clamped) {
        cropDraft = clamped;
        cropPending = true;
        syncCropInputs(clamped);
        status("Crop " + clamped.w + "×" + clamped.h +
          "px — Apply crop, adjust the numbers, or press Esc.");
      } else {
        cropDraft = null;
        status("Drag a bigger area to crop, or type crop numbers.");
      }
      syncChrome(); render();
    } else if (finished.kind === "draw") {
      if (draftBigEnough()) {
        var item = draft;
        if (item.type === "freehand")
          item.points = C.simplifyPoints(item.points, 1.5 / view.scale);
        draft = null;
        mutate(function () { doc.items.push(item); });
        selectedId = item.id;
        syncChrome(); render();
        status(item.type === "blur"
          ? "Blur placed — it pixelates in edited exports. " +
            "The original download is not blurred."
          : "Added " + item.type + ".");
      } else {
        draft = null;
        render();
      }
    }
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    var pt = canvasPoint(e);
    if (e.ctrlKey || e.metaKey) {
      zoomAt(pt.x, pt.y, Math.exp(-e.deltaY * 0.0016));
    } else {
      view.tx -= e.shiftKey ? e.deltaY : e.deltaX;
      view.ty -= e.shiftKey ? 0 : e.deltaY;
      clampPan(); render();
    }
  }, { passive: false });
  canvas.addEventListener("dblclick", function (e) {
    var pt = canvasPoint(e), p = toImage(pt.x, pt.y);
    var hit = C.topmostAt(doc.items, p.x, p.y, 10 / view.scale);
    if (hit && hit.type === "text") {
      selectedId = hit.id;
      openTextBox({ x: hit.x, y: hit.y }, hit);
    }
  });
  /* overview strip: click/drag jumps */
  var miniDrag = false;
  function miniJump(e) {
    var r = mini.getBoundingClientRect();
    var scale = Number(mini.dataset.sceneScale || 0);
    if (!scale) return;
    var sx = (e.clientX - r.left - Number(mini.dataset.ox || 0)) / scale;
    var sy = (e.clientY - r.top - Number(mini.dataset.oy || 0)) / scale;
    centerOnScene(sx, sy);
  }
  mini.addEventListener("pointerdown", function (e) {
    miniDrag = true;
    try { mini.setPointerCapture(e.pointerId); } catch (err) {}
    miniJump(e);
  });
  mini.addEventListener("pointermove", function (e) {
    if (miniDrag) miniJump(e);
  });
  mini.addEventListener("pointerup", function () { miniDrag = false; });
  mini.addEventListener("keydown", function (e) {
    var lay = layout(), step = lay.H * 0.12;
    var vx = (-view.tx + stageSize().w / 2) / view.scale;
    var vy = (-view.ty + stageSize().h / 2) / view.scale;
    if (e.key === "ArrowDown") { centerOnScene(vx, vy + step); e.preventDefault(); }
    if (e.key === "ArrowUp") { centerOnScene(vx, vy - step); e.preventDefault(); }
  });

  /* ---------- text box ---------- */
  function openTextBox(p, existing) {
    closeTextBox(false);
    var at = toScreen(p.x, p.y);
    var ta = document.createElement("textarea");
    ta.className = "ed-textbox";
    ta.rows = 2;
    ta.setAttribute("aria-label", "Annotation text. Enter to place, " +
      "Shift Enter for a new line, Escape to cancel.");
    ta.placeholder = "Type, then Enter";
    var size = existing ? existing.size : C.textSizeFor(imgW, textStep);
    ta.style.left = Math.max(4, Math.min(at.x, stage.clientWidth - 190)) + "px";
    ta.style.top = Math.max(4, Math.min(at.y, stage.clientHeight - 90)) + "px";
    ta.style.fontSize = C.clamp(size * view.scale, 14, 42) + "px";
    ta.value = existing ? existing.text : "";
    stage.appendChild(ta);
    textEdit = { el: ta, x: p.x, y: p.y, existingId: existing && existing.id,
                 size: size };
    ta.focus();
    ta.select();
    requestAnimationFrame(function () {
      if (textEdit && textEdit.el === ta &&
          document.activeElement !== ta) { ta.focus(); ta.select(); }
    });
    ta.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault(); closeTextBox(true);
      } else if (e.key === "Escape") {
        e.preventDefault(); closeTextBox(false);
      }
    });
    ta.addEventListener("blur", function () {
      if (textEdit && textEdit.el === ta) closeTextBox(true);
    });
  }
  function closeTextBox(commitIt) {
    if (!textEdit) return;
    var edit = textEdit;
    textEdit = null;
    var text = edit.el.value.replace(/\s+$/, "");
    edit.el.remove();
    if (!commitIt) { render(); return; }
    if (edit.existingId) {
      mutate(function () {
        if (!text.trim()) {
          doc.items = doc.items.filter(function (it) {
            return it.id !== edit.existingId;
          });
          if (selectedId === edit.existingId) selectedId = null;
        } else {
          doc.items.forEach(function (it) {
            if (it.id === edit.existingId) it.text = text;
          });
        }
      });
      status(text.trim() ? "Text updated." : "Text removed.");
    } else if (text.trim()) {
      var item = { id: "it" + (++seq) + "-" + Date.now().toString(36),
                   type: "text", x: edit.x, y: edit.y, text: text,
                   color: color, size: edit.size };
      mutate(function () { doc.items.push(item); });
      selectedId = item.id;
      syncChrome(); render();
      status("Text placed. Double-click it (or select + Enter) to edit.");
    }
    canvas.focus({ preventScroll: true });
  }

  /* ---------- actions ---------- */
  function doUndo() {
    var next = C.undo(hist);
    if (!next) return;
    doc = next;
    if (!selected()) selectedId = null;
    cropDraft = null; cropPending = false;
    miniThumb = null;
    syncCropInputs(); syncChrome(); render(); scheduleSave();
    status("Undone.");
  }
  function doRedo() {
    var next = C.redo(hist);
    if (!next) return;
    doc = next;
    if (!selected()) selectedId = null;
    cropDraft = null; cropPending = false;
    miniThumb = null;
    syncCropInputs(); syncChrome(); render(); scheduleSave();
    status("Redone.");
  }
  function deleteSelected() {
    var it = selected();
    if (!it) return;
    mutate(function () {
      doc.items = doc.items.filter(function (x) { return x.id !== it.id; });
    });
    selectedId = null;
    syncChrome(); render();
    status("Deleted " + it.type + ". Undo brings it back.");
  }
  function duplicateSelected() {
    var it = selected();
    if (!it) return;
    var copy = C.clampMove(
      C.translate(it, Math.round(imgW * 0.02) + 8,
                      Math.round(imgW * 0.02) + 8), imgW, imgH);
    copy.id = "it" + (++seq) + "-" + Date.now().toString(36);
    if (copy.type === "pin") copy.n = C.nextPinNumber(doc.items);
    mutate(function () { doc.items.push(copy); });
    selectedId = copy.id;
    syncChrome(); render();
    status("Duplicated " + it.type + ".");
  }
  function applyCrop(rect) {
    var clamped = C.clampCrop(rect, imgW, imgH);
    if (!clamped) {
      status("That crop is too small or covers the whole image — " +
             "nothing changed.");
      return false;
    }
    mutate(function () { doc.crop = clamped; });
    cropDraft = null; cropPending = false;
    miniThumb = null;
    syncCropInputs(clamped);
    fitView("open");
    syncChrome();
    status("Cropped to " + clamped.w + "×" + clamped.h + "px. " +
      "Annotations outside the crop are hidden, not deleted; " +
      "Reset crop brings the full image back." +
      (cap && cap.kind === "full-page"
        ? " A device mockup can now be added explicitly." : ""));
    return true;
  }
  $("edUndo").addEventListener("click", doUndo);
  $("edRedo").addEventListener("click", doRedo);
  $("edDelete").addEventListener("click", deleteSelected);
  $("edDup").addEventListener("click", duplicateSelected);
  $("edColorPick").addEventListener("input", function (e) {
    setColor(e.target.value, false);
  });
  $("edColorPick").addEventListener("change", function (e) {
    setColor(e.target.value, true);
  });
  $("edCropApply").addEventListener("click", function () {
    applyCrop({ x: Number($("edCropX").value), y: Number($("edCropY").value),
                w: Number($("edCropW").value), h: Number($("edCropH").value) });
  });
  $("edCropCancel").addEventListener("click", function () {
    cropDraft = null; cropPending = false;
    syncChrome(); render();
    status("Crop cancelled.");
  });
  $("edCropReset").addEventListener("click", function () {
    var clearedMockup = cap && cap.kind === "full-page" &&
                        doc.mockup !== "none";
    mutate(function () {
      doc.crop = null;
      if (clearedMockup) doc.mockup = "none";
    });
    cropDraft = null; cropPending = false;
    miniThumb = null;
    syncCropInputs();
    fitView("open");
    syncChrome();
    status("Crop reset — full image again." +
      (clearedMockup
        ? " Mockup removed: full-page stays plain until cropped." : ""));
  });
  $("edMockup").addEventListener("change", function (e) {
    var next = e.target.value;
    var allow = C.mockupAllowed(cap && cap.kind, doc);
    if (next !== "none" && !allow.ok) {
      e.target.value = doc.mockup;
      status(allow.reason);
      return;
    }
    mutate(function () { doc.mockup = next; });
    miniThumb = null;
    fitView("open");
    syncChrome();
    status(next === "none" ? "Plain export, no mockup."
      : "Device mockup added explicitly (" + next +
        "). Choose Plain to remove it.");
  });
  $("edZoomIn").addEventListener("click", function () {
    var s = stageSize(); zoomAt(s.w / 2, s.h / 2, 1.3);
  });
  $("edZoomOut").addEventListener("click", function () {
    var s = stageSize(); zoomAt(s.w / 2, s.h / 2, 1 / 1.3);
  });
  $("edZoomLabel").addEventListener("click", function () { fitView("width"); });
  $("edFit").addEventListener("click", function () { fitView("whole"); });
  $("edActual").addEventListener("click", function () {
    var s = stageSize();
    zoomAt(s.w / 2, s.h / 2, 1 / view.scale);
  });

  /* ---------- keyboard ---------- */
  section.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName) || "";
    var typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) doRedo(); else doUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault(); doRedo(); return;
    }
    if (typing) return;
    if (e.key === " " && e.target === canvas) {
      spaceDown = true; syncChrome(); e.preventDefault(); return;
    }
    if (e.key === "Escape") {
      if (cropPending || cropDraft) {
        cropDraft = null; cropPending = false;
        syncChrome(); render(); status("Crop cancelled.");
      } else if (selectedId) {
        selectedId = null; syncChrome(); render();
      }
      return;
    }
    if (e.key === "Enter" && cropPending) {
      e.preventDefault(); applyCrop(cropDraft); return;
    }
    var s = stageSize();
    switch (e.key) {
      case "Delete": case "Backspace":
        if (selected()) { e.preventDefault(); deleteSelected(); } return;
      case "Enter": {
        var it = selected();
        if (it && it.type === "text") {
          e.preventDefault();
          openTextBox({ x: it.x, y: it.y }, it);
        }
        return;
      }
      case "[": case "]": {
        if (!doc.items.length) return;
        e.preventDefault();
        var idx = doc.items.findIndex(function (x) {
          return x.id === selectedId;
        });
        idx = e.key === "]"
          ? (idx + 1) % doc.items.length
          : (idx - 1 + doc.items.length) % doc.items.length;
        selectedId = doc.items[idx].id;
        setTool("select");
        syncChrome(); render();
        status("Selected " + doc.items[idx].type + " " + (idx + 1) +
               " of " + doc.items.length + ".");
        return;
      }
      case "+": case "=": zoomAt(s.w / 2, s.h / 2, 1.3); return;
      case "-": case "_": zoomAt(s.w / 2, s.h / 2, 1 / 1.3); return;
      case "0": fitView("whole"); return;
      case "1": zoomAt(s.w / 2, s.h / 2, 1 / view.scale); return;
      case "PageDown":
        view.ty -= s.h * 0.85; clampPan(); render(); e.preventDefault();
        return;
      case "PageUp":
        view.ty += s.h * 0.85; clampPan(); render(); e.preventDefault();
        return;
    }
    if (e.key.indexOf("Arrow") === 0) {
      var sel = selected();
      var step = Math.max(1, Math.round(4 / view.scale)) *
                 (e.shiftKey ? 10 : 1);
      var dx = e.key === "ArrowLeft" ? -step :
               e.key === "ArrowRight" ? step : 0;
      var dy = e.key === "ArrowUp" ? -step :
               e.key === "ArrowDown" ? step : 0;
      e.preventDefault();
      if (sel) {
        if (!arrowBurstBefore) arrowBurstBefore = snapshot();
        var moved = C.clampMove(C.translate(sel, dx, dy), imgW, imgH);
        doc.items = doc.items.map(function (x) {
          return x.id === sel.id ? moved : x;
        });
        render();
        clearTimeout(arrowBurstTimer);
        arrowBurstTimer = setTimeout(function () {
          if (arrowBurstBefore) {
            pushHistory(arrowBurstBefore);
            arrowBurstBefore = null;
          }
        }, 600);
      } else {
        view.tx -= dx * view.scale * 4;
        view.ty -= dy * view.scale * 4;
        clampPan(); render();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var key = e.key.toLowerCase();
    if (key === "w") { fitView("width"); return; }
    var found = C.TOOLS.filter(function (t) { return t.key === key; })[0];
    if (found) setTool(found.id);
  });
  section.addEventListener("keyup", function (e) {
    if (e.key === " ") { spaceDown = false; syncChrome(); }
  });

  /* ---------- export ---------- */
  function renderSlice(sliceY, sliceH, plan) {
    var lay = layout();
    var c = document.createElement("canvas");
    c.width = plan.width;
    c.height = Math.max(1, Math.round(sliceH * plan.scale));
    var g = c.getContext("2d");
    g.scale(plan.scale, plan.scale);
    g.translate(0, -sliceY);
    drawScene(g, { x: 0, y: sliceY, w: lay.W, h: sliceH }, true);
    return c;
  }
  function canvasBlob(c, type, quality) {
    return new Promise(function (resolve, reject) {
      c.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error("Export failed — the image may be " +
          "too large for this browser. Crop, then export again."));
      }, type, quality);
    });
  }
  function nextFrame() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () { setTimeout(resolve, 0); });
    });
  }
  /* format: png | jpg | pdf. Returns {blob, filename, width,
     height, downscaled, pages}. Flattening a tall capture takes
     a moment and real memory — callers show status first. */
  function exportBlob(format) {
    var lay = layout();
    var plan = C.exportPlan(lay.W, lay.H);
    var filename = C.editedFilename(cap && cap.filename, format);
    if (format === "pdf") {
      var slices = C.pdfSlices(lay.W, lay.H);
      var pages = [];
      var chain = Promise.resolve();
      slices.forEach(function (slice) {
        chain = chain.then(function () {
          var c = renderSlice(slice.y, slice.h, plan);
          return canvasBlob(c, "image/jpeg", 0.92)
            .then(function (blob) { return blob.arrayBuffer(); })
            .then(function (buf) {
              pages.push({ jpeg: new Uint8Array(buf),
                           w: c.width, h: c.height });
            });
        });
      });
      return chain.then(function () {
        return { blob: new Blob([C.buildPdf(pages)],
                  { type: "application/pdf" }),
                 filename: filename, width: plan.width,
                 height: plan.height, downscaled: plan.downscaled,
                 pages: pages.length };
      });
    }
    var c = renderSlice(0, lay.H, plan);
    return canvasBlob(c, format === "jpg" ? "image/jpeg" : "image/png",
                      format === "jpg" ? 0.92 : undefined)
      .then(function (blob) {
        return { blob: blob, filename: filename, width: plan.width,
                 height: plan.height, downscaled: plan.downscaled,
                 pages: 1 };
      });
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function setExportBusy(busy) {
    exporting = busy;
    ["edPng", "edJpg", "edPdf", "edCopy", "edShare", "edDownloadTop"].forEach(function (id) {
      $(id).disabled = busy;
    });
    if (!busy) syncShare();
  }
  function syncShare() {
    var btn = $("edShare");
    var supported = !!(navigator.share && navigator.canShare);
    btn.disabled = exporting || !supported;
    btn.title = supported
      ? "Share the edited PNG"
      : "Sharing is not supported in this browser — download or copy instead";
  }
  function runExport(format, action) {
    if (exporting || !img) return;
    setExportBusy(true);
    status("Flattening edited " + format.toUpperCase() + " locally" +
      (imgH > 6000 ? " — a tall capture can take a few seconds…" : "…"));
    nextFrame()
      .then(function () { return exportBlob(format); })
      .then(function (out) {
        var note = out.width + "×" + out.height + "px" +
          (out.pages > 1 ? ", " + out.pages + " pages" : "") +
          (out.downscaled
            ? " (scaled to fit browser canvas limits)" : "");
        if (action === "download") {
          downloadBlob(out.blob, out.filename);
          status("Downloaded " + out.filename + " (" + note + "). " +
                 "The original is unchanged.");
        } else if (action === "copy") {
          return navigator.clipboard.write(
            [new ClipboardItem({ "image/png": out.blob })])
            .then(function () {
              status("Edited image copied (" + note + ").");
            });
        } else if (action === "share") {
          var file = new File([out.blob], out.filename,
                              { type: out.blob.type });
          if (!navigator.canShare({ files: [file] }))
            throw new Error("share-unsupported");
          return navigator.share({ files: [file],
            title: "Everywidth capture (edited)" })
            .then(function () { status("Shared " + out.filename + "."); });
        }
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") {
          status("Share cancelled — nothing was sent.");
        } else if (action === "copy") {
          status("Copy failed in this browser — download the edited PNG.");
        } else if (action === "share") {
          status("Sharing is not available here — download or copy instead.");
        } else {
          status((err && err.message) || "Export failed.");
        }
      })
      .then(function () { setExportBusy(false); });
  }
  $("edPng").addEventListener("click", function () {
    runExport("png", "download");
  });
  $("edDownloadTop").addEventListener("click", function () {
    runExport("png", "download");
  });
  $("edJpg").addEventListener("click", function () {
    runExport("jpg", "download");
  });
  $("edPdf").addEventListener("click", function () {
    runExport("pdf", "download");
  });
  $("edCopy").addEventListener("click", function () {
    runExport("png", "copy");
  });
  $("edShare").addEventListener("click", function () {
    runExport("png", "share");
  });
  $("edClose").addEventListener("click", function () { close(true); });
  /* Explicit discard: clear the in-memory doc too, so reopening
     after discarding from the closed capture page cannot resurrect
     edits. notify=false when capture.js already cleared storage. */
  function discardEdits(notify) {
    discarded = true;
    clearTimeout(saveTimer);
    hist = C.makeHistory();
    doc = hist.present;
    selectedId = null; draft = null; cropDraft = null;
    cropPending = false; miniThumb = null;
    if (notify) onDiscard(cap && cap.id);
    syncCropInputs(); syncChrome(); render();
    paintSaved();
    status("Edits discarded — back to the original capture.");
    discarded = false;
  }
  $("edDiscard").addEventListener("click", function () {
    if (!C.isDirty(doc)) return;
    if (!window.confirm(
      "Discard edits? Your annotations, crop and mockup choice for " +
      "this capture will be removed. The original capture is " +
      "unchanged. This cannot be undone.")) return;
    discardEdits(true);
  });

  /* ---------- open / close / reset ---------- */
  function open(nextCap, savedBundle) {
    if (!nextCap || !nextCap.dataUrl) return;
    if (cap && cap.id === nextCap.id && img) {
      isOpen = true;
      section.hidden = false;
      paintSaved();
      onToggle(true);
      fitView("open");
      canvas.focus({ preventScroll: true });
      return;
    }
    cap = nextCap;
    /* Restore the saved doc for THIS capture only. */
    var bundle = C.parseDocBundle(savedBundle, nextCap.id);
    hist = C.historyFromBundle(bundle);
    doc = hist.present;
    discarded = false;
    selectedId = null; draft = null; cropDraft = null;
    cropPending = false; blurCache.clear(); miniThumb = null;
    setTool("select");
    var image = new Image();
    image.onload = function () {
      img = image;
      imgW = image.naturalWidth;
      imgH = image.naturalHeight;
      isOpen = true;
      section.hidden = false;
      onToggle(true);
      syncCropInputs();
      syncChrome();
      syncShare();
      fitView("open");
      var restored = C.isDirty(doc);
      paintSaved();
      status(restored
        ? "Edits restored — Save & close (⌘S / Ctrl+S) keeps them " +
          "saved. Discard edits is the only way to remove them."
        : cap.kind === "full-page"
          ? "Editing the full-page capture (" + imgW + "×" + imgH +
            "px) — plain by default. Pan with the overview strip, " +
            "PageDown, or Space-drag; crop first if you want a mockup. " +
            "Edits save automatically — Save & close (⌘S / Ctrl+S) " +
            "when done."
          : "Editing the visible-area capture (" + imgW + "×" + imgH +
            "px). Plain unless you choose a device mockup below. " +
            "Edits save automatically — Save & close (⌘S / Ctrl+S) " +
            "when done.");
      canvas.focus({ preventScroll: true });
    };
    image.onerror = function () {
      status("That capture image could not be loaded for editing. " +
             "The original download above still works.");
      section.hidden = false;
      isOpen = true;
      onToggle(true);
    };
    image.src = nextCap.dataUrl;
  }
  function close(focusBack) {
    /* Save & close SAVES — commit any open text, flush the doc, and the
       capture page swaps its preview/download/copy to the edited
       composite. Never a discard prompt here. */
    closeTextBox(true);
    flushSave();
    isOpen = false;
    section.hidden = true;
    onToggle(false);
    if (focusBack) {
      var btn = document.getElementById("editBtn");
      if (btn) btn.focus({ preventScroll: true });
    }
  }
  function reset() {
    /* A new/replaced/failed capture: edits belonged to the old
       image and must never ride onto a different website. The
       saved doc is keyed by the old capture id and capture.js
       clears it; nothing here saves onto the new capture. */
    clearTimeout(saveTimer);
    closeTextBox(false);
    cap = null; img = null; imgW = 0; imgH = 0;
    hist = C.makeHistory();
    doc = hist.present;
    selectedId = null; draft = null; cropDraft = null;
    cropPending = false; blurCache.clear(); miniThumb = null;
    isOpen = false;
    section.hidden = true;
    /* "reset", not a save-close: capture.js must not re-flatten the
       edited preview (which would restore this doc via ensureLoaded)
       for a capture that has just been replaced. */
    onToggle(false, "reset");
  }
  if (window.ResizeObserver) {
    var resizeTimer = 0;
    new ResizeObserver(function () {
      if (!isOpen) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 60);
    }).observe(stage);
  }
  window.addEventListener("resize", function () { if (isOpen) render(); });

  /* Load capture + saved doc without opening the UI, so the closed
     capture page can flatten the edited composite on demand for its
     preview / Download / Copy / Share. */
  function ensureLoaded(nextCap, savedBundle) {
    return new Promise(function (resolve, reject) {
      if (!nextCap || !nextCap.dataUrl) {
        reject(new Error("No capture to edit."));
        return;
      }
      if (cap && cap.id === nextCap.id && img) {
        if (!isOpen) {
          var bundle = C.parseDocBundle(savedBundle, nextCap.id);
          if (bundle &&
              JSON.stringify(bundle.doc) !== JSON.stringify(doc)) {
            hist = C.historyFromBundle(bundle);
            doc = hist.present;
            miniThumb = null;
          }
        }
        resolve();
        return;
      }
      cap = nextCap;
      hist = C.historyFromBundle(C.parseDocBundle(savedBundle, nextCap.id));
      doc = hist.present;
      discarded = false;
      selectedId = null; draft = null; cropDraft = null;
      cropPending = false; blurCache.clear(); miniThumb = null;
      var image = new Image();
      image.onload = function () {
        img = image;
        imgW = image.naturalWidth;
        imgH = image.naturalHeight;
        resolve();
      };
      image.onerror = function () {
        reject(new Error("That capture image could not be loaded."));
      };
      image.src = nextCap.dataUrl;
    });
  }
  function previewBlob(nextCap, savedBundle) {
    return ensureLoaded(nextCap, savedBundle).then(function () {
      var lay = layout();
      var scale = Math.min(1, 8192 / Math.max(lay.W, lay.H),
        Math.sqrt(16000000 / Math.max(1, lay.W * lay.H)));
      var plan = { scale: scale,
        width: Math.max(1, Math.round(lay.W * scale)),
        height: Math.max(1, Math.round(lay.H * scale)) };
      return canvasBlob(renderSlice(0, lay.H, plan), "image/png");
    });
  }
  function exportFor(nextCap, savedBundle, format) {
    return ensureLoaded(nextCap, savedBundle).then(function () {
      return exportBlob(format || "png");
    });
  }
  window.addEventListener("beforeunload", flushSave);
  /* ⌘S / Ctrl+S = Save & close while the editor is open. Capture
     phase on window so it fires wherever focus is — canvas, toolbar,
     capture top bar, or mid-typing in a label/crop field (the text
     box stopPropagation()s its own keydowns) — and always
     preventDefaults the browser's Save page dialog. Closed editor:
     the shortcut is left alone. */
  window.addEventListener("keydown", function (e) {
    if (!isOpen) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey &&
        e.key && e.key.toLowerCase() === "s") {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) close(true);
    }
  }, true);

  window.EwEditor = {
    init: function (hooks) {
      if (hooks && hooks.onToggle) onToggle = hooks.onToggle;
      if (hooks && hooks.onDocChange) onDocChange = hooks.onDocChange;
      if (hooks && hooks.onDiscard) onDiscard = hooks.onDiscard;
      if (hooks && hooks.onDirty) onDirty = hooks.onDirty;
    },
    previewBlob: previewBlob,
    exportFor: exportFor,
    flushSave: flushSave,
    discard: function () { discardEdits(false); },
    open: open,
    close: close,
    reset: reset,
    isOpen: function () { return isOpen; },
    exportBlob: exportBlob,
    getState: function () {
      return { open: isOpen, tool: tool, imgW: imgW, imgH: imgH,
               doc: C.clone(doc), selectedId: selectedId,
               view: { scale: view.scale, tx: view.tx, ty: view.ty },
               canUndo: !!hist.past.length, canRedo: !!hist.future.length,
               dirty: C.isDirty(doc),
               bundle: currentBundle(),
               mockupAllowed: C.mockupAllowed(cap && cap.kind, doc) };
    }
  };
})();
