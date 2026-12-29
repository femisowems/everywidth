/* Real-Chromium editor check (v0.3.8, issue #74; persistence v0.3.10;
   explicit Save & close v0.3.11).
   Loads the unpacked extension headless, seeds a synthetic
   2178×16384 full-page capture into session storage, then drives
   the capture-page editor with real mouse/keyboard input:
   annotate, select/move/delete, undo/redo, zoom/pan, minimap,
   PNG/JPG/PDF export, crop-then-mockup, mobile viewport.
   Not part of `node --test` (needs a browser); run explicitly:
     node tests/editor-browser.check.mjs
   Chrome discovery: $EW_CHROME, else a Playwright Chromium under
   ~/.cache/ms-playwright, else google-chrome/chromium on PATH.
   Screenshots land in $EW_SHOT_DIR (default /tmp). */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EXT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOT_DIR = process.env.EW_SHOT_DIR || "/tmp";
let failures = 0;
function check(name, ok, extra = "") {
  console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " — " + extra : ""));
  if (!ok) failures++;
}
function findChrome() {
  if (process.env.EW_CHROME) return process.env.EW_CHROME;
  const cache = path.join(os.homedir(), ".cache/ms-playwright");
  if (fs.existsSync(cache))
    for (const dir of fs.readdirSync(cache).sort().reverse()) {
      const bin = path.join(cache, dir, "chrome-linux64/chrome");
      if (fs.existsSync(bin)) return bin;
    }
  for (const name of ["google-chrome", "google-chrome-stable", "chromium",
                      "chromium-browser"])
    try { return execFileSync("which", [name]).toString().trim(); }
    catch { /* keep looking */ }
  throw new Error("No Chromium found; set EW_CHROME=/path/to/chrome");
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.events = [];
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) this.events.push(msg);
    });
  }
  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => resolve(new Cdp(ws)));
      ws.addEventListener("error", reject);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error("page eval failed: " +
        JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw new Error("timed out waiting for " + what);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ew-editor-chrome-"));
const chrome = spawn(findChrome(), [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
  "--user-data-dir=" + profile,
  "--remote-debugging-port=0",
  "--load-extension=" + EXT,
  "about:blank"
], { stdio: ["ignore", "pipe", "pipe"] });
let chromeLog = "";
chrome.stderr.on("data", (d) => { chromeLog += d; });

try {
  const port = await until(() => {
    const f = path.join(profile, "DevToolsActivePort");
    return fs.existsSync(f)
      ? Number(fs.readFileSync(f, "utf8").split("\n")[0]) : null;
  }, "DevTools port");
  const base = "http://127.0.0.1:" + port;
  const list = () => fetch(base + "/json/list").then((r) => r.json());
  /* find OUR service worker among component workers */
  const extId = await until(async () => {
    for (const t of await list()) {
      if (t.type !== "service_worker" || !t.webSocketDebuggerUrl) continue;
      try {
        const c = await Cdp.connect(t.webSocketDebuggerUrl);
        const name = await c.eval(
          "chrome.runtime.getManifest && chrome.runtime.getManifest().name");
        c.ws.close();
        if (name && name.startsWith("Everywidth"))
          return new URL(t.url).hostname;
      } catch { /* not ours / not ready */ }
    }
    return null;
  }, "Everywidth service worker");
  check("unpacked extension loads", !!extId, extId);

  const version = await fetch(base + "/json/version").then((r) => r.json());
  const browser = await Cdp.connect(version.webSocketDebuggerUrl);
  const captureUrl = "chrome-extension://" + extId +
    "/capture.html?id=synthetic1";
  await browser.send("Target.createTarget", { url: captureUrl });
  const pageTarget = await until(async () =>
    (await list()).find((t) => t.type === "page" && t.url === captureUrl),
    "capture page target");
  const page = await Cdp.connect(pageTarget.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride",
    { width: 1280, height: 1150, deviceScaleFactor: 1, mobile: false });
  await until(() => page.eval("!!window.EwEditor"), "editor script");

  /* seed a tall synthetic full-page capture (2178×16384 class) */
  const seeded = await page.eval(`(async () => {
    const c = document.createElement("canvas");
    c.width = 2178; c.height = 16384;
    const g = c.getContext("2d");
    for (let y = 0; y < 16384; y += 512) {
      g.fillStyle = "hsl(" + (260 - (y / 16384) * 160) + " 45% " +
        (88 - (y / 512 % 2) * 7) + "%)";
      g.fillRect(0, y, 2178, 512);
      g.fillStyle = "#17141f";
      g.font = "700 72px system-ui, sans-serif";
      g.fillText("Section at y=" + y, 90, y + 130);
      g.font = "400 44px system-ui, sans-serif";
      g.fillText("Synthetic tall capture for the editor check.", 90, y + 220);
    }
    g.fillStyle = "#17141f";
    g.font = "700 64px system-ui, sans-serif";
    g.fillText("SECRET account 1234-5678", 240, 1030);
    const dataUrl = c.toDataURL("image/jpeg", 0.85);
    await chrome.storage.session.set({ ewCapture: {
      id: "synthetic1", kind: "full-page", status: "done",
      url: "https://example.com/tall", title: "Tall synthetic",
      label: "Full page", width: 2178, height: 16384,
      filename: "everywidth-example-com-tall-full-page-20261225-120000.jpg",
      dataUrl, at: new Date().toISOString() } });
    return dataUrl.length;
  })()`);
  check("tall synthetic capture seeded", seeded > 100000,
        Math.round(seeded / 1024) + "KB data URL");
  await until(() => page.eval(
    "!document.getElementById('editBtn').disabled"), "Edit enabled");
  const originalLabel = await page.eval(
    "document.getElementById('downloadBtn').textContent");
  check("original download retained", /Download original/.test(originalLabel),
        originalLabel);

  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "window.EwEditor.isOpen() && EwEditor.getState().imgH === 16384"),
    "editor open on tall image");
  let state = await page.eval("EwEditor.getState()");
  check("editor opens, plain by default",
    state.doc.mockup === "none" && state.imgW === 2178);
  check("full-page mockup locked before crop",
    await page.eval("document.getElementById('edMockup').disabled") === true);
  check("fit-width opening zoom is readable", state.view.scale > 0.3,
        Math.round(state.view.scale * 100) + "%");
  /* v0.3.11: Save & close primary in editor header + capture top
     bar, saved pill + shortcut hint, prominent version, and the
     top download is still original before any annotation. */
  const headUi = await page.eval(`({
    topBtn: document.getElementById("editBtn").textContent,
    hintShown: !document.getElementById("saveHint").hidden,
    hint: document.getElementById("saveHint").textContent,
    edClose: document.getElementById("edClose").textContent,
    edCloseClass: document.getElementById("edClose").className,
    pill: document.getElementById("edSaved").textContent,
    downloadTop: document.getElementById("edDownloadTop").textContent,
    topDownload: document.getElementById("downloadBtn").textContent,
    version: document.getElementById("extVersion").textContent })`);
  check("tall editor: Save & close primary in header + top bar",
    headUi.topBtn === "Save & close" &&
    headUi.edClose === "Save & close" &&
    !/ghost/.test(headUi.edCloseClass), JSON.stringify(headUi));
  check("tall editor: Autosave pill, shortcut hint, version pill",
    headUi.pill === "Autosave on" && headUi.hintShown &&
    /⌘S/.test(headUi.hint) && /Ctrl\+S/.test(headUi.hint) &&
    headUi.version === "Extension v0.3.11", JSON.stringify(headUi));
  check("tall editor: Download edited in header, top still original",
    /Download edited/.test(headUi.downloadTop) &&
    /Download original/.test(headUi.topDownload), JSON.stringify(headUi));

  async function shot(name) {
    const r = await page.send("Page.captureScreenshot", { format: "png" });
    const file = path.join(SHOT_DIR, name);
    fs.writeFileSync(file, Buffer.from(r.data, "base64"));
    console.log("     screenshot " + file);
  }
  await shot("ew-editor-tall-open.png");

  /* image px -> client px, from live view state */
  async function toClient(ix, iy) {
    return page.eval(`(() => {
      const r = document.getElementById("edCanvas").getBoundingClientRect();
      const v = EwEditor.getState().view;
      const doc = EwEditor.getState().doc;
      const crop = doc.crop || { x: 0, y: 0 };
      return { x: r.left + (${ix} - crop.x) * v.scale + v.tx,
               y: r.top + (${iy} - crop.y) * v.scale + v.ty };
    })()`);
  }
  async function mouse(type, p, extra = {}) {
    await page.send("Input.dispatchMouseEvent",
      { type, x: p.x, y: p.y, button: "left",
        buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra });
  }
  async function drag(x1, y1, x2, y2) {
    const a = await toClient(x1, y1), b = await toClient(x2, y2);
    await mouse("mousePressed", a);
    await mouse("mouseMoved", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    await mouse("mouseMoved", b);
    await mouse("mouseReleased", b);
    await sleep(60);
  }
  async function clickImage(x, y) {
    const p = await toClient(x, y);
    await mouse("mousePressed", p);
    await mouse("mouseReleased", p);
    await sleep(60);
  }
  const tool = (id) => page.eval(
    `document.querySelector('[data-tool="${id}"]').click()`);
  const items = async () =>
    (await page.eval("EwEditor.getState()")).doc.items;

  await tool("rect");    await drag(200, 250, 950, 620);
  await tool("arrow");   await drag(1100, 900, 1700, 350);
  await tool("pin");     await clickImage(1500, 800);
  await tool("text");    await clickImage(250, 760);
  await page.send("Input.insertText", { text: "Check this header" });
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "Enter", code: "Enter" });
  await page.send("Input.dispatchKeyEvent",
    { type: "keyUp", key: "Enter", code: "Enter" });
  await sleep(120);
  let list1 = await items();
  check("rect/arrow/pin/text placed",
    ["rect", "arrow", "pin", "text"].every(
      (t) => list1.some((i) => i.type === t)),
    list1.map((i) => i.type).join(","));
  check("pin numbered 1, text kept",
    list1.find((i) => i.type === "pin").n === 1 &&
    list1.find((i) => i.type === "text").text === "Check this header");
  /* v0.3.11: while still editing the tall capture, the top download
     has flipped to Download edited and both saved indicators show. */
  await until(() => page.eval(
    "document.getElementById('edSaved').textContent === 'Edits saved ✓' && " +
    "document.getElementById('downloadBtn').textContent.includes('Download edited')"),
    "saved pill + top Download edited while editing");
  check("while editing: Edits saved ✓ pill + top Download edited",
    await page.eval(
      "!document.getElementById('editsNote').hidden && " +
      "document.getElementById('editsNote').textContent.includes('Edits saved ✓') && " +
      "EwEditor.isOpen()"));

  /* select the rectangle by its top edge, drag it, delete, undo, redo */
  await tool("select");
  const before = list1.find((i) => i.type === "rect");
  await drag(575, 250, 655, 310);
  list1 = await items();
  const moved = list1.find((i) => i.type === "rect");
  check("select + move drags the rectangle",
    Math.abs(moved.x - before.x - 80) < 6 &&
    Math.abs(moved.y - before.y - 60) < 6,
    `dx=${Math.round(moved.x - before.x)} dy=${Math.round(moved.y - before.y)}`);
  await page.eval("document.getElementById('edCanvas').focus()");
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "Delete", code: "Delete" });
  await sleep(80);
  check("Delete removes the selection",
    !(await items()).some((i) => i.type === "rect"));
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "z", code: "KeyZ", modifiers: 2 });
  await sleep(80);
  check("Ctrl+Z undo restores it",
    (await items()).some((i) => i.type === "rect"));
  await page.eval("document.getElementById('edRedo').click()");
  await sleep(80);
  check("Redo deletes again",
    !(await items()).some((i) => i.type === "rect"));
  await page.eval("document.getElementById('edUndo').click()");
  await sleep(80);

  /* v0.3.11 header/note rows push the stage down; scroll it into
     view so lower drag points are inside the viewport. */
  await page.eval("document.getElementById('edStage')" +
    ".scrollIntoView({ block: 'center' })");
  await sleep(150);
  await tool("blur");      await drag(200, 950, 1000, 1090);
  await tool("redact");    await drag(1200, 950, 1750, 1040);
  await tool("highlight"); await drag(200, 665, 950, 725);
  await tool("ellipse");   await drag(1250, 120, 1950, 520);
  await tool("line");      await drag(250, 1160, 900, 1120);
  await tool("freehand");
  {
    const pts = [[1200, 1160], [1400, 1100], [1600, 1170], [1800, 1110]];
    const first = await toClient(pts[0][0], pts[0][1]);
    await mouse("mousePressed", first);
    for (const [x, y] of pts.slice(1)) await mouse("mouseMoved", await toClient(x, y));
    await mouse("mouseReleased", await toClient(1800, 1110));
    await sleep(80);
  }
  list1 = await items();
  check("blur/redact/highlight/circle/line/freehand placed",
    ["blur", "redact", "highlight", "ellipse", "line", "freehand"].every(
      (t) => list1.some((i) => i.type === t)),
    list1.length + " annotations");
  await shot("ew-editor-annotated.png");

  /* zoom + pan + minimap on the tall image */
  const scaleBefore = (await page.eval("EwEditor.getState()")).view.scale;
  await page.eval("document.getElementById('edZoomIn').click()");
  const scaleAfter = (await page.eval("EwEditor.getState()")).view.scale;
  check("zoom in", scaleAfter > scaleBefore,
        Math.round(scaleBefore * 100) + "% -> " +
        Math.round(scaleAfter * 100) + "%");
  await page.eval("document.getElementById('edZoomLabel').click()");
  await page.eval("document.getElementById('edCanvas').focus()");
  const tyBefore = (await page.eval("EwEditor.getState()")).view.ty;
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "PageDown", code: "PageDown" });
  await sleep(80);
  const tyAfter = (await page.eval("EwEditor.getState()")).view.ty;
  check("PageDown pans the tall capture", tyAfter < tyBefore - 100,
        Math.round(tyBefore) + " -> " + Math.round(tyAfter));
  await page.eval("document.getElementById('edStage')" +
    ".scrollIntoView({ block: 'center' })");
  await sleep(250);
  const miniBox = await page.eval(`(() => {
    const r = document.getElementById("edMini").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom - 12 };
  })()`);
  await mouse("mousePressed", miniBox);
  await mouse("mouseReleased", miniBox);
  await sleep(120);
  const tyMini = (await page.eval("EwEditor.getState()")).view.ty;
  check("overview strip jumps near the bottom", tyMini < -3000,
        "ty=" + Math.round(tyMini));
  await page.eval("document.getElementById('edZoomLabel').click()");
  await sleep(80);

  /* exports flatten the whole tall scene */
  for (const [format, minSize] of [["png", 200000], ["jpg", 100000]]) {
    const out = await page.eval(`EwEditor.exportBlob("${format}")
      .then(o => ({ size: o.blob.size, type: o.blob.type,
                    filename: o.filename, width: o.width,
                    height: o.height, downscaled: o.downscaled }))`);
    check("export " + format.toUpperCase() + " whole tall image",
      out.width === 2178 && out.height === 16384 && !out.downscaled &&
      out.size > minSize && /-edited\./.test(out.filename),
      `${out.width}x${out.height} ${Math.round(out.size / 1024)}KB ${out.filename}`);
  }
  const pdf = await page.eval(`EwEditor.exportBlob("pdf")
    .then(async o => ({ size: o.blob.size, pages: o.pages,
      filename: o.filename,
      head: new TextDecoder().decode(
        new Uint8Array(await o.blob.arrayBuffer()).slice(0, 8)) }))`);
  check("export PDF slices tall capture into pages",
    pdf.head.startsWith("%PDF-") && pdf.pages >= 5 &&
    /-edited\.pdf$/.test(pdf.filename),
    pdf.pages + " pages, " + Math.round(pdf.size / 1024) + "KB");
  const shareState = await page.eval(`({
    supported: !!(navigator.share && navigator.canShare),
    disabled: document.getElementById("edShare").disabled,
    copyEnabled: !document.getElementById("edCopy").disabled })`);
  check("copy offered; share only where supported",
    shareState.copyEnabled &&
    shareState.disabled === !shareState.supported,
    JSON.stringify(shareState));

  /* crop first, then an explicit device mockup */
  await page.eval("document.getElementById('editor')" +
    ".scrollIntoView({ block: 'start' })");
  await sleep(250);
  await tool("crop");
  await drag(150, 180, 1750, 1080);
  await page.eval("document.getElementById('edCropApply').click()");
  await sleep(150);
  state = await page.eval("EwEditor.getState()");
  check("crop applied where drawn", !!state.doc.crop &&
    Math.abs(state.doc.crop.y - 180) < 12 && state.doc.crop.w > 1400,
        JSON.stringify(state.doc.crop));
  check("mockup unlocked after crop",
    await page.eval("document.getElementById('edMockup').disabled") === false);
  await page.eval(`(() => {
    const s = document.getElementById("edMockup");
    s.value = "phone";
    s.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await sleep(200);
  state = await page.eval("EwEditor.getState()");
  check("phone mockup chosen explicitly", state.doc.mockup === "phone");
  const framed = await page.eval(`EwEditor.exportBlob("png")
    .then(o => ({ width: o.width, height: o.height, size: o.blob.size }))`);
  check("mockup export includes the frame",
    framed.width > state.doc.crop.w && framed.height > state.doc.crop.h,
    framed.width + "x" + framed.height);
  await shot("ew-editor-crop-mockup.png");

  /* v0.3.10 regression: closing the editor SAVES. The closed page
     must preview the edited composite, Download edited primary,
     and reopening/reloading must restore the doc. */
  const itemsBeforeClose = state.doc.items.length;
  await page.eval("document.getElementById('edClose').click()");
  await until(() => page.eval(
    "!EwEditor.isOpen() && " +
    "document.getElementById('downloadBtn').textContent.includes('Download edited') && " +
    "document.getElementById('shot').src.startsWith('blob:')"),
    "closed preview shows edited composite");
  check("close saves: edited preview + Download edited primary", true);
  check("close saves: original secondary, copy edited, note shown",
    await page.eval(
      "!document.getElementById('originalBtn').hidden && " +
      "document.getElementById('copyBtn').textContent.includes('Copy edited') && " +
      "!document.getElementById('editsNote').hidden && " +
      "!document.getElementById('discardBtn').hidden"));
  const storedDoc = await page.eval(`(async () => {
    const got = await chrome.storage.session.get(["ewEditorDoc:synthetic1"]);
    const doc = got["ewEditorDoc:synthetic1"];
    return doc ? { bytes: JSON.stringify(doc).length,
      items: doc.doc.items.length, crop: !!doc.doc.crop,
      mockup: doc.doc.mockup } : null;
  })()`);
  check("doc persisted as small vector JSON in session storage",
    !!storedDoc && storedDoc.bytes < 200000 &&
    storedDoc.items === itemsBeforeClose && storedDoc.crop &&
    storedDoc.mockup === "phone",
    JSON.stringify(storedDoc));
  await shot("ew-editor-closed-edits-saved.png");

  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "EwEditor.isOpen() && EwEditor.getState().doc.items.length === " +
    itemsBeforeClose), "reopen restores annotations");
  state = await page.eval("EwEditor.getState()");
  check("reopen restores crop + mockup + undo history",
    !!state.doc.crop && state.doc.mockup === "phone" && state.canUndo);
  await page.eval("document.getElementById('edClose').click()");
  await sleep(300);

  /* Reload the capture page: edits survive (session doc), preview
     is edited again without opening the editor. */
  await page.send("Page.navigate", { url: captureUrl });
  await until(() => page.eval(
    "!!window.EwEditor && " +
    "document.getElementById('downloadBtn').textContent.includes('Download edited') && " +
    "document.getElementById('shot').src.startsWith('blob:')"),
    "reload restores edited preview");
  check("reload restores edits saved", true);
  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "EwEditor.isOpen() && EwEditor.getState().doc.items.length === " +
    itemsBeforeClose), "reload + reopen restores doc");
  check("reload + reopen restores annotations", true);
  await page.eval("document.getElementById('edClose').click()");
  await sleep(300);

  /* Explicit Discard edits is the only removal. */
  await page.eval("window.confirm = () => true;" +
    "document.getElementById('discardBtn').click()");
  await until(() => page.eval(
    "document.getElementById('downloadBtn').textContent.includes('Download original') && " +
    "document.getElementById('discardBtn').hidden"),
    "discard resets to original");
  const afterDiscard = await page.eval(`(async () => {
    const got = await chrome.storage.session.get(["ewEditorDoc:synthetic1"]);
    return { stored: !!got["ewEditorDoc:synthetic1"],
      src: document.getElementById('shot').src.slice(0, 5) };
  })()`);
  check("discard removes doc and shows original",
    !afterDiscard.stored && afterDiscard.src === "data:",
    JSON.stringify(afterDiscard));
  /* Re-annotate so the replaced-capture check below still proves
     edits do not ride onto the next capture. */
  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "EwEditor.isOpen() && EwEditor.getState().imgH === 16384"),
    "editor reopened");
  await tool("freehand");
  await drag(200, 250, 1200, 700);
  await sleep(500);
  check("re-annotated after discard, doc autosaved again",
    await page.eval(`(async () => {
      const got = await chrome.storage.session.get(["ewEditorDoc:synthetic1"]);
      return !!got["ewEditorDoc:synthetic1"] &&
        got["ewEditorDoc:synthetic1"].doc.items.length === 1;
    })()`));
  /* v0.3.11: Ctrl+S while typing a label saves & closes, label
     committed — never the browser Save dialog. */
  await tool("text");
  await clickImage(250, 1100);
  await page.send("Input.insertText", { text: "Save me with Ctrl S" });
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "s", code: "KeyS", modifiers: 2 });
  await page.send("Input.dispatchKeyEvent",
    { type: "keyUp", key: "s", code: "KeyS", modifiers: 2 });
  await until(() => page.eval(
    "!EwEditor.isOpen() && " +
    "document.getElementById('downloadBtn').textContent.includes('Download edited')"),
    "Ctrl+S saves & closes");
  check("Ctrl+S while typing: closed, label saved, Download edited",
    await page.eval(`(async () => {
      const got = await chrome.storage.session.get(["ewEditorDoc:synthetic1"]);
      const doc = got["ewEditorDoc:synthetic1"];
      return !!doc && doc.doc.items.length === 2 &&
        doc.doc.items.some((i) => i.type === "text" &&
          i.text === "Save me with Ctrl S") &&
        document.getElementById("editBtn").textContent
          .includes("edits saved");
    })()`));
  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "EwEditor.isOpen() && EwEditor.getState().doc.items.length === 2"),
    "reopen after Ctrl+S restores both marks");

  /* a newer capture replaces this one: edits must not ride along */
  await page.eval(`(async () => {
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 800;
    const g = c.getContext("2d");
    g.fillStyle = "#e6f4ec"; g.fillRect(0, 0, 1200, 800);
    g.fillStyle = "#17141f"; g.font = "700 56px system-ui, sans-serif";
    g.fillText("Visible-area synthetic", 70, 140);
    await chrome.storage.session.set({ ewCapture: {
      id: "synthetic2", kind: "visible", status: "done",
      url: "https://example.com/visible", title: "Visible synthetic",
      label: "Visible area", width: 1200, height: 800,
      filename: "everywidth-example-com-visible-visible-20261225-120500.png",
      dataUrl: c.toDataURL("image/png"),
      at: new Date().toISOString() } });
  })()`);
  await until(() => page.eval(
    "!EwEditor.isOpen() && EwEditor.getState().doc.items.length === 0"),
    "replaced capture closes editor and drops edits");
  check("replaced capture closes editor and drops edits", true);
  check("replaced capture clears the old saved doc",
    await page.eval(`(async () => {
      const got = await chrome.storage.session.get(["ewEditorDoc:synthetic1"]);
      return !got["ewEditorDoc:synthetic1"];
    })()`));
  await page.send("Page.navigate",
    { url: captureUrl.replace("synthetic1", "synthetic2") });
  await until(() => page.eval(
    "!!window.EwEditor && !document.getElementById('editBtn').disabled"),
    "visible capture page");
  await page.eval("document.getElementById('editBtn').click()");
  await until(() => page.eval(
    "EwEditor.isOpen() && EwEditor.getState().imgW === 1200"),
    "editor on visible capture");
  check("visible-area mockup available without crop",
    await page.eval("document.getElementById('edMockup').disabled") === false);
  await page.eval("document.getElementById('edCanvas').focus()");
  await page.send("Input.dispatchKeyEvent",
    { type: "keyDown", key: "r", code: "KeyR" });
  await sleep(80);
  check("keyboard shortcut picks Rectangle",
    (await page.eval("EwEditor.getState()")).tool === "rect");
  await page.eval(`(() => {
    const s = document.getElementById("edMockup");
    s.value = "browser";
    s.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await sleep(200);
  const browserFramed = await page.eval(`EwEditor.exportBlob("png")
    .then(o => ({ width: o.width, height: o.height }))`);
  check("browser mockup export includes bar + padding",
    browserFramed.width > 1200 && browserFramed.height > 800,
    browserFramed.width + "x" + browserFramed.height);
  await shot("ew-editor-visible-browser-mockup.png");

  /* mobile viewport: toolbar wraps, nothing overflows sideways */
  await page.send("Emulation.setDeviceMetricsOverride",
    { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const mobile = await page.eval(`({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    tools: document.querySelectorAll("#edTools .ed-tool").length,
    stageW: document.getElementById("edStage").clientWidth })`);
  check("mobile layout fits without sideways overflow",
    mobile.scrollW <= mobile.innerW + 1 && mobile.tools === 13,
    JSON.stringify(mobile));
  await shot("ew-editor-mobile.png");

  const pageErrors = page.events.filter(
    (e) => e.method === "Runtime.exceptionThrown");
  check("no page exceptions", pageErrors.length === 0,
        pageErrors.length ? JSON.stringify(pageErrors[0]).slice(0, 300) : "");
} catch (err) {
  failures++;
  console.error("ERROR", err.message);
  if (chromeLog) console.error(chromeLog.slice(-800));
} finally {
  chrome.kill("SIGKILL");
  fs.rmSync(profile, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL BROWSER CHECKS PASSED");
process.exit(failures ? 1 : 0);
