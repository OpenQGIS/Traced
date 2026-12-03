import type maplibregl from 'maplibre-gl';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const TARGET_Z = 13;
const MAX_TILES_PER_VIEW = 25;
const MAX_LRU_TILES = 48;

let cachedTileTemplate: string | null = null;
const tileFeatureCache = new Map<string, GeoJSON.Feature[]>();

async function getTileTemplate(signal?: AbortSignal): Promise<string | null> {
  if (cachedTileTemplate) return cachedTileTemplate;
  try {
    const res = await fetch(TILEJSON_URL, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { tiles?: string[] };
    const tpl = json.tiles?.[0] ?? null;
    if (tpl) cachedTileTemplate = tpl;
    return tpl;
  } catch {
    return null;
  }
}

function lng2tile(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function lat2tile(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z)
  );
}

function setLru(key: string, feats: GeoJSON.Feature[]): void {
  if (tileFeatureCache.has(key)) tileFeatureCache.delete(key);
  tileFeatureCache.set(key, feats);
  if (tileFeatureCache.size > MAX_LRU_TILES) {
    const oldest = tileFeatureCache.keys().next().value;
    if (oldest !== undefined) tileFeatureCache.delete(oldest);
  }
}

async function fetchBuildingFeaturesForTile(
  tpl: string,
  z: number,
  x: number,
  y: number,
  signal: AbortSignal
): Promise<GeoJSON.Feature[]> {
  const key = `${z}/${x}/${y}`;
  const cached = tileFeatureCache.get(key);
  if (cached) {
    // Refresh LRU recency
    setLru(key, cached);
    return cached;
  }

  const url = tpl
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const buf = await res.arrayBuffer();
  if (signal.aborted) return [];

  const vt = new VectorTile(new PbfReader(buf));
  const bldgLayer = vt.layers.building;
  if (!bldgLayer || bldgLayer.length === 0) {
    setLru(key, []);
    return [];
  }

  const feats: GeoJSON.Feature[] = [];
  for (let i = 0; i < bldgLayer.length; i++) {
    const f = bldgLayer.feature(i).toGeoJSON(x, y, z);
    if (f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon')) {
      feats.push({
        type: 'Feature',
        geometry: f.geometry,
        properties: {},
      });
    }
  }
  setLru(key, feats);
  return feats;
}

/**
 * Independent building footprint fetcher for z11.0 ~ z12.9:
 * Fetches z13 PBF tiles covering the viewport (capped at MAX_TILES_PER_VIEW centered on view,
 * with LRU cache & AbortController) and decodes ONLY the `building` layer into `traced-buildings-hi`.
 * At z >= 13.0, clears the GeoJSON source so native openfreemap z13+ buildings take over seamlessly.
 */
export async function updateEarlyBuildings(
  map: maplibregl.Map,
  signal: AbortSignal,
  roadsVisible: boolean
): Promise<void> {
  const src = map.getSource('traced-buildings-hi') as maplibregl.GeoJSONSource | undefined;
  if (!src || typeof src.setData !== 'function') return;

  const zoom = map.getZoom();
  if (!roadsVisible || zoom < 11.0 || zoom >= 13.0) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }

  const tpl = await getTileTemplate(signal);
  if (!tpl || signal.aborted) return;

  const bounds = map.getBounds();
  const maxIdx = Math.pow(2, TARGET_Z) - 1;
  const minX = Math.max(0, Math.min(maxIdx, lng2tile(bounds.getWest(), TARGET_Z)));
  const maxX = Math.max(0, Math.min(maxIdx, lng2tile(bounds.getEast(), TARGET_Z)));
  const minY = Math.max(0, Math.min(maxIdx, lat2tile(bounds.getNorth(), TARGET_Z)));
  const maxY = Math.max(0, Math.min(maxIdx, lat2tile(bounds.getSouth(), TARGET_Z)));

  const center = map.getCenter();
  const cx = lng2tile(center.lng, TARGET_Z);
  const cy = lat2tile(center.lat, TARGET_Z);

  const coords: Array<{ x: number; y: number; dist: number }> = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      coords.push({ x, y, dist: Math.hypot(x - cx, y - cy) });
    }
  }
  // Prioritize tiles closest to viewport center and cap total count to prevent RAM spikes
  coords.sort((a, b) => a.dist - b.dist);
  const chosen = coords.slice(0, MAX_TILES_PER_VIEW);

  try {
    const batches = await Promise.all(
      chosen.map((c) => fetchBuildingFeaturesForTile(tpl, TARGET_Z, c.x, c.y, signal))
    );
    if (signal.aborted) return;
    const allFeatures: GeoJSON.Feature[] = [];
    for (const list of batches) {
      for (const f of list) allFeatures.push(f);
    }
    const latestSrc = map.getSource('traced-buildings-hi') as maplibregl.GeoJSONSource | undefined;
    if (latestSrc && typeof latestSrc.setData === 'function') {
      latestSrc.setData({
        type: 'FeatureCollection',
        features: allFeatures,
      });
    }
  } catch {
    // Aborted or transient network error — safely ignored
  }
}
