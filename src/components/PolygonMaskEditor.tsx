import React, { useRef } from 'react';
import type { PolygonPoint } from '../types/studio';

interface PolygonMaskEditorProps {
  active: boolean;
  points: PolygonPoint[];
  selectedIndex: number | null;
  width: number;
  height: number;
  onChange: (nextPoints: PolygonPoint[], selectedIndex: number | null) => void;
}

function snapEdge(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  if (clamped < 0.02) return 0;
  if (clamped > 0.98) return 1;
  return clamped;
}

/**
 * Touch-friendly interactive polygon boundary node editor over the photo stage.
 * - Drag any vertex handle to reshape the map boundary along skylines or ridges.
 * - Tap/drag any midpoint "+" handle to insert a new vertex on that edge.
 * - Double-click a vertex (or use the delete button) to remove it (min 3 vertices).
 */
export const PolygonMaskEditor: React.FC<PolygonMaskEditorProps> = ({
  active,
  points,
  selectedIndex,
  width,
  height,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingIndexRef = useRef<number | null>(null);

  if (!active || points.length < 3) return null;

  const getNormPos = (clientX: number, clientY: number): PolygonPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) return { x: 0.5, y: 0.5 };
    return {
      x: snapEdge((clientX - rect.left) / rect.width),
      y: snapEdge((clientY - rect.top) / rect.height),
    };
  };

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

  const polyStr = points.map((p) => `${(p.x * width).toFixed(1)},${(p.y * height).toFixed(1)}`).join(' ');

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
      {/* Subtle tint outside/inside outline */}
      <polygon
        points={polyStr}
        fill="rgba(229, 164, 77, 0.08)"
        stroke="#E5A44D"
        strokeWidth={1.8}
        strokeDasharray="6 4"
      />

      {/* Midpoint insert handles */}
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

      {/* Draggable vertex nodes */}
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
            {/* Generous touch target */}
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
