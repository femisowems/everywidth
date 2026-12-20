/* Everywidth capture core — pure planning/verification helpers for
   visible + full-page capture (v0.3.3). No chrome.* calls here, so
   tests/fullpage-capture.test.js can exercise the exact math the
   background worker ships with, under Node, with mocked chrome APIs
   around it. Loaded in the worker via importScripts; also require()-able. */
(function (root) {
  "use strict";

  var MAX_SEGMENTS = 100;        /* was 60: small viewports truncated tall pages */
  var MAX_CSS_HEIGHT = 50000;    /* was 30,000 CSS px, silently */
  var MAX_CANVAS_HEIGHT = 16384; /* safe OffscreenCanvas dimension */
  var MAX_CANVAS_AREA = 67108864;/* 64M px: bounds stitch memory */
  /* chrome.storage.session quota is 10,485,760 bytes for everything;
     a base64 data URL is ~4/3 the binary size. Stay well under it or
     the set() fails — and a failed set() used to leave the PREVIOUS
     capture in place, which is how the wrong website got shown. */
  var SESSION_DATA_URL_BUDGET = 9000000;

  function num(v, fallback) {
    v = Number(v);
    return isFinite(v) && v > 0 ? v : fallback;
  }

  /* Segment offsets (CSS px) covering [0, total). The last segment is
     pulled back to total-viewport so the bottom edge is exact; it
     overlaps the previous segment, which the stitch redraws over. */
  function segmentOffsets(total, viewport) {
    total = Math.max(0, Math.round(total));
    viewport = Math.max(1, Math.round(viewport));
    if (total <= viewport) return [0];
    var offsets = [], y = 0;
    while (y + viewport < total) { offsets.push(y); y += viewport; }
    var last = total - viewport;
    if (offsets[offsets.length - 1] !== last) offsets.push(last);
    return offsets;
  }

  /* Plan a full-page stitch.
     Input CSS geometry + the first segment bitmap's pixel size.
     The old code capped canvas height at 30,000 DEVICE px while
     drawing at y*devicePixelRatio, so on a retina display the bottom
     half of a tall page was drawn off-canvas — "only a portion".
     Here the whole covered height always fits: if it would exceed
     the canvas caps, the output is downscaled (and labelled), never
     cropped. Truncation only happens at the segment/height caps and
     is reported, with the covered height, instead of hidden. */
  function planCapture(input) {
    input = input || {};
    var pageHeight = Math.round(num(input.pageHeight, 0));
    var viewportH = Math.max(1, Math.round(num(input.viewportHeight, 1)));
    var viewportW = Math.max(1, Math.round(num(input.viewportWidth, 1)));
    var crop = input.crop || { x: 0, y: 0, w: viewportW, h: viewportH };
    var cropW = Math.max(1, Math.round(num(crop.w, viewportW)));
    var cropH = Math.max(1, Math.round(num(crop.h, viewportH)));
    var bitmapW = Math.max(1, Math.round(num(input.bitmapWidth, viewportW)));
    var bitmapH = Math.max(1, Math.round(num(input.bitmapHeight, viewportH)));
    var scaleX = bitmapW / viewportW;   /* device px per CSS px */
    var scaleY = bitmapH / viewportH;

    var wanted = Math.min(pageHeight || cropH, MAX_CSS_HEIGHT);
    var offsets = segmentOffsets(wanted, cropH);
    var truncated = pageHeight > MAX_CSS_HEIGHT;
    if (offsets.length > MAX_SEGMENTS) {
      offsets = offsets.slice(0, MAX_SEGMENTS);
      truncated = true;
    }
    var covered = Math.min(wanted, offsets[offsets.length - 1] + cropH);
    if (covered < wanted) truncated = true;

    var srcW = cropW * scaleX, srcH = cropH * scaleY;
    var fullH = covered * scaleY;
    var outputScale = Math.min(1,
      MAX_CANVAS_HEIGHT / Math.max(1, fullH),
      Math.sqrt(MAX_CANVAS_AREA / Math.max(1, srcW * fullH)));
    return {
      pageHeight: pageHeight,
      viewportWidth: viewportW, viewportHeight: viewportH,
      crop: { x: Math.max(0, Math.round(crop.x || 0)),
              y: Math.max(0, Math.round(crop.y || 0)), w: cropW, h: cropH },
      scaleX: scaleX, scaleY: scaleY,
      offsets: offsets,
      coveredHeight: covered,
      truncated: truncated,
      outputScale: outputScale,
      downscaled: outputScale < 0.999,
      canvasWidth: Math.max(1, Math.round(srcW * outputScale)),
      canvasHeight: Math.max(1, Math.round(fullH * outputScale)),
      maxSegments: MAX_SEGMENTS, maxCssHeight: MAX_CSS_HEIGHT
    };
  }

  /* Destination rect for one segment bitmap drawn into the stitch. */
  function segmentDest(plan, offsetCss) {
    return {
      x: 0,
      y: Math.round(offsetCss * plan.scaleY * plan.outputScale),
      w: plan.canvasWidth,
      h: Math.max(1, Math.round(plan.crop.h * plan.scaleY * plan.outputScale))
    };
  }
  /* Source rect (device px) cropped out of a full-window segment. */
  function segmentSource(plan, bitmapWidth, bitmapHeight) {
    var sx = Math.round(plan.crop.x * plan.scaleX);
    var sy = Math.round(plan.crop.y * plan.scaleY);
    return {
      x: Math.min(sx, Math.max(0, bitmapWidth - 1)),
      y: Math.min(sy, Math.max(0, bitmapHeight - 1)),
      w: Math.max(1, Math.min(Math.round(plan.crop.w * plan.scaleX), bitmapWidth - sx)),
      h: Math.max(1, Math.min(Math.round(plan.crop.h * plan.scaleY), bitmapHeight - sy))
    };
  }

  /* Is `tab` still the tab the user clicked Capture on?
     id + windowId + URL are strict: captureVisibleTab photographs
     whichever tab is ACTIVE in a window, so any drift means the
     image would be of a different website. Title is reported as a
     warning only — titles legitimately change (unread counts,
     timers) without the page changing. */
  function verifySnapshot(expected, tab) {
    if (!expected || typeof expected.tabId !== "number")
      return { ok: false, reason: "no-tab-bound",
               message: "Capture was not bound to a tab." };
    if (!tab)
      return { ok: false, reason: "tab-gone",
               message: "The tab being captured was closed." };
    if (tab.id !== expected.tabId)
      return { ok: false, reason: "wrong-tab",
               message: "The active tab changed during capture, so the " +
                 "image would have been of the wrong website. Nothing was saved." };
    if (typeof expected.windowId === "number" && tab.windowId !== expected.windowId)
      return { ok: false, reason: "wrong-window",
               message: "The tab moved to another window during capture. Nothing was saved." };
    if (expected.url && tab.url !== expected.url)
      return { ok: false, reason: "url-changed",
               message: "The page navigated during capture (" +
                 (expected.url || "") + " → " + (tab.url || "") +
                 "). Nothing was saved — capture the new page explicitly." };
    if (tab.active === false)
      return { ok: false, reason: "not-active",
               message: "You switched away from the tab being captured, " +
                 "so it was stopped rather than photographing the tab " +
                 "you switched to. Switch back and capture again." };
    var warnings = [];
    if (expected.title && tab.title && tab.title !== expected.title)
      warnings.push("Page title changed during capture: “" + expected.title +
        "” → “" + tab.title + "” (same URL).");
    return { ok: true, warnings: warnings };
  }

  function slug(text, max) {
    var s = String(text || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (s.slice(0, max || 48).replace(/-+$/, "")) || "page";
  }

  /* everywidth-<host>-<path>-full-page-20261217-153045.png
     The old name was everywidth-<host>.png for every capture, so a
     new download silently sat next to / overwrote the previous one
     and looked like the wrong website. */
  function filenameFor(opts) {
    opts = opts || {};
    var host = "capture", path = "";
    try {
      var u = new URL(opts.url || "");
      host = u.hostname || host;
      path = u.pathname === "/" ? "" : slug(u.pathname, 40);
    } catch (e) { /* keep defaults */ }
    var d = opts.at ? new Date(opts.at) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    var stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    var kind = opts.kind === "full-page" ? "full-page" :
               opts.kind === "workspace" ? "workspace" : "visible";
    return "everywidth-" + slug(host, 40) + (path ? "-" + path : "") +
      "-" + kind + "-" + stamp + "." + (opts.ext || "png");
  }

  /* Encode attempts to fit the session-storage budget, best first.
     The caller tries each until the data URL fits; it must never
     store an over-budget payload and ignore the failure. */
  function encodeAttempts(dataUrlLength) {
    if (dataUrlLength <= SESSION_DATA_URL_BUDGET)
      return [{ type: "image/png", ext: "png", scale: 1 }];
    return [
      { type: "image/jpeg", ext: "jpg", quality: 0.92, scale: 1 },
      { type: "image/jpeg", ext: "jpg", quality: 0.82, scale: 1 },
      { type: "image/jpeg", ext: "jpg", quality: 0.82, scale: 0.75 },
      { type: "image/jpeg", ext: "jpg", quality: 0.75, scale: 0.5 },
      { type: "image/jpeg", ext: "jpg", quality: 0.7, scale: 0.35 }
    ];
  }
  function fitsSessionBudget(dataUrl) {
    return typeof dataUrl === "string" &&
      dataUrl.length <= SESSION_DATA_URL_BUDGET;
  }

  /* Validate a capture request relayed from an Everywidth page.
     The worker additionally binds it to the sender tab; this pure
     check keeps geometry sane before any photograph is taken. */
  function validateWebCapture(input) {
    input = input || {};
    var rect = input.rect || {}, viewport = input.viewport || {};
    var nums = [rect.left, rect.top, rect.width, rect.height,
      viewport.innerWidth, viewport.innerHeight];
    for (var i = 0; i < nums.length; i++)
      if (!isFinite(Number(nums[i])))
        return { ok: false, message: "Capture geometry was invalid." };
    if (rect.width < 8 || rect.height < 8 ||
        viewport.innerWidth < 8 || viewport.innerHeight < 8)
      return { ok: false, message: "That device frame is too small to capture." };
    if (!/^https?:\/\//i.test(String(input.targetUrl || "")))
      return { ok: false, message: "Only http/https previews can be captured." };
    var truncated = rect.left < 0 || rect.top < 0 ||
      rect.left + rect.width > viewport.innerWidth ||
      rect.top + rect.height > viewport.innerHeight;
    if (input.scope === "full" && truncated)
      return { ok: false, truncated: true,
        message: "Zoom out or focus this device so the whole frame fits, then capture full page again." };
    return { ok: true, truncated: truncated };
  }

  /* Map a CSS rect in the Everywidth viewport to bitmap pixels. */
  function webCropRect(rect, viewport, bitmapWidth, bitmapHeight) {
    var scaleX = bitmapWidth / Math.max(1, viewport.innerWidth);
    var scaleY = bitmapHeight / Math.max(1, viewport.innerHeight);
    var left = Math.max(0, rect.left), top = Math.max(0, rect.top);
    var right = Math.min(viewport.innerWidth, rect.left + rect.width);
    var bottom = Math.min(viewport.innerHeight, rect.top + rect.height);
    if (right - left < 2 || bottom - top < 2) return null;
    return {
      x: Math.round(left * scaleX), y: Math.round(top * scaleY),
      w: Math.max(1, Math.round((right - left) * scaleX)),
      h: Math.max(1, Math.round((bottom - top) * scaleY)),
      scaleX: scaleX, scaleY: scaleY,
      truncated: left !== rect.left || top !== rect.top ||
        right !== rect.left + rect.width ||
        bottom !== rect.top + rect.height
    };
  }

  var api = {
    MAX_SEGMENTS: MAX_SEGMENTS,
    MAX_CSS_HEIGHT: MAX_CSS_HEIGHT,
    MAX_CANVAS_HEIGHT: MAX_CANVAS_HEIGHT,
    MAX_CANVAS_AREA: MAX_CANVAS_AREA,
    SESSION_DATA_URL_BUDGET: SESSION_DATA_URL_BUDGET,
    segmentOffsets: segmentOffsets,
    planCapture: planCapture,
    segmentDest: segmentDest,
    segmentSource: segmentSource,
    verifySnapshot: verifySnapshot,
    filenameFor: filenameFor,
    encodeAttempts: encodeAttempts,
    fitsSessionBudget: fitsSessionBudget,
    validateWebCapture: validateWebCapture,
    webCropRect: webCropRect,
    slug: slug
  };
  root.EwCaptureCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : this);
