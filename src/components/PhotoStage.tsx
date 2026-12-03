import React, { useEffect, useMemo, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { ImagePlus } from 'lucide-react';
import type { CircleMask, PolygonPoint, SectorMask, StudioState } from '../types/studio';
import type { KmlThreeCustomLayer } from '../map/kmlThreeLayer';
import { renderBlendMaskCanvas } from '../utils/polygonMask';
import { getTargetAspect } from '../utils/cropMath';
import { MapOverlay } from './MapOverlay';
import { PolygonMaskEditor } from './PolygonMaskEditor';
import { KmlPure3DStage, type KmlPure3DHandle } from './KmlPure3DStage';
import { CartoHUD } from './CartoHUD';
import { OutdoorStatsHUD } from './OutdoorStatsHUD';
import { StatsTrack2D } from './StatsTrack2D';
import type { KmlState } from '../types/studio';

const HIDDEN_KML_FOR_MAP: KmlState = {
  loaded: false,
  fileName: '',
  points: [],
  waypoints: [],
  bounds: null,
  stats: { distanceKm: 0, elevGainM: 0, elevLossM: 0, maxEleM: 0, minEleM: 0 },
  visible: false,
  colorMode: 'solid',
  solidColor: '#FFFFFF',
  lineWidth: 2,
  elevationScale: 1,
  showCurtain: false,
  showGroundLine: false,
  curtainOpacity: 0,
  showMarker: false,
  showPeakLabels: false,
  yawDeg: 0,
  tiltDeg: 30,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  dragMode: 'orbit',
  progress: 1,
  isPlaying: false,
  cameraMode: 'grow',
  durationSec: 8,
  fps: 30,
};

interface PhotoStageProps {
  state: StudioState;
  cameraCommand: {
    id: number;
    type: 'flyTo' | 'fitBounds' | 'jump';
    center?: [number, number];
    zoom?: number;
    bearing?: number;
    pitch?: number;
    bounds?: [number, number, number, number];
  } | null;
  mapInstanceRef: React.MutableRefObject<maplibregl.Map | null>;
  kmlLayerRef: React.MutableRefObject<KmlThreeCustomLayer | null>;
  kmlPure3DRef: React.MutableRefObject<KmlPure3DHandle | null>;
  onCameraChange: (next: {
    center: [number, number];
    zoom: number;
    bearing: number;
    pitch: number;
  }) => void;
  onPolygonChange: (points: PolygonPoint[], selectedIndex: number | null) => void;
  onCircleChange: (circle: CircleMask) => void;
  onSectorChange: (sector: SectorMask) => void;
  onKmlOrbit: (yawDeg: number, tiltDeg: number) => void;
  onKmlMove: (offsetX: number, offsetY: number) => void;
  onKmlScale: (scale: number) => void;
  onStatsTrack2DMove?: (offsetX: number, offsetY: number) => void;
  onStatsTrack2DScale?: (scale: number) => void;
  onTapTitle?: () => void;
  onTapMap?: () => void;
  onTapStats?: () => void;
  onUploadPhoto: (file: File) => void;
  onDropFile: (file: File) => void;
}

export const PhotoStage: React.FC<PhotoStageProps> = ({
  state,
  cameraCommand,
  mapInstanceRef,
  kmlLayerRef,
  kmlPure3DRef,
  onCameraChange,
  onPolygonChange,
  onCircleChange,
  onSectorChange,
  onKmlOrbit,
  onKmlMove,
  onKmlScale,
  onStatsTrack2DMove,
  onStatsTrack2DScale,
  onTapTitle,
  onTapMap,
  onTapStats,
  onUploadPhoto,
  onDropFile,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stagePhotoInputRef = useRef<HTMLInputElement>(null);
  const tapStartRef = useRef<{ x: number; y: number } | null>(null);
  const [stageSize, setStageSize] = useState({ width: 320, height: 426 });
  const showMap = state.subApp === 'map';
  const showStatsContours = state.subApp === 'stats' && state.stats.showContours;
  const showMapLayer = showMap || showStatsContours;
  const showPureKml = state.subApp === 'kml';

  const effectiveMapState = useMemo(() => {
    if (!showStatsContours) return state.map;
    return {
      ...state.map,
      mode: 'terrain' as const,
      labelLang: 'off' as const,
      showPin: false,
      roadsOpacity: 0,
      contoursOpacity: state.stats.contoursOpacity,
      layers: {
        roads: false,
        water: false,
        parks: false,
        contours: true,
        railway: false,
        labels: false,
      },
    };
  }, [showStatsContours, state.map]);

  useEffect(() => {
    const updateSize = () => {
      const vp = viewportRef.current;
      if (!vp) return;
      const availW = Math.max(200, vp.clientWidth - 20);
      const availH = Math.max(200, vp.clientHeight - 16);
      const aspect = getTargetAspect(state.photo);

      let w = availW;
      let h = w / aspect;
      if (h > availH) {
        h = availH;
        w = h * aspect;
      }
      setStageSize({ width: Math.round(w), height: Math.round(h) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (viewportRef.current) ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [state.photo.width, state.photo.height, state.photo.cropAspect]);

  const polygonMaskUrl = useMemo(() => {
    if (state.blend.maskType !== 'polygon') return '';
    const maskW = Math.max(120, Math.round(stageSize.width * 0.75));
    const maskH = Math.max(120, Math.round(stageSize.height * 0.75));
    const canvas = renderBlendMaskCanvas(state.blend, maskW, maskH);
    return canvas.toDataURL('image/png');
  }, [
    state.blend.maskType,
    state.blend.polygon,
    state.blend.featherSize,
    stageSize.width,
    stageSize.height,
  ]);

  // Compute GPU-native CSS mask for circle & sector (zero PNG decode flicker at 60fps!),
  // falling back to offscreen Canvas mask for arbitrary polygons.
  const mapMaskStyle = useMemo(() => {
    const w = Math.max(1, stageSize.width);
    const h = Math.max(1, stageSize.height);
    const minDim = Math.min(w, h);
    const feather = Math.max(0, Math.min(0.5, state.blend.featherSize));

    if (state.blend.maskType === 'circle') {
      const cxPx = state.blend.circle.cx * w;
      const cyPx = state.blend.circle.cy * h;
      const outerR = Math.max(12, state.blend.circle.radius * minDim);
      const innerPct = Math.max(0, Math.round((1 - feather * 1.4) * 100));
      const grad = `radial-gradient(circle ${outerR.toFixed(1)}px at ${cxPx.toFixed(1)}px ${cyPx.toFixed(1)}px, #fff ${innerPct}%, rgba(255,255,255,0) 100%)`;
      return {
        WebkitMaskImage: grad,
        maskImage: grad,
      };
    }

    if (state.blend.maskType === 'sector') {
      const isLeft = state.blend.sector.corner.endsWith('left');
      const isTop = state.blend.sector.corner.startsWith('top');
      const cxPx = isLeft ? 0 : w;
      const cyPx = isTop ? 0 : h;
      const outerR = Math.max(24, state.blend.sector.radius * minDim);
      const innerPct = Math.max(0, Math.round((1 - feather * 1.4) * 100));
      const grad = `radial-gradient(circle ${outerR.toFixed(1)}px at ${cxPx.toFixed(1)}px ${cyPx.toFixed(1)}px, #fff ${innerPct}%, rgba(255,255,255,0) 100%)`;
      return {
        WebkitMaskImage: grad,
        maskImage: grad,
      };
    }

    return {
      WebkitMaskImage: `url(${polygonMaskUrl})`,
      maskImage: `url(${polygonMaskUrl})`,
      WebkitMaskSize: '100% 100%',
      maskSize: '100% 100%',
    };
  }, [
    stageSize.width,
    stageSize.height,
    state.blend.maskType,
    state.blend.circle,
    state.blend.sector,
    state.blend.featherSize,
    polygonMaskUrl,
  ]);

  useEffect(() => {
    if (!showMap) return;
    const id = requestAnimationFrame(() => {
      mapInstanceRef.current?.resize();
      mapInstanceRef.current?.triggerRepaint();
    });
    return () => cancelAnimationFrame(id);
  }, [showMap, stageSize.width, stageSize.height, mapInstanceRef]);

  return (
    <main
      ref={viewportRef}
      className="stage-viewport"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) onDropFile(file);
      }}
    >
      <div className="stage-frame" style={{ width: stageSize.width, height: stageSize.height }}>
        <img
          className="stage-photo"
          src={state.photo.src}
          alt={state.photo.name}
          style={{
            objectPosition: `${Math.round(state.photo.cropOffsetX * 100)}% ${Math.round(
              state.photo.cropOffsetY * 100
            )}%`,
          }}
        />

        {/* 0B. Dedicated Frosted Backdrop Layer — strictly BELOW map-layer-host (zIndex 2 < 5) so only the photo blurs */}
        {showMap && state.blend.backdropBlur > 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              pointerEvents: 'none',
              background: 'transparent',
              backdropFilter: `blur(${state.blend.backdropBlur}px)`,
              WebkitBackdropFilter: `blur(${state.blend.backdropBlur}px)`,
              ...mapMaskStyle,
            }}
          />
        )}

        {/* 1. MapLibre overlay — in #/map mode OR when lazy contours are enabled in #/stats */}
        <div
          className="map-layer-host"
          style={{
            inset: 0,
            zIndex: 5,
            visibility: showMapLayer ? 'visible' : 'hidden',
            pointerEvents: showMapLayer ? 'auto' : 'none',
            opacity: showMap ? state.blend.opacity : showStatsContours ? state.stats.contoursOpacity : 0,
            ...(showMap ? mapMaskStyle : {}),
          }}
          onPointerDown={(e) => {
            tapStartRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (!tapStartRef.current || !onTapMap || !showMap) return;
            const dist = Math.hypot(
              e.clientX - tapStartRef.current.x,
              e.clientY - tapStartRef.current.y
            );
            tapStartRef.current = null;
            if (dist < 6) onTapMap();
          }}
        >
          <MapOverlay
            mapState={effectiveMapState}
            kmlState={HIDDEN_KML_FOR_MAP}
            blend={state.blend}
            textColor={state.hud.textColor}
            interactive={showMapLayer}
            cameraCommand={cameraCommand}
            mapInstanceRef={mapInstanceRef}
            kmlLayerRef={kmlLayerRef}
            onCameraChange={onCameraChange}
          />
        </div>

        {/* 2. Pure 3D KML floating overlay — ONLY in #/kml mode (zero map tiles!) */}
        {showPureKml && (
          <KmlPure3DStage
            ref={kmlPure3DRef}
            kml={state.kml}
            width={stageSize.width}
            height={stageSize.height}
            textColor={state.hud.textColor}
            onOrbitDrag={onKmlOrbit}
            onMoveDrag={onKmlMove}
            onScaleWheel={onKmlScale}
          />
        )}

        {/* 3. Polygon / 2-Handle Circle / 1-Handle 1/4 Sector Editor (only in #/map) */}
        <PolygonMaskEditor
          active={showMap && state.tool === 'polygon'}
          maskType={state.blend.maskType}
          circle={state.blend.circle}
          sector={state.blend.sector}
          points={state.blend.polygon}
          selectedIndex={state.blend.selectedVertexIndex}
          width={stageSize.width}
          height={stageSize.height}
          onChange={onPolygonChange}
          onCircleChange={onCircleChange}
          onSectorChange={onSectorChange}
          onPanMapBy={(dxPx, dyPx) => {
            const map = mapInstanceRef.current;
            if (map && (Math.abs(dxPx) > 0.01 || Math.abs(dyPx) > 0.01)) {
              map.panBy([-dxPx, -dyPx], { animate: false });
            }
          }}
        />

        {/* 4. Title & Logo Watermark HUD (tap directly to edit!) */}
        <CartoHUD
          subApp={state.subApp}
          hud={state.hud}
          onTapTitle={onTapTitle}
          onTapWatermark={onTapTitle}
        />

        {/* 4B. Minimalist 2D Planar Trajectory & Elevation Profile Overlay for #/stats */}
        {state.subApp === 'stats' &&
          state.kml.loaded &&
          (state.stats.showTrack2D || state.stats.showElevProfile) &&
          stageSize.width > 10 &&
          stageSize.height > 10 && (
            <StatsTrack2D
              points={state.kml.points}
              width={stageSize.width}
              height={stageSize.height}
              showTrack2D={state.stats.showTrack2D}
              showElevProfile={state.stats.showElevProfile}
              colorMode={state.stats.track2DColorMode}
              textColor={state.hud.textColor}
              scale={state.stats.track2DScale}
              offsetX={state.stats.track2DOffsetX}
              offsetY={state.stats.track2DOffsetY}
              onMoveOffset={(ox, oy) => onStatsTrack2DMove?.(ox, oy)}
              onScaleChange={(s) => onStatsTrack2DScale?.(s)}
              onTapTrack={onTapStats}
            />
          )}

        {/* 5. Outdoor Stats HUD (tap directly to edit!) */}
        <OutdoorStatsHUD
          subApp={state.subApp}
          stats={state.stats}
          kml={state.kml}
          textColor={state.hud.textColor}
          onTapStats={onTapStats}
        />

        <input
          ref={stagePhotoInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadPhoto(f);
            e.target.value = '';
          }}
        />
        {state.photo.isDemo && state.tool !== 'polygon' && (
          <button
            className="stage-upload-pill"
            onClick={() => stagePhotoInputRef.current?.click()}
          >
            <ImagePlus size={14} />
            上传照片
          </button>
        )}
      </div>
    </main>
  );
};
