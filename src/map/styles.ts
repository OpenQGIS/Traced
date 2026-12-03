import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import type { MapLabelLang, MapMode, MapLayerToggles } from '../types/studio';
import { getContourSourceSpec, getTerrainDemSourceSpec } from './contourProtocol';

const OPENFREEMAP_VECTOR_URL = 'https://tiles.openfreemap.org/planet';
const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

function buildNameExpression(lang: MapLabelLang): ExpressionSpecification {
  if (lang === 'en') {
    return ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
  }
  if (lang === 'bilingual') {
    return [
      'case',
      [
        'all',
        ['has', 'name:zh'],
        ['has', 'name:en'],
        ['!=', ['get', 'name:zh'], ['get', 'name:en']],
      ],
      ['concat', ['get', 'name:zh'], '\n', ['get', 'name:en']],
      [
        'all',
        ['has', 'name'],
        ['has', 'name:en'],
        ['!=', ['get', 'name'], ['get', 'name:en']],
      ],
      ['concat', ['get', 'name'], '\n', ['get', 'name:en']],
      ['coalesce', ['get', 'name:zh'], ['get', 'name'], ['get', 'name:en']],
    ];
  }
  // Default: Chinese first, then local name, then English fallback
  return ['coalesce', ['get', 'name:zh-Hans'], ['get', 'name:zh'], ['get', 'name'], ['get', 'name:en']];
}

/**
 * Build a fully transparent-background MapLibre style for either
 * 'city' (Melbourne-style road network + water + parks) or
 * 'terrain' (Lake Toya-style real-time contours + lakes + roads + railway + peaks).
 */
export function buildTransparentMapStyle(
  mode: MapMode,
  textColor: 'light' | 'dark',
  toggles: MapLayerToggles,
  pinCoord: [number, number],
  showPin: boolean,
  terrain3D: boolean,
  terrainExaggeration: number,
  labelLang: MapLabelLang = 'zh',
  roadsOpacity = 0.9,
  contoursOpacity = 0.85
): StyleSpecification {
  const nameExpr = buildNameExpression(labelLang);
  const isLight = textColor === 'light';
  const ink = isLight ? '#FFFFFF' : '#11161D';
  const inkSoft = isLight ? 'rgba(255,255,255,0.62)' : 'rgba(17,22,29,0.58)';
  const inkFaint = isLight ? 'rgba(255,255,255,0.34)' : 'rgba(17,22,29,0.32)';
  const waterFill = isLight ? 'rgba(135, 195, 240, 0.24)' : 'rgba(40, 105, 165, 0.22)';
  const waterLine = isLight ? 'rgba(180, 224, 255, 0.65)' : 'rgba(30, 85, 140, 0.55)';
  const parkFill = isLight ? 'rgba(145, 215, 168, 0.20)' : 'rgba(42, 118, 72, 0.18)';
  const haloColor = isLight ? 'rgba(10, 16, 28, 0.45)' : 'rgba(255, 255, 255, 0.65)';

  const vis = (flag: boolean): 'visible' | 'none' => (flag ? 'visible' : 'none');
  const showLabels = toggles.labels && labelLang !== 'off';

  const layers: LayerSpecification[] = [
    // Parks / green landcover (city & subtle terrain)
    {
      id: 'traced-parks',
      type: 'fill',
      source: 'openfreemap',
      'source-layer': 'park',
      layout: { visibility: vis(toggles.parks && mode === 'city') },
      paint: {
        'fill-color': parkFill,
        'fill-outline-color': isLight ? 'rgba(160,230,185,0.28)' : 'rgba(42,118,72,0.25)',
      },
    },
    // Invisible probe layer so we can query rendered waterway lines and clip out segments inside water polygons
    {
      id: 'traced-waterway-probe',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'waterway',
      layout: { visibility: vis(toggles.water) },
      paint: {
        'line-color': waterLine,
        'line-opacity': 0.001,
        'line-width': 1,
      },
    },
    // Clipped waterways (only segments OUTSIDE water polygons are rendered!)
    {
      id: 'traced-waterway-clipped',
      type: 'line',
      source: 'traced-waterway-clipped',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        visibility: vis(toggles.water),
      },
      paint: {
        'line-color': waterLine,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 15, 2.0],
      },
    },
    // Water bodies (rivers, lakes — polygon fill + crisp shoreline)
    {
      id: 'traced-water-fill',
      type: 'fill',
      source: 'openfreemap',
      'source-layer': 'water',
      layout: { visibility: vis(toggles.water) },
      paint: {
        'fill-color': waterFill,
      },
    },
    {
      id: 'traced-water-outline',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'water',
      layout: { visibility: vis(toggles.water) },
      paint: {
        'line-color': waterLine,
        'line-width': mode === 'terrain' ? 1.4 : 1.0,
      },
    },
    // Real-time DEM contours (minor & major index)
    {
      id: 'traced-contours-minor',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      filter: ['==', ['get', 'level'], 0],
      layout: {
        'line-join': 'round',
        visibility: vis(toggles.contours),
      },
      paint: {
        'line-color': inkSoft,
        'line-opacity': 0.62 * contoursOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 14, 1.0],
      },
    },
    {
      id: 'traced-contours-major',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      filter: ['>', ['get', 'level'], 0],
      layout: {
        'line-join': 'round',
        visibility: vis(toggles.contours),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 0.88 * contoursOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.1, 14, 1.8],
      },
    },
    {
      id: 'traced-contours-label',
      type: 'symbol',
      source: 'contours',
      'source-layer': 'contours',
      filter: ['>', ['get', 'level'], 0],
      layout: {
        'symbol-placement': 'line',
        'text-field': ['concat', ['number-format', ['get', 'ele'], {}], 'm'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 8,
        'text-max-angle': 25,
        visibility: vis(toggles.contours && showLabels),
      },
      paint: {
        'text-color': inkSoft,
        'text-opacity': contoursOpacity,
        'text-halo-color': haloColor,
        'text-halo-width': 1.2,
      },
    },
    // Two-tier early urban building footprints (opacity strictly 50% of roadsOpacity!)
    {
      id: 'traced-buildings-hi-fill',
      type: 'fill',
      source: 'traced-buildings-hi',
      minzoom: 11,
      maxzoom: 14,
      layout: { visibility: vis(toggles.roads) },
      paint: {
        'fill-color': ink,
        'fill-outline-color': ink,
        'fill-opacity': 0.5 * roadsOpacity,
      },
    },
    // Native z14+ urban building footprints (opacity strictly 50% of roadsOpacity!)
    {
      id: 'traced-buildings',
      type: 'fill',
      source: 'openfreemap',
      'source-layer': 'building',
      minzoom: 14,
      layout: { visibility: vis(toggles.roads) },
      paint: {
        'fill-color': ink,
        'fill-outline-color': ink,
        'fill-opacity': 0.5 * roadsOpacity,
      },
    },
    // High-zoom fine urban street grid for z10-z12.5 (decoded from same z12/z13 PBF tiles)
    {
      id: 'traced-roads-hi-line',
      type: 'line',
      source: 'traced-roads-hi',
      minzoom: 10,
      maxzoom: 12.6,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        visibility: vis(toggles.roads),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 0.62 * roadsOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.35, 12.5, 0.65],
      },
    },
    // Fine local roads, service lanes, park paths & tracks (all remaining non-rail roads)
    {
      id: 'traced-roads-minor',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'transportation',
      filter: [
        '!',
        [
          'in',
          ['get', 'class'],
          ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'rail', 'transit', 'aerialway', 'ferry']],
        ],
      ],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        visibility: vis(toggles.roads),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 0.76 * roadsOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.35, 13, 0.55, 15, 0.85],
      },
    },
    // Tertiary / collector roads (medium tier for richer street grid hierarchy)
    {
      id: 'traced-roads-tertiary',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'tertiary'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        visibility: vis(toggles.roads),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 0.9 * roadsOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 0.8, 16, 1.2],
      },
    },
    // Major roads
    {
      id: 'traced-roads-major',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        visibility: vis(toggles.roads),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 1.0 * roadsOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 13, 1.15, 16, 1.65],
      },
    },
    // Railways (dashed)
    {
      id: 'traced-railway',
      type: 'line',
      source: 'openfreemap',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'rail'],
      layout: {
        visibility: vis(toggles.railway),
      },
      paint: {
        'line-color': ink,
        'line-opacity': 0.82 * roadsOpacity,
        'line-width': 1.35,
        'line-dasharray': [3, 3],
      },
    },
    // Water / Place / Peak Labels
    {
      id: 'traced-labels-water',
      type: 'symbol',
      source: 'openfreemap',
      'source-layer': 'water_name',
      layout: {
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 9.5],
        'text-letter-spacing': labelLang === 'en' ? 0.12 : 0.05,
        visibility: vis(showLabels && toggles.water),
      },
      paint: {
        'text-color': isLight ? 'rgba(220,240,255,0.88)' : 'rgba(20,65,115,0.85)',
        'text-halo-color': haloColor,
        'text-halo-width': 1.0,
      },
    },
    {
      id: 'traced-labels-peaks',
      type: 'symbol',
      source: 'openfreemap',
      'source-layer': 'mountain_peak',
      layout: {
        'text-field': [
          'case',
          ['has', 'ele'],
          ['concat', '▲ ', nameExpr, ' ', ['to-string', ['get', 'ele']], 'm'],
          ['concat', '▲ ', nameExpr],
        ],
        'text-font': ['Noto Sans Regular'],
        'text-size': 8.5,
        'text-offset': [0, 0.8],
        visibility: vis(showLabels && mode === 'terrain'),
      },
      paint: {
        'text-color': ink,
        'text-halo-color': haloColor,
        'text-halo-width': 1.0,
      },
    },
    {
      id: 'traced-labels-places',
      type: 'symbol',
      source: 'openfreemap',
      'source-layer': 'place',
      // Keep major city/town/district labels only (exclude dense urban neighbourhood/quarter clutter)
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb']]],
      layout: {
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 8.5, 14, 10],
        'text-padding': 16,
        'text-transform': labelLang === 'en' ? 'uppercase' : 'none',
        'text-letter-spacing': labelLang === 'en' ? 0.12 : 0.05,
        visibility: vis(showLabels),
      },
      paint: {
        'text-color': ink,
        'text-opacity': 0.88,
        'text-halo-color': haloColor,
        'text-halo-width': 1.0,
      },
    },
    // Shooting location red pin (refined proportional size so mobile export never looks oversized)
    {
      id: 'traced-pin-halo',
      type: 'circle',
      source: 'traced-pin',
      layout: { visibility: vis(showPin) },
      paint: {
        'circle-radius': 7.5,
        'circle-color': 'rgba(232, 69, 60, 0.28)',
        'circle-stroke-width': 1.0,
        'circle-stroke-color': 'rgba(232, 69, 60, 0.72)',
      },
    },
    {
      id: 'traced-pin-core',
      type: 'circle',
      source: 'traced-pin',
      layout: { visibility: vis(showPin) },
      paint: {
        'circle-radius': 3.4,
        'circle-color': '#E8453C',
        'circle-stroke-width': 1.3,
        'circle-stroke-color': '#FFFFFF',
      },
    },
  ];

  const style: StyleSpecification = {
    version: 8,
    glyphs: OPENFREEMAP_GLYPHS,
    sources: {
      openfreemap: {
        type: 'vector',
        url: OPENFREEMAP_VECTOR_URL,
      },
      contours: getContourSourceSpec(),
      'terrain-dem': getTerrainDemSourceSpec(),
      'traced-buildings-hi': {
        type: 'geojson',
        // tolerance: 0 prevents MapLibre's default GeoJSON simplification from mangling building corners
        tolerance: 0,
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      },
      'traced-roads-hi': {
        type: 'geojson',
        tolerance: 0.25,
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      },
      'traced-waterway-clipped': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      },
      'traced-pin': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: pinCoord },
              properties: {},
            },
          ],
        },
      },
    },
    layers,
  };

  if (terrain3D) {
    style.terrain = {
      source: 'terrain-dem',
      exaggeration: terrainExaggeration,
    };
  }

  return style;
}
