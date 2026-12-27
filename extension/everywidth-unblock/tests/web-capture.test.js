/* Silent Everywidth workspace capture (v0.3.7): geometry + bridge guards. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../capture-core.js");
const ROOT = path.join(__dirname, "..");

test("validateWebCapture accepts a fully visible device frame", () => {
  const out = core.validateWebCapture({
    scope: "full",
    rect: { left: 100, top: 80, width: 402, height: 874 },
    viewport: { innerWidth: 1440, innerHeight: 1000 },
    targetUrl: "https://github.com/"
  });
  assert.deepStrictEqual(out, { ok: true, truncated: false });
});

test("validateWebCapture refuses full page when frame is clipped", () => {
  const out = core.validateWebCapture({
    scope: "full",
    rect: { left: 100, top: 80, width: 1920, height: 1080 },
    viewport: { innerWidth: 1440, innerHeight: 1000 },
    targetUrl: "https://example.com/"
  });
  assert.strictEqual(out.ok, false);
  assert.match(out.message, /Zoom out or focus/);
});

test("validateWebCapture allows visible crop but labels truncation", () => {
  const out = core.validateWebCapture({
    scope: "visible",
    rect: { left: -20, top: 0, width: 402, height: 874 },
    viewport: { innerWidth: 1440, innerHeight: 1000 },
    targetUrl: "http://localhost:5173/"
  });
  assert.deepStrictEqual(out, { ok: true, truncated: true });
});

test("validateWebCapture rejects unsafe targets and geometry", () => {
  for (const input of [
    { scope: "visible", rect: { left: 0, top: 0, width: 0, height: 100 }, viewport: { innerWidth: 1000, innerHeight: 800 }, targetUrl: "https://example.com" },
    { scope: "visible", rect: { left: 0, top: 0, width: 100, height: 100 }, viewport: { innerWidth: 1000, innerHeight: 800 }, targetUrl: "javascript:alert(1)" },
    { scope: "visible", rect: { left: 0, top: 0, width: 100, height: 100 }, viewport: { innerWidth: 0, innerHeight: 800 }, targetUrl: "https://example.com" }
  ]) assert.strictEqual(core.validateWebCapture(input).ok, false);
});

test("webCropRect maps CSS rect to retina bitmap and clamps", () => {
  assert.deepStrictEqual(
    core.webCropRect({ left: 100, top: 50, width: 402, height: 874 }, { innerWidth: 1440, innerHeight: 1000 }, 2880, 2000),
    { x: 200, y: 100, w: 804, h: 1748, scaleX: 2, scaleY: 2, truncated: false }
  );
  const clipped = core.webCropRect({ left: -10, top: 900, width: 402, height: 874 }, { innerWidth: 1440, innerHeight: 1000 }, 1440, 1000);
  assert.deepStrictEqual(clipped, { x: 0, y: 900, w: 392, h: 100, scaleX: 1, scaleY: 1, truncated: true });
  assert.strictEqual(core.webCropRect({ left: 2000, top: 0, width: 100, height: 100 }, { innerWidth: 1440, innerHeight: 1000 }, 1440, 1000), null);
});

test("manifest: v0.3.10, scripting required, no debugger/screen-share permission", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.strictEqual(manifest.version, "0.3.10");
  assert.ok(manifest.permissions.includes("scripting"));
  assert.deepStrictEqual(manifest.optional_permissions, ["cookies", "browsingData", "privacy"]);
  assert.ok(!manifest.permissions.includes("debugger"));
  assert.deepStrictEqual(manifest.content_scripts[0].matches, [
    "https://everywidth.starterdev.com/*",
    "https://everywidth-xi.vercel.app/*",
    "http://localhost/*",
    "http://127.0.0.1/*"
  ]);
});

test("bridge is Everywidth-origin bound and worker crops before returning", () => {
  const content = fs.readFileSync(path.join(ROOT, "content.js"), "utf8");
  const background = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
  assert.match(content, /e\.origin !== window\.location\.origin/);
  assert.match(content, /everywidth-unblock:capture/);
  assert.match(background, /ewAllowedWebOrigin\(sender\.url\)/);
  assert.match(background, /sender\.frameId !== 0/);
  assert.match(background, /chrome\.tabs\.captureVisibleTab/);
  assert.match(background, /EwCaptureCore\.webCropRect/);
  assert.match(background, /rest of the tab was not returned/);
  assert.doesNotMatch(background, /getDisplayMedia/);
});

test("v0.3.7 re-injects bridge into open tabs; bridge is idempotent", () => {
  const content = fs.readFileSync(path.join(ROOT, "content.js"), "utf8");
  const background = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
  assert.match(background, /reinjectBridgeIntoOpenTabs/);
  assert.match(background, /chrome\.tabs\.query\(\{ url: EW_BRIDGE_MATCHES \}/);
  assert.match(background, /files: \["content\.js"\]/);
  assert.match(background, /onInstalled[\s\S]*reinjectBridgeIntoOpenTabs\(\)/);
  assert.match(content, /__everywidthBridge_/);
  assert.match(content, /chrome\.runtime\.id/);
});
