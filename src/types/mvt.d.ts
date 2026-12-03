declare module 'pbf' {
  export class PbfReader {
    constructor(buf?: ArrayBuffer | Uint8Array);
  }
}

declare module '@mapbox/vector-tile' {
  import type { PbfReader } from 'pbf';
  export interface VectorTileFeature {
    length: number;
    toGeoJSON(x: number, y: number, z: number): GeoJSON.Feature;
  }
  export interface VectorTileLayer {
    length: number;
    feature(i: number): VectorTileFeature;
  }
  export class VectorTile {
    layers: Record<string, VectorTileLayer | undefined>;
    constructor(pbf: PbfReader);
  }
}
