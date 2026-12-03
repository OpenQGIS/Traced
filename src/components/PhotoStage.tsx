import React, { useEffect, useMemo, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { ImagePlus } from 'lucide-react';
import type { CircleMask, PolygonPoint, StudioState } from '../types/studio';
import type { KmlThreeCustomLayer } from '../map/kmlThreeLayer';
import { renderBlendMaskCanvas } from '../utils/polygonMask';
import { getTargetAspect } from '../utils/cropMath';
import { MapOverlay } from './MapOverlay';
import { PolygonMaskEditor } from './PolygonMaskEditor';
import { KmlPure3DStage, type KmlPure3DHandle } from './KmlPure3DStage';
import { CartoHUD } from './CartoHUD';
import { OutdoorStatsHUD } from './OutdoorStatsHUD';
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
  onKmlOrbit: (yawDeg: number, tiltDeg: number) => void;
  onKmlMove: (offsetX: number, offsetY: number) => void;
  onKmlScale: (scale: number) => void;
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
  onKmlOrbit,
  onKmlMove,
  onKmlScale,
  onUploadPhoto,
  onDropFile,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stagePhotoInputRef = useRef<HTMLInputElement>(null);
  const [stageSize, setStageSize] = useState({ width: 320, height: 426 });
  const showMap = state.subApp === 'map';
  const showPureKml = state.subApp === 'kml';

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
    const maskW = Math.max(120, Math.round(stageSize.width * 0.75));
    const maskH = Math.max(120, Math.round(stageSize.height * 0.75));
    const canvas = renderBlendMaskCanvas(state.blend, maskW, maskH);
    return canvas.toDataURL('image/png');
  }, [
    state.blend.maskType,
    state.blend.circle,
    state.blend.polygon,
    state.blend.featherSize,
    stageSize.width,
    stageSize.height,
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

        {/* 1. MapLibre overlay — ONLY in #/map mode */}
        <div
          className="map-layer-host"
          style={{
            inset: 0,
            visibility: showMap ? 'visible' : 'hidden',
            pointerEvents: showMap ? 'auto' : 'none',
            opacity: showMap ? state.blend.opacity : 0,
            WebkitMaskImage: `url(${polygonMaskUrl})`,
            maskImage: `url(${polygonMaskUrl})`,
            WebkitMaskSize: '100% 100%',
            maskSize: '100% 100%',
          }}
        >
          <MapOverlay
            mapState={state.map}
            kmlState={HIDDEN_KML_FOR_MAP}
            blend={state.blend}
            textColor={state.hud.textColor}
            interactive={showMap && state.tool === 'pan'}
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

        {/* 3. Polygon / 2-Handle Circle Boundary Editor (only in #/map) */}
        <PolygonMaskEditor
          active={showMap && state.tool === 'polygon'}
          maskType={state.blend.maskType}
          circle={state.blend.circle}
          points={state.blend.polygon}
          selectedIndex={state.blend.selectedVertexIndex}
          width={stageSize.width}
          height={stageSize.height}
          onChange={onPolygonChange}
          onCircleChange={onCircleChange}
        />

        {/* 4. Title & Logo Watermark HUD */}
        <CartoHUD subApp={state.subApp} hud={state.hud} />

        {/* 5. Outdoor Stats HUD */}
        <OutdoorStatsHUD
          subApp={state.subApp}
          stats={state.stats}
          kml={state.kml}
          textColor={state.hud.textColor}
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
