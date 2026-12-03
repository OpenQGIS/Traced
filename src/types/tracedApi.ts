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

export interface TracedAutomationAPI {
  version: string;
  /** Returns self-describing API summary for AI agents & MCP clients */
  help: () => Record<string, string>;
  /** Returns a read-only snapshot of current studio state */
  getState: () => StudioState;
  /** Switch active workspace: 'map' | 'kml' | 'stats' */
  setMode: (mode: SubAppMode) => void;
  /** Load a background photo from a Data URL, Blob URL, or CORS-enabled image URL */
  loadPhoto: (src: string, name?: string) => Promise<{ width: number; height: number }>;
  /** Rotate current background photo losslessly by +90 or -90 degrees */
  rotatePhoto: (deltaDeg: 90 | -90) => Promise<{ width: number; height: number }>;
  /** Set non-destructive aspect ratio crop & offset */
  setCrop: (patch: Pick<Partial<PhotoState>, 'cropAspect' | 'cropOffsetX' | 'cropOffsetY'>) => void;
  /** Load KML / GPX / GeoJSON text into 3D KML & 2D stats track */
  loadKmlText: (text: string, fileName?: string) => void;
  /** Move MapLibre camera (north-up bearing=0 locked) */
  setCamera: (patch: { center?: [number, number]; zoom?: number; pitch?: number }) => void;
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
}

declare global {
  interface Window {
    __TRACED_API__?: TracedAutomationAPI;
  }
}
