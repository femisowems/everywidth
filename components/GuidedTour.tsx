"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { probeExtensionVersion } from "@/lib/extension-capture";
import {
  extensionUpdateAdvice,
  extensionUpdateMessage,
  EXTENSION_RELEASE_URL,
} from "@/lib/capture";
import { useEverywidthStore } from "@/lib/store";
import {
  TOUR_STEPS,
  TOUR_STORAGE_KEY,
  clampTourStep,
  parseTourStatus,
  placeTourCard,
  shouldShowTourPill,
  type TourRect,
  type TourStatus,
} from "@/lib/tour";

/**
 * First-visit guided tour.
 *
 * A slim pill ("New here? 30-second tour") invites; it never blocks
 * the workspace and disappears for good on Maybe later / × / tour
 * completion (localStorage). Replay lives in the footer, Guide, Help
 * and the command palette (all route here via `startNonce` or
 * `?tour=1`). Six spotlight steps scroll their target into view and
 * ring it; the card docks as a bottom sheet on phones. Keyboard:
 * ←/→ steps, Esc skips. Focus lands on the card and returns to the
 * invoker on close.
 */

interface GuidedTourProps {
  /** Increment to (re)start the tour, e.g. from the command palette. */
  startNonce: number;
  /** Arrived via ?tour=1 (footer / Guide / Help replay links). */
  autoStart?: boolean;
  /** Lets the workspace pause its own shortcuts while touring. */
  onOpenChange?: (open: boolean) => void;
}

function readStatus(): TourStatus | null {
  try {
    return parseTourStatus(window.localStorage.getItem(TOUR_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStatus(status: TourStatus) {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, status);
  } catch {
    /* private mode etc. — the pill simply returns next visit */
  }
}

export function GuidedTour({ startNonce, autoStart, onOpenChange }: GuidedTourProps) {
  const [pillVisible, setPillVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TourRect | null>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number; width: number; sheet: boolean } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const invokerRef = useRef<HTMLElement | null>(null);
  const startedForNonce = useRef(0);
  const autoStarted = useRef(false);

  const step = TOUR_STEPS[clampTourStep(stepIndex)];
  const extensionDetected = useEverywidthStore((s) => s.extensionDetected);
  const extensionVersion = useEverywidthStore((s) => s.extensionVersion);
  const setExtensionDetected = useEverywidthStore((s) => s.setExtensionDetected);
  const [checkingExtension, setCheckingExtension] = useState(false);
  const [extensionChecked, setExtensionChecked] = useState(false);

  const checkExtension = useCallback(async () => {
    setCheckingExtension(true);
    try {
      const version = await probeExtensionVersion();
      setExtensionDetected(Boolean(version), version);
    } finally {
      setCheckingExtension(false);
      setExtensionChecked(true);
    }
  }, [setExtensionDetected]);

  const start = useCallback(() => {
    invokerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPillVisible(false);
    setStepIndex(0);
    setOpen(true);
  }, []);

  const finish = useCallback(
    (status: TourStatus) => {
      writeStatus(status);
      setOpen(false);
      setPillVisible(false);
      invokerRef.current?.focus({ preventScroll: true });
    },
    [],
  );

  // First visit: show the pill (after a beat, so the workspace paints
  // first). Dismissed/completed visitors never see it again.
  useEffect(() => {
    if (autoStart) return;
    if (!shouldShowTourPill(readStatus())) return;
    const timer = window.setTimeout(() => setPillVisible(true), 600);
    return () => window.clearTimeout(timer);
  }, [autoStart]);

  useEffect(() => {
    if (autoStart && !autoStarted.current) {
      autoStarted.current = true;
      start();
    }
  }, [autoStart, start]);

  useEffect(() => {
    if (startNonce > 0 && startedForNonce.current !== startNonce) {
      startedForNonce.current = startNonce;
      start();
    }
  }, [startNonce, start]);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  // Spotlight: scroll the step target into view, then track its rect
  // (scroll/resize) and place the card beside it.
  useEffect(() => {
    if (!open) return;
    const target = document.querySelector<HTMLElement>(
      `[data-tour="${step.target}"]`,
    );
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "center",
      inline: "nearest",
    });
    let raf = 0;
    const measure = () => {
      const viewport = {
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight,
      };
      const rect = target?.getBoundingClientRect();
      const nextRect: TourRect | null = rect
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null;
      setTargetRect(nextRect);
      const cardHeight = cardRef.current?.offsetHeight ?? 230;
      setCardPos(placeTourCard(nextRect, viewport, { width: 360, height: cardHeight }));
    };
    const settle = window.setTimeout(measure, reduced ? 30 : 380);
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    window.visualViewport?.addEventListener("resize", onMove);
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      window.visualViewport?.removeEventListener("resize", onMove);
    };
  }, [open, step]);

  // Focus the card on open/step change so keyboard + screen readers
  // follow the tour.
  useEffect(() => {
    if (open) cardRef.current?.focus({ preventScroll: true });
  }, [open, stepIndex]);

  const next = useCallback(() => {
    if (stepIndex >= TOUR_STEPS.length - 1) finish("completed");
    else setStepIndex((value) => clampTourStep(value + 1));
  }, [stepIndex, finish]);

  const back = useCallback(() => {
    setStepIndex((value) => clampTourStep(value - 1));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish("dismissed");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, next, back, finish]);

  const dismissPill = () => {
    writeStatus("dismissed");
    setPillVisible(false);
  };

  return (
    <>
      {pillVisible && !open && (
        <div className="tour-pill no-print" role="region" aria-label="Guided tour invitation">
          <span className="tour-pill-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88" />
            </svg>
          </span>
          <span className="tour-pill-text">New here? 30-second tour</span>
          <button type="button" className="tour-pill-take" onClick={start}>
            Take tour
          </button>
          <button type="button" className="tour-pill-later" onClick={dismissPill}>
            Maybe later
          </button>
          <button
            type="button"
            className="tour-pill-close"
            aria-label="Dismiss tour invitation"
            onClick={dismissPill}
          >
            ×
          </button>
        </div>
      )}

      {open && (
        <div className="tour-layer no-print">
          {targetRect && (
            <div
              className="tour-spotlight"
              aria-hidden="true"
              style={{
                left: targetRect.left - 6,
                top: targetRect.top - 6,
                width: targetRect.width + 12,
                height: targetRect.height + 12,
              }}
            />
          )}
          <div
            ref={cardRef}
            className={`tour-card${cardPos?.sheet ? " tour-card-sheet" : ""}`}
            role="dialog"
            aria-modal="false"
            aria-labelledby="tour-title"
            aria-describedby="tour-body"
            tabIndex={-1}
            style={
              cardPos
                ? { left: cardPos.left, top: cardPos.top, width: cardPos.width }
                : undefined
            }
          >
            <p className="tour-progress-label" aria-live="polite">
              Step {stepIndex + 1} of {TOUR_STEPS.length}
            </p>
            <h2 id="tour-title">{step.title}</h2>
            <p id="tour-body">{step.body}</p>
            {step.id === "extension" && (
              <div className="tour-extension">
                {extensionDetected ? (
                  extensionUpdateAdvice(extensionVersion) === "current" ? (
                    <p className="tour-extension-status is-on" role="status">
                      ● Extension detected{extensionVersion ? ` — v${extensionVersion}` : ""}.
                      Blocked sites load live, capture is silent, and cross-origin
                      frames sync scroll. Nothing else to install.
                    </p>
                  ) : (
                    <p className="tour-extension-status is-update" role="alert">
                      ⚠ Extension detected{extensionVersion ? ` — v${extensionVersion}` : ""}.{" "}
                      {extensionUpdateMessage(extensionVersion)}{" "}
                      <Link href="/help#install" onClick={() => finish("completed")}>
                        Update extension in Help
                      </Link>
                      {" · "}
                      <a href={EXTENSION_RELEASE_URL} target="_blank" rel="noreferrer">
                        GitHub Release v0.3.12 ↗
                      </a>
                    </p>
                  )
                ) : (
                  <>
                    <p className="tour-extension-status" role="status">
                      {checkingExtension
                        ? "Checking this browser…"
                        : extensionChecked
                          ? "No extension detected in this browser — no prompt, nothing blocked. Get it only if you want blocked sites live."
                          : "Not checked yet. Checking is quiet — no prompt either way."}
                    </p>
                    <p className="tour-extension-without">
                      <b>Continue without it:</b> embeddable sites, localhost and
                      the demo preview live; share links, QR codes and the capture
                      editor all work. The extension is only needed for blocked
                      sites live, silent capture, and cross-origin sync scroll.
                    </p>
                  </>
                )}
              </div>
            )}
            <div className="tour-dots" aria-hidden="true">
              {TOUR_STEPS.map((item, index) => (
                <span
                  key={item.id}
                  className={`tour-dot${index === stepIndex ? " is-current" : index < stepIndex ? " is-done" : ""}`}
                />
              ))}
            </div>
            <div className="tour-actions">
              <button
                type="button"
                className="btn ghost small"
                onClick={() => finish("dismissed")}
              >
                Skip tour
              </button>
              <span className="spacer" />
              {stepIndex > 0 && (
                <button type="button" className="btn ghost small" onClick={back}>
                  Back
                </button>
              )}
              {step.id === "extension" && !extensionDetected && (
                <>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => void checkExtension()}
                    disabled={checkingExtension}
                  >
                    {checkingExtension ? "Checking…" : "Check now"}
                  </button>
                  <Link
                    className="btn ghost small"
                    href="/help#install"
                    onClick={() => finish("completed")}
                  >
                    Get extension
                  </Link>
                </>
              )}
              {step.id === "extension" && extensionDetected && (
                <>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => void checkExtension()}
                    disabled={checkingExtension}
                  >
                    {checkingExtension ? "Checking…" : "Check now"}
                  </button>
                  {extensionUpdateAdvice(extensionVersion) !== "current" && (
                    <Link
                      className="btn ghost small"
                      href="/help#install"
                      onClick={() => finish("completed")}
                    >
                      Update extension
                    </Link>
                  )}
                </>
              )}
              <button type="button" className="btn small" onClick={next}>
                {step.id === "extension" && !extensionDetected
                  ? "Continue without"
                  : stepIndex >= TOUR_STEPS.length - 1
                    ? "Done"
                    : "Next"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
