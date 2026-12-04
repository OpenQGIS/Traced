export type SubAppMode = 'map' | 'kml' | 'stats';
export type RouteView = 'home' | SubAppMode;
export type MapMode = 'city' | 'terrain';
export type MapLabelLang = 'off' | 'zh' | 'en' | 'bilingual';
export type ToolMode = 'pan' | 'polygon';
export type KmlColorMode = 'solid' | 'elevation';
export type CameraAnimMode = 'grow' | 'orbit' | 'grow-orbit';
export type StatsTemplate = 'film-strip' | 'editorial-grid' | 'glass-hud';
export type StatsDensity = 'simple' | 'detailed';
export type StatsPosition = 'bottom' | 'bottom-left' | 'bottom-right';
export type CropAspect = 'original' | '3:4' | '9:16' | '1:1' | '4:3';
export type AnchorPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface WatermarkState {
  src: string; // ObjectURL / DataURL / remote image URL (SVG, PNG, WebP, JPG)
  position: AnchorPosition;
  size: number; // 0.06..0.32 relative to photo width
  opacity: number; // 0.15..1
}

export interface PolygonPoint {
  x: number; // 0..1 normalized to photo stage
  y: number;
}

export type MaskShapeType = 'polygon' | 'circle' | 'sector';
export type SectorCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface CircleMask {
  cx: number; // 0..1 normalized X
  cy: number; // 0..1 normalized Y
  radius: number; // normalized to min(width, height) so circle stays truly round
}

export interface SectorMask {
  corner: SectorCorner;
  radius: number; // normalized to min(width, height), e.g. 0.55..0.95
}

export interface PhotoState {
  src: string;
  name: string;
  width: number;
  height: number;
  isDemo: boolean;
  cropAspect: CropAspect;
  cropOffsetX: number; // 0..1 horizontal pan when cropped
  cropOffsetY: number; // 0..1 vertical pan when cropped
  exifGps?: { lng: number; lat: number };
  takenAt?: string;
}

export interface MapFrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapLayerToggles {
  roads: boolean;
  water: boolean;
  parks: boolean;
  contours: boolean;
  railway: boolean;
  labels: boolean;
}

export interface MapState {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
  mode: MapMode;
  labelLang: MapLabelLang;
  terrain3D: boolean;
  terrainExaggeration: number;
  showPin: boolean;
  pinCoord: [number, number];
  frame: MapFrameRect;
  layers: MapLayerToggles;
  roadsOpacity: number; // 0..1 independent road network opacity (0 = hidden)
  contoursOpacity: number; // 0..1 independent contour lines opacity (0 = hidden)
}

export interface BlendState {
  opacity: number;
  featherSize: number; // 0..0.5 soft edge blur ratio
  backdropBlur: number; // 0..16 px frosted glass blur inside mask frame
  maskType: MaskShapeType;
  circle: CircleMask;
  sector: SectorMask;
  polygon: PolygonPoint[];
  selectedVertexIndex: number | null;
}

export interface KmlTrackPoint {
  lng: number;
  lat: number;
  ele: number;
  dist: number;
}

export interface KmlWaypoint {
  lng: number;
  lat: number;
  ele: number;
  name: string;
}

export interface KmlStats {
  distanceKm: number;
  elevGainM: number;
  elevLossM: number;
  maxEleM: number;
  minEleM: number;
  duration?: string;
  avgSpeedKmh?: string;
  date?: string;
}

export interface KmlState {
  loaded: boolean;
  fileName: string;
  points: KmlTrackPoint[];
  waypoints: KmlWaypoint[];
  bounds: [number, number, number, number] | null;
  stats: KmlStats;
  visible: boolean;
  colorMode: KmlColorMode;
  solidColor: string;
  lineWidth: number;
  elevationScale: number;
  showCurtain: boolean;
  showGroundLine: boolean;
  curtainOpacity: number;
  showMarker: boolean;
  showPeakLabels: boolean;
  yawDeg: number; // horizontal 3D rotation angle
  tiltDeg: number; // vertical 3D tilt angle (10..80)
  scale: number; // floating 3D size on photo (0.4..1.8)
  offsetX: number; // horizontal screen position offset (-0.45..0.45)
  offsetY: number; // vertical screen position offset (-0.45..0.45)
  dragMode: 'orbit' | 'move';
  progress: number;
  isPlaying: boolean;
  cameraMode: CameraAnimMode;
  durationSec: number;
  fps: 30 | 60;
}

export interface OutdoorStatsFields {
  distance: boolean;
  elevGain: boolean;
  elevLoss: boolean;
  avgSpeed: boolean;
  maxSpeed: boolean;
  avgPace: boolean;
  duration: boolean;
  maxEle: boolean;
  calories: boolean;
  steps: boolean;
  activityType: boolean;
  date: boolean;
  weather: boolean;
}

export interface OutdoorStatsState {
  enabled: boolean;
  template: StatsTemplate;
  density: StatsDensity;
  position: StatsPosition;
  dynamicWithTrack: boolean;
  showTrack2D: boolean;
  showElevProfile: boolean;
  showContours: boolean;
  contoursOpacity: number; // 0.1..1 opacity of lazy contour overlay in #/stats
  track2DColorMode: KmlColorMode;
  track2DScale: number;
  track2DOffsetX: number;
  track2DOffsetY: number;
  distanceKm: string;
  elevGainM: string;
  elevLossM: string;
  avgSpeedKmh: string;
  maxSpeedKmh: string;
  avgPace: string;
  duration: string;
  maxEleM: string;
  minEleM: string;
  calories: string;
  steps: string;
  activityType: string;
  weather: string;
  date: string;
  routeName: string;
  visibleFields: OutdoorStatsFields;
}

export interface CartoHudState {
  title: string;
  subtitle: string;
  caption: string;
  coordText: string;
  textColor: 'light' | 'dark';
  showTitle: boolean;
  showCoords: boolean;
  titlePosition: AnchorPosition;
  watermark: WatermarkState;
}

export interface StudioState {
  subApp: SubAppMode;
  photo: PhotoState;
  tool: ToolMode;
  map: MapState;
  blend: BlendState;
  kml: KmlState;
  stats: OutdoorStatsState;
  hud: CartoHudState;
}

export function formatCoordText(lng: number, lat: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

export function parseRouteFromHash(hash: string): RouteView {
  const clean = hash.replace(/^#\/?/, '').toLowerCase().trim();
  if (clean === 'map') return 'map';
  if (clean === 'kml' || clean === '3d') return 'kml';
  if (clean === 'stats' || clean === 'data' || clean === '2bulu') return 'stats';
  return 'home';
}
