import React, { useEffect, useRef } from 'react';
import type { KmlColorMode, KmlTrackPoint } from '../types/studio';

export interface DrawTrack2DOptions {
  colorMode: KmlColorMode;
  textColor: 'light' | 'dark';
  scale: number;
  offsetX: number;
  offsetY: number;
}

function elevationStrokeCss(t: number): string {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.5) {
    const k = c * 2;
    const r = Math.round(56 + (229 - 56) * k);
    const g = Math.round(189 + (164 - 189) * k);
    const b = Math.round(248 + (77 - 248) * k);
    return `rgb(${r},${g},${b})`;
  }
  const k = (c - 0.5) * 2;
  const r = Math.round(229 + (255 - 229) * k);
  const g = Math.round(164 + (107 - 164) * k);
  const b = Math.round(77 + (74 - 77) * k);
  return `rgb(${r},${g},${b})`;
}

/**
 * Shared 2D planar KML/GPX trajectory renderer used by both the live stage overlay
 * and the high-resolution PNG compositor for 1:1 visual parity.
 */
export function drawStatsTrack2D(
  ctx: CanvasRenderingContext2D,
  points: KmlTrackPoint[],
  width: number,
  height: number,
  opts: DrawTrack2DOptions
): void {
  if (points.length < 2 || width < 4 || height < 4) return;

  const midLat = points[Math.floor(points.length / 2)].lat;
  const cosLat = Math.cos((midLat * Math.PI) / 180);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minEle = Infinity;
  let maxEle = -Infinity;

  const proj = points.map((p) => {
    const x = p.lng * cosLat;
    const y = -p.lat; // north up
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (p.ele < minEle) minEle = p.ele;
    if (p.ele > maxEle) maxEle = p.ele;
    return { x, y, ele: p.ele };
  });

  const spanX = Math.max(1e-7, maxX - minX);
  const spanY = Math.max(1e-7, maxY - minY);
  const maxSpan = Math.max(spanX, spanY);
  const spanEle = Math.max(1, maxEle - minEle);

  const boxSize = Math.min(width, height) * 0.54 * Math.max(0.35, Math.min(1.6, opts.scale));
  const scalePx = boxSize / maxSpan;
  const drawW = spanX * scalePx;
  const drawH = spanY * scalePx;

  const cx = width * (0.5 + opts.offsetX);
  const cy = height * (0.44 + opts.offsetY);
  const originX = cx - drawW / 2;
  const originY = cy - drawH / 2;

  const screenPts = proj.map((p) => ({
    sx: originX + (p.x - minX) * scalePx,
    sy: originY + (p.y - minY) * scalePx,
    tEle: (p.ele - minEle) / spanEle,
  }));

  const isLight = opts.textColor === 'light';
  const strokeW = Math.max(2, Math.min(width, height) * 0.0046);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.58)' : 'rgba(255, 255, 255, 0.62)';
  ctx.shadowBlur = strokeW * 2.6;
  ctx.shadowOffsetY = strokeW * 0.4;

  if (opts.colorMode === 'elevation') {
    ctx.lineWidth = strokeW;
    for (let i = 1; i < screenPts.length; i++) {
      const a = screenPts[i - 1];
      const b = screenPts[i];
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.strokeStyle = elevationStrokeCss((a.tEle + b.tEle) * 0.5);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(screenPts[0].sx, screenPts[0].sy);
    for (let i = 1; i < screenPts.length; i++) {
      ctx.lineTo(screenPts[i].sx, screenPts[i].sy);
    }
    ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(17, 22, 29, 0.88)';
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }

  // Start point (hollow ring) & end point (accent dot)
  const start = screenPts[0];
  const end = screenPts[screenPts.length - 1];
  const dotR = strokeW * 1.45;

  ctx.shadowBlur = strokeW * 2;
  ctx.beginPath();
  ctx.arc(start.sx, start.sy, dotR * 0.85, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? '#FFFFFF' : '#11161D';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(end.sx, end.sy, dotR * 1.15, 0, Math.PI * 2);
  ctx.fillStyle = '#E5A44D';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, strokeW * 0.45);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  ctx.restore();
}

interface StatsTrack2DProps {
  points: KmlTrackPoint[];
  width: number;
  height: number;
  colorMode: KmlColorMode;
  textColor: 'light' | 'dark';
  scale: number;
  offsetX: number;
  offsetY: number;
  onMoveOffset: (offsetX: number, offsetY: number) => void;
  onTapTrack?: () => void;
}

export const StatsTrack2D: React.FC<StatsTrack2DProps> = ({
  points,
  width,
  height,
  colorMode,
  textColor,
  scale,
  offsetX,
  offsetY,
  onMoveOffset,
  onTapTrack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origOx: number;
    origOy: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width < 4 || height < 4) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    drawStatsTrack2D(ctx, points, width, height, {
      colorMode,
      textColor,
      scale,
      offsetX,
      offsetY,
    });
  }, [points, width, height, colorMode, textColor, scale, offsetX, offsetY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origOx: offsetX,
      origOy: offsetY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || width < 4 || height < 4) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    if (!d.moved) return;
    const nextOx = Math.max(-0.42, Math.min(0.42, d.origOx + dx / width));
    const nextOy = Math.max(-0.36, Math.min(0.36, d.origOy + dy / height));
    onMoveOffset(nextOx, nextOy);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (d && !d.moved && onTapTrack) {
      onTapTrack();
    }
  };

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 18,
        cursor: 'grab',
        touchAction: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      title="拖动调整 2D 轨迹位置，点击打开样式"
    />
  );
};
