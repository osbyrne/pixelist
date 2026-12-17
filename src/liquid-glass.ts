// Displacement map for the liquid glass material, adapted from WikiGems /
// Aceternity UI's Liquid Glass.
// R = horizontal bend, G = vertical bend, A = shape mask.
// Neutral grey (128) means zero displacement.

type DisplacementOptions = {
  width: number;
  height: number;
  radius: number;
  bevelDepth: number;
  dpr: number;
};

/**
 * Chromium refracts through an SVG filter used as `backdrop-filter`. WebKit
 * (every iOS browser) and Gecko ignore that filter, so they get frosted glass.
 */
function supportsRefraction() {
  if (typeof navigator === "undefined" || typeof CSS === "undefined") {
    return false;
  }
  const ua = navigator.userAgent;
  if (/Firefox|FxiOS/.test(ua)) return false;
  if (/Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua)) return false;
  return (
    CSS.supports("backdrop-filter", "url(#x)") ||
    CSS.supports("-webkit-backdrop-filter", "url(#x)")
  );
}

/** Signed distance to a rounded box centred at the origin. <0 inside. */
function sdRoundedBox(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  r: number,
) {
  const qx = Math.abs(px) - halfW + r;
  const qy = Math.abs(py) - halfH + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return inside + outside - r;
}

/** Squircle-dome slope → Snell's-law bend. `x` = 0 at the rim, 1 at centre. */
function bendFromDepth(x: number) {
  const u = 1 - Math.min(1, Math.max(0, x));
  const denom = (1 - u ** 4) ** 0.75;
  if (denom < 1e-6) return 0;
  const thetaI = Math.atan(Math.min(u ** 3 / denom, 8));
  const sinT = Math.sin(thetaI) / 1.5;
  if (sinT >= 1) return Math.sin(thetaI);
  return Math.sin(thetaI - Math.asin(sinT));
}

/** φ(d) = ∫ bend along the distance from the rim. */
function buildPhiTable(bevelPx: number) {
  const n = Math.max(1, Math.ceil(bevelPx));
  const phi = new Float32Array(n + 1);
  for (let d = 1; d <= n; d++) phi[d] = phi[d - 1]! + bendFromDepth(d / n);
  return phi;
}

function samplePhi(phi: Float32Array, depth: number) {
  const max = phi.length - 1;
  if (depth <= 0) return phi[0]!;
  if (depth >= max) return phi[max]!;
  const i = Math.floor(depth);
  const f = depth - i;
  return phi[i]! * (1 - f) + phi[i + 1]! * f;
}

function computeDisplacementData(opts: DisplacementOptions) {
  const gain = 1.35;
  const W = Math.max(1, Math.round(opts.width * opts.dpr));
  const H = Math.max(1, Math.round(opts.height * opts.dpr));
  const halfW = W / 2;
  const halfH = H / 2;
  const r = Math.min(opts.radius * opts.dpr, halfW, halfH);
  const bevel = Math.max(1, opts.bevelDepth * opts.dpr);
  const phi = buildPhiTable(bevel);

  // Height field over the shape, then displace along its gradient.
  const field = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const py = y - halfH + 0.5;
    for (let x = 0; x < W; x++) {
      const d = sdRoundedBox(x - halfW + 0.5, py, halfW, halfH, r);
      field[y * W + x] = d > 0 ? 0 : samplePhi(phi, Math.min(bevel, -d));
    }
  }

  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const py = y - halfH + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x - halfW + 0.5;
      const i = (y * W + x) << 2;
      const d = sdRoundedBox(px, py, halfW, halfH, r);

      if (d > 0) {
        data[i] = data[i + 1] = data[i + 2] = 128;
        data[i + 3] = 0;
        continue;
      }

      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(W - 1, x + 1);
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(H - 1, y + 1);
      const dPhiX = (field[y * W + x1]! - field[y * W + x0]!) / (x1 - x0 || 1);
      const dPhiY = (field[y1 * W + x]! - field[y0 * W + x]!) / (y1 - y0 || 1);

      // Cap so the rim compresses but never folds over itself.
      const dx = Math.max(-1, Math.min(1, dPhiX * gain));
      const dy = Math.max(-1, Math.min(1, dPhiY * gain));

      data[i] = 128 + dx * 127;
      data[i + 1] = 128 + dy * 127;
      data[i + 3] = 255;
    }
  }

  return { data, width: W, height: H };
}

/** Decoded PNG blob URL for feImage (WebKit rejects data: URIs there). */
async function createDisplacementMap(opts: DisplacementOptions) {
  const { data, width, height } = computeDisplacementData(opts);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2d context unavailable");
  context.putImageData(new ImageData(data, width, height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Failed to encode displacement map");
  const url = URL.createObjectURL(blob);
  // Decode before the filter attaches so the first refracted frame is whole.
  await new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = image.onerror = () => resolve();
    image.src = url;
  });
  return url;
}

export function attachGlass(dock: HTMLElement, signal: AbortSignal) {
  if (!supportsRefraction()) return;
  const map = document.querySelector<SVGFEImageElement>("#glass feImage")!;
  let current: string | undefined;
  let revision = 0;
  let timer: number;
  const observer = new ResizeObserver(() => {
    const version = ++revision;
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const width = dock.offsetWidth;
      const height = dock.offsetHeight;
      const url = await createDisplacementMap({
        width,
        height,
        radius: parseFloat(getComputedStyle(dock).borderTopLeftRadius),
        bevelDepth: 14,
        dpr: Math.min(devicePixelRatio, 2),
      }).catch(() => null);
      if (!url) return;
      if (signal.aborted || version !== revision) {
        URL.revokeObjectURL(url);
        return;
      }
      map.setAttribute("width", String(width));
      map.setAttribute("height", String(height));
      map.setAttribute("href", url);
      dock.style.backdropFilter =
        "url(#glass) blur(0.5px) saturate(1.85) brightness(1.02)";
      dock.style.backgroundColor = "rgb(245 245 245 / 35%)";
      if (current) URL.revokeObjectURL(current);
      current = url;
    }, 75);
  });
  observer.observe(dock);
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    observer.disconnect();
    if (current) URL.revokeObjectURL(current);
  });
}
