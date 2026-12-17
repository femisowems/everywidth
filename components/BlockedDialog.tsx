"use client";

import { useEffect, useRef } from "react";
import { blockedExplanationCopy, hostOf } from "@/lib/blocked";
import { effectiveRouterMode } from "@/lib/router";
import { useEverywidthStore } from "@/lib/store";
import { useToasts } from "./Toasts";

/**
 * Blocked-site explanation popup: one plain-language dialog per site
 * per session when a site can't be shown live (blocked framing
 * headers, or a frame stuck slow/blank), reopenable from any Why?
 * button. Native <dialog> showModal gives the focus trap and Escape;
 * focus lands on the title and returns to the trigger on close.
 * Width is clamped to the viewport (12px inset) and the dialog
 * scrolls internally, so it never clips on a phone.
 */
export function BlockedDialog() {
  const open = useEverywidthStore((s) => s.blockedDialogOpen);
  const kind = useEverywidthStore((s) => s.blockedDialogKind);
  const mode = useEverywidthStore((s) => s.mode);
  const url = useEverywidthStore((s) => s.url);
  const verdict = useEverywidthStore((s) => s.routerVerdict);
  const routerMode = useEverywidthStore((s) => s.routerMode);
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const close = useEverywidthStore((s) => s.closeBlockedExplanation);
  const setRouterMode = useEverywidthStore((s) => s.setRouterMode);
  const clearBlockedShown = useEverywidthStore((s) => s.clearBlockedShown);
  const requestHeaderCheck = useEverywidthStore((s) => s.requestHeaderCheck);
  const { toast } = useToasts();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const suppressReturnRef = useRef(false);

  const host = hostOf(url);
  const copy = blockedExplanationCopy(host, verdict.status, kind);
  const effective = effectiveRouterMode(routerMode, mode, verdict.status, extensionDetected);
  const blocked = verdict.status === "blocked";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      suppressReturnRef.current = false;
      dialog.showModal();
      requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    if (open) close();
    const target = returnFocusRef.current;
    if (
      !suppressReturnRef.current &&
      target &&
      target.isConnected &&
      !target.closest("dialog:not([open])")
    ) {
      target.focus?.({ preventScroll: true });
    }
    suppressReturnRef.current = false;
  };

  const pickMode = (next: "screenshot" | "extension") => {
    close();
    setRouterMode(next);
    toast(
      next === "screenshot"
        ? "Screenshot mode — guided tab capture today (you scroll the real tab; Everywidth stitches). Server-rendered exact widths need the headless service."
        : extensionDetected
          ? "Extension unblock — companion detected, frames should load live."
          : "Extension unblock — install the companion from the preview-mode panel to preview live.",
    );
  };

  const tryStaging = () => {
    suppressReturnRef.current = true;
    close();
    requestAnimationFrame(() => {
      const input = document.getElementById("url-input") as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
    toast("Paste a staging or localhost copy of this site — those preview live.");
  };

  const checkHeaders = () => {
    suppressReturnRef.current = true;
    // A definite verdict may re-explain itself once, even though this
    // site was already shown the softer unknown/slow copy.
    if (host) clearBlockedShown(host);
    close();
    requestHeaderCheck();
  };

  // Bold the header names in the plain-language body without HTML.
  const bodyParts = copy.body.split(/(X-Frame-Options|frame-ancestors|Check headers)/g);

  return (
    <dialog
      ref={dialogRef}
      id="blocked-dialog"
      className="app-dialog blocked-dialog"
      aria-labelledby="blocked-title"
      aria-describedby="blocked-body"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={handleClose}
      onClick={(event) => {
        const dialog = dialogRef.current;
        if (!dialog || event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          close();
        }
      }}
    >
      <div className="blocked-head">
        <div>
          <h2 id="blocked-title" ref={titleRef} tabIndex={-1}>
            {copy.title}
          </h2>
          <p className="blocked-url">{url}</p>
        </div>
        <span className={copy.pillClass}>{copy.pill}</span>
      </div>
      <p className="blocked-body" id="blocked-body">
        {bodyParts.map((part, index) =>
          part === "X-Frame-Options" || part === "frame-ancestors" || part === "Check headers" ? (
            <b key={index}>{part}</b>
          ) : (
            <span key={index}>{part}</span>
          ),
        )}
      </p>
      <dl className="blocked-headers">
        <div>
          <dt>Site</dt>
          <dd>{host || url}</dd>
        </div>
        <div>
          <dt>X-Frame-Options</dt>
          <dd>{verdict.xFrameOptions || "(not checked yet)"}</dd>
        </div>
        <div>
          <dt>frame-ancestors</dt>
          <dd>{verdict.frameAncestors || "(not checked yet)"}</dd>
        </div>
        <div>
          <dt>Verdict source</dt>
          <dd>{verdict.source || "—"}</dd>
        </div>
      </dl>
      <p className="blocked-alts">What you can do instead</p>
      <div className="blocked-actions">
        <button type="button" className="btn small" onClick={() => pickMode("screenshot")}>
          {effective === "screenshot"
            ? "Screenshot mode · current"
            : "Screenshot mode — guided today"}
        </button>
        <button type="button" className="btn ghost small" onClick={() => pickMode("extension")}>
          {effective === "extension"
            ? "Extension unblock · current"
            : extensionDetected
              ? "Extension unblock · detected"
              : "Extension unblock"}
        </button>
        <a
          className="btn ghost small"
          href={url || "#"}
          target="_blank"
          rel="noreferrer"
          onClick={() => close()}
        >
          Open original ↗
        </a>
        <button type="button" className="btn ghost small" onClick={tryStaging}>
          Try staging / localhost
        </button>
        {!blocked && (
          <button type="button" className="btn ghost small" onClick={checkHeaders}>
            Check headers
          </button>
        )}
        <button type="button" className="btn ghost small dismiss" onClick={() => close()}>
          Dismiss
        </button>
      </div>
      <p className="blocked-body" style={{ marginTop: 12 }}>
        On mobile, server-rendered Screenshot/headless works best (exact widths, images
        in frames, export/share — service pending); guided tab capture is limited by
        tab switching/display-capture support (desktop Chrome recommended); the Unblock
        extension is not available in mobile Chrome/Safari (desktop Chrome/Edge/Brave,
        or Android Firefox/Kiwi where supported). Open original / staging still works.
      </p>
    </dialog>
  );
}
