import type maplibregl from 'maplibre-gl';

type Pos = [number, number];
type Ring = Pos[];

interface PolyBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  outer: Ring;
  holes: Ring[];
}

function ringBBox(ring: Ring): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolyBox(x: number, y: number, poly: PolyBox): boolean {
  if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) return false;
  if (!pointInRing(x, y, poly.outer)) return false;
  for (const hole of poly.holes) {
    if (pointInRing(x, y, hole)) return false;
  }
  return true;
}

function boxesOverlap(
  aMinX: number,
  aMinY: number,
  aMaxX: number,
  aMaxY: number,
  b: PolyBox
): boolean {
  return aMinX <= b.maxX && aMaxX >= b.minX && aMinY <= b.maxY && aMaxY >= b.minY;
}

/**
 * Query visible water polygons & waterway lines from MapLibre, clip out every waterway
 * segment that falls INSIDE a water polygon, and update the 'traced-waterway-clipped' source.
 */
export function updateClippedWaterways(map: maplibregl.Map): void {
  const clippedSource = map.getSource('traced-waterway-clipped') as
    | maplibregl.GeoJSONSource
    | undefined;
  if (!clippedSource || typeof clippedSource.setData !== 'function') return;

  if (!map.getLayer('traced-water-fill') || !map.getLayer('traced-waterway-probe')) return;

  const waterFeatures = map.queryRenderedFeatures({ layers: ['traced-water-fill'] });
  const waterwayFeatures = map.queryRenderedFeatures({ layers: ['traced-waterway-probe'] });

  // Build AABB-indexed water polygons
  const waterPolys: PolyBox[] = [];
  const addPolyRings = (rings: Ring[]) => {
    if (!rings || rings.length === 0 || rings[0].length < 3) return;
    const [minX, minY, maxX, maxY] = ringBBox(rings[0]);
    waterPolys.push({
      minX,
      minY,
      maxX,
      maxY,
      outer: rings[0],
      holes: rings.slice(1),
    });
  };

  for (const f of waterFeatures) {
    const g = f.geometry;
    if (g.type === 'Polygon') {
      addPolyRings(g.coordinates as Ring[]);
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates as Ring[][]) {
        addPolyRings(poly);
      }
    }
  }

  const outFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = [];

  const processLine = (coords: Pos[]) => {
    if (coords.length < 2) return;
    const [lMinX, lMinY, lMaxX, lMaxY] = ringBBox(coords);
    const candidates = waterPolys.filter((p) => boxesOverlap(lMinX, lMinY, lMaxX, lMaxY, p));

    // Fast path: line doesn't touch any water polygon
    if (candidates.length === 0) {
      outFeatures.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coords },
        properties: {},
      });
      return;
    }

    let current: Pos[] = [];
    const flush = () => {
      if (current.length >= 2) {
        outFeatures.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: current },
          properties: {},
        });
      }
      current = [];
    };

    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      const sMinX = Math.min(a[0], b[0]);
      const sMaxX = Math.max(a[0], b[0]);
      const sMinY = Math.min(a[1], b[1]);
      const sMaxY = Math.max(a[1], b[1]);

      const segCandidates = candidates.filter((p) => boxesOverlap(sMinX, sMinY, sMaxX, sMaxY, p));
      if (segCandidates.length === 0) {
        if (current.length === 0) current.push(a);
        current.push(b);
        continue;
      }

      // Subdivide segment (~15m resolution) to clip cleanly at shoreline
      const distDeg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.min(24, Math.max(4, Math.ceil(distDeg / 0.00015)));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const p0: Pos = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
        const p1: Pos = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (p0[1] + p1[1]) * 0.5;

        const insideWater = segCandidates.some((poly) => pointInPolyBox(mx, my, poly));
        if (!insideWater) {
          if (current.length === 0) current.push(p0);
          current.push(p1);
        } else {
          flush();
        }
      }
    }

    flush();
  };

  for (const f of waterwayFeatures) {
    const g = f.geometry;
    if (g.type === 'LineString') {
      processLine(g.coordinates as Pos[]);
    } else if (g.type === 'MultiLineString') {
      for (const line of g.coordinates as Pos[][]) {
        processLine(line);
      }
    }
  }

  clippedSource.setData({
    type: 'FeatureCollection',
    features: outFeatures,
  });
}
