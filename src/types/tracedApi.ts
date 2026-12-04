import type {
  BlendState,
  CartoHudState,
  KmlState,
  MapLabelLang,
  OutdoorStatsState,
  PhotoState,
  StudioState,
  SubAppMode,
} from './studio';

export interface TracedExportOutput {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

export interface TracedGeocodeItem {
  displayName: string;
  shortName: string;
  subtitle: string;
  lng: number;
  lat: number;
}

export type TracedMaskStyleOption = 'auto' | 'sky' | 'circle' | 'sector' | 'rect' | 'full';

export interface TracedBatchJob {
  /** Workspace mode for this poster (defaults to 'map') */
  mode?: SubAppMode;
  /** Optional map-frame style preset or 'auto' (analyzes photo composition to pick best frame & corner) */
  style?: TracedMaskStyleOption;
  /** Optional photo Data URL, Blob URL, or CORS-enabled HTTP(S) URL */
  photo?: string;
  photoName?: string;
  crop?: Pick<Partial<PhotoState>, 'cropAspect' | 'cropOffsetX' | 'cropOffsetY'>;
  /** Optional raw KML / GPX / GeoJSON text */
  kmlText?: string;
  kmlFileName?: string;
  /** Optional place name to auto-geocode via Nominatim (used when camera.center is omitted) */
  query?: string;
  camera?: { center?: [number, number]; zoom?: number; pitch?: number };
  mapOptions?: {
    roadsOpacity?: number;
    contoursOpacity?: number;
    labelLang?: MapLabelLang;
    showPin?: boolean;
    pinCoord?: [number, number];
  };
  mask?: Partial<BlendState>;
  hud?: Partial<CartoHudState>;
  kmlOptions?: Partial<KmlState>;
  stats?: Partial<OutdoorStatsState>;
  /** Output max edge in pixels (600..3840, default 2400) */
  maxEdge?: number;
  format?: 'png' | 'jpeg';
  /** Optional custom output filename override */
  filename?: string;
  /** Max milliseconds to wait for map tiles to settle (default 8000) */
  waitMs?: number;
}

export interface TracedBatchResultItem {
  index: number;
  ok: boolean;
  filename?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
  appliedStyle?: string;
  error?: string;
}

export interface TracedBatchOutput {
  total: number;
  succeeded: number;
  failed: number;
  results: TracedBatchResultItem[];
}

export interface TracedAutomationAPI {
  version: string;
  /** Returns self-describing API summary for AI agents & MCP clients */
  help: () => Record<string, string>;
  /** Returns a read-only snapshot of current studio state */
  getState: () => StudioState;
  /** Switch active workspace: 'map' | 'kml' | 'stats' */
  setMode: (mode: SubAppMode) => void;
  /** Load a background photo from a Data URL, Blob URL, or CORS-enabled image URL (auto-extracts EXIF GPS & sky luminance) */
  loadPhoto: (
    src: string,
    name?: string
  ) => Promise<{
    width: number;
    height: number;
    exifGps?: { lng: number; lat: number };
    takenAt?: string;
    autoTextColor?: 'light' | 'dark';
  }>;
  /** Rotate current background photo losslessly by +90 or -90 degrees */
  rotatePhoto: (deltaDeg: 90 | -90) => Promise<{ width: number; height: number }>;
  /** Set non-destructive aspect ratio crop & offset */
  setCrop: (patch: Pick<Partial<PhotoState>, 'cropAspect' | 'cropOffsetX' | 'cropOffsetY'>) => void;
  /** Load KML / GPX / GeoJSON text into 3D KML & 2D stats track */
  loadKmlText: (text: string, fileName?: string) => void;
  /** Forward-geocode a place name via OpenStreetMap Nominatim (free, zero API key) */
  geocode: (query: string) => Promise<TracedGeocodeItem[]>;
  /** Move MapLibre camera (north-up bearing=0 locked) */
  setCamera: (patch: { center?: [number, number]; zoom?: number; pitch?: number }) => void;
  /** Wait until MapLibre vector/contour tiles finish rendering (prevents blank-road exports) */
  waitForMapReady: (timeoutMs?: number) => Promise<{ ready: boolean; elapsedMs: number }>;
  /** Configure map opacities, labels ('off'|'zh'|'bilingual'|'en'), and shooting pin */
  setMapOptions: (patch: {
    roadsOpacity?: number;
    contoursOpacity?: number;
    labelLang?: MapLabelLang;
    showPin?: boolean;
    pinCoord?: [number, number];
  }) => void;
  /** Configure map cutout mask (AI can supply custom normalized [0..1] polygon vertices, circle, or 1/4 sector) */
  setMask: (patch: Partial<BlendState>) => void;
  /** Configure poster title, subtitle, caption, 6-position anchor, light/dark ink, and logo watermark */
  setHud: (patch: Partial<CartoHudState>) => void;
  /** Configure 3D KML style, glass curtain, ground line, camera yaw/tilt/scale, and animation */
  setKmlOptions: (patch: Partial<KmlState>) => void;
  /** Configure outdoor stats metrics, template, density, visibleFields, 2D track, elevation profile & contours */
  setStats: (patch: Partial<OutdoorStatsState>) => void;
  /** Render and return high-resolution PNG/JPEG poster as Data URL (no download dialog) */
  exportPng: (options?: { maxEdge?: number; format?: 'png' | 'jpeg' }) => Promise<TracedExportOutput>;
  /** Render and return animated 3D KML GIF as Data URL (no download dialog) */
  exportGif: () => Promise<TracedExportOutput>;
  /** Batch-render multiple custom posters in one call (auto-geocodes query, waits for map tiles, exports each) */
  batchRender: (
    jobs: TracedBatchJob[],
    options?: { stopOnError?: boolean; defaultWaitMs?: number }
  ) => Promise<TracedBatchOutput>;
}

declare global {
  interface Window {
    __TRACED_API__?: TracedAutomationAPI;
  }
}
