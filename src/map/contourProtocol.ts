import maplibregl from 'maplibre-gl';
import mlcontour from 'maplibre-contour';

export const TERRARIUM_DEM_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

let demSourceInstance: InstanceType<typeof mlcontour.DemSource> | null = null;

/**
 * Register the shared AWS Terrarium DEM + real-time vector contour protocol once.
 */
export function ensureContourProtocol(): InstanceType<typeof mlcontour.DemSource> {
  if (demSourceInstance) return demSourceInstance;
  demSourceInstance = new mlcontour.DemSource({
    url: TERRARIUM_DEM_URL,
    encoding: 'terrarium',
    maxzoom: 13,
    // Keep worker: false because Vite/Rollup minification breaks maplibre-contour's
    // inline Function.toString() Blob Worker, causing contour tiles to hang silently.
    worker: false,
    cacheSize: 120,
    timeoutMs: 12000,
  });
  demSourceInstance.setupMaplibre(maplibregl);
  return demSourceInstance;
}

export function getContourSourceSpec(): maplibregl.VectorSourceSpecification {
  const demSource = ensureContourProtocol();
  return {
    type: 'vector',
    tiles: [
      demSource.contourProtocolUrl({
        multiplier: 1,
        thresholds: {
          6: [200, 1000],
          7: [150, 750],
          8: [100, 500],
          9: [50, 250],
          10: [40, 200],
          11: [25, 100],
          12: [20, 100],
          13: [10, 50],
          14: [10, 50],
        },
        elevationKey: 'ele',
        levelKey: 'level',
        contourLayer: 'contours',
      }),
    ],
    maxzoom: 14,
  };
}

export function getTerrainDemSourceSpec(): maplibregl.RasterDEMSourceSpecification {
  return {
    type: 'raster-dem',
    tiles: [TERRARIUM_DEM_URL],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 13,
  };
}
