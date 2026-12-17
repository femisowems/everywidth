"use client";

import { EXTENSION_FILES, extensionZipEntries } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { createZipBlob } from "@/lib/zip";

function downloadBlob(filename: string, blob: Blob) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/**
 * Help content, collapsed below the workspace: install Unblock once,
 * then blocked sites just load live. Also explains why the workspace
 * used to look busy — the confirmations were proving things that the
 * silent handshake now proves on its own.
 */
export function UnblockHelp() {
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const setExtensionDetected = useEverywidthStore((s) => s.setExtensionDetected);

  const checkAgain = () => {
    const datasetVersion = document.documentElement.dataset.everywidthUnblock;
    if (datasetVersion) setExtensionDetected(true, datasetVersion);
    window.postMessage({ type: "everywidth-unblock:ping" }, "*");
  };

  return (
    <section className="unblock-install" aria-labelledby="unblock-help-title">
      <h2 id="unblock-help-title">Everywidth Unblock — install once, then it just works</h2>
      <p role="status">
        {extensionDetected ? (
          <>
            <b>
              Detected{extensionVersion ? ` · v${extensionVersion}` : ""} — you are done.
            </b>{" "}
            Blocked sites load live automatically; the workspace just shows a small
            “Unblock on” pill.
          </>
        ) : (
          <>
            <b>Not detected in this browser yet.</b> Install it once (below) and blocked
            sites preview live with no popups or confirmations.
          </>
        )}
      </p>
      <ol>
        <li>
          <b>Download everywidth-unblock.zip</b> below and unzip it.
        </li>
        <li>
          Open <span className="mono">chrome://extensions</span>, turn on{" "}
          <b>Developer mode</b>, choose <b>Load unpacked</b> and pick the unzipped folder
          (Edge/Brave: same flow; not available in mobile Chrome/Safari).
        </li>
        <li>
          Come back here and reload. That is it —{" "}
          <b>Auto detects Unblock and blocked sites load live on their own</b>. No mode to
          pick, no confirmation screens, just a small “Unblock on” pill.
        </li>
      </ol>
      <div className="btnrow">
        <button
          type="button"
          className="btn small"
          onClick={() =>
            downloadBlob("everywidth-unblock.zip", createZipBlob(extensionZipEntries()))
          }
        >
          ⬇ Download everywidth-unblock.zip (v0.2.0)
        </button>
        <button type="button" className="btn ghost small" onClick={checkAgain}>
          Check again
        </button>
        {EXTENSION_FILES.filter((file) => file.filename.endsWith("README.md")).map(
          (file) => (
            <button
              key={file.filename}
              type="button"
              className="btn ghost small"
              onClick={() =>
                downloadBlob(file.filename, new Blob([file.content], { type: file.mime }))
              }
            >
              README
            </button>
          ),
        )}
      </div>
      <p>
        <b>Why did this used to look so busy?</b> Some sites send{" "}
        <span className="mono">X-Frame-Options</span> / CSP{" "}
        <span className="mono">frame-ancestors</span> headers that forbid embedding, and
        the browser enforces that before any web page code runs — a normal page cannot
        override it, so Everywidth had to explain itself instead of showing blank frames.
        The confirmations were doing three jobs: proving the extension was really
        installed (the detection handshake), showing exactly what it strips and where
        (only sub-frames initiated by Everywidth; top-level browsing untouched), and being
        honest about what still cannot work (login/cookies, bot checks, DRM, mobile
        browsers). None of that needs to be on screen every time: the handshake now proves
        it silently, and the explanations live here in Help. The only confirmations left
        are the ones Chrome itself requires — installing the extension and granting its
        permission — plus the tab-share prompt if you choose guided capture. Without the
        extension, a small <b>Why?</b> button explains a blocked site instead of a popup
        interrupting you.
      </p>
      <p>
        Unblock is generic — it strips framing headers locally for{" "}
        <b>any http/https site</b> framed by Everywidth, not just the 10 test sites below.
        Disable or remove it anytime at <span className="mono">chrome://extensions</span>{" "}
        to restore normal browser behaviour.
      </p>
    </section>
  );
}
