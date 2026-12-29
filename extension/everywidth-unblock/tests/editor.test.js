/* Capture editor (v0.3.8, issue #74): pure core + static guards.
   Run: node --test tests/editor.test.js
   Real-Chromium pass (unpacked, tall synthetic capture):
   node tests/editor-browser.check.mjs  (see that file). */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const core = require(path.join(ROOT, "editor-core.js"));
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("tools: every required editor tool exists with a shortcut", () => {
  const ids = core.TOOLS.map((t) => t.id);
  for (const id of ["select", "pan", "crop", "text", "rect", "ellipse",
                    "line", "arrow", "highlight", "blur", "redact",
                    "pin", "freehand"])
    assert.ok(ids.includes(id), id);
  const keys = core.TOOLS.map((t) => t.key);
  assert.strictEqual(new Set(keys).size, keys.length, "shortcuts unique");
});

test("history: undo/redo round-trip, new commit clears redo, cap holds", () => {
  const h = core.makeHistory();
  let doc = core.clone(h.present);
  doc.items.push({ id: "a", type: "pin", x: 1, y: 2, n: 1 });
  core.commit(h, doc);
  doc = core.clone(h.present);
  doc.crop = { x: 0, y: 10, w: 100, h: 100 };
  core.commit(h, doc);
  assert.strictEqual(core.undo(h).crop, null);
  assert.strictEqual(core.undo(h).items.length, 0);
  assert.strictEqual(core.undo(h), null);
  assert.strictEqual(core.redo(h).items.length, 1);
  doc = core.clone(h.present);
  doc.mockup = "phone";
  core.commit(h, doc);
  assert.strictEqual(core.redo(h), null, "commit clears the redo stack");
  for (let i = 0; i < core.HISTORY_CAP + 25; i++) {
    doc = core.clone(h.present);
    doc.items.push({ id: "x" + i, type: "pin", x: i, y: i, n: i });
    core.commit(h, doc);
  }
  assert.ok(h.past.length <= core.HISTORY_CAP);
});

test("pins keep their numbers after a deletion", () => {
  const items = [{ type: "pin", n: 1 }, { type: "pin", n: 3 },
                 { type: "rect" }];
  assert.strictEqual(core.nextPinNumber(items), 4);
  assert.strictEqual(core.nextPinNumber([]), 1);
});

test("crop: clamped inside the image, stray/full crops refused", () => {
  assert.deepStrictEqual(
    core.clampCrop({ x: -50, y: 16000, w: 4000, h: 900 }, 2178, 16384),
    { x: 0, y: 16000, w: 2178, h: 384 });
  assert.strictEqual(core.clampCrop({ x: 10, y: 10, w: 4, h: 40 }, 800, 600), null);
  assert.strictEqual(core.clampCrop({ x: 0, y: 0, w: 800, h: 600 }, 800, 600), null);
  assert.deepStrictEqual(
    core.viewRect({ crop: null }, 2178, 16384),
    { x: 0, y: 0, w: 2178, h: 16384 });
});

test("hit test: outline tools need the stroke, filled tools take the inside", () => {
  const rect = { id: "r", type: "rect", x: 100, y: 100, w: 400, h: 300, stroke: 6 };
  assert.strictEqual(core.hitTest(rect, 300, 250, 8), false, "hollow centre");
  assert.strictEqual(core.hitTest(rect, 102, 250, 8), true, "on the edge");
  const blur = { id: "b", type: "blur", x: 100, y: 100, w: 400, h: 300 };
  assert.strictEqual(core.hitTest(blur, 300, 250, 8), true);
  const arrow = { id: "a", type: "arrow", x1: 0, y1: 0, x2: 400, y2: 0, stroke: 6 };
  assert.strictEqual(core.hitTest(arrow, 200, 5, 8), true);
  assert.strictEqual(core.hitTest(arrow, 200, 60, 8), false);
  const top = core.topmostAt([blur, rect], 102, 250, 8);
  assert.strictEqual(top.id, "r", "later items win");
});

test("move: translate every shape kind, clamp keeps it recoverable", () => {
  const line = core.translate({ type: "line", x1: 1, y1: 2, x2: 3, y2: 4 }, 10, 20);
  assert.deepStrictEqual([line.x1, line.y1, line.x2, line.y2], [11, 22, 13, 24]);
  const draw = core.translate({ type: "freehand", points: [[0, 0], [5, 5]] }, 7, 8);
  assert.deepStrictEqual(draw.points, [[7, 8], [12, 13]]);
  const lost = core.clampMove(
    { type: "rect", x: -5000, y: 99999, w: 200, h: 100 }, 2178, 16384);
  const b = core.boundsOf(lost);
  assert.ok(b.x + b.w > 0 && b.y < 16384, "still partly on the image");
});

test("sizes scale with image width; blur block is destructive", () => {
  assert.ok(core.strokeFor(2178, 1) > core.strokeFor(800, 1));
  assert.ok(core.textSizeFor(2178, 1) >= 40);
  assert.ok(core.pinRadiusFor(2178, 1) > 24);
  assert.ok(core.blurBlock(600, 80) >= 10);
  assert.ok(core.blurBlock(2000, 2000) <= 72);
});

test("mockup: full-page plain by default, explicit after crop only", () => {
  const plain = core.emptyDoc();
  assert.strictEqual(plain.mockup, "none");
  assert.strictEqual(core.mockupAllowed("full-page", plain).ok, false);
  assert.match(core.mockupAllowed("full-page", plain).reason, /Crop first/);
  const cropped = { crop: { x: 0, y: 0, w: 800, h: 600 }, items: [], mockup: "none" };
  assert.strictEqual(core.mockupAllowed("full-page", cropped).ok, true);
  assert.strictEqual(core.mockupAllowed("visible", plain).ok, true);
  for (const m of ["phone", "tablet", "laptop", "browser"]) {
    const lay = core.mockupLayout(m, 800, 600);
    assert.ok(lay.W > 800 && lay.H > 600, m + " adds a frame");
    assert.strictEqual(lay.imgW, 800, m + " never rescales the capture");
    assert.ok(lay.imgX > 0 && lay.imgY > 0, m);
  }
  assert.deepStrictEqual(core.mockupLayout("none", 800, 600).W, 800);
});

test("export plan: 2178x16384 flattens whole, oversize downscales", () => {
  const tall = core.exportPlan(2178, 16384);
  assert.strictEqual(tall.downscaled, false);
  assert.deepStrictEqual([tall.width, tall.height], [2178, 16384]);
  const huge = core.exportPlan(6000, 20000);
  assert.strictEqual(huge.downscaled, true);
  assert.ok(huge.height <= core.MAX_EXPORT_DIM);
  assert.ok(huge.width * huge.height <= core.MAX_EXPORT_AREA + 100000);
});

test("edited filename never doubles, keeps the capture identity", () => {
  assert.strictEqual(
    core.editedFilename("everywidth-example-com-full-page-20261225-120000.png", "png"),
    "everywidth-example-com-full-page-20261225-120000-edited.png");
  assert.strictEqual(core.editedFilename("shot-edited.jpg", "pdf"),
    "shot-edited.pdf");
  assert.strictEqual(core.editedFilename("", "jpg"), "everywidth-capture-edited.jpg");
});

test("pdf: tall scenes slice into pages, bytes are a real PDF", () => {
  const slices = core.pdfSlices(2178, 16384);
  assert.ok(slices.length >= 5);
  assert.strictEqual(slices.reduce((n, s) => n + s.h, 0), 16384);
  assert.strictEqual(core.pdfSlices(800, 600).length, 1);
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = core.buildPdf([
    { jpeg: fakeJpeg, w: 800, h: 1000 },
    { jpeg: fakeJpeg, w: 800, h: 400 }
  ]);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /startxref/);
  /* xref offsets point at real objects */
  const m = /startxref\n(\d+)/.exec(text);
  assert.ok(text.slice(Number(m[1])).startsWith("xref"));
  for (const off of text.matchAll(/^(\d{10}) 00000 n/gm))
    assert.match(text.slice(Number(off[1])), /^\d+ 0 obj/);
});

test("fit zoom: tall scene fits width readably, whole fits height", () => {
  const byWidth = core.fitScale(2178, 16384, 1000, 700, "width");
  const whole = core.fitScale(2178, 16384, 1000, 700, "whole");
  assert.ok(byWidth > whole * 5);
  assert.strictEqual(core.clampZoom(100), 8);
  assert.ok(core.clampZoom(0.0001) >= 0.02);
});

test("manifest: v0.3.12, editor adds no permission and no network", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.strictEqual(manifest.version, "0.3.12");
  assert.deepStrictEqual(manifest.permissions.slice().sort(),
    ["activeTab", "alarms", "contextMenus", "declarativeNetRequest",
     "scripting", "sidePanel", "storage"]);
  assert.deepStrictEqual(manifest.optional_permissions,
    ["cookies", "browsingData", "privacy"]);
  for (const f of ["editor.js", "editor-core.js"]) {
    const src = read(f);
    assert.doesNotMatch(src, /\bfetch\s*\(/, f + " must not fetch");
    assert.doesNotMatch(src, /XMLHttpRequest|WebSocket|sendBeacon/, f);
    assert.doesNotMatch(src, /https?:\/\//, f + " loads nothing remote");
  }
});

test("capture page: Edit button, editor assets, original retained", () => {
  const html = read("capture.html");
  assert.match(html, /id="editBtn"[^>]*aria-expanded="false"/);
  assert.match(html, /id="editor"[^>]*aria-label="Screenshot editor"/);
  assert.match(html, /editor\.css/);
  assert.match(html, /editor-core\.js/);
  assert.match(html, /editor\.js/);
  assert.match(html, /Download original/);
  const js = read("capture.js");
  assert.match(js, /EwEditor\.open\(cap, savedBundle\)/);
  assert.match(js, /EwEditor\.reset\(\)/,
    "replaced/new captures reset edits");
  assert.match(js, /Download original /);
  const editor = read("editor.js");
  for (const label of ["Download edited PNG", "Copy edited", "Share",
                       "Device mockup", "Apply crop", "Undo", "Redo",
                       "overview", "aria-live"])
    assert.ok(editor.includes(label), label);
  assert.match(editor, /navigator\.canShare/,
    "share only where supported");
  assert.match(editor, /mockupAllowed/,
    "full-page mockup gate is wired");
});

test("v0.3.11: prominent Edit image second, version + updates visible", () => {
  const html = read("capture.html");
  const dl = html.indexOf('id="downloadBtn"');
  const ed = html.indexOf('id="editBtn"');
  const cp = html.indexOf('id="copyBtn"');
  assert.ok(dl > -1 && ed > dl && cp > ed,
    "Edit image is the second button, beside Download");
  assert.match(html, /class="btn edit-prominent" id="editBtn"/);
  assert.match(html, /✏️ Edit image<\/button>/);
  assert.doesNotMatch(html, /id="editBtn"[^>]*>Edit<\/button>/);
  assert.match(html, /id="extVersion"/);
  assert.match(html, /id="updateCheckBtn"[^>]*>Check for updates</);
  const js = read("capture.js");
  assert.match(js, /chrome\.runtime\.getManifest\(\)\.version/);
  assert.match(js, /"✏️ Edit image"/);
  const popup = read("popup.html");
  assert.match(popup, /id="extVersion">v0\.3\.12</);
  assert.match(popup, /Check for updates/);
  assert.match(read("popup.js"), /getManifest\(\)\.version/);
  assert.match(read("sidepanel.js"), /✏️ Edit image to annotate/);
  assert.match(read("preview.html"), /✏️ Edit image annotates/);
});

test("persistence v0.3.10: tall 2606x16384 doc is small vector JSON", () => {
  const hist = core.makeHistory();
  const doc = core.emptyDoc();
  doc.items.push({ id: "draw1", type: "freehand", color: "#d92d20",
    stroke: 8, points: [[100, 200], [900, 400], [1800, 9000], [2400, 16000]] });
  core.commit(hist, doc);
  const bundle = core.makeDocBundle("cap-wavelette", hist, 123);
  const json = JSON.stringify(bundle);
  assert.ok(json.length < 5000, "doc is KBs, not a rendered image: " + json.length);
  assert.doesNotMatch(json, /data:image|dataUrl/);
  const parsed = core.parseDocBundle(json, "cap-wavelette");
  assert.ok(core.bundleHasEdits(parsed));
  assert.strictEqual(parsed.doc.items[0].color, "#d92d20");
  const restored = core.historyFromBundle(parsed);
  assert.strictEqual(restored.present.items.length, 1);
  assert.ok(restored.past.length >= 1, "undo history restores too");
  assert.strictEqual(core.docStorageKey("cap-wavelette"),
    "ewEditorDoc:cap-wavelette");
});

test("persistence: replaced capture inherits nothing, junk refused", () => {
  const hist = core.makeHistory();
  const doc = core.emptyDoc();
  doc.crop = { x: 0, y: 100, w: 2606, h: 2000 };
  core.commit(hist, doc);
  const bundle = core.makeDocBundle("cap-old", hist, 1);
  assert.strictEqual(core.parseDocBundle(bundle, "cap-new"), null,
    "doc bound to another capture id is refused");
  assert.strictEqual(core.parseDocBundle("{nope", "cap-old"), null);
  assert.strictEqual(core.parseDocBundle(
    { v: 1, captureId: "cap-old", doc: { items: "x" } }, "cap-old"), null);
  const dirty = core.parseDocBundle({ v: 1, captureId: "cap-old",
    doc: { crop: null, mockup: "bogus", items: [
      { id: "a", type: "freehand", color: "#d92d20", points: [[1, 2]] },
      { id: "b", type: "evil", x: 0 },
      { type: "rect", x: 0, y: 0, w: 9, h: 9 }] },
    past: [], future: [], updatedAt: 2 }, "cap-old");
  assert.strictEqual(dirty.doc.items.length, 1, "unknown/id-less items dropped");
  assert.strictEqual(dirty.doc.mockup, "none");
});

test("persistence: fit trims history first, never the present doc", () => {
  const big = { crop: null, mockup: "none", items: [{
    id: "t", type: "text", x: 1, y: 2, text: "x".repeat(2000),
    color: "#d92d20", size: 40 }] };
  const bundle = { v: 1, captureId: "cap-1", doc: big,
    past: Array.from({ length: 20 }, () => JSON.parse(JSON.stringify(big))),
    future: [], updatedAt: 1 };
  const fitted = core.fitDocBundle(bundle, 10000);
  assert.ok(JSON.stringify(fitted).length <= 10000 || fitted.past.length === 0);
  assert.strictEqual(fitted.doc.items[0].text.length, 2000,
    "present doc survives quota trimming");
});

test("persistence wiring: close saves, edited primary, discard only removal", () => {
  const capture = read("capture.js");
  const editor = read("editor.js");
  const html = read("capture.html");
  assert.match(capture, /chrome\.storage\.session\.set\(payload/,
    "doc autosaves to session storage");
  assert.match(capture, /docStorageKey|ewEditorDoc:/);
  assert.match(capture, /Download edited PNG/);
  assert.match(capture, /Copy edited/);
  assert.match(capture, /Share edited|shared edited/);
  assert.match(capture, /id="originalBtn"|originalBtn\.hidden/,
    "Download original stays secondary");
  assert.match(html, /id="originalBtn"[^>]*hidden/);
  assert.match(html, /id="discardBtn"[^>]*hidden/);
  assert.match(html, /Save &amp; close[\s\S]*saves your edits/i);
  assert.match(capture, /clearDoc\(wantedId\)/,
    "replaced capture clears the old doc");
  assert.match(editor, /Save &amp; close/);
  assert.match(editor, /scheduleSave\(\)/);
  assert.match(editor, /flushSave\(\)/);
  assert.match(editor, /Discard edits/);
  assert.match(editor, /Edits saved ✓/);
  assert.match(editor, /previewBlob/);
  assert.match(editor, /exportFor/);
  assert.doesNotMatch(editor, /Edits live only on this page/);
  assert.match(read("background.js"), /ewEditorDoc:/,
    "new capture clears previous doc in the worker too");
});

test("v0.3.11: Save & close primary, saved pill, top Download edited, Cmd+S", () => {
  const capture = read("capture.js");
  const editor = read("editor.js");
  const html = read("capture.html");
  const css = read("editor.css");
  // Editor header: primary Save & close (not ghost), pill, download, hint.
  assert.match(editor, /id="edClose"[^>]*Save &amp; close|Save &amp; close/);
  assert.match(editor, /class="btn small" id="edClose"/,
    "Save & close is primary, not ghost");
  assert.doesNotMatch(editor, /Close editor — edits saved/);
  assert.match(editor, /ed-saved-pill/);
  assert.match(editor, /Autosave on/);
  assert.match(editor, /Saving edits…/);
  assert.match(editor, /Edits saved ✓/);
  assert.match(editor, /id="edDownloadTop"[^>]*Download edited PNG|Download edited PNG/);
  assert.match(editor, /⌘S/);
  assert.match(editor, /Ctrl\+S/);
  assert.match(editor, /aria-keyshortcuts="Meta\+S Control\+S"/);
  // Cmd/Ctrl+S: capture-phase window listener, preventDefault, close.
  assert.match(editor, /window\.addEventListener\("keydown", function \(e\) \{[\s\S]*?isOpen[\s\S]*?preventDefault\(\)[\s\S]*?close\(true\)[\s\S]*?\}, true\)/);
  // Sticky header keeps Save & close visible on tall captures.
  assert.match(css, /\.ed-head\{[^}]*position:sticky/);
  assert.match(css, /overflow:clip/);
  assert.match(css, /\.ed-saved-pill\.is-saved/);
  // Capture top bar while open: Save & close + hint + live download flip.
  assert.match(capture, /editBtn\.textContent = open\s*\? "Save & close"/);
  assert.match(capture, /onDirty/);
  assert.match(capture, /liveEdits/);
  assert.match(capture, /Download edited PNG/);
  assert.match(capture, /Edits saved ✓ — Download edited \(top\)/);
  assert.match(capture, /flushEditor\(\)/,
    "top-bar edited actions flush autosave first");
  assert.match(html, /id="saveHint"[^>]*hidden/);
  assert.match(html, /saves &amp; closes/);
  // Prominent installed-version pill in the capture header.
  assert.match(html, /\.extver\{[^}]*border:2px solid var\(--violet\)/);
  assert.match(html, /id="extVersion">Extension v0\.3\.12</);
  assert.match(html, /only save on close from v0\.3\.10\+/);
});
