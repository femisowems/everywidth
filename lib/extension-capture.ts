import { CaptureCancelledError, type CaptureScope } from "./capture";

/**
 * Bridge to Everywidth — Preview & Unblock v0.3.5+.
 *
 * The page cannot call chrome.tabs.captureVisibleTab. It asks the
 * extension content script (Everywidth origins only) to relay one
 * bound request to the service worker. The worker photographs the
 * sender tab, crops to the device rect there, and returns only that
 * crop — no getDisplayMedia screen-share prompt, and the rest of the
 * tab never reaches page JavaScript.
 */
export interface ExtensionCaptureProgress {
  segment: number;
  totalSegments: number;
  percent: number;
  message: string;
}

export interface ExtensionCaptureResult {
  canvas: HTMLCanvasElement;
  notes: string[];
  capturedHeight: number;
  segments: number;
  truncated: boolean;
}

interface BridgeMessage {
  type?: string;
  requestId?: string;
  ok?: boolean;
  error?: string;
  cancelled?: boolean;
  dataUrl?: string;
  width?: number;
  height?: number;
  capturedHeight?: number;
  segments?: number;
  truncated?: boolean;
  notes?: string[];
  segment?: number;
  totalSegments?: number;
  percent?: number;
  message?: string;
}

function requestId(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `ewcap-${random}`;
}

async function dataUrlToCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () =>
      reject(new Error("The extension returned an unreadable capture."));
    image.src = dataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.drawImage(image, 0, 0);
  return canvas;
}

export async function captureWithExtension(input: {
  scope: CaptureScope;
  element: HTMLElement;
  iframe: HTMLIFrameElement | null;
  targetUrl: string;
  deviceWidth: number;
  deviceHeight: number;
  shouldCancel?: () => boolean;
  onProgress?: (progress: ExtensionCaptureProgress) => void;
}): Promise<ExtensionCaptureResult> {
  const id = requestId();
  const rect = input.element.getBoundingClientRect();
  const previousName = input.iframe?.name ?? "";
  // A browsing-context name lets the worker identify this exact frame
  // among identical device frames when it scrolls for full page.
  if (input.iframe) input.iframe.name = id;

  try {
    const response = await new Promise<BridgeMessage>((resolve, reject) => {
      const timeoutMs = input.scope === "full" ? 240_000 : 30_000;
      let cancelSent = false;
      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        window.clearTimeout(timer);
        window.clearInterval(cancelPoll);
      };
      const onMessage = (event: MessageEvent) => {
        if (event.source !== window || event.origin !== window.location.origin)
          return;
        const data = event.data as BridgeMessage | null;
        if (!data || data.requestId !== id) return;
        if (data.type === "everywidth-unblock:capture-progress") {
          input.onProgress?.({
            segment: data.segment ?? 0,
            totalSegments: data.totalSegments ?? 0,
            percent: data.percent ?? 0,
            message: data.message ?? "Capturing with the extension…",
          });
          return;
        }
        if (data.type !== "everywidth-unblock:capture-result") return;
        cleanup();
        resolve(data);
      };
      const timer = window.setTimeout(() => {
        cleanup();
        reject(
          new Error(
            "The Everywidth extension did not answer. Reload the extension " +
              "(v0.3.5 or newer) and this tab, then try again.",
          ),
        );
      }, timeoutMs);
      const cancelPoll = window.setInterval(() => {
        if (!cancelSent && input.shouldCancel?.()) {
          cancelSent = true;
          window.postMessage(
            { type: "everywidth-unblock:capture-cancel", requestId: id },
            window.location.origin,
          );
        }
      }, 150);
      window.addEventListener("message", onMessage);
      window.postMessage(
        {
          type: "everywidth-unblock:capture",
          requestId: id,
          scope: input.scope,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          viewport: {
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio || 1,
          },
          targetUrl: input.targetUrl,
          deviceWidth: input.deviceWidth,
          deviceHeight: input.deviceHeight,
          frameName: id,
        },
        window.location.origin,
      );
    });

    if (response.cancelled) throw new CaptureCancelledError();
    if (!response.ok || !response.dataUrl) {
      throw new Error(
        response.error ||
          "Extension capture failed. Reload Everywidth — Preview & Unblock and try again.",
      );
    }
    const canvas = await dataUrlToCanvas(response.dataUrl);
    return {
      canvas,
      notes: response.notes ?? [],
      capturedHeight: response.capturedHeight ?? input.deviceHeight,
      segments: response.segments ?? 1,
      truncated: Boolean(response.truncated),
    };
  } finally {
    if (input.iframe && input.iframe.name === id)
      input.iframe.name = previousName;
  }
}
