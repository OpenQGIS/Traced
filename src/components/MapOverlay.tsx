import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { KmlState, MapState } from '../types/studio';
import { buildTransparentMapStyle } from '../map/styles';
import { KmlThreeCustomLayer } from '../map/kmlThreeLayer';
import { updateClippedWaterways } from '../map/waterwayClipper';
import { updateEarlyBuildings } from '../map/buildingsLoader';
import { getMaskVisualCenter } from '../utils/polygonMask';
import type { BlendState } from '../types/studio';

interface MapOverlayProps {
  mapState: MapState;
  kmlState: KmlState;
  blend: Pick<BlendState, 'maskType' | 'circle' | 'sector' | 'polygon'>;
  textColor: 'light' | 'dark';
  interactive: boolean;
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
  onCameraChange: (next: {
    center: [number, number];
    zoom: number;
    bearing: number;
    pitch: number;
  }) => void;
}

export const MapOverlay: React.FC<MapOverlayProps> = ({
  mapState,
  kmlState,
  blend,
  textColor,
  interactive,
  cameraCommand,
  mapInstanceRef,
  kmlLayerRef,
  onCameraChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const kmlStateRef = useRef(kmlState);
  kmlStateRef.current = kmlState;
  const pinCoordRef = useRef(mapState.pinCoord);
  pinCoordRef.current = mapState.pinCoord;
  const blendRef = useRef(blend);
  blendRef.current = blend;
  const didMountStyleRef = useRef(false);

  const syncPinSource = (map: maplibregl.Map, coord: [number, number]) => {
    const src = map.getSource('traced-pin') as maplibregl.GeoJSONSource | undefined;
    if (src && typeof src.setData === 'function') {
      src.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: coord },
            properties: {},
          },
        ],
      });
    }
  };

  const ensureKmlLayer = (map: maplibregl.Map) => {
    if (!kmlLayerRef.current) {
      kmlLayerRef.current = new KmlThreeCustomLayer({
        points: kmlStateRef.current.points,
        visible: kmlStateRef.current.visible && kmlStateRef.current.loaded,
        colorMode: kmlStateRef.current.colorMode,
        solidColor: kmlStateRef.current.solidColor,
        lineWidth: kmlStateRef.current.lineWidth,
        elevationScale: kmlStateRef.current.elevationScale,
        showCurtain: kmlStateRef.current.showCurtain,
        curtainOpacity: kmlStateRef.current.curtainOpacity,
        showMarker: kmlStateRef.current.showMarker,
        progress: kmlStateRef.current.progress,
      });
    }
    if (!map.getLayer('traced-kml-3d')) {
      try {
        map.addLayer(kmlLayerRef.current);
      } catch {
        // Style might still be loading
      }
    }
  };

  // Mount MapLibre instance once
  useEffect(() => {
    if (!containerRef.current) return;

    const style = buildTransparentMapStyle(
      mapState.mode,
      textColor,
      mapState.layers,
      mapState.pinCoord,
      mapState.showPin,
      mapState.terrain3D,
      mapState.terrainExaggeration,
      mapState.labelLang,
      mapState.roadsOpacity,
      mapState.contoursOpacity
    );

    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: mapState.center,
      zoom: mapState.zoom,
      bearing: 0,
      pitch: mapState.pitch,
      maxPitch: 75,
      dragRotate: false,
      touchPitch: true,
      pixelRatio: Math.max(window.devicePixelRatio || 1, 2),
      localIdeographFontFamily: '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif',
      attributionControl: false,
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        alpha: true,
        antialias: true,
      },
    });

    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();

    mapInstanceRef.current = map;

    let clipTimer: number | null = null;
    const scheduleWaterwayClip = () => {
      if (clipTimer) window.clearTimeout(clipTimer);
      clipTimer = window.setTimeout(() => {
        clipTimer = null;
        updateClippedWaterways(map);
      }, 140);
    };

    let bldgTimer: number | null = null;
    let bldgAbort: AbortController | null = null;
    const scheduleEarlyBuildings = () => {
      if (bldgTimer) window.clearTimeout(bldgTimer);
      if (bldgAbort) bldgAbort.abort();
      bldgTimer = window.setTimeout(() => {
        bldgTimer = null;
        bldgAbort = new AbortController();
        void updateEarlyBuildings(map, bldgAbort.signal, true);
      }, 180);
    };

    map.on('style.load', () => {
      syncPinSource(map, pinCoordRef.current);
      ensureKmlLayer(map);
      scheduleEarlyBuildings();
    });

    const handleSourceData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId === 'openfreemap' && e.isSourceLoaded) {
        scheduleWaterwayClip();
      }
    };

    const handleMove = () => {
      if (Math.abs(map.getBearing()) > 0.01) {
        map.setBearing(0);
      }
      const c = map.getCenter();
      onCameraChange({
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        bearing: 0,
        pitch: map.getPitch(),
      });
    };

    const handleMoveEnd = () => {
      scheduleWaterwayClip();
      scheduleEarlyBuildings();
    };

    map.on('move', handleMove);
    map.on('moveend', handleMoveEnd);
    map.on('sourcedata', handleSourceData);

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      if (clipTimer) window.clearTimeout(clipTimer);
      if (bldgTimer) window.clearTimeout(bldgTimer);
      if (bldgAbort) bldgAbort.abort();
      ro.disconnect();
      map.off('move', handleMove);
      map.off('moveend', handleMoveEnd);
      map.off('sourcedata', handleSourceData);
      map.remove();
      mapInstanceRef.current = null;
      kmlLayerRef.current = null;
      didMountStyleRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update transparent style ONLY when visual style options change (NOT when pinCoord moves!)
  useEffect(() => {
    if (!didMountStyleRef.current) {
      didMountStyleRef.current = true;
      return;
    }
    const map = mapInstanceRef.current;
    if (!map) return;

    const style = buildTransparentMapStyle(
      mapState.mode,
      textColor,
      mapState.layers,
      pinCoordRef.current,
      mapState.showPin,
      mapState.terrain3D,
      mapState.terrainExaggeration,
      mapState.labelLang,
      mapState.roadsOpacity,
      mapState.contoursOpacity
    );
    map.setStyle(style);
  }, [
    mapState.mode,
    mapState.labelLang,
    textColor,
    mapState.layers,
    mapState.showPin,
    mapState.terrain3D,
    mapState.terrainExaggeration,
    mapInstanceRef,
  ]);

  // Real-time decoupled road & contour opacity updates via setPaintProperty (60fps, zero style reload!)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const rOp = Math.max(0, Math.min(1, mapState.roadsOpacity));
    const cOp = Math.max(0, Math.min(1, mapState.contoursOpacity));

    const setPaintSafe = (layerId: string, prop: string, val: number) => {
      try {
        if (map.getLayer(layerId)) {
          map.setPaintProperty(layerId, prop, val);
        }
      } catch {
        // Style may still be initializing
      }
    };

    setPaintSafe('traced-roads-hi-line', 'line-opacity', 0.62 * rOp);
    setPaintSafe('traced-roads-minor', 'line-opacity', 0.76 * rOp);
    setPaintSafe('traced-roads-tertiary', 'line-opacity', 0.9 * rOp);
    setPaintSafe('traced-roads-major', 'line-opacity', 1.0 * rOp);
    setPaintSafe('traced-railway', 'line-opacity', 0.82 * rOp);
    setPaintSafe('traced-buildings', 'fill-opacity', 0.5 * rOp);
    setPaintSafe('traced-buildings-hi-fill', 'fill-opacity', 0.5 * rOp);

    setPaintSafe('traced-contours-minor', 'line-opacity', 0.62 * cOp);
    setPaintSafe('traced-contours-major', 'line-opacity', 0.88 * cOp);
    setPaintSafe('traced-contours-label', 'text-opacity', cOp);
  }, [mapState.roadsOpacity, mapState.contoursOpacity, mapInstanceRef]);

  // Update shooting-point red pin GeoJSON data in-place (zero style reload, zero camera race)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    syncPinSource(map, mapState.pinCoord);
  }, [mapState.pinCoord, mapInstanceRef]);

  // Toggle map pointer interactions based on active tool
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (interactive) {
      map.dragPan.enable();
      map.scrollZoom.enable();
      map.dragRotate.disable();
      map.touchZoomRotate.enable();
      map.touchZoomRotate.disableRotation();
      map.touchPitch.enable();
      map.doubleClickZoom.enable();
    } else {
      map.dragPan.disable();
      map.scrollZoom.disable();
      map.dragRotate.disable();
      map.touchZoomRotate.disable();
      map.touchPitch.disable();
      map.doubleClickZoom.disable();
    }
  }, [interactive, mapInstanceRef]);

  // Execute imperative camera commands immediately (never gate on isStyleLoaded,
  // because in-flight DEM/contour tiles keep isStyleLoaded() false long after style.load!)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !cameraCommand) return;

    const rafId = requestAnimationFrame(() => {
      if (!mapInstanceRef.current) return;
      try {
        map.resize();
        const container = map.getContainer();
        const vc = getMaskVisualCenter(blendRef.current);
        const offsetX = (vc.x - 0.5) * container.clientWidth;
        const offsetY = (vc.y - 0.5) * container.clientHeight;

        if (cameraCommand.type === 'fitBounds' && cameraCommand.bounds) {
          const [minLng, minLat, maxLng, maxLat] = cameraCommand.bounds;
          map.fitBounds(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            {
              padding: 56,
              pitch: cameraCommand.pitch ?? 54,
              bearing: 0,
              duration: 750,
            }
          );
        } else if (cameraCommand.type === 'flyTo') {
          map.jumpTo({
            center: cameraCommand.center ?? map.getCenter(),
            zoom: cameraCommand.zoom ?? map.getZoom(),
            bearing: 0,
            pitch: cameraCommand.pitch ?? map.getPitch(),
          });
          if (cameraCommand.center) {
            map.panBy([-offsetX, -offsetY], { duration: 0 });
          }
        } else if (cameraCommand.type === 'jump') {
          map.jumpTo({
            center: cameraCommand.center ?? map.getCenter(),
            zoom: cameraCommand.zoom ?? map.getZoom(),
            bearing: 0,
            pitch: cameraCommand.pitch ?? map.getPitch(),
          });
          if (cameraCommand.center) {
            map.panBy([-offsetX, -offsetY], { duration: 0 });
          }
        }
      } catch {
        // Ignore transient style swap errors
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [cameraCommand, mapInstanceRef]);

  // Sync KML 3D Three.js layer config
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (map && map.isStyleLoaded()) {
      ensureKmlLayer(map);
    }
    kmlLayerRef.current?.updateConfig({
      points: kmlState.points,
      visible: kmlState.visible && kmlState.loaded,
      colorMode: kmlState.colorMode,
      solidColor: kmlState.solidColor,
      lineWidth: kmlState.lineWidth,
      elevationScale: kmlState.elevationScale,
      showCurtain: kmlState.showCurtain,
      curtainOpacity: kmlState.curtainOpacity,
      showMarker: kmlState.showMarker,
      progress: kmlState.progress,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kmlState]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        pointerEvents: interactive ? 'auto' : 'none',
      }}
    />
  );
};
