import React, { useEffect, useMemo, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { ImagePlus } from 'lucide-react';
import type { PolygonPoint, StudioState } from '../types/studio';
import type { KmlThreeCustomLayer } from '../map/kmlThreeLayer';
import { renderPolygonMaskCanvas } from '../utils/polygonMask';
import { MapOverlay } from './MapOverlay';
import { PolygonMaskEditor } from './PolygonMaskEditor';
import { KmlPure3DStage, type KmlPure3DHandle } from './KmlPure3DStage';
import { CartoHUD } from './CartoHUD';
import { OutdoorStatsHUD } from './OutdoorStatsHUD';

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
      const aspect = state.photo.width / Math.max(1, state.photo.height);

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
  }, [state.photo.width, state.photo.height]);

  const polygonMaskUrl = useMemo(() => {
    const maskW = Math.max(120, Math.round(stageSize.width * 0.75));
    const maskH = Math.max(120, Math.round(stageSize.height * 0.75));
    const canvas = renderPolygonMaskCanvas(
      state.blend.polygon,
      maskW,
      maskH,
      state.blend.featherSize
    );
    return canvas.toDataURL('image/png');
  }, [state.blend.polygon, state.blend.featherSize, stageSize.width, stageSize.height]);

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
        <img className="stage-photo" src={state.photo.src} alt={state.photo.name} />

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
            kmlState={{ ...state.kml, visible: false }}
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

        {/* 3. Polygon Boundary Node Editor (only in #/map) */}
        <PolygonMaskEditor
          active={showMap && state.tool === 'polygon'}
          points={state.blend.polygon}
          selectedIndex={state.blend.selectedVertexIndex}
          width={stageSize.width}
          height={stageSize.height}
          onChange={onPolygonChange}
        />

        {/* 4. Title HUD (shown in #/map and #/stats; kept clean in #/kml) */}
        {!showPureKml && <CartoHUD subApp={state.subApp} hud={state.hud} />}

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
