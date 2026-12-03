import type { PolygonPoint } from '../types/studio';

export const DEFAULT_SKY_POLYGON: PolygonPoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 0.66 },
  { x: 0.68, y: 0.61 },
  { x: 0.34, y: 0.67 },
  { x: 0, y: 0.63 },
];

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
