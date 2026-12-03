import { kml as kmlToGeoJson, gpx as gpxToGeoJson } from '@tmcw/togeojson';
import type { KmlStats, KmlTrackPoint, KmlWaypoint } from '../types/studio';
import { haversineMeters } from './geoUtils';

export interface ParsedKmlResult {
  points: KmlTrackPoint[];
  waypoints: KmlWaypoint[];
  bounds: [number, number, number, number];
  stats: KmlStats;
}

/**
 * Parse .kml, .gpx, or .geojson text into normalized 3D track points, waypoints, and stats.
 */
export function parseTrackFileText(text: string, fileName: string): ParsedKmlResult {
  const lower = fileName.toLowerCase();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let geojson: any;

  if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
    geojson = JSON.parse(text);
  } else {
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'application/xml');
    const parseErr = xml.querySelector('parsererror');
    if (parseErr) {
      throw new Error('无法解析 XML 文件，请确认是有效的 KML 或 GPX 文件');
    }
    geojson = lower.endsWith('.gpx') ? gpxToGeoJson(xml) : kmlToGeoJson(xml);
  }

  const rawCoords: number[][] = [];
  const rawTimes: string[] = [];
  const waypoints: KmlWaypoint[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const collectTimes = (props: any) => {
    const times = props?.coordinateProperties?.times ?? props?.coordTimes;
    if (!Array.isArray(times)) return;
    for (const t of times) {
      if (typeof t === 'string') rawTimes.push(t);
      else if (Array.isArray(t)) {
        for (const sub of t) if (typeof sub === 'string') rawTimes.push(sub);
      }
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visit = (feature: any) => {
    if (!feature) return;
    if (feature.type === 'FeatureCollection' && Array.isArray(feature.features)) {
      feature.features.forEach(visit);
      return;
    }
    const geom = feature.geometry ?? feature;
    if (!geom) return;
    if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
      geom.geometries.forEach((g: unknown) => visit({ geometry: g, properties: feature.properties }));
      return;
    }
    if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      rawCoords.push(...geom.coordinates);
      collectTimes(feature.properties);
    } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
      for (const line of geom.coordinates) {
        if (Array.isArray(line)) rawCoords.push(...line);
      }
      collectTimes(feature.properties);
    } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
      rawCoords.push(...geom.coordinates[0]);
    } else if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
      const [lng, lat, ele = 0] = geom.coordinates;
      waypoints.push({
        lng,
        lat,
        ele: Number.isFinite(ele) ? ele : 0,
        name: feature.properties?.name || 'Waypoint',
      });
    }
  };

  visit(geojson);

  if (rawCoords.length < 2) {
    throw new Error('文件中未找到有效的轨迹线段（至少需要 2 个坐标点）');
  }

  // Downsample very dense tracks (> 1600 pts) to keep 3D ribbon + video export silky smooth
  const step = rawCoords.length > 1600 ? Math.ceil(rawCoords.length / 1600) : 1;
  const sampled: number[][] = [];
  for (let i = 0; i < rawCoords.length; i += step) {
    sampled.push(rawCoords[i]);
  }
  if (sampled[sampled.length - 1] !== rawCoords[rawCoords.length - 1]) {
    sampled.push(rawCoords[rawCoords.length - 1]);
  }

  const points: KmlTrackPoint[] = [];
  let totalDist = 0;
  let elevGain = 0;
  let elevLoss = 0;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  let minEle = Infinity;
  let maxEle = -Infinity;

  // Check if the track has real elevation values
  const hasElevation = sampled.some((c) => typeof c[2] === 'number' && Math.abs(c[2]) > 0.01);

  for (let i = 0; i < sampled.length; i++) {
    const [lng, lat] = sampled[i];
    // If file has no elevation, synthesize gentle arch so 3D visualization still reads clearly
    const ele = hasElevation
      ? Number.isFinite(sampled[i][2])
        ? sampled[i][2]
        : 0
      : 120 + Math.sin((i / Math.max(1, sampled.length - 1)) * Math.PI) * 260;

    if (i > 0) {
      const prev = points[i - 1];
      totalDist += haversineMeters(prev.lng, prev.lat, lng, lat);
      const dEle = ele - prev.ele;
      if (dEle > 0.8) elevGain += dEle;
      else if (dEle < -0.8) elevLoss += Math.abs(dEle);
    }

    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
    minEle = Math.min(minEle, ele);
    maxEle = Math.max(maxEle, ele);

    points.push({ lng, lat, ele, dist: totalDist });
  }

  // Compute optional duration / avgSpeed / date from GPX or KML timestamps if present
  let duration: string | undefined;
  let avgSpeedKmh: string | undefined;
  let date: string | undefined;
  if (rawTimes.length >= 2) {
    const t0 = Date.parse(rawTimes[0]);
    const t1 = Date.parse(rawTimes[rawTimes.length - 1]);
    if (Number.isFinite(t0)) {
      const d = new Date(t0);
      date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    }
    if (Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0) {
      const totalSec = Math.round((t1 - t0) / 1000);
      const hh = Math.floor(totalSec / 3600);
      const mm = Math.floor((totalSec % 3600) / 60);
      const ss = totalSec % 60;
      duration = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      if (totalSec > 30 && totalDist > 50) {
        const kmh = (totalDist / 1000) / (totalSec / 3600);
        if (kmh > 0.2 && kmh < 150) avgSpeedKmh = kmh.toFixed(1);
      }
    }
  }

  return {
    points,
    waypoints,
    bounds: [minLng, minLat, maxLng, maxLat],
    stats: {
      distanceKm: Number((totalDist / 1000).toFixed(2)),
      elevGainM: Math.round(elevGain),
      elevLossM: Math.round(elevLoss),
      maxEleM: Math.round(maxEle),
      minEleM: Math.round(minEle),
      duration,
      avgSpeedKmh,
      date,
    },
  };
}

/**
 * Generate a realistic demo KML route around Lake Toya & Mt. Usu so users can preview 3D KML instantly.
 */
export function buildDemoLakeToyaKml(): ParsedKmlResult {
  const controlPts: Array<[number, number, number]> = [
    [140.818, 42.564, 92],
    [140.824, 42.562, 168],
    [140.831, 42.559, 285],
    [140.838, 42.555, 420],
    [140.844, 42.551, 565],
    [140.849, 42.548, 692],
    [140.854, 42.546, 733],
    [140.861, 42.549, 640],
    [140.868, 42.555, 495],
    [140.873, 42.563, 330],
    [140.870, 42.571, 210],
    [140.862, 42.576, 140],
    [140.852, 42.579, 105],
  ];

  // Interpolate smoothly to ~120 points
  const dense: number[][] = [];
  const segSteps = 10;
  for (let i = 0; i < controlPts.length - 1; i++) {
    const a = controlPts[i];
    const b = controlPts[i + 1];
    for (let s = 0; s < segSteps; s++) {
      const t = s / segSteps;
      const smooth = t * t * (3 - 2 * t);
      dense.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * smooth + Math.sin(t * Math.PI) * 14,
      ]);
    }
  }
  dense.push(controlPts[controlPts.length - 1]);

  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Toyako - Mt. Usu Ridge' },
        geometry: { type: 'LineString', coordinates: dense },
      },
    ],
  };

  return parseTrackFileText(JSON.stringify(geojson), 'demo-toya-ridge.geojson');
}
