import React, { useCallback, useEffect, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { Download, Moon, Share2, Sun, Undo2, Video, X } from 'lucide-react';
import {
  formatCoordText,
  parseRouteFromHash,
  type AnchorPosition,
  type BlendState,
  type CartoHudState,
  type CircleMask,
  type KmlState,
  type MapLabelLang,
  type MapMode,
  type MaskShapeType,
  type OutdoorStatsState,
  type PhotoState,
  type PolygonPoint,
  type RouteView,
  type SectorMask,
  type StudioState,
  type SubAppMode,
  type WatermarkState,
} from './types/studio';
import { createDemoBackdropDataUrl } from './utils/demoPhoto';
import {
  analyzePhotoForMaskStyle,
  buildMaskPresetPatch,
  DEFAULT_CIRCLE_MASK,
  DEFAULT_SECTOR_MASK,
  DEFAULT_SKY_POLYGON,
  type MatchedMaskStyle,
} from './utils/polygonMask';
import { extractPhotoExif, reverseGeocode, searchPlace, type GeocodeResult } from './map/geoUtils';
import { buildDemoLakeToyaKml, parseTrackFileText } from './map/kmlParser';
import type { KmlThreeCustomLayer } from './map/kmlThreeLayer';
import { recognize2BuluScreenshot } from './ocr/tesseractWorker';
import {
  downloadBlobFile,
  exportKmlGif,
  exportKmlVideo,
  exportStillPoster,
  isMobileExportContext,
  rotatePhotoSource,
  sampleTopSkyLuminance,
  shareImageToAlbum,
  supportsNativeImageShare,
  type ExportedPosterResult,
} from './utils/exporter';
import { registerTracedWebMcp } from './utils/webmcp';
import { PhotoStage } from './components/PhotoStage';
import { MobileControls, type ControlSheet } from './components/MobileControls';
import { HomePortal } from './components/HomePortal';
import type { KmlPure3DHandle } from './components/KmlPure3DStage';
import type {
  TracedAutomationAPI,
  TracedBatchJob,
  TracedBatchResultItem,
} from './types/tracedApi';

const STORAGE_KEY = 'traced.v1.prefs';
const THEME_STORAGE_KEY = 'traced.v1.theme';

interface PersistedPrefs {
  mapMode?: MapMode;
  labelLang?: MapLabelLang;
  roadsOpacity?: number;
  contoursOpacity?: number;
  opacity?: number;
  featherSize?: number;
  backdropBlur?: number;
  maskType?: MaskShapeType;
  circle?: CircleMask;
  sector?: SectorMask;
  polygon?: PolygonPoint[];
  textColor?: 'light' | 'dark';
  titlePosition?: AnchorPosition;
  watermark?: WatermarkState;
  statsTemplate?: OutdoorStatsState['template'];
  statsDensity?: OutdoorStatsState['density'];
  distanceKm?: string;
  elevGainM?: string;
  avgSpeedKmh?: string;
  duration?: string;
}

function loadPersistedPrefs(): PersistedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PersistedPrefs) : {};
  } catch {
    return {};
  }
}

function createInitialState(initialSubApp: SubAppMode): StudioState {
  const prefs = loadPersistedPrefs();
  const isTerrainInit = initialSubApp === 'kml' || prefs.mapMode === 'terrain';
  const defaultLng = isTerrainInit ? 140.854 : 144.9631;
  const defaultLat = isTerrainInit ? 42.578 : -37.8136;

  return {
    subApp: initialSubApp,
    photo: {
      src: createDemoBackdropDataUrl(isTerrainInit ? 'terrain' : 'city'),
      name: isTerrainInit ? 'demo-toya.jpg' : 'demo-melbourne.jpg',
      width: 1200,
      height: 1600,
      isDemo: true,
      cropAspect: 'original',
      cropOffsetX: 0.5,
      cropOffsetY: 0.5,
    },
    tool: 'pan',
    map: {
      center: [defaultLng, defaultLat],
      zoom: isTerrainInit ? 11.4 : 13.2,
      bearing: 0,
      pitch: 0,
      mode: isTerrainInit ? 'terrain' : 'city',
      labelLang: prefs.labelLang ?? 'zh',
      terrain3D: false,
      terrainExaggeration: 1.4,
      showPin: true,
      pinCoord: [defaultLng, defaultLat],
      frame: { x: 0, y: 0, width: 1, height: 1 },
      layers: { roads: true, water: true, parks: true, contours: true, railway: true, labels: true },
      roadsOpacity: prefs.roadsOpacity ?? 0.9,
      contoursOpacity: prefs.contoursOpacity ?? 0.85,
    },
    blend: {
      opacity: prefs.opacity ?? 0.88,
      featherSize: prefs.featherSize ?? 0.28,
      backdropBlur: prefs.backdropBlur ?? 0,
      maskType: prefs.maskType ?? 'polygon',
      circle: prefs.circle ?? { ...DEFAULT_CIRCLE_MASK },
      sector: prefs.sector ?? { ...DEFAULT_SECTOR_MASK },
      polygon:
        Array.isArray(prefs.polygon) && prefs.polygon.length >= 3
          ? prefs.polygon
          : DEFAULT_SKY_POLYGON.map((p) => ({ ...p })),
      selectedVertexIndex: null,
    },
    kml: (() => {
      const demo = initialSubApp === 'kml' ? buildDemoLakeToyaKml() : null;
      return {
        loaded: Boolean(demo),
        fileName: demo ? 'Toyako-Demo.kml' : '',
        points: demo?.points ?? [],
        waypoints: demo?.waypoints ?? [],
        bounds: demo?.bounds ?? null,
        stats: demo?.stats ?? { distanceKm: 0, elevGainM: 0, elevLossM: 0, maxEleM: 0, minEleM: 0 },
        visible: true,
        colorMode: 'solid' as const,
        solidColor: '#FFFFFF',
        lineWidth: 2.4,
        elevationScale: 1.6,
        showCurtain: true,
        showGroundLine: true,
        curtainOpacity: 0.28,
        showMarker: true,
        showPeakLabels: true,
        yawDeg: -28,
        tiltDeg: 32,
        scale: 0.95,
        offsetX: 0,
        offsetY: 0.08,
        dragMode: 'orbit' as const,
        progress: 1,
        isPlaying: false,
        cameraMode: 'grow-orbit' as const,
        durationSec: 8,
        fps: 30 as const,
      };
    })(),
    stats: {
      enabled: initialSubApp === 'stats',
      template: prefs.statsTemplate ?? 'glass-hud',
      density: prefs.statsDensity ?? 'simple',
      position: 'bottom',
      dynamicWithTrack: true,
      showTrack2D: false,
      showElevProfile: false,
      showContours: false,
      contoursOpacity: 0.78,
      track2DColorMode: 'solid',
      track2DScale: 0.92,
      track2DOffsetX: 0,
      track2DOffsetY: 0,
      distanceKm: prefs.distanceKm ?? '12.68',
      elevGainM: prefs.elevGainM ?? '865',
      elevLossM: '842',
      avgSpeedKmh: prefs.avgSpeedKmh ?? '3.4',
      maxSpeedKmh: '',
      avgPace: "17'38\"",
      duration: prefs.duration ?? '03:45:12',
      maxEleM: '1420',
      minEleM: '580',
      calories: '876',
      steps: '16420',
      activityType: '徒步',
      weather: '',
      date: '',
      routeName: '',
      visibleFields: {
        distance: true,
        elevGain: true,
        elevLoss: false,
        avgSpeed: true,
        maxSpeed: false,
        avgPace: prefs.statsDensity === 'detailed',
        duration: true,
        maxEle: prefs.statsDensity === 'detailed',
        calories: prefs.statsDensity === 'detailed',
        steps: false,
        activityType: prefs.statsDensity === 'detailed',
        date: prefs.statsDensity === 'detailed',
        weather: prefs.statsDensity === 'detailed',
      },
    },
    hud: {
      title: isTerrainInit ? '洞爷湖' : '墨尔本',
      subtitle: isTerrainInit ? 'HOKKAIDO · TOYA LAKE' : 'MELBOURNE · YARRA RIVER',
      caption: '',
      coordText: formatCoordText(defaultLng, defaultLat),
      textColor: prefs.textColor ?? 'light',
      showTitle: true,
      showCoords: true,
      titlePosition: prefs.titlePosition ?? 'top-left',
      watermark: prefs.watermark ?? {
        src: '',
        position: 'bottom-right',
        size: 0.14,
        opacity: 0.85,
      },
    },
  };
}

interface UndoSnapshot {
  blend: BlendState;
  hud: CartoHudState;
  stats: OutdoorStatsState;
  cropAspect: PhotoState['cropAspect'];
  cropOffsetX: number;
  cropOffsetY: number;
  mapMode: MapMode;
  labelLang: MapLabelLang;
  pitch: number;
  terrain3D: boolean;
  kmlTransform: Pick<
    KmlState,
    'yawDeg' | 'tiltDeg' | 'scale' | 'offsetX' | 'offsetY' | 'elevationScale' | 'colorMode' | 'showPeakLabels'
  >;
}

function extractUndoSnapshot(s: StudioState): UndoSnapshot {
  return {
    blend: {
      ...s.blend,
      circle: { ...s.blend.circle },
      sector: { ...s.blend.sector },
      polygon: s.blend.polygon.map((p) => ({ ...p })),
    },
    hud: {
      ...s.hud,
      watermark: { ...s.hud.watermark },
    },
    stats: {
      ...s.stats,
      visibleFields: { ...s.stats.visibleFields },
    },
    cropAspect: s.photo.cropAspect,
    cropOffsetX: s.photo.cropOffsetX,
    cropOffsetY: s.photo.cropOffsetY,
    mapMode: s.map.mode,
    labelLang: s.map.labelLang,
    pitch: s.map.pitch,
    terrain3D: s.map.terrain3D,
    kmlTransform: {
      yawDeg: s.kml.yawDeg,
      tiltDeg: s.kml.tiltDeg,
      scale: s.kml.scale,
      offsetX: s.kml.offsetX,
      offsetY: s.kml.offsetY,
      elevationScale: s.kml.elevationScale,
      colorMode: s.kml.colorMode,
      showPeakLabels: s.kml.showPeakLabels,
    },
  };
}

export function App() {
  const [uiTheme, setUiTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [routeView, setRouteView] = useState<RouteView>(() =>
    parseRouteFromHash(window.location.hash)
  );
  const [state, setState] = useState<StudioState>(() => {
    const initialRoute = parseRouteFromHash(window.location.hash);
    return createInitialState(initialRoute === 'home' ? 'map' : initialRoute);
  });

  const [toast, setToast] = useState<string | null>(null);
  const [exportPreview, setExportPreview] = useState<ExportedPosterResult | null>(null);
  const [activeSheet, setActiveSheet] = useState<ControlSheet | null>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 900 ? 'map' : null
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportLabel, setExportLabel] = useState('');
  const [ocrStatus, setOcrStatus] = useState({ running: false, progress: 0, message: '' });
  const [cameraCommand, setCameraCommand] = useState<{
    id: number;
    type: 'flyTo' | 'fitBounds' | 'jump';
    center?: [number, number];
    zoom?: number;
    bearing?: number;
    pitch?: number;
    bounds?: [number, number, number, number];
  } | null>(null);

  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const kmlLayerRef = useRef<KmlThreeCustomLayer | null>(null);
  const kmlPure3DRef = useRef<KmlPure3DHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Leading-edge coalesced Undo stack (groups continuous drags/sliders into 1 clean step)
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const lastSettledRef = useRef<UndoSnapshot>(extractUndoSnapshot(state));
  const lastSnapKeyRef = useRef<string>(JSON.stringify(lastSettledRef.current));
  const inBurstRef = useRef<boolean>(false);
  const isUndoingRef = useRef<boolean>(false);
  const burstTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, uiTheme);
    } catch {
      // Ignore storage errors
    }
  }, [uiTheme]);

  const handleToggleUiTheme = useCallback(() => {
    setUiTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const issueCameraCommand = useCallback(
    (cmd: Omit<NonNullable<typeof cameraCommand>, 'id'>) => {
      setCameraCommand({ ...cmd, id: Date.now() + Math.random() });
    },
    []
  );

  // Track editable state changes for Undo (leading-edge capture + 500ms burst settle)
  useEffect(() => {
    const snap = extractUndoSnapshot(state);
    const key = JSON.stringify(snap);
    if (key === lastSnapKeyRef.current) return;

    if (isUndoingRef.current) {
      isUndoingRef.current = false;
      lastSettledRef.current = snap;
      lastSnapKeyRef.current = key;
      inBurstRef.current = false;
      return;
    }

    if (!inBurstRef.current) {
      const prevSnap = lastSettledRef.current;
      setUndoStack((stack) => [...stack.slice(-24), prevSnap]);
      inBurstRef.current = true;
    }

    lastSnapKeyRef.current = key;
    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => {
      lastSettledRef.current = snap;
      inBurstRef.current = false;
      burstTimerRef.current = null;
    }, 500);
  }, [
    state.blend,
    state.hud,
    state.stats,
    state.photo.cropAspect,
    state.photo.cropOffsetX,
    state.photo.cropOffsetY,
    state.map.mode,
    state.map.labelLang,
    state.map.pitch,
    state.map.terrain3D,
    state.kml.yawDeg,
    state.kml.tiltDeg,
    state.kml.scale,
    state.kml.offsetX,
    state.kml.offsetY,
    state.kml.elevationScale,
    state.kml.colorMode,
    state.kml.showPeakLabels,
  ]);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const target = stack[stack.length - 1];
      if (burstTimerRef.current) {
        window.clearTimeout(burstTimerRef.current);
        burstTimerRef.current = null;
      }
      isUndoingRef.current = true;
      inBurstRef.current = false;
      lastSettledRef.current = target;

      setState((prev) => ({
        ...prev,
        blend: target.blend,
        hud: target.hud,
        stats: target.stats,
        photo: {
          ...prev.photo,
          cropAspect: target.cropAspect,
          cropOffsetX: target.cropOffsetX,
          cropOffsetY: target.cropOffsetY,
        },
        map: {
          ...prev.map,
          mode: target.mapMode,
          labelLang: target.labelLang,
          pitch: target.pitch,
          terrain3D: target.terrain3D,
        },
        kml: {
          ...prev.kml,
          ...target.kmlTransform,
        },
      }));
      issueCameraCommand({ type: 'jump', pitch: target.pitch });
      showToast('已撤回上一步');
      return stack.slice(0, -1);
    });
  }, [issueCameraCommand, showToast]);

  // Support Ctrl+Z / Cmd+Z keyboard shortcut on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo]);

  const applySubAppTransition = useCallback(
    (nextSub: SubAppMode) => {
      setState((prev) => {
        if (prev.subApp === nextSub) return prev;
        if (nextSub === 'kml') {
          const demo = !prev.kml.loaded ? buildDemoLakeToyaKml() : null;
          return {
            ...prev,
            subApp: 'kml',
            tool: 'pan',
            kml: demo
              ? {
                  ...prev.kml,
                  loaded: true,
                  fileName: 'Toyako-Demo.kml',
                  points: demo.points,
                  waypoints: demo.waypoints,
                  bounds: demo.bounds,
                  stats: demo.stats,
                  progress: 1,
                  isPlaying: false,
                }
              : prev.kml,
            stats: { ...prev.stats, enabled: false },
          };
        }
        if (nextSub === 'map') {
          return {
            ...prev,
            subApp: 'map',
            tool: 'pan',
            stats: { ...prev.stats, enabled: false },
          };
        }
        return {
          ...prev,
          subApp: 'stats',
          tool: 'pan',
          stats: { ...prev.stats, enabled: true },
        };
      });

      if (nextSub === 'map') {
        requestAnimationFrame(() => {
          mapInstanceRef.current?.resize();
          mapInstanceRef.current?.triggerRepaint();
        });
      }
    },
    []
  );

  // Sync URL hash <-> routeView/subApp so home portal and sub-apps stay locked across reloads
  useEffect(() => {
    const onHashChange = () => {
      const nextRoute = parseRouteFromHash(window.location.hash);
      setRouteView(nextRoute);
      if (nextRoute !== 'home') {
        applySubAppTransition(nextRoute);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applySubAppTransition]);

  // Persist user's lightweight settings across page refresh
  useEffect(() => {
    const prefs: PersistedPrefs = {
      mapMode: state.map.mode,
      labelLang: state.map.labelLang,
      roadsOpacity: state.map.roadsOpacity,
      contoursOpacity: state.map.contoursOpacity,
      opacity: state.blend.opacity,
      featherSize: state.blend.featherSize,
      backdropBlur: state.blend.backdropBlur,
      maskType: state.blend.maskType,
      circle: state.blend.circle,
      sector: state.blend.sector,
      polygon: state.blend.polygon,
      textColor: state.hud.textColor,
      titlePosition: state.hud.titlePosition,
      watermark:
        state.hud.watermark.src.length < 300_000
          ? state.hud.watermark
          : { ...state.hud.watermark, src: '' },
      statsTemplate: state.stats.template,
      statsDensity: state.stats.density,
      distanceKm: state.stats.distanceKm,
      elevGainM: state.stats.elevGainM,
      avgSpeedKmh: state.stats.avgSpeedKmh,
      duration: state.stats.duration,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    state.map.mode,
    state.map.labelLang,
    state.map.roadsOpacity,
    state.map.contoursOpacity,
    state.blend.opacity,
    state.blend.featherSize,
    state.blend.backdropBlur,
    state.blend.maskType,
    state.blend.circle,
    state.blend.sector,
    state.blend.polygon,
    state.hud.textColor,
    state.hud.titlePosition,
    state.hud.watermark,
    state.stats.template,
    state.stats.density,
    state.stats.distanceKm,
    state.stats.elevGainM,
    state.stats.avgSpeedKmh,
    state.stats.duration,
  ]);

  const handleSelectSheet = useCallback((sheet: ControlSheet | null) => {
    setActiveSheet(sheet);
    setState((prev) => ({
      ...prev,
      tool: sheet === 'boundary' ? 'polygon' : 'pan',
    }));
  }, []);

  const handleSwitchSubApp = useCallback(
    (nextSub: SubAppMode) => {
      const targetHash = `#/${nextSub}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
      setRouteView(nextSub);
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
      setActiveSheet(
        isDesktop
          ? nextSub === 'map'
            ? 'map'
            : nextSub === 'kml'
              ? 'kml-track'
              : 'stats-style'
          : null
      );
      applySubAppTransition(nextSub);
    },
    [applySubAppTransition]
  );

  const handleGoHome = useCallback(() => {
    if (window.location.hash !== '#/' && window.location.hash !== '') {
      window.history.pushState(null, '', '#/');
    }
    setRouteView('home');
  }, []);

  // Upload Photo + EXIF GPS auto-locate + automatic bright-sky contrast detection
  const handleUploadPhoto = useCallback(
    async (file: File) => {
      const url = URL.createObjectURL(file);
      const dims = await new Promise<{ w: number; h: number; skyLum: number }>((resolve) => {
        const img = new Image();
        img.onload = () =>
          resolve({
            w: img.naturalWidth || 1200,
            h: img.naturalHeight || 1600,
            skyLum: sampleTopSkyLuminance(img),
          });
        img.onerror = () => resolve({ w: 1200, h: 1600, skyLum: 0.35 });
        img.src = url;
      });
      const autoTextColor: 'light' | 'dark' = dims.skyLum > 0.65 ? 'dark' : 'light';

      const exif = await extractPhotoExif(file);

      setState((prev) => {
        const nextCenter: [number, number] = exif.gps
          ? [exif.gps.lng, exif.gps.lat]
          : prev.map.center;
        return {
          ...prev,
          photo: {
            src: url,
            name: file.name,
            width: dims.w,
            height: dims.h,
            isDemo: false,
            cropAspect: 'original',
            cropOffsetX: 0.5,
            cropOffsetY: 0.5,
            exifGps: exif.gps,
            takenAt: exif.takenAt,
          },
          map: {
            ...prev.map,
            center: nextCenter,
            pinCoord: nextCenter,
          },
          hud: {
            ...prev.hud,
            title: prev.photo.isDemo ? '' : prev.hud.title,
            subtitle: prev.photo.isDemo ? '' : prev.hud.subtitle,
            textColor: autoTextColor,
            coordText: formatCoordText(nextCenter[0], nextCenter[1]),
          },
        };
      });

      if (exif.gps) {
        issueCameraCommand({
          type: 'jump',
          center: [exif.gps.lng, exif.gps.lat],
          zoom: 13.5,
          bearing: 0,
        });
        showToast(
          autoTextColor === 'dark'
            ? '已读取照片 GPS · 亮天空自动切深色字'
            : '已读取照片 GPS 定位'
        );
        const place = await reverseGeocode(exif.gps.lng, exif.gps.lat);
        if (place) {
          setState((prev) => ({
            ...prev,
            hud: {
              ...prev.hud,
              title: place.shortName,
              subtitle: place.subtitle || '',
            },
          }));
        }
      } else {
        showToast(autoTextColor === 'dark' ? '已更换照片 · 亮天空自动切深色字' : '已更换照片');
      }
    },
    [issueCameraCommand, showToast]
  );

  // Apply parsed KML / GPX — strictly isolated to #/kml pure 3D state (never moves #/map location!)
  const applyParsedKml = useCallback(
    (parsed: ReturnType<typeof parseTrackFileText>, fileName: string) => {
      setState((prev) => ({
        ...prev,
        kml: {
          ...prev.kml,
          loaded: true,
          fileName,
          points: parsed.points,
          waypoints: parsed.waypoints,
          bounds: parsed.bounds,
          stats: parsed.stats,
          visible: true,
          offsetX: 0,
          offsetY: 0.08,
          scale: 0.95,
          progress: 1,
          isPlaying: false,
        },
        stats: {
          ...prev.stats,
          showTrack2D: true,
          track2DOffsetX: 0,
          track2DOffsetY: 0,
          distanceKm: String(parsed.stats.distanceKm),
          elevGainM: String(parsed.stats.elevGainM),
          elevLossM: String(parsed.stats.elevLossM),
          maxEleM: String(parsed.stats.maxEleM),
          minEleM: String(parsed.stats.minEleM),
          duration: parsed.stats.duration ?? prev.stats.duration,
          avgSpeedKmh: parsed.stats.avgSpeedKmh ?? prev.stats.avgSpeedKmh,
          date: parsed.stats.date ?? prev.stats.date,
        },
      }));

      showToast(`已加载轨迹 · ${parsed.stats.distanceKm} km · ↑${parsed.stats.elevGainM}m`);
    },
    [showToast]
  );

  const handleUploadKml = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseTrackFileText(text, file.name);
        applyParsedKml(parsed, file.name);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'KML 解析失败');
      }
    },
    [applyParsedKml, showToast]
  );

  const handleLoadDemoKml = useCallback(() => {
    const parsed = buildDemoLakeToyaKml();
    setState((prev) => ({
      ...prev,
      photo: prev.photo.isDemo
        ? {
            ...prev.photo,
            src: createDemoBackdropDataUrl('terrain'),
            name: 'demo-toya-lake.jpg',
          }
        : prev.photo,
      hud: {
        ...prev.hud,
        title: 'TOYA LAKE',
        subtitle: 'HOKKAIDO · MT. USU RIDGE',
      },
    }));
    applyParsedKml(parsed, 'Toyako-Demo.kml');
  }, [applyParsedKml]);

  // Upload / Paste 2Bulu Screenshot
  const handleUpload2Bulu = useCallback(
    async (file: File | Blob) => {
      setOcrStatus({ running: true, progress: 0.08, message: '预处理截图...' });
      try {
        const metrics = await recognize2BuluScreenshot(file, (progress, message) => {
          setOcrStatus({ running: true, progress, message });
        });
        const extractedCore = [
          metrics.distanceKm,
          metrics.elevGainM,
          metrics.avgSpeedKmh,
          metrics.duration,
          metrics.calories,
          metrics.avgPace,
        ].filter(Boolean).length;
        if (extractedCore === 0) {
          showToast('未识别到有效运动指标，请换清晰截图或在「数值」手动输入');
          return;
        }
        const extraCount = [
          metrics.avgPace,
          metrics.maxSpeedKmh,
          metrics.calories,
          metrics.steps,
          metrics.maxEleM,
          metrics.elevLossM,
        ].filter(Boolean).length;
        setState((prev) => ({
          ...prev,
          stats: {
            ...prev.stats,
            enabled: true,
            distanceKm: metrics.distanceKm ?? prev.stats.distanceKm,
            elevGainM: metrics.elevGainM ?? prev.stats.elevGainM,
            elevLossM: metrics.elevLossM ?? prev.stats.elevLossM,
            avgSpeedKmh: metrics.avgSpeedKmh ?? prev.stats.avgSpeedKmh,
            maxSpeedKmh: metrics.maxSpeedKmh ?? '',
            avgPace: metrics.avgPace ?? '',
            duration: metrics.duration ?? prev.stats.duration,
            maxEleM: metrics.maxEleM ?? prev.stats.maxEleM,
            minEleM: metrics.minEleM ?? prev.stats.minEleM,
            calories: metrics.calories ?? '',
            steps: metrics.steps ?? '',
            activityType: metrics.activityType ?? prev.stats.activityType,
            weather: metrics.weather ?? '',
            date: metrics.date ?? prev.stats.date,
          },
        }));
        showToast(
          extraCount >= 2
            ? `已识别 ${extractedCore} 项核心+详细数据（可在样式切「详细」）`
            : `已识别 ${extractedCore} 项运动数据，可点「数值」微调`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'OCR 识别失败');
      } finally {
        setOcrStatus({ running: false, progress: 0, message: '' });
      }
    },
    [showToast]
  );

  // Global paste listener for 2Bulu screenshots
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (state.subApp !== 'stats') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleUpload2Bulu(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUpload2Bulu, state.subApp]);

  // Live ref so switching 3s/5s/8s/12s mid-playback smoothly adjusts speed without resetting!
  const kmlDurationSecRef = useRef(state.kml.durationSec);
  kmlDurationSecRef.current = state.kml.durationSec;

  // Pure 3D KML animation preview loop — renders directly via WebGL ref (zero 60fps React re-renders,
  // preventing GPU context pressure/blackout and keeping playback silky smooth)
  useEffect(() => {
    if (!state.kml.isPlaying || !state.kml.loaded) return;
    let rafId = 0;
    const startProgress = state.kml.progress >= 0.99 ? 0.01 : state.kml.progress;
    let prevNow = performance.now();
    let t = 0;
    const initialYaw = state.kml.yawDeg;
    const mode = state.kml.cameraMode;
    let lastProgress = startProgress;
    let lastYaw = initialYaw;

    const tick = (now: number) => {
      const deltaMs = Math.max(0, Math.min(120, now - prevNow));
      prevNow = now;
      const durationMs = Math.max(1000, kmlDurationSecRef.current * 1000);
      t = Math.min(1, t + deltaMs / durationMs);

      const nextProgress = mode === 'orbit' ? 1 : Math.min(1, startProgress + t * (1 - startProgress));
      const nextYaw =
        mode === 'orbit'
          ? initialYaw + t * 360
          : mode === 'grow-orbit'
            ? initialYaw + t * 65
            : initialYaw;

      lastProgress = nextProgress;
      lastYaw = nextYaw;
      kmlPure3DRef.current?.renderAt(nextProgress, nextYaw);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setState((prev) => ({
          ...prev,
          kml: {
            ...prev.kml,
            progress: nextProgress,
            yawDeg: nextYaw,
            isPlaying: false,
          },
        }));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      // Persist paused frame if user clicked pause mid-animation
      setState((prev) =>
        prev.kml.isPlaying
          ? prev
          : {
              ...prev,
              kml: { ...prev.kml, progress: lastProgress, yawDeg: lastYaw },
            }
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.kml.isPlaying]);

  const handleSwitchMapMode = useCallback(
    (mode: MapMode) => {
      setState((prev) => {
        const useDemoToya = mode === 'terrain' && prev.photo.isDemo && !prev.kml.loaded;
        const useDemoMelb = mode === 'city' && prev.photo.isDemo && !prev.kml.loaded;

        const nextCenter: [number, number] = useDemoToya
          ? [140.854, 42.578]
          : useDemoMelb
            ? [144.9631, -37.8136]
            : prev.map.center;

        return {
          ...prev,
          photo: useDemoToya
            ? { ...prev.photo, src: createDemoBackdropDataUrl('terrain'), name: 'demo-toya.jpg' }
            : useDemoMelb
              ? { ...prev.photo, src: createDemoBackdropDataUrl('city'), name: 'demo-melbourne.jpg' }
              : prev.photo,
          map: {
            ...prev.map,
            mode,
            center: nextCenter,
            pinCoord: useDemoToya || useDemoMelb ? nextCenter : prev.map.pinCoord,
            layers:
              mode === 'city'
                ? { roads: true, water: true, parks: true, contours: false, railway: false, labels: true }
                : { roads: true, water: true, parks: false, contours: true, railway: true, labels: true },
          },
          hud: useDemoToya
            ? {
                ...prev.hud,
                title: 'TOYA LAKE',
                subtitle: 'HOKKAIDO · CALDERA',
                coordText: formatCoordText(nextCenter[0], nextCenter[1]),
              }
            : useDemoMelb
              ? {
                  ...prev.hud,
                  title: 'MELBOURNE',
                  subtitle: 'SOUTHBANK · YARRA RIVER',
                  coordText: formatCoordText(nextCenter[0], nextCenter[1]),
                }
              : prev.hud,
        };
      });

      if (state.photo.isDemo && !state.kml.loaded) {
        if (mode === 'terrain') {
          issueCameraCommand({ type: 'flyTo', center: [140.854, 42.578], zoom: 11.4, pitch: 0 });
        } else {
          issueCameraCommand({ type: 'flyTo', center: [144.9631, -37.8136], zoom: 13.2, pitch: 0 });
        }
      }
    },
    [issueCameraCommand, state.kml.loaded, state.photo.isDemo]
  );

  const handleSelectGeocode = useCallback(
    (res: GeocodeResult) => {
      setState((prev) => ({
        ...prev,
        map: {
          ...prev.map,
          center: [res.lng, res.lat],
          pinCoord: [res.lng, res.lat],
        },
        hud: {
          ...prev.hud,
          title: res.shortName.toUpperCase(),
          subtitle: res.subtitle || prev.hud.subtitle,
          coordText: formatCoordText(res.lng, res.lat),
        },
      }));
      issueCameraCommand({ type: 'flyTo', center: [res.lng, res.lat], zoom: 13 });
    },
    [issueCameraCommand]
  );

  const handleRecenterPin = useCallback(() => {
    issueCameraCommand({
      type: 'jump',
      center: state.map.pinCoord,
    });
    showToast('已将定位点居中到地图框内');
  }, [issueCameraCommand, showToast, state.map.pinCoord]);

  const handleToggleMap3D = useCallback(() => {
    const turningOn = !(state.map.pitch > 5);
    const nextPitch = turningOn ? 55 : 0;
    setState((prev) => ({
      ...prev,
      map: {
        ...prev.map,
        bearing: 0,
        pitch: nextPitch,
        terrain3D: false,
      },
    }));
    issueCameraCommand({ type: 'jump', pitch: nextPitch, bearing: 0 });
  }, [issueCameraCommand, state.map.pitch]);

  const closeExportPreview = useCallback(() => {
    setExportPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const handleExportImage = useCallback(async () => {
    setIsExporting(true);
    setExportLabel('保存中');
    try {
      const result = await exportStillPoster({
        state,
        mapInstance: mapInstanceRef.current,
        kmlPure3D: kmlPure3DRef.current,
        format: 'png',
      });
      if (isMobileExportContext()) {
        setExportPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return result;
        });
      } else {
        downloadBlobFile(result.blob, result.filename);
        URL.revokeObjectURL(result.url);
        showToast('高清图片已保存');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败');
    } finally {
      setIsExporting(false);
      setExportLabel('');
    }
  }, [showToast, state]);

  const handleRotatePhoto = useCallback(
    async (deltaDeg: 90 | -90) => {
      try {
        const rotated = await rotatePhotoSource(state.photo.src, deltaDeg);
        setState((prev) => ({
          ...prev,
          photo: {
            ...prev.photo,
            src: rotated.url,
            width: rotated.width,
            height: rotated.height,
            cropOffsetX: 0.5,
            cropOffsetY: 0.5,
          },
        }));
      } catch (err) {
        showToast(err instanceof Error ? err.message : '旋转背景图失败');
      }
    },
    [showToast, state.photo.src]
  );

  const handleExportGif = useCallback(async () => {
    const pure3d = kmlPure3DRef.current;
    if (!pure3d || !state.kml.loaded) {
      showToast('请先导入 KML 轨迹或点击示例');
      return;
    }
    setIsExporting(true);
    setExportLabel('GIF 0%');
    try {
      const result = await exportKmlGif({
        state,
        kmlPure3D: pure3d,
        onProgress: (r) => setExportLabel(`GIF ${Math.round(r * 100)}%`),
      });
      if (isMobileExportContext()) {
        setExportPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return result;
        });
      } else {
        downloadBlobFile(result.blob, result.filename);
        URL.revokeObjectURL(result.url);
        showToast(`GIF 动图已保存：${result.filename}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GIF 导出失败');
    } finally {
      setIsExporting(false);
      setExportLabel('');
    }
  }, [showToast, state]);

  const handleExportVideo = useCallback(async () => {
    const pure3d = kmlPure3DRef.current;
    if (!pure3d || !state.kml.loaded) {
      showToast('请先导入 KML 轨迹或点击示例');
      return;
    }
    setIsExporting(true);
    setExportLabel('0%');
    try {
      const filename = await exportKmlVideo({
        state,
        kmlPure3D: pure3d,
        onProgress: (r) => setExportLabel(`${Math.round(r * 100)}%`),
      });
      showToast(`视频已保存：${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '录制失败');
    } finally {
      setIsExporting(false);
      setExportLabel('');
    }
  }, [showToast, state]);

  const handleDropFile = useCallback(
    (file: File) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.kml') || lower.endsWith('.gpx') || lower.endsWith('.geojson')) {
        handleSwitchSubApp('kml');
        void handleUploadKml(file);
      } else if (file.type.startsWith('image/')) {
        void handleUploadPhoto(file);
      }
    },
    [handleSwitchSubApp, handleUploadKml, handleUploadPhoto]
  );

  // Expose standardized window.__TRACED_API__ for AI agents, browser automation & future traced-mcp
  const liveStateRef = useRef(state);
  liveStateRef.current = state;

  useEffect(() => {
    const blobToDataUrl = (blob: Blob): Promise<string> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('无法编码图像'));
        reader.onerror = () => reject(new Error('读取导出结果失败'));
        reader.readAsDataURL(blob);
      });

    const waitFrames = (count = 2): Promise<void> =>
      new Promise((resolve) => {
        let left = Math.max(1, count);
        const tick = () => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    const api: TracedAutomationAPI = {
      version: '0.3.0',
      help: () => ({
        docs: 'https://openqgis.github.io/Traced/llms.txt',
        schema: 'https://openqgis.github.io/Traced/agent-schema.json',
        batchRunner: 'https://openqgis.github.io/Traced/traced-batch.mjs',
        setMode: "Switch workspace: 'map' | 'kml' | 'stats'",
        loadPhoto: 'loadPhoto(dataUrlOrHttpUrl, name?) -> Promise<{width, height}>',
        rotatePhoto: 'rotatePhoto(90 | -90) -> Promise<{width, height}>',
        setCrop: "setCrop({ cropAspect: 'original'|'3:4'|'9:16'|'1:1'|'4:3', cropOffsetX, cropOffsetY })",
        loadKmlText: 'loadKmlText(kmlOrGpxString, fileName?)',
        geocode: 'geocode(placeQuery) -> Promise<Array<{shortName, subtitle, displayName, lng, lat}>>',
        setCamera: 'setCamera({ center: [lng, lat], zoom, pitch })',
        waitForMapReady: 'waitForMapReady(timeoutMs?) -> Promise<{ready, elapsedMs}>',
        setMapOptions: "setMapOptions({ roadsOpacity, contoursOpacity, labelLang: 'off'|'zh'|'bilingual'|'en', showPin, pinCoord })",
        setMask: "setMask({ maskType: 'polygon'|'circle'|'sector', polygon: [{x,y}], circle: {cx,cy,radius}, sector: {corner,radius}, opacity, featherSize, backdropBlur })",
        setHud: "setHud({ title, subtitle, caption, titlePosition, textColor: 'light'|'dark', showTitle, showCoords })",
        setKmlOptions: 'setKmlOptions({ colorMode, showCurtain, showGroundLine, showPeakLabels, yawDeg, tiltDeg, scale, offsetX, offsetY, cameraMode, durationSec })',
        setStats: 'setStats({ enabled, template, density, distanceKm, elevGainM, avgSpeedKmh, duration, visibleFields, showTrack2D, showElevProfile, showContours, contoursOpacity })',
        exportPng: "exportPng({ maxEdge?: 2400, format?: 'png'|'jpeg' }) -> Promise<{dataUrl, filename, width, height}>",
        exportGif: 'exportGif() -> Promise<{dataUrl, filename, width, height}>',
        batchRender: 'batchRender(jobs[], { stopOnError?, defaultWaitMs? }) -> Promise<{total, succeeded, failed, results}>',
      }),
      getState: () => structuredClone(liveStateRef.current),
      setMode: (mode) => handleSwitchSubApp(mode),
      loadPhoto: async (src, name = 'ai-photo.jpg') => {
        const dims = await new Promise<{
          width: number;
          height: number;
          skyLum: number;
          matchedStyle: MatchedMaskStyle;
        }>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () =>
            resolve({
              width: img.naturalWidth || 1200,
              height: img.naturalHeight || 1600,
              skyLum: sampleTopSkyLuminance(img),
              matchedStyle: analyzePhotoForMaskStyle(img),
            });
          img.onerror = () => reject(new Error('无法加载指定照片 URL'));
          img.src = src;
        });
        const autoTextColor: 'light' | 'dark' = dims.skyLum > 0.65 ? 'dark' : 'light';
        let exif: { gps?: { lng: number; lat: number }; takenAt?: string } = {};
        try {
          const res = await fetch(src);
          if (res.ok) {
            const blob = await res.blob();
            exif = await extractPhotoExif(blob);
          }
        } catch {
          // Optional EXIF extraction (e.g. CORS-restricted remote URLs)
        }
        setState((prev) => ({
          ...prev,
          photo: {
            ...prev.photo,
            src,
            name,
            width: dims.width,
            height: dims.height,
            isDemo: false,
            cropAspect: 'original',
            cropOffsetX: 0.5,
            cropOffsetY: 0.5,
            exifGps: exif.gps,
            takenAt: exif.takenAt,
          },
          hud: {
            ...prev.hud,
            title: prev.photo.isDemo ? '' : prev.hud.title,
            subtitle: prev.photo.isDemo ? '' : prev.hud.subtitle,
            textColor: autoTextColor,
          },
        }));
        return {
          width: dims.width,
          height: dims.height,
          exifGps: exif.gps,
          takenAt: exif.takenAt,
          autoTextColor,
          matchedStyle: dims.matchedStyle,
        } as Awaited<ReturnType<TracedAutomationAPI['loadPhoto']>> & {
          matchedStyle: MatchedMaskStyle;
        };
      },
      rotatePhoto: async (deltaDeg) => {
        const rotated = await rotatePhotoSource(liveStateRef.current.photo.src, deltaDeg);
        setState((prev) => ({
          ...prev,
          photo: {
            ...prev.photo,
            src: rotated.url,
            width: rotated.width,
            height: rotated.height,
            cropOffsetX: 0.5,
            cropOffsetY: 0.5,
          },
        }));
        return { width: rotated.width, height: rotated.height };
      },
      setCrop: (patch) =>
        setState((prev) => ({ ...prev, photo: { ...prev.photo, ...patch } })),
      loadKmlText: (text, fileName = 'track.kml') => {
        const parsed = parseTrackFileText(text, fileName);
        applyParsedKml(parsed, fileName);
      },
      geocode: async (query) => searchPlace(query),
      setCamera: (patch) => {
        setState((prev) => ({
          ...prev,
          map: {
            ...prev.map,
            ...(patch.center ? { center: patch.center } : {}),
            ...(typeof patch.zoom === 'number' ? { zoom: patch.zoom } : {}),
            ...(typeof patch.pitch === 'number' ? { pitch: patch.pitch } : {}),
          },
          ...(patch.center
            ? {
                hud: {
                  ...prev.hud,
                  coordText: formatCoordText(patch.center[0], patch.center[1]),
                },
              }
            : {}),
        }));
        issueCameraCommand({ type: 'jump', bearing: 0, ...patch });
      },
      waitForMapReady: async (timeoutMs = 20000) => {
        const startedAt = Date.now();
        await waitFrames(3);

        const needsMap =
          liveStateRef.current.subApp === 'map' ||
          (liveStateRef.current.subApp === 'stats' && liveStateRef.current.stats.showContours);
        if (!needsMap) {
          return { ready: true, elapsedMs: Date.now() - startedAt };
        }

        // Wait briefly for MapLibre instance to mount if we just left HomePortal
        const mountDeadline = Math.min(startedAt + timeoutMs, startedAt + 2500);
        while (!mapInstanceRef.current && Date.now() < mountDeadline) {
          await new Promise((r) => setTimeout(r, 60));
        }

        const map = mapInstanceRef.current;
        if (!map) {
          return { ready: false, elapsedMs: Date.now() - startedAt };
        }

        const remaining = Math.max(250, timeoutMs - (Date.now() - startedAt));
        const ready = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            map.off('idle', onIdle);
            resolve(ok);
          };
          const onIdle = () => finish(true);
          const timer = window.setTimeout(() => finish(map.loaded()), remaining);

          if (map.isStyleLoaded() && map.areTilesLoaded()) {
            // Give one short tick in case a jumpTo command is just starting tile fetches
            window.setTimeout(() => {
              if (map.isStyleLoaded() && map.areTilesLoaded()) {
                finish(true);
              }
            }, 180);
          }
          map.once('idle', onIdle);
        });

        await waitFrames(2);
        return { ready, elapsedMs: Date.now() - startedAt };
      },
      setMapOptions: (patch) =>
        setState((prev) => ({
          ...prev,
          map: { ...prev.map, ...patch },
        })),
      setMask: (patch) =>
        setState((prev) => ({
          ...prev,
          blend: { ...prev.blend, ...patch },
        })),
      setHud: (patch) =>
        setState((prev) => ({
          ...prev,
          hud: { ...prev.hud, ...patch },
        })),
      setKmlOptions: (patch) =>
        setState((prev) => ({
          ...prev,
          kml: { ...prev.kml, ...patch },
        })),
      setStats: (patch) => {
        if (patch.showContours && !liveStateRef.current.stats.showContours && liveStateRef.current.kml.bounds) {
          issueCameraCommand({ type: 'fitBounds', bounds: liveStateRef.current.kml.bounds, pitch: 0 });
        }
        setState((prev) => ({
          ...prev,
          stats: { ...prev.stats, ...patch },
        }));
      },
      exportPng: async (options) => {
        const result = await exportStillPoster({
          state: liveStateRef.current,
          mapInstance: mapInstanceRef.current,
          kmlPure3D: kmlPure3DRef.current,
          format: options?.format ?? 'png',
          maxEdge: options?.maxEdge ?? 2400,
        });
        try {
          const dataUrl = await blobToDataUrl(result.blob);
          return {
            dataUrl,
            filename: result.filename,
            width: result.width,
            height: result.height,
          };
        } finally {
          URL.revokeObjectURL(result.url);
        }
      },
      exportGif: async () => {
        const pure3d = kmlPure3DRef.current;
        if (!pure3d || !liveStateRef.current.kml.loaded) {
          throw new Error('请先调用 loadKmlText() 加载轨迹后再导出 GIF');
        }
        const result = await exportKmlGif({
          state: liveStateRef.current,
          kmlPure3D: pure3d,
          onProgress: () => undefined,
        });
        try {
          const dataUrl = await blobToDataUrl(result.blob);
          return {
            dataUrl,
            filename: result.filename,
            width: result.width,
            height: result.height,
          };
        } finally {
          URL.revokeObjectURL(result.url);
        }
      },
      batchRender: async (jobs: TracedBatchJob[], options) => {
        if (!Array.isArray(jobs)) {
          throw new Error('batchRender() requires an array of job objects');
        }
        const results: TracedBatchResultItem[] = [];
        let succeeded = 0;
        let failed = 0;

        for (let i = 0; i < jobs.length; i += 1) {
          const job = jobs[i] ?? {};
          try {
            const targetMode = job.mode ?? 'map';
            api.setMode(targetMode);
            await waitFrames(2);

            let loadedPhoto: Awaited<ReturnType<typeof api.loadPhoto>> | null = null;
            if (job.photo) {
              loadedPhoto = await api.loadPhoto(job.photo, job.photoName);
            }
            if (job.crop) {
              api.setCrop(job.crop);
            }
            if (job.kmlText) {
              api.loadKmlText(job.kmlText, job.kmlFileName);
            }

            let resolvedPlace: GeocodeResult | null = null;
            let resolvedCenter = job.camera?.center;
            if (job.query && !resolvedCenter) {
              const hits = await searchPlace(job.query);
              if (hits.length > 0) {
                resolvedPlace = hits[0];
                resolvedCenter = [resolvedPlace.lng, resolvedPlace.lat];
              }
            } else if (!resolvedCenter && loadedPhoto?.exifGps) {
              resolvedCenter = [loadedPhoto.exifGps.lng, loadedPhoto.exifGps.lat];
              if (!job.hud?.title) {
                try {
                  resolvedPlace = await reverseGeocode(
                    loadedPhoto.exifGps.lng,
                    loadedPhoto.exifGps.lat
                  );
                } catch {
                  // Optional reverse geocode
                }
              }
            }

            if (resolvedCenter || job.camera) {
              api.setCamera({
                ...(job.camera ?? {}),
                ...(resolvedCenter
                  ? {
                      center: resolvedCenter,
                      zoom: job.camera?.zoom ?? 12.5,
                      pitch: job.camera?.pitch ?? 0,
                    }
                  : {}),
              });
            }

            if (resolvedCenter || job.mapOptions) {
              api.setMapOptions({
                ...(resolvedCenter ? { pinCoord: resolvedCenter } : {}),
                ...(job.mapOptions ?? {}),
              });
            }

            let appliedStyle: string | undefined;
            let styleHudPatch: Partial<CartoHudState> | null = null;
            if (job.style) {
              const photoWithMatch = loadedPhoto as
                | (Awaited<ReturnType<typeof api.loadPhoto>> & { matchedStyle?: MatchedMaskStyle })
                | null;
              if (job.style === 'auto' && photoWithMatch?.matchedStyle) {
                const m = photoWithMatch.matchedStyle;
                appliedStyle = `${m.preset} (${m.reason})`;
                api.setMask({ ...m.mask, ...(job.mask ?? {}) });
                styleHudPatch = {
                  titlePosition: m.titlePosition,
                  textColor: m.textColor,
                };
              } else {
                const preset = job.style === 'auto' ? 'sky' : job.style;
                appliedStyle = preset;
                const aspect =
                  loadedPhoto && loadedPhoto.height > 0
                    ? loadedPhoto.width / loadedPhoto.height
                    : 0.75;
                const titlePos = job.hud?.titlePosition ?? 'top-left';
                const presetPatch = buildMaskPresetPatch(preset, titlePos, aspect);
                api.setMask({ ...presetPatch, ...(job.mask ?? {}) });
                if (preset === 'circle' || preset === 'rect') {
                  styleHudPatch = { titlePosition: job.hud?.titlePosition ?? 'bottom-left' };
                } else {
                  styleHudPatch = { titlePosition: titlePos };
                }
              }
            } else if (job.mask) {
              api.setMask(job.mask);
            }

            if (resolvedPlace || styleHudPatch || job.hud) {
              api.setHud({
                ...(styleHudPatch ?? {}),
                ...(resolvedPlace
                  ? {
                      title: resolvedPlace.shortName,
                      subtitle: resolvedPlace.subtitle,
                      showTitle: true,
                    }
                  : {}),
                ...(job.hud ?? {}),
              });
            }
            if (job.kmlOptions) {
              api.setKmlOptions(job.kmlOptions);
            }
            if (job.stats) {
              api.setStats(job.stats);
            }

            await api.waitForMapReady(job.waitMs ?? options?.defaultWaitMs ?? 20000);
            const exported = await api.exportPng({
              maxEdge: job.maxEdge,
              format: job.format,
            });
            succeeded += 1;
            results.push({
              index: i,
              ok: true,
              filename: job.filename || exported.filename,
              width: exported.width,
              height: exported.height,
              dataUrl: exported.dataUrl,
              ...(appliedStyle ? { appliedStyle } : {}),
            });
          } catch (err) {
            failed += 1;
            results.push({
              index: i,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
            if (options?.stopOnError) break;
          }
        }

        return {
          total: jobs.length,
          succeeded,
          failed,
          results,
        };
      },
    };

    window.__TRACED_API__ = api;
    const unregisterWebMcp = registerTracedWebMcp(api);
    return () => {
      unregisterWebMcp();
      if (window.__TRACED_API__ === api) {
        delete window.__TRACED_API__;
      }
    };
  }, [applyParsedKml, handleSwitchSubApp, issueCameraCommand]);

  if (routeView === 'home') {
    return (
      <HomePortal
        uiTheme={uiTheme}
        onToggleTheme={handleToggleUiTheme}
        onEnterSubApp={handleSwitchSubApp}
      />
    );
  }

  return (
    <div className="mobile-shell">
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="brand-name-btn" onClick={handleGoHome} title="返回首页">
            traced
          </button>
          <button
            className="save-btn secondary"
            onClick={handleToggleUiTheme}
            title="切换浅色 / 深色界面"
            style={{ padding: '0 7px', height: 26 }}
          >
            {uiTheme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
        </div>

        <nav className="subapp-switcher" aria-label="子项目切换">
          {(
            [
              ['map', '地图'],
              ['kml', '3D轨迹'],
              ['stats', '数据'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              data-testid={`nav-${id}`}
              className={`subapp-pill ${state.subApp === id ? 'active' : ''}`}
              onClick={() => handleSwitchSubApp(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="export-group">
          <button
            data-testid="btn-undo"
            className="save-btn secondary icon-btn"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="撤回上一步 (Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          {state.subApp === 'kml' ? (
            <>
              <button
                data-testid="btn-save"
                className="save-btn secondary"
                disabled={isExporting}
                onClick={handleExportImage}
                title="保存单张图"
              >
                <Download size={14} />
                <span className="save-btn-text">存图</span>
              </button>
              <button
                data-testid="btn-export-video"
                className="save-btn"
                disabled={isExporting}
                onClick={handleExportVideo}
                title="导出 3D 轨迹视频"
              >
                <Video size={14} />
                <span className="save-btn-text">
                  {isExporting && exportLabel ? exportLabel : '视频'}
                </span>
              </button>
            </>
          ) : (
            <button
              data-testid="btn-save"
              className="save-btn"
              disabled={isExporting}
              onClick={handleExportImage}
              title="保存高清图"
            >
              <Download size={14} />
              <span className="save-btn-text">
                {isExporting && exportLabel ? exportLabel : '保存'}
              </span>
            </button>
          )}
        </div>
      </header>

      <div className="workspace-main">
        <PhotoStage
          state={state}
          cameraCommand={cameraCommand}
          mapInstanceRef={mapInstanceRef}
          kmlLayerRef={kmlLayerRef}
          kmlPure3DRef={kmlPure3DRef}
          onCameraChange={(next) =>
            setState((prev) => ({
              ...prev,
              map: {
                ...prev.map,
                center: next.center,
                zoom: next.zoom,
                bearing: next.bearing,
                pitch: next.pitch,
              },
            }))
          }
          onPolygonChange={(polygon, selectedVertexIndex) =>
            setState((prev) => ({
              ...prev,
              blend: { ...prev.blend, polygon, selectedVertexIndex },
            }))
          }
          onCircleChange={(circle) =>
            setState((prev) => ({
              ...prev,
              blend: { ...prev.blend, circle },
            }))
          }
          onSectorChange={(sector) =>
            setState((prev) => ({
              ...prev,
              blend: { ...prev.blend, sector },
            }))
          }
          onKmlOrbit={(yawDeg, tiltDeg) =>
            setState((prev) => ({
              ...prev,
              kml: { ...prev.kml, yawDeg, tiltDeg, isPlaying: false },
            }))
          }
          onKmlMove={(offsetX, offsetY) =>
            setState((prev) => ({
              ...prev,
              kml: { ...prev.kml, offsetX, offsetY },
            }))
          }
          onKmlScale={(scale) =>
            setState((prev) => ({
              ...prev,
              kml: { ...prev.kml, scale },
            }))
          }
          onStatsTrack2DMove={(track2DOffsetX, track2DOffsetY) =>
            setState((prev) => ({
              ...prev,
              stats: { ...prev.stats, track2DOffsetX, track2DOffsetY },
            }))
          }
          onStatsTrack2DScale={(track2DScale) =>
            setState((prev) => ({
              ...prev,
              stats: { ...prev.stats, track2DScale },
            }))
          }
          onTapTitle={() => handleSelectSheet('text')}
          onTapMap={() => {
            if (activeSheet !== 'boundary') {
              handleSelectSheet(activeSheet === 'map' ? null : 'map');
            }
          }}
          onTapStats={() => handleSelectSheet('stats-style')}
          onUploadPhoto={handleUploadPhoto}
          onDropFile={handleDropFile}
        />

        <MobileControls
          state={state}
          activeSheet={activeSheet}
          ocrStatus={ocrStatus}
          onSelectSheet={handleSelectSheet}
          onUploadPhoto={handleUploadPhoto}
          onRotatePhoto={handleRotatePhoto}
          onExportGif={handleExportGif}
          isExporting={isExporting}
          exportLabel={exportLabel}
          onUpdatePhoto={(patch: Partial<PhotoState>) =>
            setState((prev) => ({ ...prev, photo: { ...prev.photo, ...patch } }))
          }
          onUploadKml={handleUploadKml}
          onLoadDemoKml={handleLoadDemoKml}
          onUpload2Bulu={handleUpload2Bulu}
          onSwitchMapMode={handleSwitchMapMode}
          onToggleMapLayer={(key) =>
            setState((prev) => {
              const nextLayers = { ...prev.map.layers, [key]: !prev.map.layers[key] };
              const nextMode = nextLayers.contours && !nextLayers.roads ? 'terrain' : 'city';
              return {
                ...prev,
                map: {
                  ...prev.map,
                  mode: nextMode,
                  layers: nextLayers,
                },
              };
            })
          }
          onUpdateMapOpacities={(patch) =>
            setState((prev) => ({
              ...prev,
              map: { ...prev.map, ...patch },
            }))
          }
          onToggleMap3D={handleToggleMap3D}
          onRecenterPin={handleRecenterPin}
          onChangeLabelLang={(labelLang: MapLabelLang) =>
            setState((prev) => ({ ...prev, map: { ...prev.map, labelLang } }))
          }
          onSelectGeocode={handleSelectGeocode}
          onCameraSlider={(patch) => issueCameraCommand({ type: 'jump', bearing: 0, ...patch })}
          onUpdateBlend={(patch: Partial<BlendState>) =>
            setState((prev) => ({ ...prev, blend: { ...prev.blend, ...patch } }))
          }
          onUpdateKml={(patch: Partial<KmlState>) =>
            setState((prev) => ({ ...prev, kml: { ...prev.kml, ...patch } }))
          }
          onUpdateStats={(patch: Partial<OutdoorStatsState>) => {
            if (patch.showContours && !state.stats.showContours && state.kml.bounds) {
              issueCameraCommand({ type: 'fitBounds', bounds: state.kml.bounds, pitch: 0 });
            }
            setState((prev) => ({ ...prev, stats: { ...prev.stats, ...patch } }));
          }}
          onUpdateHud={(patch: Partial<CartoHudState>) =>
            setState((prev) => ({ ...prev, hud: { ...prev.hud, ...patch } }))
          }
        />
      </div>

      {exportPreview && (
        <div
          className="export-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="保存高清成图"
          onClick={closeExportPreview}
        >
          <div className="export-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="export-modal-head">
              <span className="export-modal-title">
                长按图片直接保存到相册
              </span>
              <button
                className="export-modal-close"
                onClick={closeExportPreview}
                aria-label="关闭预览"
              >
                <X size={16} />
              </button>
            </div>

            <div className="export-modal-img-wrap">
              <img
                src={exportPreview.url}
                alt={exportPreview.filename}
                className="export-modal-img"
              />
            </div>

            <div className="export-modal-actions">
              {supportsNativeImageShare(exportPreview.blob, exportPreview.filename) && (
                <button
                  className="export-modal-btn primary"
                  onClick={async () => {
                    const status = await shareImageToAlbum(
                      exportPreview.blob,
                      exportPreview.filename
                    );
                    if (status === 'shared') {
                      showToast('已打开系统分享');
                    } else if (status === 'unsupported') {
                      showToast('请长按上方图片保存到相册');
                    }
                  }}
                >
                  <Share2 size={15} />
                  分享 / 存相册
                </button>
              )}
              <button
                className="export-modal-btn"
                onClick={() => {
                  downloadBlobFile(exportPreview.blob, exportPreview.filename);
                  showToast('已开始下载原图文件');
                }}
              >
                <Download size={15} />
                下载原图文件
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="status-toast">{toast}</div>}
    </div>
  );
}

export default App;
