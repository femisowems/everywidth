/* Everywidth capture editor core (v0.3.8, issue #74; doc persistence v0.3.10) — pure
   geometry/history/export helpers for the local screenshot editor.
   No chrome.* calls, no DOM, no network: editor.js owns rendering
   and input, tests/editor.test.js exercises this exact math under
   Node. All annotation coordinates are ORIGINAL image pixels, so a
   2178×16384 full-page capture is edited as vectors over the image
   and only flattened once, at export. */
(function (root) {
  "use strict";

  var MAX_EXPORT_DIM = 16384;      /* safe canvas dimension, as capture */
  var MAX_EXPORT_AREA = 67108864;  /* 64M px: bounds flatten memory */
  var HISTORY_CAP = 60;

  var TOOLS = [
    { id: "select",    label: "Select",    key: "v" },
    { id: "pan",       label: "Pan",       key: "g" },
    { id: "crop",      label: "Crop",      key: "c" },
    { id: "text",      label: "Text",      key: "t" },
    { id: "rect",      label: "Rectangle", key: "r" },
    { id: "ellipse",   label: "Circle",    key: "e" },
    { id: "line",      label: "Line",      key: "l" },
    { id: "arrow",     label: "Arrow",     key: "a" },
    { id: "highlight", label: "Highlight", key: "h" },
    { id: "blur",      label: "Blur",      key: "b" },
    { id: "redact",    label: "Redact",    key: "x" },
    { id: "pin",       label: "Pin",       key: "n" },
    { id: "freehand",  label: "Draw",      key: "d" }
  ];
  var MOCKUPS = [
    { id: "none",    label: "Plain (no mockup)" },
    { id: "phone",   label: "Phone frame" },
    { id: "tablet",  label: "Tablet frame" },
    { id: "laptop",  label: "Laptop frame" },
    { id: "browser", label: "Browser frame" }
  ];
  var COLORS = ["#d92d20", "#6d28d9", "#175cd3", "#067647",
                "#b54708", "#17141f", "#ffffff", "#fdb022"];
  /* Stroke / text sizes are chosen relative to image width so a
     mark looks the same on a 800px visible shot and a 2178px
     full-page stitch; the stored item keeps absolute image px. */
  var STROKE_STEPS = [0.5, 1, 1.8, 3];        /* S M L XL multipliers */
  var TEXT_STEPS = [0.75, 1, 1.5, 2.2];

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function num(v, fallback) {
    v = Number(v);
    return isFinite(v) ? v : fallback;
  }
  function baseStroke(imageW) {
    return clamp(Math.round(num(imageW, 1000) / 360), 2, 14);
  }
  function strokeFor(imageW, step) {
    return Math.max(1, Math.round(baseStroke(imageW) *
      STROKE_STEPS[clamp(step | 0, 0, STROKE_STEPS.length - 1)]));
  }
  function textSizeFor(imageW, step) {
    var base = clamp(Math.round(num(imageW, 1000) / 42), 16, 72);
    return Math.round(base *
      TEXT_STEPS[clamp(step | 0, 0, TEXT_STEPS.length - 1)]);
  }
  /* Pin radius follows text size so numbers stay legible. */
  function pinRadiusFor(imageW, step) {
    return Math.round(textSizeFor(imageW, step) * 0.85);
  }
  /* Pixelate block for blur: strong enough that text under it is
     not recoverable from the flattened export, scaled to the
     region so small redactions still blur. */
  function blurBlock(w, h) {
    return clamp(Math.round(Math.min(Math.abs(w), Math.abs(h)) / 5), 10, 72);
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  /* ---- document state + history ---- */
  function emptyDoc() { return { crop: null, items: [], mockup: "none" }; }
  function makeHistory(doc) {
    return { past: [], present: clone(doc || emptyDoc()), future: [] };
  }
  function commit(hist, doc) {
    hist.past.push(clone(hist.present));
    if (hist.past.length > HISTORY_CAP) hist.past.shift();
    hist.present = clone(doc);
    hist.future = [];
    return hist.present;
  }
  function undo(hist) {
    if (!hist.past.length) return null;
    hist.future.unshift(clone(hist.present));
    hist.present = hist.past.pop();
    return hist.present;
  }
  function redo(hist) {
    if (!hist.future.length) return null;
    hist.past.push(clone(hist.present));
    hist.present = hist.future.shift();
    return hist.present;
  }
  function isDirty(doc) {
    return !!(doc && (doc.crop || doc.items.length ||
      (doc.mockup && doc.mockup !== "none")));
  }
  function nextPinNumber(items) {
    var max = 0;
    (items || []).forEach(function (it) {
      if (it.type === "pin") max = Math.max(max, it.n || 0);
    });
    return max + 1; /* deleting a pin never renumbers the rest */
  }


  /* ---- editor-doc persistence (v0.3.10) ----
     Closing the editor SAVES. The persisted unit is this vector doc
     (annotations + crop + mockup + undo history) as small JSON bound
     to one capture id — never a rendered image, so a 2606x16384
     full-page capture cannot blow chrome.storage.session quota.
     The composite is flattened on demand from the doc. A doc bound
     to a different capture id is refused: edits never ride onto a
     replaced capture. Explicit Discard edits is the only removal. */
  var DOC_MAX_BYTES = 450000;
  var ITEM_TYPES = ["rect", "ellipse", "line", "arrow", "highlight",
    "blur", "redact", "pin", "text", "freehand"];
  function docStorageKey(captureId) {
    return "ewEditorDoc:" + String(captureId || "");
  }
  function finiteIn(v, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback || 0;
    return Math.max(-200000, Math.min(200000, n));
  }
  function sanitizeItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (ITEM_TYPES.indexOf(raw.type) < 0) return null;
    if (typeof raw.id !== "string" || !raw.id) return null;
    var it = { id: raw.id.slice(0, 64), type: raw.type };
    ["x", "y", "w", "h", "x1", "y1", "x2", "y2", "stroke", "size", "r", "n"]
      .forEach(function (k) {
        if (raw[k] !== undefined) it[k] = finiteIn(raw[k], 0);
      });
    if (typeof raw.color === "string" && raw.color.length <= 32)
      it.color = raw.color;
    if (raw.type === "text")
      it.text = String(raw.text || "").slice(0, 2000);
    if (raw.type === "freehand") {
      if (!Array.isArray(raw.points)) return null;
      it.points = raw.points.slice(0, 5000).filter(function (pt) {
        return Array.isArray(pt) && pt.length >= 2;
      }).map(function (pt) { return [finiteIn(pt[0]), finiteIn(pt[1])]; });
      if (!it.points.length) return null;
    }
    return it;
  }
  function sanitizeDoc(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items))
      return null;
    var crop = null;
    if (raw.crop && typeof raw.crop === "object") {
      var c = { x: finiteIn(raw.crop.x), y: finiteIn(raw.crop.y),
                w: finiteIn(raw.crop.w), h: finiteIn(raw.crop.h) };
      if (c.w >= 8 && c.h >= 8) crop = c;
    }
    var mockup = MOCKUPS.some(function (m) { return m.id === raw.mockup; })
      ? raw.mockup : "none";
    return {
      crop: crop,
      items: raw.items.slice(0, 500).map(sanitizeItem)
        .filter(function (it) { return !!it; }),
      mockup: mockup
    };
  }
  function makeDocBundle(captureId, hist, updatedAt) {
    return {
      v: 1,
      captureId: String(captureId || ""),
      doc: clone(hist.present),
      past: clone(hist.past.slice(-20)),
      future: clone(hist.future.slice(0, 20)),
      updatedAt: updatedAt || Date.now()
    };
  }
  function parseDocBundle(raw, expectedCaptureId) {
    var value = raw;
    if (typeof raw === "string") {
      try { value = JSON.parse(raw); } catch (e) { return null; }
    }
    if (!value || typeof value !== "object") return null;
    if (value.v !== 1 || value.captureId !== String(expectedCaptureId || ""))
      return null;
    var doc = sanitizeDoc(value.doc);
    if (!doc) return null;
    function cleanList(list, fromEnd) {
      if (!Array.isArray(list)) return [];
      var slice = fromEnd ? list.slice(-20) : list.slice(0, 20);
      return slice.map(sanitizeDoc).filter(function (d) { return !!d; });
    }
    return {
      v: 1,
      captureId: value.captureId,
      doc: doc,
      past: cleanList(value.past, true),
      future: cleanList(value.future, false),
      updatedAt: finiteIn(value.updatedAt, 0)
    };
  }
  /* Trim undo history (oldest first) to fit the storage budget; the
     present doc is never trimmed. */
  function fitDocBundle(bundle, maxBytes) {
    var limit = maxBytes || DOC_MAX_BYTES;
    var fitted = clone(bundle);
    fitted.past = (fitted.past || []).slice(-20);
    fitted.future = (fitted.future || []).slice(0, 20);
    while (JSON.stringify(fitted).length > limit &&
           (fitted.past.length || fitted.future.length)) {
      if (fitted.past.length) fitted.past.shift();
      else fitted.future.pop();
    }
    return fitted;
  }
  function bundleHasEdits(bundle) {
    return !!(bundle && isDirty(bundle.doc));
  }
  function historyFromBundle(bundle) {
    if (!bundle) return makeHistory();
    return {
      past: clone(bundle.past || []),
      present: clone(bundle.doc),
      future: clone(bundle.future || [])
    };
  }

  /* ---- geometry ---- */
  function normRect(x1, y1, x2, y2) {
    return { x: Math.min(x1, x2), y: Math.min(y1, y2),
             w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }
  /* Clamp a crop inside the image; null when it is too small to
     mean anything (a stray click is not a crop). */
  function clampCrop(rect, imageW, imageH) {
    if (!rect) return null;
    var x = clamp(Math.round(rect.x), 0, Math.max(0, imageW - 8));
    var y = clamp(Math.round(rect.y), 0, Math.max(0, imageH - 8));
    var w = clamp(Math.round(rect.w), 0, imageW - x);
    var h = clamp(Math.round(rect.h), 0, imageH - y);
    if (w < 8 || h < 8) return null;
    if (x === 0 && y === 0 && w >= imageW && h >= imageH) return null;
    return { x: x, y: y, w: w, h: h };
  }
  function viewRect(doc, imageW, imageH) {
    return (doc && doc.crop) || { x: 0, y: 0, w: imageW, h: imageH };
  }
  function boundsOf(it) {
    if (!it) return null;
    switch (it.type) {
      case "rect": case "ellipse": case "highlight":
      case "blur": case "redact":
        return normRect(it.x, it.y, it.x + it.w, it.y + it.h);
      case "line": case "arrow":
        return normRect(it.x1, it.y1, it.x2, it.y2);
      case "pin": {
        var r = it.r || 24;
        return { x: it.x - r, y: it.y - r, w: r * 2, h: r * 2 };
      }
      case "text": {
        var lines = String(it.text || "").split("\n");
        var longest = lines.reduce(function (m, s) {
          return Math.max(m, s.length); }, 1);
        return { x: it.x, y: it.y,
                 w: Math.max(20, longest * (it.size || 32) * 0.58),
                 h: Math.max(1, lines.length) * (it.size || 32) * 1.25 };
      }
      case "freehand": {
        if (!it.points || !it.points.length) return null;
        var xs = it.points.map(function (p) { return p[0]; });
        var ys = it.points.map(function (p) { return p[1]; });
        var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
        return { x: x0, y: y0,
                 w: Math.max.apply(null, xs) - x0,
                 h: Math.max.apply(null, ys) - y0 };
      }
      default: return null;
    }
  }
  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 ? clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1) : 0;
    var cx = x1 + t * dx, cy = y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
  }
  /* Hit test in image px; `tol` is the pointer tolerance already
     converted from screen px, so thin lines stay grabbable at
     fit-zoom on a tall capture. Filled tools (highlight/blur/
     redact/pin/text) hit anywhere inside; outline tools hit near
     their stroke, so clicking inside a big rectangle still
     selects what is under it. */
  function hitTest(it, x, y, tol) {
    tol = Math.max(2, num(tol, 6));
    var b = boundsOf(it);
    if (!b) return false;
    var pad = tol + (it.stroke || 0) / 2;
    if (x < b.x - pad || x > b.x + b.w + pad ||
        y < b.y - pad || y > b.y + b.h + pad) return false;
    switch (it.type) {
      case "highlight": case "blur": case "redact":
      case "text": case "pin":
        return true;
      case "rect": {
        var nearX = Math.abs(x - b.x) <= pad ||
                    Math.abs(x - (b.x + b.w)) <= pad;
        var nearY = Math.abs(y - b.y) <= pad ||
                    Math.abs(y - (b.y + b.h)) <= pad;
        return nearX || nearY;
      }
      case "ellipse": {
        var rx = Math.max(1, b.w / 2), ry = Math.max(1, b.h / 2);
        var nx = (x - (b.x + rx)) / rx, ny = (y - (b.y + ry)) / ry;
        var d = Math.sqrt(nx * nx + ny * ny);
        return Math.abs(d - 1) * Math.min(rx, ry) <= pad + 2;
      }
      case "line": case "arrow":
        return distToSegment(x, y, it.x1, it.y1, it.x2, it.y2) <= pad + 2;
      case "freehand": {
        for (var i = 1; i < it.points.length; i++)
          if (distToSegment(x, y, it.points[i - 1][0], it.points[i - 1][1],
              it.points[i][0], it.points[i][1]) <= pad + 2) return true;
        return it.points.length === 1 &&
          Math.hypot(x - it.points[0][0], y - it.points[0][1]) <= pad + 2;
      }
      default: return false;
    }
  }
  function topmostAt(items, x, y, tol) {
    for (var i = items.length - 1; i >= 0; i--)
      if (hitTest(items[i], x, y, tol)) return items[i];
    return null;
  }
  function translate(it, dx, dy) {
    var c = clone(it);
    if (c.type === "line" || c.type === "arrow") {
      c.x1 += dx; c.y1 += dy; c.x2 += dx; c.y2 += dy;
    } else if (c.type === "freehand") {
      c.points = c.points.map(function (p) { return [p[0] + dx, p[1] + dy]; });
    } else { c.x += dx; c.y += dy; }
    return c;
  }
  /* Keep a moved item at least partly on the image so it can
     never be dragged somewhere unrecoverable. */
  function clampMove(it, imageW, imageH) {
    var b = boundsOf(it);
    if (!b) return it;
    var dx = 0, dy = 0, keep = Math.min(24, Math.max(4, b.w / 4));
    if (b.x + b.w < keep) dx = keep - (b.x + b.w);
    if (b.x > imageW - keep) dx = (imageW - keep) - b.x;
    if (b.y + b.h < keep) dy = keep - (b.y + b.h);
    if (b.y > imageH - keep) dy = (imageH - keep) - b.y;
    return (dx || dy) ? translate(it, dx, dy) : it;
  }
  function simplifyPoints(points, minDist) {
    if (!points || points.length < 3) return (points || []).slice();
    var out = [points[0]], last = points[0];
    for (var i = 1; i < points.length - 1; i++) {
      if (Math.hypot(points[i][0] - last[0],
                     points[i][1] - last[1]) >= minDist) {
        out.push(points[i]); last = points[i];
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }
  /* Arrowhead wings for a line ending at (x2,y2). */
  function arrowHead(x1, y1, x2, y2, stroke) {
    var ang = Math.atan2(y2 - y1, x2 - x1);
    var len = Math.max(14, (stroke || 4) * 4.5);
    var spread = 0.46;
    return [
      [x2 - len * Math.cos(ang - spread), y2 - len * Math.sin(ang - spread)],
      [x2 - len * Math.cos(ang + spread), y2 - len * Math.sin(ang + spread)]
    ];
  }
  function snapAngle(x1, y1, x2, y2) { /* Shift: nearest 45° */
    var dx = x2 - x1, dy = y2 - y1;
    var len = Math.hypot(dx, dy);
    var step = Math.PI / 4;
    var ang = Math.round(Math.atan2(dy, dx) / step) * step;
    return [x1 + len * Math.cos(ang), y1 + len * Math.sin(ang)];
  }

  /* ---- device mockup ----
     Explicit only: the editor always starts Plain, and a mockup
     can only be chosen for a visible-area capture or after a
     crop. A full-page capture stays plain until cropped first —
     a 1:7.5 stitch inside a phone frame helps nobody. */
  function mockupAllowed(kind, doc) {
    if (kind !== "full-page") return { ok: true, reason: "" };
    if (doc && doc.crop) return { ok: true, reason: "" };
    return { ok: false,
      reason: "Full-page captures stay plain by default. " +
        "Crop first, then add a device mockup." };
  }
  /* Scene layout for a mockup around an image of w×h (the cropped
     view). Returns scene size + where the image sits inside it.
     Pure numbers; editor.js paints bezel/notch/bar from these. */
  function mockupLayout(mockup, w, h) {
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
    if (!mockup || mockup === "none")
      return { mockup: "none", W: w, H: h, imgX: 0, imgY: 0,
               imgW: w, imgH: h, bezel: 0, radius: 0, pad: 0, barH: 0 };
    var u = Math.max(8, Math.round(Math.min(w, h) * 0.045));
    if (mockup === "phone" || mockup === "tablet") {
      var bezel = mockup === "phone" ? u : Math.round(u * 1.4);
      var pad = Math.round(u * 2.2);
      return { mockup: mockup, pad: pad, bezel: bezel,
        radius: Math.round(bezel * 2.4), barH: 0,
        imgX: pad + bezel, imgY: pad + bezel, imgW: w, imgH: h,
        W: w + 2 * (pad + bezel), H: h + 2 * (pad + bezel) };
    }
    if (mockup === "laptop") {
      var bez2 = Math.round(u * 0.8), pad2 = Math.round(u * 2.2);
      var baseH = Math.round(u * 1.1);
      return { mockup: mockup, pad: pad2, bezel: bez2,
        radius: Math.round(bez2 * 1.6), barH: 0, baseH: baseH,
        imgX: pad2 + bez2, imgY: pad2 + bez2, imgW: w, imgH: h,
        W: w + 2 * (pad2 + bez2), H: h + 2 * pad2 + bez2 + baseH };
    }
    /* browser */
    var barH = clamp(Math.round(w * 0.055), 36, 96);
    var pad3 = Math.round(u * 2.2);
    return { mockup: "browser", pad: pad3, bezel: 0,
      radius: Math.round(barH * 0.28), barH: barH,
      imgX: pad3, imgY: pad3 + barH, imgW: w, imgH: h,
      W: w + 2 * pad3, H: h + barH + 2 * pad3 };
  }

  /* ---- export planning ---- */
  function exportPlan(sceneW, sceneH) {
    var scale = Math.min(1,
      MAX_EXPORT_DIM / Math.max(1, sceneW, sceneH),
      Math.sqrt(MAX_EXPORT_AREA / Math.max(1, sceneW * sceneH)));
    return { scale: scale, downscaled: scale < 0.999,
      width: Math.max(1, Math.round(sceneW * scale)),
      height: Math.max(1, Math.round(sceneH * scale)) };
  }
  /* everywidth-…-full-page-….png -> …-edited.png (never doubled) */
  function editedFilename(original, ext) {
    var name = String(original || "everywidth-capture.png");
    name = name.replace(/\.[a-z0-9]+$/i, "");
    if (!/-edited$/i.test(name)) name += "-edited";
    return name + "." + String(ext || "png").replace(/^\./, "");
  }
  /* PDF page slices for a tall scene: A4-width pages, each slice
     at most ~1.35× as tall as wide, last slice the remainder. */
  function pdfSlices(sceneW, sceneH) {
    var maxSliceH = Math.max(64, Math.round(sceneW * 1.35));
    var slices = [], y = 0;
    while (y < sceneH) {
      var h = Math.min(maxSliceH, sceneH - y);
      slices.push({ y: y, h: h });
      y += h;
    }
    return slices.length ? slices : [{ y: 0, h: Math.max(1, sceneH) }];
  }

  /* Minimal PDF writer: one JPEG (DCTDecode) per page, page size
     in points scaled so the image width is A4 width (595pt) or
     less for small images. No compression library, no network —
     the bytes are assembled locally. `pages` is
     [{jpeg:Uint8Array, w, h}] in pixels. */
  function buildPdf(pages) {
    var enc = new TextEncoder();
    var chunks = [], offsets = [], length = 0;
    function push(bytes) {
      if (typeof bytes === "string") bytes = enc.encode(bytes);
      chunks.push(bytes); length += bytes.length;
    }
    function obj(n, body) {
      offsets[n] = length;
      push(n + " 0 obj\n");
      if (typeof body === "function") body(); else push(body);
      push("\nendobj\n");
    }
    var pageCount = pages.length;
    /* objects: 1 catalog, 2 pages, then per page: page, content, image */
    push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    var kids = pages.map(function (_, i) { return (3 + i * 3) + " 0 R"; });
    obj(2, "<< /Type /Pages /Kids [" + kids.join(" ") +
           "] /Count " + pageCount + " >>");
    pages.forEach(function (page, i) {
      var pageObj = 3 + i * 3, contentObj = pageObj + 1, imageObj = pageObj + 2;
      var ptW = Math.min(595, Math.max(72, page.w * 0.75));
      var ptH = Math.max(36, ptW * page.h / Math.max(1, page.w));
      obj(pageObj, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        ptW.toFixed(2) + " " + ptH.toFixed(2) + "] /Resources " +
        "<< /XObject << /Im" + i + " " + imageObj + " 0 R >> >> " +
        "/Contents " + contentObj + " 0 R >>");
      var content = "q " + ptW.toFixed(2) + " 0 0 " + ptH.toFixed(2) +
        " 0 0 cm /Im" + i + " Do Q";
      obj(contentObj, "<< /Length " + content.length + " >>\nstream\n" +
        content + "\nendstream");
      obj(imageObj, function () {
        push("<< /Type /XObject /Subtype /Image /Width " + page.w +
          " /Height " + page.h + " /ColorSpace /DeviceRGB " +
          "/BitsPerComponent 8 /Filter /DCTDecode /Length " +
          page.jpeg.length + " >>\nstream\n");
        push(page.jpeg);
        push("\nendstream");
      });
    });
    var total = 3 + pageCount * 3;
    var xrefAt = length;
    var xref = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (var n = 1; n < total; n++)
      xref += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
    push(xref + "trailer\n<< /Size " + total + " /Root 1 0 R >>\n" +
      "startxref\n" + xrefAt + "\n%%EOF\n");
    var out = new Uint8Array(length), at = 0;
    chunks.forEach(function (c) { out.set(c, at); at += c.length; });
    return out;
  }

  /* Fit-zoom for a scene inside a viewport (CSS px). Tall scenes
     fit by height only when the user asks for Fit; the editor's
     opening zoom fits width and lets them pan, which is the
     readable choice at 16384px tall. */
  function fitScale(sceneW, sceneH, viewW, viewH, mode) {
    var byW = viewW / Math.max(1, sceneW);
    var byH = viewH / Math.max(1, sceneH);
    return mode === "width" ? byW : Math.min(byW, byH);
  }
  function clampZoom(scale) { return clamp(scale, 0.02, 8); }

  var api = {
    MAX_EXPORT_DIM: MAX_EXPORT_DIM, MAX_EXPORT_AREA: MAX_EXPORT_AREA,
    HISTORY_CAP: HISTORY_CAP, TOOLS: TOOLS, MOCKUPS: MOCKUPS,
    COLORS: COLORS, STROKE_STEPS: STROKE_STEPS, TEXT_STEPS: TEXT_STEPS,
    clamp: clamp, baseStroke: baseStroke, strokeFor: strokeFor,
    textSizeFor: textSizeFor, pinRadiusFor: pinRadiusFor,
    blurBlock: blurBlock, clone: clone, emptyDoc: emptyDoc,
    makeHistory: makeHistory, commit: commit, undo: undo, redo: redo,
    isDirty: isDirty, nextPinNumber: nextPinNumber,
    normRect: normRect, clampCrop: clampCrop, viewRect: viewRect,
    boundsOf: boundsOf, distToSegment: distToSegment,
    hitTest: hitTest, topmostAt: topmostAt, translate: translate,
    clampMove: clampMove, simplifyPoints: simplifyPoints,
    arrowHead: arrowHead, snapAngle: snapAngle,
    mockupAllowed: mockupAllowed, mockupLayout: mockupLayout,
    exportPlan: exportPlan, editedFilename: editedFilename,
    pdfSlices: pdfSlices, buildPdf: buildPdf,
    fitScale: fitScale, clampZoom: clampZoom,
    DOC_MAX_BYTES: DOC_MAX_BYTES, docStorageKey: docStorageKey,
    sanitizeDoc: sanitizeDoc, makeDocBundle: makeDocBundle,
    parseDocBundle: parseDocBundle, fitDocBundle: fitDocBundle,
    bundleHasEdits: bundleHasEdits, historyFromBundle: historyFromBundle
  };
  root.EwEditorCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : this);
