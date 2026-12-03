import type { BlendState, CircleMask, PolygonPoint } from '../types/studio';

export type MaskShapePreset = 'sky' | 'rect' | 'circle' | 'full';

export const DEFAULT_CIRCLE_MASK: CircleMask = {
  cx: 0.5,
  cy: 0.36,
  radius: 0.34,
};

export const DEFAULT_SKY_POLYGON: PolygonPoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 0.66 },
  { x: 0.68, y: 0.61 },
  { x: 0.34, y: 0.67 },
  { x: 0, y: 0.63 },
];

/**
 * Compute the visual bounding-box center [0..1, 0..1] of the active mask (circle or polygon),
 * so MapLibre can place the GPS pin / track dead-center inside the visible mask shape.
 */
export function getMaskVisualCenter(blend: Pick<BlendState, 'maskType' | 'circle' | 'polygon'>): PolygonPoint {
  if (blend.maskType === 'circle') {
    return { x: blend.circle.cx, y: blend.circle.cy };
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
 * Generate a normalized [0..1] polygon for common cartographic mask presets,
 * using the photo's aspect ratio so the circle preset is a true geometric circle.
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
  // True circle in upper-center of the photo (16 vertices, smooth & editable)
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
 * Render a feathered white-on-transparent polygon mask canvas.
 * Vertices flush with outer photo edges (<=0.005 or >=0.995) are extruded past the
 * blur radius so the outer photo border stays crisp while interior cut edges feather smoothly.
 */
export function renderPolygonMaskCanvas(
  points: PolygonPoint[],
  width: number,
  height: number,
  featherSize: number
): HTMLCanvasElement {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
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

  const blurPx = Math.round(Math.max(0, featherSize) * Math.min(w, h) * 0.14);
  const pad = blurPx * 2.2;

  ctx.save();
  if (blurPx > 0) {
    ctx.filter = `blur(${blurPx}px)`;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();

  points.forEach((pt, idx) => {
    let px = pt.x * w;
    let py = pt.y * h;
    if (blurPx > 0) {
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
  ctx.restore();

  return canvas;
}

/**
 * Render a smooth, mathematically true feathered circle mask canvas.
 */
export function renderCircleMaskCanvas(
  circle: CircleMask,
  width: number,
  height: number,
  featherSize: number
): HTMLCanvasElement {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const blurPx = Math.round(Math.max(0, featherSize) * Math.min(w, h) * 0.14);
  const cx = circle.cx * w;
  const cy = circle.cy * h;
  const r = Math.max(12, circle.radius * Math.min(w, h));

  ctx.save();
  if (blurPx > 0) {
    ctx.filter = `blur(${blurPx}px)`;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return canvas;
}

/**
 * Unified mask canvas renderer supporting both editable polygon and 2-handle true circle.
 */
export function renderBlendMaskCanvas(
  blend: Pick<BlendState, 'maskType' | 'circle' | 'polygon' | 'featherSize'>,
  width: number,
  height: number
): HTMLCanvasElement {
  if (blend.maskType === 'circle') {
    return renderCircleMaskCanvas(blend.circle, width, height, blend.featherSize);
  }
  return renderPolygonMaskCanvas(blend.polygon, width, height, blend.featherSize);
}
