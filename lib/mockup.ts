/**
 * Device mockup templates for visible Capture results: the captured
 * screen placed inside a phone, laptop/browser, or tablet/desktop
 * frame, downloadable alongside the plain screenshot. Full-page
 * captures stay plain — the tall stitch is the result, with no
 * mockup tabs, templates, backgrounds or Download both. Pure
 * planning helpers are unit-tested; drawing is canvas-only and
 * browser-guarded.
 */

export type MockupTemplate = "phone" | "laptop" | "tablet-desktop";
export type MockupBackground = "transparent" | "plum" | "light";

export const MOCKUP_TEMPLATES: { id: MockupTemplate; label: string }[] = [
  { id: "phone", label: "Phone" },
  { id: "laptop", label: "Laptop / browser" },
  { id: "tablet-desktop", label: "Tablet / desktop" },
];

export const MOCKUP_BACKGROUNDS: { id: MockupBackground; label: string }[] = [
  { id: "transparent", label: "Transparent" },
  { id: "plum", label: "Deep plum" },
  { id: "light", label: "Light" },
];

/**
 * Which capture results may offer a device mockup. Visible frame
 * captures only (including each frame of an individual-images set):
 * full-page, canvas and contact-sheet results are plain-only.
 */
export function isMockupEligible(input: {
  kind: string;
  viewport: { w: number; h: number } | null;
}): boolean {
  return (
    input.viewport !== null &&
    (input.kind === "frame" || input.kind === "individual")
  );
}

/** Pick the template that matches the captured device. */
export function autoMockupTemplate(input: {
  deviceName: string;
  w: number;
  h: number;
}): MockupTemplate {
  const name = input.deviceName.toLowerCase();
  if (/iphone|galaxy s|pixel|android|fold|phone/.test(name)) return "phone";
  if (/macbook|laptop|notebook/.test(name)) return "laptop";
  if (/ipad|tablet|tab |surface|desktop|monitor/.test(name))
    return "tablet-desktop";
  const aspect = input.w / Math.max(1, input.h);
  if (aspect < 0.75) return input.w < 600 ? "phone" : "tablet-desktop";
  if (aspect < 1.9 && input.w <= 1700) return "laptop";
  return "tablet-desktop";
}

/**
 * Source crop for the mockup screen: the whole visible capture.
 * (Full-page captures never reach the mockup — see isMockupEligible.)
 */
export function mockupSourceCrop(input: {
  canvasW: number;
  canvasH: number;
}): { sx: number; sy: number; sw: number; sh: number } {
  return { sx: 0, sy: 0, sw: input.canvasW, sh: input.canvasH };
}

export interface MockupPlan {
  outW: number;
  outH: number;
  screen: { x: number; y: number; w: number; h: number; radius: number };
  bezel: number;
  /** Extra height below the frame (laptop base / monitor stand). */
  baseH: number;
  /** Browser chrome bar height inside the laptop screen area. */
  chromeH: number;
}

/** Geometry for one template around a screen of the given aspect. */
export function mockupPlan(input: {
  template: MockupTemplate;
  screenAspect: number; // w / h
  targetScreenW?: number;
}): MockupPlan {
  const aspect = Math.max(0.3, Math.min(3.2, input.screenAspect));
  const screenW = Math.round(
    input.targetScreenW ??
      (input.template === "phone" ? 640 : input.template === "laptop" ? 1440 : 1280),
  );
  const screenH = Math.round(screenW / aspect);
  const bezel =
    input.template === "phone"
      ? Math.round(screenW * 0.035)
      : input.template === "laptop"
        ? Math.round(screenW * 0.018)
        : Math.round(screenW * 0.028);
  const pad = Math.round(screenW * (input.template === "phone" ? 0.16 : 0.09));
  const chromeH = input.template === "laptop" ? Math.round(screenW * 0.032) : 0;
  const baseH =
    input.template === "laptop"
      ? Math.round(screenW * 0.028)
      : input.template === "tablet-desktop" && aspect > 1
        ? Math.round(screenW * 0.07)
        : 0;
  const frameW = screenW + bezel * 2;
  const frameH = screenH + chromeH + bezel * 2;
  return {
    outW: frameW + pad * 2,
    outH: frameH + baseH + pad * 2,
    screen: {
      x: pad + bezel,
      y: pad + bezel + chromeH,
      w: screenW,
      h: screenH,
      radius:
        input.template === "phone"
          ? Math.round(screenW * 0.09)
          : Math.round(screenW * 0.012),
    },
    bezel,
    baseH,
    chromeH,
  };
}

/** everywidth-…-402x874-….png -> everywidth-…-402x874-mockup-….png */
export function mockupFilename(filename: string): string {
  if (filename.includes("-mockup")) return filename;
  if (/-\d{8}-\d{6}\.[a-z]+$/i.test(filename))
    return filename.replace(/(-\d{8}-\d{6})(\.[a-z]+)$/i, "-mockup$1$2");
  return filename.replace(/(\.[a-z]+)$/i, "-mockup$1");
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draw the captured screen inside the chosen device template. */
export function composeMockup(input: {
  source: HTMLCanvasElement;
  template: MockupTemplate;
  background: MockupBackground;
  urlLabel?: string;
}): HTMLCanvasElement {
  const crop = mockupSourceCrop({
    canvasW: input.source.width,
    canvasH: input.source.height,
  });
  const plan = mockupPlan({
    template: input.template,
    screenAspect: crop.sw / crop.sh,
  });
  const canvas = document.createElement("canvas");
  canvas.width = plan.outW;
  canvas.height = plan.outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  if (input.background !== "transparent") {
    if (input.background === "plum") {
      const grad = ctx.createLinearGradient(0, 0, plan.outW, plan.outH);
      grad.addColorStop(0, "#241a3f");
      grad.addColorStop(0.55, "#171225");
      grad.addColorStop(1, "#0b0912");
      ctx.fillStyle = grad;
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, plan.outH);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(1, "#e9e6f5");
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, plan.outW, plan.outH);
  }

  const { screen, bezel } = plan;
  const frameX = screen.x - bezel;
  const frameY = screen.y - bezel - plan.chromeH;
  const frameW = screen.w + bezel * 2;
  const frameH = screen.h + plan.chromeH + bezel * 2;
  const frameRadius = screen.radius + bezel;

  // Soft shadow under the device.
  ctx.save();
  ctx.shadowColor = "rgba(11, 9, 18, 0.45)";
  ctx.shadowBlur = Math.round(screen.w * 0.05);
  ctx.shadowOffsetY = Math.round(screen.w * 0.025);
  ctx.fillStyle = "#14101f";
  roundRect(ctx, frameX, frameY, frameW, frameH, frameRadius);
  ctx.fill();
  ctx.restore();

  // Bezel.
  const bezelGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
  bezelGrad.addColorStop(0, "#2c2742");
  bezelGrad.addColorStop(0.5, "#14101f");
  bezelGrad.addColorStop(1, "#241d3a");
  ctx.fillStyle = bezelGrad;
  roundRect(ctx, frameX, frameY, frameW, frameH, frameRadius);
  ctx.fill();

  // Laptop browser chrome.
  if (plan.chromeH > 0) {
    ctx.save();
    roundRect(ctx, screen.x, screen.y - plan.chromeH, screen.w, plan.chromeH, screen.radius);
    ctx.clip();
    ctx.fillStyle = "#1e1833";
    ctx.fillRect(screen.x, screen.y - plan.chromeH, screen.w, plan.chromeH);
    const dotR = plan.chromeH * 0.16;
    const cy = screen.y - plan.chromeH / 2;
    ["#f87171", "#fbbf24", "#34d399"].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(screen.x + plan.chromeH * (0.55 + i * 0.55), cy, dotR, 0, Math.PI * 2);
      ctx.fill();
    });
    // URL pill.
    const pillX = screen.x + plan.chromeH * 2.4;
    const pillW = screen.w - plan.chromeH * 3.2;
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    roundRect(ctx, pillX, cy - plan.chromeH * 0.3, pillW, plan.chromeH * 0.6, plan.chromeH * 0.3);
    ctx.fill();
    if (input.urlLabel) {
      ctx.fillStyle = "#c4b5fd";
      ctx.font = `${Math.round(plan.chromeH * 0.38)}px ui-monospace, Menlo, monospace`;
      ctx.textBaseline = "middle";
      ctx.fillText(input.urlLabel, pillX + plan.chromeH * 0.35, cy + 1, pillW - plan.chromeH * 0.7);
    }
    ctx.restore();
  }

  // Screen image, clipped to the screen shape.
  ctx.save();
  roundRect(ctx, screen.x, screen.y, screen.w, screen.h, screen.radius);
  ctx.clip();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(screen.x, screen.y, screen.w, screen.h);
  ctx.drawImage(
    input.source,
    crop.sx,
    crop.sy,
    crop.sw,
    crop.sh,
    screen.x,
    screen.y,
    screen.w,
    screen.h,
  );
  ctx.restore();

  // Phone Dynamic Island + side buttons.
  if (input.template === "phone") {
    const islandW = screen.w * 0.32;
    const islandH = screen.w * 0.075;
    ctx.fillStyle = "#0b0912";
    roundRect(
      ctx,
      screen.x + (screen.w - islandW) / 2,
      screen.y + screen.w * 0.028,
      islandW,
      islandH,
      islandH / 2,
    );
    ctx.fill();
    ctx.fillStyle = "#2c2742";
    const btnW = Math.max(3, bezel * 0.35);
    roundRect(ctx, frameX - btnW, frameY + frameH * 0.18, btnW, frameH * 0.07, btnW / 2);
    ctx.fill();
    roundRect(ctx, frameX - btnW, frameY + frameH * 0.27, btnW, frameH * 0.11, btnW / 2);
    ctx.fill();
    roundRect(ctx, frameX + frameW, frameY + frameH * 0.22, btnW, frameH * 0.14, btnW / 2);
    ctx.fill();
  }

  // Tablet camera dot.
  if (input.template === "tablet-desktop" && screen.h > screen.w) {
    ctx.fillStyle = "#3b3460";
    ctx.beginPath();
    ctx.arc(screen.x + screen.w / 2, frameY + bezel / 2, Math.max(3, bezel * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  // Laptop base / monitor stand.
  if (plan.baseH > 0 && input.template === "laptop") {
    const baseY = frameY + frameH;
    const over = screen.w * 0.045;
    ctx.fillStyle = "#241d3a";
    ctx.beginPath();
    ctx.moveTo(frameX - over * 0.4, baseY);
    ctx.lineTo(frameX + frameW + over * 0.4, baseY);
    ctx.lineTo(frameX + frameW + over, baseY + plan.baseH);
    ctx.lineTo(frameX - over, baseY + plan.baseH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    const notchW = screen.w * 0.14;
    roundRect(ctx, frameX + (frameW - notchW) / 2, baseY, notchW, plan.baseH * 0.45, plan.baseH * 0.2);
    ctx.fill();
  }
  if (plan.baseH > 0 && input.template === "tablet-desktop") {
    const standY = frameY + frameH;
    ctx.fillStyle = "#241d3a";
    const neckW = screen.w * 0.09;
    ctx.fillRect(frameX + (frameW - neckW) / 2, standY, neckW, plan.baseH * 0.72);
    const footW = screen.w * 0.34;
    roundRect(
      ctx,
      frameX + (frameW - footW) / 2,
      standY + plan.baseH * 0.72,
      footW,
      plan.baseH * 0.28,
      plan.baseH * 0.14,
    );
    ctx.fill();
  }

  return canvas;
}
