import type maplibregl from 'maplibre-gl';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const MAX_TILES_PER_VIEW = 36;
const MAX_LRU_TILES = 72;

interface DecodedTileData {
  buildings: GeoJSON.Feature[];
  roads: GeoJSON.Feature[];
}

let cachedTileTemplate: string | null = null;
const tileFeatureCache = new Map<string, DecodedTileData>();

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

function setLru(key: string, data: DecodedTileData): void {
  if (tileFeatureCache.has(key)) tileFeatureCache.delete(key);
  tileFeatureCache.set(key, data);
  if (tileFeatureCache.size > MAX_LRU_TILES) {
    const oldest = tileFeatureCache.keys().next().value;
    if (oldest !== undefined) tileFeatureCache.delete(oldest);
  }
}

const FINE_ROAD_CLASSES = new Set(['secondary', 'tertiary', 'minor', 'service']);

async function fetchTileFeatures(
  tpl: string,
  z: number,
  x: number,
  y: number,
  signal: AbortSignal
): Promise<DecodedTileData> {
  const key = `${z}/${x}/${y}`;
  const cached = tileFeatureCache.get(key);
  if (cached) {
    setLru(key, cached);
    return cached;
  }

  const url = tpl
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));

  const res = await fetch(url, { signal });
  if (!res.ok) return { buildings: [], roads: [] };
  const buf = await res.arrayBuffer();
  if (signal.aborted) return { buildings: [], roads: [] };

  const vt = new VectorTile(new PbfReader(buf));
  const buildings: GeoJSON.Feature[] = [];
  const roads: GeoJSON.Feature[] = [];

  const bldgLayer = vt.layers.building;
  if (bldgLayer && bldgLayer.length > 0) {
    for (let i = 0; i < bldgLayer.length; i++) {
      const f = bldgLayer.feature(i).toGeoJSON(x, y, z);
      if (f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon')) {
        buildings.push({ type: 'Feature', geometry: f.geometry, properties: {} });
      }
    }
  }

  const roadLayer = vt.layers.transportation;
  if (roadLayer && roadLayer.length > 0) {
    for (let i = 0; i < roadLayer.length; i++) {
      const f = roadLayer.feature(i).toGeoJSON(x, y, z);
      const cls = String(f.properties?.class ?? '');
      if (
        FINE_ROAD_CLASSES.has(cls) &&
        f.geometry &&
        (f.geometry.type === 'LineString' || f.geometry.type === 'MultiLineString')
      ) {
        roads.push({ type: 'Feature', geometry: f.geometry, properties: { class: cls } });
      }
    }
  }

  const decoded = { buildings, roads };
  setLru(key, decoded);
  return decoded;
}

/**
 * Multi-tier independent high-zoom PBF fetcher (zero duplicate network requests):
 * - z10.0 ~ z10.99 -> fetches z12 tiles for denser urban street grid (secondary/tertiary/minor)
 * - z11.0 ~ z12.49 -> fetches z13 tiles for BOTH early buildings AND dense urban streets
 * - z12.5 ~ z13.99 -> fetches z14 high-detail building tiles
 * - z >= 14.0 -> clears GeoJSON so native openfreemap z14+ takes over seamlessly.
 */
export async function updateEarlyBuildings(
  map: maplibregl.Map,
  signal: AbortSignal,
  roadsVisible: boolean
): Promise<void> {
  const bldgSrc = map.getSource('traced-buildings-hi') as maplibregl.GeoJSONSource | undefined;
  const roadSrc = map.getSource('traced-roads-hi') as maplibregl.GeoJSONSource | undefined;
  if (!bldgSrc && !roadSrc) return;

  const clearBoth = () => {
    bldgSrc?.setData({ type: 'FeatureCollection', features: [] });
    roadSrc?.setData({ type: 'FeatureCollection', features: [] });
  };

  const zoom = map.getZoom();
  if (!roadsVisible || zoom < 10.0 || zoom >= 14.0) {
    clearBoth();
    return;
  }

  const targetZ = zoom >= 12.5 ? 14 : zoom >= 11.0 ? 13 : 12;
  const wantBuildings = zoom >= 11.0;
  const wantFineRoads = zoom < 12.6;

  const tpl = await getTileTemplate(signal);
  if (!tpl || signal.aborted) return;

  const bounds = map.getBounds();
  const maxIdx = Math.pow(2, targetZ) - 1;
  const minX = Math.max(0, Math.min(maxIdx, lng2tile(bounds.getWest(), targetZ)));
  const maxX = Math.max(0, Math.min(maxIdx, lng2tile(bounds.getEast(), targetZ)));
  const minY = Math.max(0, Math.min(maxIdx, lat2tile(bounds.getNorth(), targetZ)));
  const maxY = Math.max(0, Math.min(maxIdx, lat2tile(bounds.getSouth(), targetZ)));

  const center = map.getCenter();
  const cx = lng2tile(center.lng, targetZ);
  const cy = lat2tile(center.lat, targetZ);

  const coords: Array<{ x: number; y: number; dist: number }> = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      coords.push({ x, y, dist: Math.hypot(x - cx, y - cy) });
    }
  }
  coords.sort((a, b) => a.dist - b.dist);
  const chosen = coords.slice(0, MAX_TILES_PER_VIEW);

  try {
    const batches = await Promise.all(
      chosen.map((c) => fetchTileFeatures(tpl, targetZ, c.x, c.y, signal))
    );
    if (signal.aborted) return;

    const allBuildings: GeoJSON.Feature[] = [];
    const allRoads: GeoJSON.Feature[] = [];
    for (const batch of batches) {
      if (wantBuildings) {
        for (const f of batch.buildings) allBuildings.push(f);
      }
      if (wantFineRoads) {
        for (const f of batch.roads) allRoads.push(f);
      }
    }

    const latestBldg = map.getSource('traced-buildings-hi') as maplibregl.GeoJSONSource | undefined;
    if (latestBldg && typeof latestBldg.setData === 'function') {
      latestBldg.setData({ type: 'FeatureCollection', features: allBuildings });
    }
    const latestRoad = map.getSource('traced-roads-hi') as maplibregl.GeoJSONSource | undefined;
    if (latestRoad && typeof latestRoad.setData === 'function') {
      latestRoad.setData({ type: 'FeatureCollection', features: allRoads });
    }
  } catch {
    // Aborted or transient network error — safely ignored
  }
}
