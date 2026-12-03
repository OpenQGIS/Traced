import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { KmlColorMode, KmlTrackPoint } from '../types/studio';

export interface DrawTrack2DOptions {
  colorMode: KmlColorMode;
  textColor: 'light' | 'dark';
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface Track2DBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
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

export function computeTrack2DBox(
  points: KmlTrackPoint[],
  width: number,
  height: number,
  opts: Pick<DrawTrack2DOptions, 'scale' | 'offsetX' | 'offsetY'>
): Track2DBox {
  if (points.length < 2 || width < 4 || height < 4) {
    return { x: 0, y: 0, w: 0, h: 0, cx: width / 2, cy: height * 0.44 };
  }
  const midLat = points[Math.floor(points.length / 2)].lat;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    const x = p.lng * cosLat;
    const y = -p.lat;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(1e-7, maxX - minX);
  const spanY = Math.max(1e-7, maxY - minY);
  const maxSpan = Math.max(spanX, spanY);
  const boxSize = Math.min(width, height) * 0.54 * Math.max(0.35, Math.min(1.6, opts.scale));
  const scalePx = boxSize / maxSpan;
  const drawW = spanX * scalePx;
  const drawH = spanY * scalePx;
  const cx = width * (0.5 + opts.offsetX);
  const cy = height * (0.44 + opts.offsetY);
  return {
    x: cx - drawW / 2,
    y: cy - drawH / 2,
    w: drawW,
    h: drawH,
    cx,
    cy,
  };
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
    const y = -p.lat;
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

/**
 * Minimalist elevation profile ridge curve rendered cleanly above the bottom stats bar.
 * Pure Canvas 2D — zero network tiles, 1:1 parity between preview and PNG export.
 */
export function drawStatsElevProfile(
  ctx: CanvasRenderingContext2D,
  points: KmlTrackPoint[],
  width: number,
  height: number,
  textColor: 'light' | 'dark',
  colorMode: KmlColorMode
): void {
  if (points.length < 2 || width < 4 || height < 4) return;

  let minEle = Infinity;
  let maxEle = -Infinity;
  let maxIdx = 0;
  for (let i = 0; i < points.length; i++) {
    const e = points[i].ele;
    if (e < minEle) minEle = e;
    if (e > maxEle) {
      maxEle = e;
      maxIdx = i;
    }
  }
  const spanEle = Math.max(1, maxEle - minEle);
  const totalDist = Math.max(1, points[points.length - 1].dist || points.length - 1);

  const padX = width * 0.08;
  const profW = width - padX * 2;
  const profH = Math.max(26, height * 0.075);
  const baseY = height * 0.805;

  const sampleStep = Math.max(1, Math.floor(points.length / 160));
  const curvePts: Array<{ x: number; y: number; tEle: number }> = [];
  for (let i = 0; i < points.length; i += sampleStep) {
    const p = points[i];
    const tx = points[points.length - 1].dist > 0 ? p.dist / totalDist : i / (points.length - 1);
    const tEle = (p.ele - minEle) / spanEle;
    curvePts.push({
      x: padX + tx * profW,
      y: baseY - tEle * profH,
      tEle,
    });
  }
  const last = points[points.length - 1];
  curvePts.push({
    x: padX + profW,
    y: baseY - ((last.ele - minEle) / spanEle) * profH,
    tEle: (last.ele - minEle) / spanEle,
  });

  const isLight = textColor === 'light';
  const strokeW = Math.max(1.5, Math.min(width, height) * 0.0028);

  ctx.save();
  // Translucent gradient fill under the ridge curve
  const grad = ctx.createLinearGradient(0, baseY - profH, 0, baseY);
  if (isLight) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  } else {
    grad.addColorStop(0, 'rgba(17, 22, 29, 0.22)');
    grad.addColorStop(1, 'rgba(17, 22, 29, 0.0)');
  }
  ctx.beginPath();
  ctx.moveTo(curvePts[0].x, baseY);
  for (const pt of curvePts) ctx.lineTo(pt.x, pt.y);
  ctx.lineTo(curvePts[curvePts.length - 1].x, baseY);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp baseline
  ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.26)' : 'rgba(17, 22, 29, 0.22)';
  ctx.lineWidth = Math.max(1, strokeW * 0.55);
  ctx.beginPath();
  ctx.moveTo(padX, baseY);
  ctx.lineTo(padX + profW, baseY);
  ctx.stroke();

  // Ridge stroke
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.6)';
  ctx.shadowBlur = strokeW * 2.2;
  ctx.lineWidth = strokeW;

  if (colorMode === 'elevation') {
    for (let i = 1; i < curvePts.length; i++) {
      const a = curvePts[i - 1];
      const b = curvePts[i];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = elevationStrokeCss((a.tEle + b.tEle) * 0.5);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(curvePts[0].x, curvePts[0].y);
    for (let i = 1; i < curvePts.length; i++) ctx.lineTo(curvePts[i].x, curvePts[i].y);
    ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(17, 22, 29, 0.86)';
    ctx.stroke();
  }

  // Peak marker & subtle elevation label
  const peak = points[maxIdx];
  const peakTx = points[points.length - 1].dist > 0 ? peak.dist / totalDist : maxIdx / (points.length - 1);
  const peakX = padX + peakTx * profW;
  const peakY = baseY - profH;
  ctx.beginPath();
  ctx.arc(peakX, peakY, strokeW * 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#E5A44D';
  ctx.fill();

  const fontSize = Math.max(9, Math.round(width * 0.018));
  ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(17,22,29,0.84)';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = peakTx > 0.82 ? 'right' : peakTx < 0.18 ? 'left' : 'center';
  ctx.fillText(`▲ ${Math.round(maxEle)}m`, peakX, peakY - Math.max(4, strokeW * 2));

  ctx.restore();
}

interface StatsTrack2DProps {
  points: KmlTrackPoint[];
  width: number;
  height: number;
  showTrack2D: boolean;
  showElevProfile: boolean;
  colorMode: KmlColorMode;
  textColor: 'light' | 'dark';
  scale: number;
  offsetX: number;
  offsetY: number;
  onMoveOffset: (offsetX: number, offsetY: number) => void;
  onScaleChange: (scale: number) => void;
  onTapTrack?: () => void;
}

export const StatsTrack2D: React.FC<StatsTrack2DProps> = ({
  points,
  width,
  height,
  showTrack2D,
  showElevProfile,
  colorMode,
  textColor,
  scale,
  offsetX,
  offsetY,
  onMoveOffset,
  onScaleChange,
  onTapTrack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hovered, setHovered] = useState(false);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origOx: number;
    origOy: number;
    origScale: number;
    origHalfDiag: number;
    moved: boolean;
  } | null>(null);

  const box = useMemo(
    () => computeTrack2DBox(points, width, height, { scale, offsetX, offsetY }),
    [points, width, height, scale, offsetX, offsetY]
  );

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
    if (showTrack2D) {
      drawStatsTrack2D(ctx, points, width, height, {
        colorMode,
        textColor,
        scale,
        offsetX,
        offsetY,
      });
    }
    if (showElevProfile) {
      drawStatsElevProfile(ctx, points, width, height, textColor, colorMode);
    }
  }, [points, width, height, showTrack2D, showElevProfile, colorMode, textColor, scale, offsetX, offsetY]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!showTrack2D) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchStartRef.current = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        scale,
      };
      dragRef.current = null;
      return;
    }

    dragRef.current = {
      mode: 'move',
      startX: e.clientX,
      startY: e.clientY,
      origOx: offsetX,
      origOy: offsetY,
      origScale: scale,
      origHalfDiag: Math.max(20, Math.hypot(box.w / 2, box.h / 2)),
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const ratio = dist / pinchStartRef.current.dist;
      onScaleChange(Math.max(0.4, Math.min(1.55, pinchStartRef.current.scale * ratio)));
      return;
    }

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

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStartRef.current = null;
    const d = dragRef.current;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (d && !d.moved && onTapTrack) {
      onTapTrack();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!showTrack2D) return;
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    onScaleChange(Math.max(0.4, Math.min(1.55, scale * factor)));
  };

  const framePad = 10;
  const rx = box.x - framePad;
  const ry = box.y - framePad;
  const rw = box.w + framePad * 2;
  const rh = box.h + framePad * 2;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 18,
        pointerEvents: showTrack2D ? 'auto' : 'none',
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          cursor: showTrack2D ? 'grab' : 'default',
          touchAction: 'none',
          pointerEvents: showTrack2D ? 'auto' : 'none',
        }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onWheel={handleWheel}
        title="拖动移动位置 · 滚轮/双指/拖角点缩放 2D 轨迹"
      />

      {/* Desktop/hover dashed bounding box + corner resize handle */}
      {showTrack2D && rw > 24 && rh > 24 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            opacity: hovered ? 1 : 0,
            transition: 'opacity 0.16s ease',
          }}
        >
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            rx={6}
            fill="none"
            stroke="#E5A44D"
            strokeWidth={1.3}
            strokeDasharray="5 4"
          />
          {/* Bottom-right corner resize handle */}
          <g
            transform={`translate(${rx + rw}, ${ry + rh})`}
            style={{ pointerEvents: 'all', cursor: 'nwse-resize' }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              dragRef.current = {
                mode: 'resize',
                startX: e.clientX,
                startY: e.clientY,
                origOx: offsetX,
                origOy: offsetY,
                origScale: scale,
                origHalfDiag: Math.max(20, Math.hypot(rw / 2, rh / 2)),
                moved: true,
              };
            }}
            onPointerMove={(e) => {
              const d = dragRef.current;
              if (!d || d.mode !== 'resize') return;
              const rect = canvasRef.current?.getBoundingClientRect();
              if (!rect) return;
              const px = e.clientX - rect.left;
              const py = e.clientY - rect.top;
              const dist = Math.hypot(px - box.cx, py - box.cy);
              const nextScale = Math.max(0.4, Math.min(1.55, d.origScale * (dist / d.origHalfDiag)));
              onScaleChange(nextScale);
            }}
            onPointerUp={(e) => {
              dragRef.current = null;
              if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
                (e.currentTarget as Element).releasePointerCapture(e.pointerId);
              }
            }}
          >
            <circle r={18} fill="transparent" />
            <circle r={7} fill="#E5A44D" stroke="#12151B" strokeWidth={1.8} />
          </g>
        </svg>
      )}
    </div>
  );
};
