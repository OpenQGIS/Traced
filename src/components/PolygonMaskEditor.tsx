import React, { useRef } from 'react';
import type { CircleMask, MaskShapeType, PolygonPoint, SectorMask } from '../types/studio';
import { getPolygonVisualCenter } from '../utils/polygonMask';

interface PolygonMaskEditorProps {
  active: boolean;
  maskType: MaskShapeType;
  circle: CircleMask;
  sector: SectorMask;
  points: PolygonPoint[];
  selectedIndex: number | null;
  width: number;
  height: number;
  onChange: (nextPoints: PolygonPoint[], selectedIndex: number | null) => void;
  onCircleChange: (nextCircle: CircleMask) => void;
  onSectorChange: (nextSector: SectorMask) => void;
  onPanMapBy?: (dxPx: number, dyPx: number) => void;
}

function snapEdge(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  if (clamped < 0.02) return 0;
  if (clamped > 0.98) return 1;
  return clamped;
}

/**
 * Non-conflicting boundary overlay editor:
 * - The SVG background & shape interior use pointer-events: none so touching/pinching anywhere
 *   outside the handles pans & zooms the underlying MapLibre map directly!
 * - Only the explicit handles capture pointer events:
 *   - Circle mode: center move handle + right-edge radius handle.
 *   - Polygon mode: center whole-frame move handle + vertex handles + '+' midpoint handles.
 */
export const PolygonMaskEditor: React.FC<PolygonMaskEditorProps> = ({
  active,
  maskType,
  circle,
  sector,
  points,
  selectedIndex,
  width,
  height,
  onChange,
  onCircleChange,
  onSectorChange,
  onPanMapBy,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingIndexRef = useRef<number | null>(null);
  const polyMoveRef = useRef<{
    startX: number;
    startY: number;
    lastDxPx: number;
    lastDyPx: number;
    origPoints: PolygonPoint[];
  } | null>(null);
  const circleDragRef = useRef<{
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origCx: number;
    origCy: number;
    lastCxPx: number;
    lastCyPx: number;
  } | null>(null);
  const sectorDragRef = useRef<boolean>(false);

  if (!active) return null;

  const getNormPos = (clientX: number, clientY: number): PolygonPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) return { x: 0.5, y: 0.5 };
    return {
      x: snapEdge((clientX - rect.left) / rect.width),
      y: snapEdge((clientY - rect.top) / rect.height),
    };
  };

  // ==================== 1/4 SECTOR MODE (1 ARC RADIUS HANDLE, MAP PASSES THROUGH) ====================
  if (maskType === 'sector') {
    const minDim = Math.max(1, Math.min(width, height));
    const isLeft = sector.corner.endsWith('left');
    const isTop = sector.corner.startsWith('top');
    const cx = isLeft ? 0 : width;
    const cy = isTop ? 0 : height;
    const rPx = Math.max(30, sector.radius * minDim);

    // 45-degree midpoint along the quarter-circle arc inside the photo
    const dirX = isLeft ? 1 : -1;
    const dirY = isTop ? 1 : -1;
    const handleX = Math.max(12, Math.min(width - 12, cx + dirX * rPx * Math.SQRT1_2));
    const handleY = Math.max(12, Math.min(height - 12, cy + dirY * rPx * Math.SQRT1_2));

    const handleSectorMove = (e: React.PointerEvent) => {
      if (!sectorDragRef.current) return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return;
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const distPx = Math.hypot(px - cx, py - cy);
      const nextR = Math.max(0.28, Math.min(1.25, distPx / Math.min(rect.width, rect.height)));
      onSectorChange({ ...sector, radius: nextR });
    };

    return (
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="polygon-editor-svg"
        style={{ pointerEvents: 'none' }}
        onPointerMove={handleSectorMove}
        onPointerUp={() => {
          sectorDragRef.current = false;
        }}
        onPointerCancel={() => {
          sectorDragRef.current = false;
        }}
      >
        <circle
          cx={cx}
          cy={cy}
          r={rPx}
          fill="none"
          stroke="#E5A44D"
          strokeWidth={1.8}
          strokeDasharray="6 4"
          style={{ pointerEvents: 'none' }}
        />

        {/* Single radius resize handle at 45° on the curved arc */}
        <g
          transform={`translate(${handleX}, ${handleY})`}
          style={{ pointerEvents: 'all', cursor: 'nwse-resize' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            sectorDragRef.current = true;
          }}
        >
          <circle r={24} fill="transparent" />
          <circle r={9.5} fill="#E5A44D" stroke="#12151B" strokeWidth={2} />
        </g>
      </svg>
    );
  }

  // ==================== CIRCLE MODE (2 HANDLES, ALLOWS OVERFLOW + INWARD HANDLE + MAP LOCK) ====================
  if (maskType === 'circle') {
    const minDim = Math.max(1, Math.min(width, height));
    const cxPx = circle.cx * width;
    const cyPx = circle.cy * height;
    const rPx = Math.max(20, circle.radius * minDim);

    // Smart inward direction: point from circle center toward photo center (0.5, 0.5)
    // so in any of the 9-grid quadrants (even when circle extends outside photo),
    // the radius handle ALWAYS sits cleanly on the inner visible arc!
    const toCenterX = width * 0.5 - cxPx;
    const toCenterY = height * 0.5 - cyPx;
    const toCenterDist = Math.hypot(toCenterX, toCenterY);
    const inwardAngle = toCenterDist > 12 ? Math.atan2(toCenterY, toCenterX) : 0;

    const handleX = Math.max(14, Math.min(width - 14, cxPx + Math.cos(inwardAngle) * rPx));
    const handleY = Math.max(14, Math.min(height - 14, cyPx + Math.sin(inwardAngle) * rPx));

    // Keep move handle reachable inside the frame even if circle center was dragged outside photo bounds
    const moveHandleX = Math.max(20, Math.min(width - 20, cxPx));
    const moveHandleY = Math.max(20, Math.min(height - 20, cyPx));

    const handleCircleMove = (e: React.PointerEvent) => {
      const drag = circleDragRef.current;
      if (!drag) return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return;

      if (drag.mode === 'move') {
        const dxNorm = (e.clientX - drag.startClientX) / rect.width;
        const dyNorm = (e.clientY - drag.startClientY) / rect.height;
        // Allow circle center to extend beyond photo edges ([-0.35, 1.35]) for crescent/edge arcs
        const nextCx = Math.max(-0.35, Math.min(1.35, drag.origCx + dxNorm));
        const nextCy = Math.max(-0.35, Math.min(1.35, drag.origCy + dyNorm));
        const nextCxPx = nextCx * rect.width;
        const nextCyPx = nextCy * rect.height;
        const stepDx = nextCxPx - drag.lastCxPx;
        const stepDy = nextCyPx - drag.lastCyPx;
        drag.lastCxPx = nextCxPx;
        drag.lastCyPx = nextCyPx;

        onCircleChange({
          ...circle,
          cx: nextCx,
          cy: nextCy,
        });
        // Lock map content 1:1 with frame movement
        if (onPanMapBy && (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01)) {
          onPanMapBy(stepDx, stepDy);
        }
      } else {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const distPx = Math.hypot(px - circle.cx * rect.width, py - circle.cy * rect.height);
        const nextR = Math.max(0.12, Math.min(1.15, distPx / Math.min(rect.width, rect.height)));
        onCircleChange({ ...circle, radius: nextR });
      }
    };

    return (
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="polygon-editor-svg"
        style={{ pointerEvents: 'none' }}
        onPointerMove={handleCircleMove}
        onPointerUp={() => {
          circleDragRef.current = null;
        }}
        onPointerCancel={() => {
          circleDragRef.current = null;
        }}
      >
        {/* Dashed visual outline only — pointer-events: none so map underneath stays pan/zoomable */}
        <circle
          cx={cxPx}
          cy={cyPx}
          r={rPx}
          fill="none"
          stroke="#E5A44D"
          strokeWidth={1.8}
          strokeDasharray="6 4"
          style={{ pointerEvents: 'none' }}
        />

        {/* Handle 1: Move handle (locked 1:1 with map content) */}
        <g
          transform={`translate(${moveHandleX}, ${moveHandleY})`}
          style={{ pointerEvents: 'all', cursor: 'move' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            const rect = svgRef.current?.getBoundingClientRect();
            const rw = rect?.width || width;
            const rh = rect?.height || height;
            circleDragRef.current = {
              mode: 'move',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origCx: circle.cx,
              origCy: circle.cy,
              lastCxPx: circle.cx * rw,
              lastCyPx: circle.cy * rh,
            };
          }}
        >
          <circle r={24} fill="transparent" />
          <circle r={13} fill="rgba(18, 21, 27, 0.72)" stroke="#E5A44D" strokeWidth={1.5} />
          <line x1={-5} y1={0} x2={5} y2={0} stroke="#FFFFFF" strokeWidth={1.6} />
          <line x1={0} y1={-5} x2={0} y2={5} stroke="#FFFFFF" strokeWidth={1.6} />
        </g>

        {/* Handle 2: Smart inward-facing radius handle (always on the visible inner arc) */}
        <g
          transform={`translate(${handleX}, ${handleY})`}
          style={{ pointerEvents: 'all', cursor: 'nwse-resize' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            circleDragRef.current = {
              mode: 'resize',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origCx: circle.cx,
              origCy: circle.cy,
              lastCxPx: cxPx,
              lastCyPx: cyPx,
            };
          }}
        >
          <circle r={24} fill="transparent" />
          <circle r={9} fill="#E5A44D" stroke="#12151B" strokeWidth={2} />
        </g>
      </svg>
    );
  }

  // ==================== POLYGON MODE (WHOLE-FRAME MOVE + VERTICES, MAP PASSES THROUGH) ====================
  if (points.length < 3) return null;

  const vc = getPolygonVisualCenter(points);
  const vcx = vc.x * width;
  const vcy = vc.y * height;

  const handleVertexDown = (idx: number, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    draggingIndexRef.current = idx;
    onChange(points, idx);
  };

  const handleMidpointDown = (afterIdx: number, mid: PolygonPoint, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const next = [...points];
    const insertAt = afterIdx + 1;
    next.splice(insertAt, 0, mid);
    draggingIndexRef.current = insertAt;
    onChange(next, insertAt);
  };

  const handleWholePolyDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    polyMoveRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      lastDxPx: 0,
      lastDyPx: 0,
      origPoints: points.map((p) => ({ ...p })),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (polyMoveRef.current) {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return;
      const dx = (e.clientX - polyMoveRef.current.startX) / rect.width;
      const dy = (e.clientY - polyMoveRef.current.startY) / rect.height;

      // Clamp translation so polygon stays within [0..1] bounds
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of polyMoveRef.current.origPoints) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const clampedDx = Math.max(-minX, Math.min(1 - maxX, dx));
      const clampedDy = Math.max(-minY, Math.min(1 - maxY, dy));

      const curDxPx = clampedDx * rect.width;
      const curDyPx = clampedDy * rect.height;
      const stepDx = curDxPx - polyMoveRef.current.lastDxPx;
      const stepDy = curDyPx - polyMoveRef.current.lastDyPx;
      polyMoveRef.current.lastDxPx = curDxPx;
      polyMoveRef.current.lastDyPx = curDyPx;

      const moved = polyMoveRef.current.origPoints.map((p) => ({
        x: p.x + clampedDx,
        y: p.y + clampedDy,
      }));
      onChange(moved, null);
      if (onPanMapBy && (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01)) {
        onPanMapBy(stepDx, stepDy);
      }
      return;
    }

    const idx = draggingIndexRef.current;
    if (idx === null) return;
    const pos = getNormPos(e.clientX, e.clientY);
    const next = points.map((pt, i) => (i === idx ? pos : pt));
    onChange(next, idx);
  };

  const handlePointerUp = () => {
    draggingIndexRef.current = null;
    polyMoveRef.current = null;
  };

  const handleVertexDoubleClick = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (points.length <= 3) return;
    const next = points.filter((_, i) => i !== idx);
    onChange(next, null);
  };

  const polyStr = points
    .map((p) => `${(p.x * width).toFixed(1)},${(p.y * height).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="polygon-editor-svg"
      style={{ pointerEvents: 'none' }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Visual outline only — map pan/zoom passes cleanly through interior */}
      <polygon
        points={polyStr}
        fill="none"
        stroke="#E5A44D"
        strokeWidth={1.8}
        strokeDasharray="6 4"
        style={{ pointerEvents: 'none' }}
      />

      {/* Whole-polygon center move handle */}
      <g
        transform={`translate(${vcx}, ${vcy})`}
        style={{ pointerEvents: 'all', cursor: 'move' }}
        onPointerDown={handleWholePolyDown}
      >
        <circle r={24} fill="transparent" />
        <circle r={13} fill="rgba(18, 21, 27, 0.72)" stroke="#E5A44D" strokeWidth={1.5} />
        <line x1={-5} y1={0} x2={5} y2={0} stroke="#FFFFFF" strokeWidth={1.6} />
        <line x1={0} y1={-5} x2={0} y2={5} stroke="#FFFFFF" strokeWidth={1.6} />
      </g>

      {/* Midpoint insert handles */}
      {points.map((pt, i) => {
        const next = points[(i + 1) % points.length];
        const mx = (pt.x + next.x) / 2;
        const my = (pt.y + next.y) / 2;
        const segLen = Math.hypot((next.x - pt.x) * width, (next.y - pt.y) * height);
        if (segLen < 42) return null;
        return (
          <g
            key={`mid-${i}`}
            transform={`translate(${mx * width}, ${my * height})`}
            style={{ pointerEvents: 'all', cursor: 'copy' }}
            onPointerDown={(e) => handleMidpointDown(i, { x: mx, y: my }, e)}
          >
            <circle r={16} fill="transparent" />
            <circle r={7} fill="rgba(18, 21, 27, 0.85)" stroke="#E5A44D" strokeWidth={1.2} />
            <line x1={-3} y1={0} x2={3} y2={0} stroke="#E5A44D" strokeWidth={1.3} />
            <line x1={0} y1={-3} x2={0} y2={3} stroke="#E5A44D" strokeWidth={1.3} />
          </g>
        );
      })}

      {/* Vertex handles */}
      {points.map((pt, i) => {
        const isSelected = selectedIndex === i;
        return (
          <g
            key={`v-${i}`}
            transform={`translate(${pt.x * width}, ${pt.y * height})`}
            style={{ pointerEvents: 'all', cursor: 'grab' }}
            onPointerDown={(e) => handleVertexDown(i, e)}
            onDoubleClick={(e) => handleVertexDoubleClick(i, e)}
          >
            <circle r={22} fill="transparent" />
            {isSelected && <circle r={13} fill="rgba(229, 164, 77, 0.28)" />}
            <circle
              r={isSelected ? 8.5 : 7}
              fill={isSelected ? '#E5A44D' : '#FFFFFF'}
              stroke="#12151B"
              strokeWidth={2}
            />
          </g>
        );
      })}
    </svg>
  );
};
