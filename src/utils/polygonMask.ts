import type {
  AnchorPosition,
  BlendState,
  CircleMask,
  PolygonPoint,
  SectorCorner,
  SectorMask,
} from '../types/studio';

export type MaskShapePreset = 'sky' | 'rect' | 'circle' | 'sector' | 'full';
export type AutoMaskStyle = 'auto' | MaskShapePreset;

export interface MatchedMaskStyle {
  preset: MaskShapePreset;
  mask: Partial<BlendState>;
  titlePosition: AnchorPosition;
  textColor: 'light' | 'dark';
  reason: string;
}

/**
 * Build a ready-to-apply BlendState patch for any named map-frame preset.
 */
export function buildMaskPresetPatch(
  preset: MaskShapePreset,
  titlePos: AnchorPosition = 'top-left',
  aspectRatio = 0.75
): Partial<BlendState> {
  if (preset === 'circle') {
    return {
      maskType: 'circle',
      circle: { ...DEFAULT_CIRCLE_MASK },
      featherSize: 0.04,
      backdropBlur: 6,
      opacity: 0.96,
    };
  }
  if (preset === 'sector') {
    return {
      maskType: 'sector',
      sector: {
        corner: pickAutoSectorCorner(titlePos),
        radius: 0.72,
      },
      featherSize: 0.04,
      backdropBlur: 5,
      opacity: 0.96,
    };
  }
  if (preset === 'rect') {
    return {
      maskType: 'polygon',
      polygon: buildPresetPolygon('rect', aspectRatio),
      featherSize: 0.04,
      backdropBlur: 5,
      opacity: 0.95,
    };
  }
  if (preset === 'full') {
    return {
      maskType: 'polygon',
      polygon: buildPresetPolygon('full', aspectRatio),
      featherSize: 0,
      backdropBlur: 0,
      opacity: 0.85,
    };
  }
  return {
    maskType: 'polygon',
    polygon: buildPresetPolygon('sky', aspectRatio),
    featherSize: 0.28,
    backdropBlur: 0,
    opacity: 0.92,
  };
}

/**
 * Analyze a photo's regional texture busyness & luminance on a tiny 64x64 grid
 * to automatically match the most fitting map-frame style, placement, and ink color.
 */
export function analyzePhotoForMaskStyle(img: HTMLImageElement): MatchedMaskStyle {
  const aspectRatio =
    img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0.75;

  const fallback: MatchedMaskStyle = {
    preset: 'sky',
    mask: buildMaskPresetPatch('sky', 'top-left', aspectRatio),
    titlePosition: 'top-left',
    textColor: 'light',
    reason: 'default-fallback',
  };

  try {
    const N = 64;
    const canvas = document.createElement('canvas');
    canvas.width = N;
    canvas.height = N;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;
    ctx.drawImage(img, 0, 0, N, N);
    const { data } = ctx.getImageData(0, 0, N, N);

    const lum = new Float32Array(N * N);
    for (let i = 0; i < N * N; i += 1) {
      const idx = i * 4;
      lum[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
    }

    const measureRegion = (x0: number, y0: number, x1: number, y1: number) => {
      let lumSum = 0;
      let gradSum = 0;
      let count = 0;
      for (let y = Math.max(1, y0); y < Math.min(N - 1, y1); y += 1) {
        for (let x = Math.max(1, x0); x < Math.min(N - 1, x1); x += 1) {
          const v = lum[y * N + x];
          lumSum += v;
          gradSum +=
            Math.abs(v - lum[y * N + (x - 1)]) + Math.abs(v - lum[(y - 1) * N + x]);
          count += 1;
        }
      }
      if (count === 0) return { meanLum: 0.4, busy: 0.1 };
      return { meanLum: lumSum / count, busy: gradSum / count };
    };

    const topBand = measureRegion(2, 2, N - 2, Math.floor(N * 0.42));
    const corners: Array<{ corner: SectorCorner; opp: AnchorPosition; stats: ReturnType<typeof measureRegion> }> = [
      { corner: 'top-left', opp: 'bottom-right', stats: measureRegion(2, 2, 30, 30) },
      { corner: 'top-right', opp: 'top-left', stats: measureRegion(34, 2, N - 2, 30) },
      { corner: 'bottom-left', opp: 'top-left', stats: measureRegion(2, 34, 30, N - 2) },
      { corner: 'bottom-right', opp: 'top-left', stats: measureRegion(34, 34, N - 2, N - 2) },
    ];
    const centerTop = measureRegion(16, 8, 48, 40);

    const sortedCorners = [...corners].sort((a, b) => a.stats.busy - b.stats.busy);
    const cleanestCorner = sortedCorners[0];
    const topLeftStats = corners[0].stats;
    const topRightStats = corners[1].stats;
    const inkFor = (meanLum: number): 'light' | 'dark' => (meanLum > 0.62 ? 'dark' : 'light');

    // 1. Wide calm sky across the top band -> seamless feathered 'sky' overlay
    if (topBand.busy < 0.052 && cleanestCorner.stats.busy > topBand.busy * 0.72) {
      const titlePosition: AnchorPosition =
        topLeftStats.busy <= topRightStats.busy ? 'top-left' : 'top-right';
      const titleLum = titlePosition === 'top-left' ? topLeftStats.meanLum : topRightStats.meanLum;
      return {
        preset: 'sky',
        mask: buildMaskPresetPatch('sky', titlePosition, aspectRatio),
        titlePosition,
        textColor: inkFor(titleLum),
        reason: `calm-sky(busy=${topBand.busy.toFixed(3)})`,
      };
    }

    // 2. One corner is noticeably cleaner than the rest -> frosted 1/4 'sector' in that corner
    if (cleanestCorner.stats.busy < 0.085 && cleanestCorner.stats.busy < topBand.busy * 0.92) {
      const titlePosition = cleanestCorner.opp;
      const titleCornerStats =
        corners.find((c) => c.corner === titlePosition)?.stats ?? topLeftStats;
      return {
        preset: 'sector',
        mask: {
          maskType: 'sector',
          sector: { corner: cleanestCorner.corner, radius: 0.72 },
          featherSize: 0.04,
          backdropBlur: 5,
          opacity: 0.96,
        },
        titlePosition,
        textColor: inkFor(titleCornerStats.meanLum),
        reason: `clean-corner-${cleanestCorner.corner}(busy=${cleanestCorner.stats.busy.toFixed(3)})`,
      };
    }

    // 3. Landscape or centered upper subject -> frosted 'circle' lens
    if (aspectRatio > 1.05 || centerTop.busy <= topBand.busy * 1.05) {
      const titlePosition: AnchorPosition = 'bottom-left';
      const titleLum = corners[2].stats.meanLum;
      return {
        preset: 'circle',
        mask: buildMaskPresetPatch('circle', titlePosition, aspectRatio),
        titlePosition,
        textColor: inkFor(titleLum),
        reason: `balanced-circle(aspect=${aspectRatio.toFixed(2)})`,
      };
    }

    // 4. Busy textured composition -> crisp frosted 'rect' editorial frame
    const titlePosition: AnchorPosition = 'bottom-left';
    return {
      preset: 'rect',
      mask: buildMaskPresetPatch('rect', titlePosition, aspectRatio),
      titlePosition,
      textColor: inkFor(corners[2].stats.meanLum),
      reason: `textured-rect(busy=${topBand.busy.toFixed(3)})`,
    };
  } catch {
    return fallback;
  }
}

export const DEFAULT_CIRCLE_MASK: CircleMask = {
  cx: 0.5,
  cy: 0.36,
  radius: 0.34,
};

export const DEFAULT_SECTOR_MASK: SectorMask = {
  corner: 'top-right',
  radius: 0.72,
};

/**
 * Smartly pick the best corner for a 1/4 sector mask so it avoids overlapping the title block.
 */
export function pickAutoSectorCorner(titlePos: AnchorPosition): SectorCorner {
  switch (titlePos) {
    case 'top-left':
      return 'top-right';
    case 'top-right':
      return 'top-left';
    case 'bottom-left':
      return 'top-right';
    case 'bottom-right':
      return 'top-left';
    case 'top-center':
      return 'bottom-right';
    case 'bottom-center':
      return 'top-right';
    default:
      return 'top-right';
  }
}

export const DEFAULT_SKY_POLYGON: PolygonPoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 0.66 },
  { x: 0.68, y: 0.61 },
  { x: 0.34, y: 0.67 },
  { x: 0, y: 0.63 },
];

/**
 * Compute the visual bounding-box center [0..1, 0..1] of the active mask (sector, circle, or polygon),
 * so MapLibre can place the GPS pin / track dead-center inside the visible mask shape.
 */
export function getMaskVisualCenter(
  blend: Pick<BlendState, 'maskType' | 'circle' | 'sector' | 'polygon'>
): PolygonPoint {
  if (blend.maskType === 'circle') {
    return { x: blend.circle.cx, y: blend.circle.cy };
  }
  if (blend.maskType === 'sector') {
    const r = blend.sector.radius;
    // Quarter-circle centroid is at ~0.424 * R along both axes from the corner
    const d = Math.min(0.42, r * 0.42);
    const isLeft = blend.sector.corner.endsWith('left');
    const isTop = blend.sector.corner.startsWith('top');
    return {
      x: isLeft ? d : 1 - d,
      y: isTop ? d : 1 - d,
    };
  }
  return getPolygonVisualCenter(blend.polygon);
}

export function getPolygonVisualCenter(points: PolygonPoint[]): PolygonPoint {
  if (!points || points.length < 3) return { x: 0.5, y: 0.5 };
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
  };
}

/**
 * Generate a normalized [0..1] polygon for common cartographic mask presets.
 */
export function buildPresetPolygon(
  preset: MaskShapePreset,
  aspectRatio = 0.75
): PolygonPoint[] {
  if (preset === 'sky') {
    return DEFAULT_SKY_POLYGON.map((p) => ({ ...p }));
  }
  if (preset === 'full') {
    return [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
  }
  if (preset === 'rect') {
    return [
      { x: 0.08, y: 0.08 },
      { x: 0.92, y: 0.08 },
      { x: 0.92, y: 0.58 },
      { x: 0.08, y: 0.58 },
    ];
  }
  const aspect = Math.max(0.4, Math.min(2.5, aspectRatio));
  const rx = aspect >= 1 ? 0.28 / aspect : 0.34;
  const ry = rx * aspect;
  const cx = 0.5;
  const cy = Math.min(0.46, Math.max(ry + 0.06, 0.38));
  const count = 16;
  const pts: PolygonPoint[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    pts.push({
      x: Math.max(0.02, Math.min(0.98, cx + rx * Math.cos(angle))),
      y: Math.max(0.02, Math.min(0.98, cy + ry * Math.sin(angle))),
    });
  }
  return pts;
}

/**
 * Fast separable 2-pass alpha-channel box blur (approximates Gaussian blur).
 * Works 100% identically on iOS Safari / WeChat WebView where ctx.filter='blur()' is unsupported!
 */
function blurAlphaChannel(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(Math.floor(Math.min(w, h) / 2), Math.round(radius)));
  const len = w * h;
  const src = new Float32Array(len);
  const tmp = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    src[i] = data[i * 4 + 3];
  }

  const div = r * 2 + 1;

  // 2 passes of H + V box blur -> smooth Gaussian-like falloff
  for (let pass = 0; pass < 2; pass++) {
    // Horizontal pass: src -> tmp
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const x = k < 0 ? 0 : k >= w ? w - 1 : k;
        sum += src[row + x];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / div;
        const removeX = x - r < 0 ? 0 : x - r;
        const addX = x + r + 1 >= w ? w - 1 : x + r + 1;
        sum += src[row + addX] - src[row + removeX];
      }
    }

    // Vertical pass: tmp -> src
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const y = k < 0 ? 0 : k >= h ? h - 1 : k;
        sum += tmp[y * w + x];
      }
      for (let y = 0; y < h; y++) {
        src[y * w + x] = sum / div;
        const removeY = y - r < 0 ? 0 : y - r;
        const addY = y + r + 1 >= h ? h - 1 : y + r + 1;
        sum += tmp[addY * w + x] - tmp[removeY * w + x];
      }
    }
  }

  for (let i = 0; i < len; i++) {
    const a = Math.max(0, Math.min(255, Math.round(src[i])));
    data[i * 4] = 255;
    data[i * 4 + 1] = 255;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = a;
  }
}

/**
 * Render a feathered white-on-transparent polygon mask canvas.
 * Uses pure JS separable alpha blur (instead of ctx.filter) so iOS Safari / iPhone WebViews
 * render deep, silky-smooth feathering identically to desktop Chrome.
 */
export function renderPolygonMaskCanvas(
  points: PolygonPoint[],
  width: number,
  height: number,
  featherSize: number
): HTMLCanvasElement {
  const maxWorkEdge = 240;
  const scale = Math.min(1, maxWorkEdge / Math.max(1, width, height));
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (!points || points.length < 3) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    return canvas;
  }

  const blurRadius = Math.round(Math.max(0, featherSize) * Math.min(w, h) * 0.22);
  const pad = blurRadius * 2;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  points.forEach((pt, idx) => {
    let px = pt.x * w;
    let py = pt.y * h;
    if (blurRadius > 0) {
      if (pt.x <= 0.005) px = -pad;
      else if (pt.x >= 0.995) px = w + pad;
      if (pt.y <= 0.005) py = -pad;
      else if (pt.y >= 0.995) py = h + pad;
    }
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();

  if (blurRadius >= 1) {
    const imgData = ctx.getImageData(0, 0, w, h);
    blurAlphaChannel(imgData.data, w, h, blurRadius);
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

/**
 * Render a smooth, mathematically true feathered circle mask using native radial gradient
 * (100% supported on iOS Safari with zero ctx.filter dependency).
 */
export function renderCircleMaskCanvas(
  circle: CircleMask,
  width: number,
  height: number,
  featherSize: number
): HTMLCanvasElement {
  const maxWorkEdge = 280;
  const scale = Math.min(1, maxWorkEdge / Math.max(1, width, height));
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const minDim = Math.min(w, h);
  const cx = circle.cx * w;
  const cy = circle.cy * h;
  const r = Math.max(10, circle.radius * minDim);
  const featherPx = Math.max(0, featherSize) * r * 1.35;

  if (featherPx < 1) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  const innerR = Math.max(0, r - featherPx);
  const outerR = r + featherPx * 0.15;
  const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

/**
 * Render a 1/4 quarter-circle sector mask tucked into any of the 4 corners using
 * native radial gradient (crisp on outer photo edges, silky feathered arc, 100% iOS compatible).
 */
export function renderSectorMaskCanvas(
  sector: SectorMask,
  width: number,
  height: number,
  featherSize: number
): HTMLCanvasElement {
  const maxWorkEdge = 280;
  const scale = Math.min(1, maxWorkEdge / Math.max(1, width, height));
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isLeft = sector.corner.endsWith('left');
  const isTop = sector.corner.startsWith('top');
  const cx = isLeft ? 0 : w;
  const cy = isTop ? 0 : h;
  const r = Math.max(16, sector.radius * Math.min(w, h));
  const featherPx = Math.max(0, featherSize) * r * 1.15;

  if (featherPx < 1) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  const innerR = Math.max(0, r - featherPx);
  const outerR = r + featherPx * 0.12;
  const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

/**
 * Unified mask canvas renderer supporting polygon, 2-handle true circle, and 1/4 corner sector.
 */
export function renderBlendMaskCanvas(
  blend: Pick<BlendState, 'maskType' | 'circle' | 'sector' | 'polygon' | 'featherSize'>,
  width: number,
  height: number
): HTMLCanvasElement {
  if (blend.maskType === 'circle') {
    return renderCircleMaskCanvas(blend.circle, width, height, blend.featherSize);
  }
  if (blend.maskType === 'sector') {
    return renderSectorMaskCanvas(blend.sector, width, height, blend.featherSize);
  }
  return renderPolygonMaskCanvas(blend.polygon, width, height, blend.featherSize);
}
