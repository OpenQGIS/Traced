import maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import type { KmlColorMode, KmlTrackPoint } from '../types/studio';

export interface KmlThreeLayerConfig {
  points: KmlTrackPoint[];
  visible: boolean;
  colorMode: KmlColorMode;
  solidColor: string;
  lineWidth: number;
  elevationScale: number;
  showCurtain: boolean;
  curtainOpacity: number;
  showMarker: boolean;
  progress: number;
}

function elevationColor(t: number): THREE.Color {
  // Refined cartographic altitude ramp: glacial cyan -> warm amber -> alpine crimson
  const clamped = Math.max(0, Math.min(1, t));
  const c = new THREE.Color();
  if (clamped < 0.5) {
    c.lerpColors(new THREE.Color('#38BDF8'), new THREE.Color('#F59E0B'), clamped * 2);
  } else {
    c.lerpColors(new THREE.Color('#F59E0B'), new THREE.Color('#EF4444'), (clamped - 0.5) * 2);
  }
  return c;
}

/**
 * MapLibre Custom WebGL Layer backed by Three.js that renders a 3D KML trajectory:
 * - True 3D tube mesh with solid or elevation-gradient vertex colors
 * - Vertical translucent elevation curtain from track altitude down to base plane
 * - Animated glowing leading sphere marker
 */
export class KmlThreeCustomLayer implements maplibregl.CustomLayerInterface {
  id = 'traced-kml-3d';
  type: 'custom' = 'custom';
  renderingMode: '3d' = '3d';

  private map: maplibregl.Map | null = null;
  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private renderer: THREE.WebGLRenderer | null = null;

  private originMerc: maplibregl.MercatorCoordinate | null = null;
  private meterScale = 1;
  private localPoints: THREE.Vector3[] = [];
  private normalizedEles: number[] = [];

  private tubeMesh: THREE.Mesh | null = null;
  private curtainMesh: THREE.Mesh | null = null;
  private markerGroup: THREE.Group | null = null;
  private config: KmlThreeLayerConfig;
  private geometryDirty = true;

  constructor(config: KmlThreeLayerConfig) {
    this.config = { ...config };
  }

  updateConfig(next: KmlThreeLayerConfig): void {
    const geomChanged =
      next.points !== this.config.points ||
      next.elevationScale !== this.config.elevationScale ||
      next.lineWidth !== this.config.lineWidth ||
      next.colorMode !== this.config.colorMode ||
      next.solidColor !== this.config.solidColor ||
      next.curtainOpacity !== this.config.curtainOpacity;

    this.config = { ...next };
    if (geomChanged) {
      this.geometryDirty = true;
    }
    this.syncProgressAndVisibility();
    this.map?.triggerRepaint();
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext): void {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true,
    });
    this.renderer.autoClear = false;

    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    const dir = new THREE.DirectionalLight(0xffffff, 0.7);
    dir.position.set(1, 1, 2);
    this.scene.add(ambient, dir);

    this.geometryDirty = true;
    this.rebuildGeometry();
  }

  onRemove(): void {
    this.disposeMeshes();
    this.renderer = null;
    this.map = null;
  }

  private disposeMeshes(): void {
    if (this.tubeMesh) {
      this.scene.remove(this.tubeMesh);
      this.tubeMesh.geometry.dispose();
      (this.tubeMesh.material as THREE.Material).dispose();
      this.tubeMesh = null;
    }
    if (this.curtainMesh) {
      this.scene.remove(this.curtainMesh);
      this.curtainMesh.geometry.dispose();
      (this.curtainMesh.material as THREE.Material).dispose();
      this.curtainMesh = null;
    }
    if (this.markerGroup) {
      this.scene.remove(this.markerGroup);
      this.markerGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
      this.markerGroup = null;
    }
  }

  private rebuildGeometry(): void {
    this.disposeMeshes();
    this.geometryDirty = false;

    const pts = this.config.points;
    if (!pts || pts.length < 2) {
      this.localPoints = [];
      return;
    }

    const mid = pts[Math.floor(pts.length / 2)];
    const origin = maplibregl.MercatorCoordinate.fromLngLat([mid.lng, mid.lat], 0);
    this.originMerc = origin;
    this.meterScale = origin.meterInMercatorCoordinateUnits();

    let minEle = Infinity;
    let maxEle = -Infinity;
    for (const p of pts) {
      minEle = Math.min(minEle, p.ele);
      maxEle = Math.max(maxEle, p.ele);
    }
    const eleSpan = Math.max(1, maxEle - minEle);

    this.localPoints = [];
    this.normalizedEles = [];
    for (const p of pts) {
      const m = maplibregl.MercatorCoordinate.fromLngLat([p.lng, p.lat], 0);
      const x = (m.x - origin.x) / this.meterScale;
      const y = (origin.y - m.y) / this.meterScale;
      // Lift relative to base elevation with slight floor offset so track floats cleanly
      const z = (p.ele - minEle + 35) * this.config.elevationScale;
      this.localPoints.push(new THREE.Vector3(x, y, z));
      this.normalizedEles.push((p.ele - minEle) / eleSpan);
    }

    const solid = new THREE.Color(this.config.solidColor || '#F59E0B');

    // 1. Build 3D Tube along CatmullRomCurve3
    const curve = new THREE.CatmullRomCurve3(this.localPoints);
    const tubularSegments = Math.min(700, Math.max(64, this.localPoints.length * 2));
    const radialSegments = 6;
    const radius = Math.max(6, this.config.lineWidth * 8);
    const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);

    // Assign vertex colors along tube
    const posAttr = tubeGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const ringVerts = radialSegments + 1;
    for (let seg = 0; seg <= tubularSegments; seg++) {
      const u = seg / tubularSegments;
      const idx = Math.min(
        this.normalizedEles.length - 1,
        Math.round(u * (this.normalizedEles.length - 1))
      );
      const col = this.config.colorMode === 'elevation' ? elevationColor(this.normalizedEles[idx]) : solid;
      for (let r = 0; r < ringVerts; r++) {
        const vi = seg * ringVerts + r;
        if (vi < posAttr.count) {
          colors[vi * 3] = col.r;
          colors[vi * 3 + 1] = col.g;
          colors[vi * 3 + 2] = col.b;
        }
      }
    }
    tubeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const tubeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
    });
    this.tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.scene.add(this.tubeMesh);

    // 2. Build Vertical Elevation Curtain
    const n = this.localPoints.length;
    const curtainPositions = new Float32Array(n * 2 * 3);
    const curtainColors = new Float32Array(n * 2 * 4);
    const curtainIndices: number[] = [];

    for (let i = 0; i < n; i++) {
      const p = this.localPoints[i];
      const col = this.config.colorMode === 'elevation' ? elevationColor(this.normalizedEles[i]) : solid;

      // Top vertex (on track)
      const topIdx = i * 2;
      curtainPositions[topIdx * 3] = p.x;
      curtainPositions[topIdx * 3 + 1] = p.y;
      curtainPositions[topIdx * 3 + 2] = p.z;
      curtainColors[topIdx * 4] = col.r;
      curtainColors[topIdx * 4 + 1] = col.g;
      curtainColors[topIdx * 4 + 2] = col.b;
      curtainColors[topIdx * 4 + 3] = this.config.curtainOpacity;

      // Bottom vertex (on ground z=0)
      const botIdx = i * 2 + 1;
      curtainPositions[botIdx * 3] = p.x;
      curtainPositions[botIdx * 3 + 1] = p.y;
      curtainPositions[botIdx * 3 + 2] = 0;
      curtainColors[botIdx * 4] = col.r;
      curtainColors[botIdx * 4 + 1] = col.g;
      curtainColors[botIdx * 4 + 2] = col.b;
      curtainColors[botIdx * 4 + 3] = 0.02;

      if (i < n - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        curtainIndices.push(a, b, c, b, d, c);
      }
    }

    const curtainGeo = new THREE.BufferGeometry();
    curtainGeo.setAttribute('position', new THREE.BufferAttribute(curtainPositions, 3));
    curtainGeo.setAttribute('color', new THREE.BufferAttribute(curtainColors, 4));
    curtainGeo.setIndex(curtainIndices);

    const curtainMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
    this.scene.add(this.curtainMesh);

    // 3. Build Animated Leading Marker
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 2.1, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 3.8, 16, 16),
      new THREE.MeshBasicMaterial({
        color: this.config.colorMode === 'elevation' ? '#F59E0B' : solid,
        transparent: true,
        opacity: 0.36,
      })
    );
    group.add(halo, core);
    this.markerGroup = group;
    this.scene.add(group);

    this.syncProgressAndVisibility();
  }

  private syncProgressAndVisibility(): void {
    const visible = this.config.visible && this.localPoints.length >= 2;
    const progress = Math.max(0.001, Math.min(1, this.config.progress));

    if (this.tubeMesh) {
      this.tubeMesh.visible = visible;
      const idxAttr = this.tubeMesh.geometry.index;
      if (idxAttr) {
        const total = idxAttr.count;
        // TubeGeometry has 6 indices per quad * radialSegments per tubular segment
        const perSeg = 6 * 6;
        const segs = Math.max(1, Math.floor((total / perSeg) * progress));
        this.tubeMesh.geometry.setDrawRange(0, Math.min(total, segs * perSeg));
      }
    }

    if (this.curtainMesh) {
      this.curtainMesh.visible = visible && this.config.showCurtain;
      const idxAttr = this.curtainMesh.geometry.index;
      if (idxAttr) {
        const total = idxAttr.count;
        const segs = Math.max(1, Math.floor((total / 6) * progress));
        this.curtainMesh.geometry.setDrawRange(0, Math.min(total, segs * 6));
      }
    }

    if (this.markerGroup && this.localPoints.length >= 2) {
      this.markerGroup.visible = visible && this.config.showMarker;
      const fIdx = progress * (this.localPoints.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(this.localPoints.length - 1, i0 + 1);
      const t = fIdx - i0;
      const pos = new THREE.Vector3().lerpVectors(this.localPoints[i0], this.localPoints[i1], t);
      this.markerGroup.position.copy(pos);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  render(_gl: WebGLRenderingContext, args: any): void {
    if (!this.renderer || !this.config.visible || this.config.points.length < 2) return;
    if (this.geometryDirty) {
      this.rebuildGeometry();
    }
    if (!this.originMerc) return;

    const rawMatrix: ArrayLike<number> | undefined =
      args?.defaultProjectionData?.mainMatrix ?? args;
    if (!rawMatrix || rawMatrix.length < 16) return;

    const m = new THREE.Matrix4().fromArray(Array.from(rawMatrix));
    // Local space: x east (+meters), y north (+meters -> -Mercator y), z up (+meters -> +Mercator z)
    const l = new THREE.Matrix4()
      .makeTranslation(this.originMerc.x, this.originMerc.y, this.originMerc.z ?? 0)
      .scale(new THREE.Vector3(this.meterScale, -this.meterScale, this.meterScale));

    this.camera.projectionMatrix = m.multiply(l);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}
