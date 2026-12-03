import React, { useRef } from 'react';
import type { CircleMask, MaskShapeType, PolygonPoint } from '../types/studio';

interface PolygonMaskEditorProps {
  active: boolean;
  maskType: MaskShapeType;
  circle: CircleMask;
  points: PolygonPoint[];
  selectedIndex: number | null;
  width: number;
  height: number;
  onChange: (nextPoints: PolygonPoint[], selectedIndex: number | null) => void;
  onCircleChange: (nextCircle: CircleMask) => void;
}

function snapEdge(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  if (clamped < 0.02) return 0;
  if (clamped > 0.98) return 1;
  return clamped;
}

/**
 * Touch-friendly interactive boundary editor over the photo stage:
 * - Circle mode: ONLY 2 handles (center drag to move + edge handle to resize radius).
 * - Polygon mode: drag vertices, tap '+' midpoints to insert, double-click to remove.
 */
export const PolygonMaskEditor: React.FC<PolygonMaskEditorProps> = ({
  active,
  maskType,
  circle,
  points,
  selectedIndex,
  width,
  height,
  onChange,
  onCircleChange,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingIndexRef = useRef<number | null>(null);
  const circleDragRef = useRef<'move' | 'resize' | null>(null);

  if (!active) return null;

  const getNormPos = (clientX: number, clientY: number): PolygonPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) return { x: 0.5, y: 0.5 };
    return {
      x: snapEdge((clientX - rect.left) / rect.width),
      y: snapEdge((clientY - rect.top) / rect.height),
    };
  };

  // ==================== CIRCLE MODE (2 CLEAN HANDLES) ====================
  if (maskType === 'circle') {
    const minDim = Math.max(1, Math.min(width, height));
    const cxPx = circle.cx * width;
    const cyPx = circle.cy * height;
    const rPx = Math.max(20, circle.radius * minDim);
    const handleX = Math.min(width - 10, cxPx + rPx);
    const handleY = cyPx;

    const handleCircleMove = (e: React.PointerEvent) => {
      const mode = circleDragRef.current;
      if (!mode) return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return;
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (mode === 'move') {
        onCircleChange({
          ...circle,
          cx: Math.max(0.08, Math.min(0.92, px / rect.width)),
          cy: Math.max(0.08, Math.min(0.92, py / rect.height)),
        });
      } else {
        const distPx = Math.hypot(px - circle.cx * rect.width, py - circle.cy * rect.height);
        const nextR = Math.max(0.12, Math.min(0.65, distPx / Math.min(rect.width, rect.height)));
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
        onPointerMove={handleCircleMove}
        onPointerUp={() => {
          circleDragRef.current = null;
        }}
        onPointerCancel={() => {
          circleDragRef.current = null;
        }}
      >
        {/* Draggable circle body to move */}
        <circle
          cx={cxPx}
          cy={cyPx}
          r={rPx}
          fill="rgba(229, 164, 77, 0.08)"
          stroke="#E5A44D"
          strokeWidth={1.8}
          strokeDasharray="6 4"
          style={{ cursor: 'move' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            svgRef.current?.setPointerCapture(e.pointerId);
            circleDragRef.current = 'move';
          }}
        />

        {/* Handle 1: Center move dot */}
        <g
          transform={`translate(${cxPx}, ${cyPx})`}
          style={{ cursor: 'move' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            svgRef.current?.setPointerCapture(e.pointerId);
            circleDragRef.current = 'move';
          }}
        >
          <circle r={24} fill="transparent" />
          <circle r={12} fill="rgba(229, 164, 77, 0.25)" />
          <circle r={6.5} fill="#FFFFFF" stroke="#12151B" strokeWidth={2} />
        </g>

        {/* Handle 2: Edge radius resize handle */}
        <g
          transform={`translate(${handleX}, ${handleY})`}
          style={{ cursor: 'ew-resize' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            svgRef.current?.setPointerCapture(e.pointerId);
            circleDragRef.current = 'resize';
          }}
        >
          <circle r={24} fill="transparent" />
          <circle r={9} fill="#E5A44D" stroke="#12151B" strokeWidth={2} />
        </g>
      </svg>
    );
  }

  // ==================== POLYGON MODE ====================
  if (points.length < 3) return null;

  const handleVertexDown = (idx: number, e: React.PointerEvent) => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    draggingIndexRef.current = idx;
    onChange(points, idx);
  };

  const handleMidpointDown = (afterIdx: number, mid: PolygonPoint, e: React.PointerEvent) => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    const next = [...points];
    const insertAt = afterIdx + 1;
    next.splice(insertAt, 0, mid);
    draggingIndexRef.current = insertAt;
    onChange(next, insertAt);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const idx = draggingIndexRef.current;
    if (idx === null) return;
    const pos = getNormPos(e.clientX, e.clientY);
    const next = points.map((pt, i) => (i === idx ? pos : pt));
    onChange(next, idx);
  };

  const handlePointerUp = () => {
    draggingIndexRef.current = null;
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
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerDown={() => onChange(points, null)}
    >
      <polygon
        points={polyStr}
        fill="rgba(229, 164, 77, 0.08)"
        stroke="#E5A44D"
        strokeWidth={1.8}
        strokeDasharray="6 4"
      />

      {points.map((pt, i) => {
        const next = points[(i + 1) % points.length];
        const mx = (pt.x + next.x) / 2;
        const my = (pt.y + next.y) / 2;
        const segLen = Math.hypot((next.x - pt.x) * width, (next.y - pt.y) * height);
        if (segLen < 38) return null;
        return (
          <g
            key={`mid-${i}`}
            transform={`translate(${mx * width}, ${my * height})`}
            style={{ cursor: 'copy' }}
            onPointerDown={(e) => handleMidpointDown(i, { x: mx, y: my }, e)}
          >
            <circle r={16} fill="transparent" />
            <circle r={7} fill="rgba(18, 21, 27, 0.85)" stroke="#E5A44D" strokeWidth={1.2} />
            <line x1={-3} y1={0} x2={3} y2={0} stroke="#E5A44D" strokeWidth={1.3} />
            <line x1={0} y1={-3} x2={0} y2={3} stroke="#E5A44D" strokeWidth={1.3} />
          </g>
        );
      })}

      {points.map((pt, i) => {
        const isSelected = selectedIndex === i;
        return (
          <g
            key={`v-${i}`}
            transform={`translate(${pt.x * width}, ${pt.y * height})`}
            style={{ cursor: 'grab' }}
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
