"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { presetById } from "@/lib/devices";
import { createQrCode } from "@/lib/qrcode";
import {
  buildShareLink,
  encodeShareState,
  shareUrlValue,
} from "@/lib/share-state";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";
import { copyText, useToasts } from "./Toasts";

/**
 * Share this setup: a short readable link (`?u=google.com&p=start`)
 * plus a QR code drawn on this device. Nothing is uploaded and no
 * shortener is involved, so the link cannot expire or be deleted —
 * and the previewed site is never sent to a third party.
 */
export function ShareDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const { toast } = useToasts();
  const [copied, setCopied] = useState(false);
  const [qrOk, setQrOk] = useState(true);
  const [canNativeShare, setCanNativeShare] = useState(false);

  // Snapshot the setup when the dialog opens, so the link, QR and
  // summary always describe the same thing.
  const snapshot = useMemo(() => {
    if (!open || typeof window === "undefined") return null;
    const data = toWorkspaceData(useEverywidthStore.getState());
    const base = `${window.location.origin}${window.location.pathname}`;
    const link = buildShareLink(base, data);
    const legacyLength = base.length + encodeShareState(data).length;
    const site =
      data.mode === "url" && data.url ? shareUrlValue(data.url) : "Built-in demo page";
    const preset = data.preset ? presetById(data.preset) : null;
    const screens = `${data.frames.length} screen${data.frames.length === 1 ? "" : "s"}`;
    return {
      link,
      legacyLength,
      site,
      detail: preset ? `${preset.label} · ${screens}` : screens,
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      setCopied(false);
      setCanNativeShare(typeof navigator !== "undefined" && "share" in navigator);
      dialog.showModal();
      requestAnimationFrame(() => copyRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus?.();
    }
  }, [open]);

  // Draw the QR locally (vendored encoder — see lib/qrcode.ts).
  useEffect(() => {
    if (!open || !snapshot) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const qr = createQrCode(snapshot.link);
      const count = qr.getModuleCount();
      const quiet = 4;
      const scale = Math.max(4, Math.floor(1024 / (count + quiet * 2)));
      canvas.width = canvas.height = (count + quiet * 2) * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#171225";
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (qr.isDark(row, col)) {
            ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale);
          }
        }
      }
      setQrOk(true);
    } catch {
      setQrOk(false);
    }
  }, [open, snapshot]);

  if (!snapshot) {
    return <dialog ref={dialogRef} className="app-dialog share-dialog" aria-hidden="true" />;
  }

  const copyLink = async () => {
    const ok = await copyText(snapshot.link);
    if (ok) {
      setCopied(true);
      toast("Share link copied — it restores this exact setup.");
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      const input = document.getElementById("share-link-input") as HTMLInputElement | null;
      input?.focus();
      input?.select();
      toast("Copy failed — the link is selected, copy it manually.");
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: "Everywidth setup",
        text: `See ${snapshot.site} at every width (${snapshot.detail})`,
        url: snapshot.link,
      });
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") void copyLink();
    }
  };

  const downloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const save = (href: string) => {
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = "everywidth-share-qr.png";
      document.body.appendChild(anchor);
      anchor.click();
      window.setTimeout(() => anchor.remove(), 500);
      toast("QR code downloaded — scan it to open this exact setup.");
    };
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) save(URL.createObjectURL(blob));
        else save(canvas.toDataURL("image/png"));
      }, "image/png");
    } else {
      save(canvas.toDataURL("image/png"));
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog share-dialog"
      aria-labelledby="share-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="share-head">
        <h2 id="share-title">Share this setup</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Close ✕
        </button>
      </div>
      <p className="share-summary">
        <strong>{snapshot.site}</strong> · {snapshot.detail}
      </p>
      <div className="share-qr-wrap">
        <canvas
          ref={canvasRef}
          className="share-qr"
          width={290}
          height={290}
          role="img"
          aria-label="QR code that opens this exact Everywidth setup"
          hidden={!qrOk}
        />
        <p className="share-qr-note">
          {qrOk
            ? "Point a phone camera at it — it opens this exact setup."
            : "This link is too long for a scannable QR code — copy it instead."}
        </p>
      </div>
      <div className="share-link-row">
        <input
          id="share-link-input"
          type="text"
          readOnly
          value={snapshot.link}
          aria-label="Share link"
          onFocus={(event) => event.target.select()}
        />
      </div>
      <div className="share-actions">
        <button ref={copyRef} type="button" className="btn" onClick={() => void copyLink()}>
          {copied ? "Copied ✓" : "Copy link"}
        </button>
        {canNativeShare ? (
          <button type="button" className="btn ghost" onClick={() => void nativeShare()}>
            Share…
          </button>
        ) : null}
        <button
          type="button"
          className="btn ghost"
          onClick={downloadQr}
          disabled={!qrOk}
        >
          Download QR PNG
        </button>
        <a
          className={`btn ghost${canNativeShare ? "" : " share-open-wide"}`}
          href={snapshot.link}
          target="_blank"
          rel="noreferrer"
        >
          Open link ↗
        </a>
      </div>
      <p className="share-meta" role="status" aria-live="polite">
        <strong>{snapshot.link.length} characters</strong>
        {snapshot.legacyLength > snapshot.link.length
          ? ` · old format: ${snapshot.legacyLength}`
          : ""}{" "}
        · made on this device, nothing uploaded
      </p>
      <details className="share-why">
        <summary>Could it be even shorter?</summary>
        <p>
          This link carries <strong>only what differs from the defaults</strong> — the
          common case is just <code>?u=google.com&amp;p=start</code>. Nothing is uploaded
          and no shortener is involved, so the link{" "}
          <strong>cannot expire or be deleted</strong>, and the site you are previewing is
          never sent to a third party. The QR code is drawn on this device too.
        </p>
        <p>
          A true <code>/s/abc123</code> link would need a server storing every setup (free
          tiers exist — Upstash Redis or Cloudflare KV — but it adds expiry, abuse and
          rate-limit handling, and breaks the “uploads nothing” promise). External
          shorteners (is.gd, TinyURL) are free and need no account, but they would see and
          permanently keep the previewed URL, and those links cannot be edited or deleted.
          Short-and-readable wins here.
        </p>
      </details>
    </dialog>
  );
}
