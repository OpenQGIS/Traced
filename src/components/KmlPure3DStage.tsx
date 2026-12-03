import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import type { KmlState } from '../types/studio';

export interface ProjectedCallout {
  x: number; // normalized 0..1 on canvas
  y: number;
  label: string;
  value: string;
}

export interface KmlPure3DHandle {
  getCanvas: () => HTMLCanvasElement | null;
  renderAt: (progress: number, yawDeg: number) => ProjectedCallout[];
  getCallouts: () => ProjectedCallout[];
}

interface KmlPure3DStageProps {
  kml: KmlState;
  width: number;
  height: number;
  textColor: 'light' | 'dark';
  onOrbitDrag: (nextYawDeg: number, nextTiltDeg: number) => void;
  onMoveDrag: (nextOffsetX: number, nextOffsetY: number) => void;
  onScaleWheel: (nextScale: number) => void;
}

function elevationColor(t: number): THREE.Color {
  const c = new THREE.Color();
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped < 0.5) {
    c.lerpColors(new THREE.Color('#38BDF8'), new THREE.Color('#F59E0B'), clamped * 2);
  } else {
    c.lerpColors(new THREE.Color('#F59E0B'), new THREE.Color('#EF4444'), (clamped - 0.5) * 2);
  }
  return c;
}

/**
 * Pure Three.js transparent 3D KML trajectory viewer floating directly over a photograph
 * (zero map tiles underneath), with elevation curtain, glowing runner dot, and
 * 3D-projected max/min elevation callouts.
 */
export const KmlPure3DStage = forwardRef<KmlPure3DHandle, KmlPure3DStageProps>(
  ({ kml, width, height, textColor, onOrbitDrag, onMoveDrag, onScaleWheel }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const overlaySvgRef = useRef<SVGSVGElement>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const groupRef = useRef<THREE.Group | null>(null);

    const tubeRef = useRef<THREE.Mesh | null>(null);
    const groundTubeRef = useRef<THREE.Mesh | null>(null);
    const curtainRef = useRef<THREE.Mesh | null>(null);
    const markerRef = useRef<THREE.Group | null>(null);
    const localPtsRef = useRef<THREE.Vector3[]>([]);
    const curvePtsRef = useRef<THREE.Vector3[]>([]);
    const tubularSegsRef = useRef<number>(120);
    const maxPtIdxRef = useRef<number>(0);
    const minPtIdxRef = useRef<number>(0);
    const calloutsRef = useRef<ProjectedCallout[]>([]);

    const dragRef = useRef<{
      mode: 'orbit' | 'move';
      startX: number;
      startY: number;
      startYaw: number;
      startTilt: number;
      startOffsetX: number;
      startOffsetY: number;
    } | null>(null);

    const kmlRef = useRef(kml);
    kmlRef.current = kml;

    // Initialize Three.js renderer once
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, Math.max(1, width) / Math.max(1, height), 0.1, 100);
      const group = new THREE.Group();
      scene.add(group);

      rendererRef.current = renderer;
      sceneRef.current = scene;
      cameraRef.current = camera;
      groupRef.current = group;

      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      canvas.addEventListener('webglcontextlost', onContextLost, false);

      return () => {
        canvas.removeEventListener('webglcontextlost', onContextLost);
        renderer.dispose();
        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        groupRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Resize renderer & camera
    useEffect(() => {
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      if (!renderer || !camera) return;
      const w = Math.max(2, Math.round(width));
      const h = Math.max(2, Math.round(height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }, [width, height]);

    // Build 3D trajectory geometry whenever points / visual style changes
    useEffect(() => {
      const group = groupRef.current;
      if (!group) return;

      // Clear previous meshes
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            (obj.material as THREE.Material).dispose();
          }
        });
      }
      tubeRef.current = null;
      groundTubeRef.current = null;
      curtainRef.current = null;
      markerRef.current = null;
      localPtsRef.current = [];

      const pts = kml.points;
      if (!kml.loaded || pts.length < 2) return;

      // Project lng/lat into local meters (cos(lat) aspect correction)
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity,
        minEle = Infinity,
        maxEle = -Infinity;
      let maxIdx = 0;
      let minIdx = 0;

      const midLat = pts[Math.floor(pts.length / 2)].lat;
      const cosLat = Math.cos((midLat * Math.PI) / 180);

      const raw = pts.map((p, idx) => {
        const x = p.lng * 111320 * cosLat;
        const z = -p.lat * 110540; // north = -z in Three.js Y-up space
        const y = p.ele;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        if (y < minEle) {
          minEle = y;
          minIdx = idx;
        }
        if (y > maxEle) {
          maxEle = y;
          maxIdx = idx;
        }
        return { x, y, z };
      });

      maxPtIdxRef.current = maxIdx;
      minPtIdxRef.current = minIdx;

      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      const spanXZ = Math.max(10, maxX - minX, maxZ - minZ);
      const spanEle = Math.max(1, maxEle - minEle);

      // Normalize X, Z to [-1.1, 1.1], and Y (elevation) to [0.12, 0.12 + 0.55 * elevationScale]
      const normScale = 2.2 / spanXZ;
      const eleHeight = 0.42 * kml.elevationScale;

      const vectors: THREE.Vector3[] = [];
      const normEles: number[] = [];
      for (const p of raw) {
        const nx = (p.x - cx) * normScale;
        const nz = (p.z - cz) * normScale;
        const tEle = (p.y - minEle) / spanEle;
        const ny = 0.14 + tEle * eleHeight;
        vectors.push(new THREE.Vector3(nx, ny, nz));
        normEles.push(tEle);
      }
      localPtsRef.current = vectors;

      const solid = new THREE.Color(kml.solidColor || '#FFFFFF');

      // 1. Sample uniform arc-length points along CatmullRomCurve3 so Tube, Curtain, and Runner Dot
      // share the EXACT same segment parameterization (zero drift between line tip and dot!)
      const rawCurve = new THREE.CatmullRomCurve3(vectors);
      const tubularSegments = Math.min(480, Math.max(80, vectors.length * 2));
      tubularSegsRef.current = tubularSegments;
      const spacedPts = rawCurve.getSpacedPoints(tubularSegments);
      curvePtsRef.current = spacedPts;

      // Rebuild curve from evenly spaced points so TubeGeometry's parameter u matches spacedPts[i] 1:1
      const uniformCurve = new THREE.CatmullRomCurve3(spacedPts);
      const radialSegments = 8;
      const radius = 0.012 * (kml.lineWidth / 2.2);
      const tubeGeo = new THREE.TubeGeometry(
        uniformCurve,
        tubularSegments,
        radius,
        radialSegments,
        false
      );

      // Compute normalized elevation for each spaced point
      let minSpacedY = Infinity;
      let maxSpacedY = -Infinity;
      for (const sp of spacedPts) {
        if (sp.y < minSpacedY) minSpacedY = sp.y;
        if (sp.y > maxSpacedY) maxSpacedY = sp.y;
      }
      const spacedSpanY = Math.max(0.001, maxSpacedY - minSpacedY);
      const spacedNormEles = spacedPts.map((sp) => (sp.y - minSpacedY) / spacedSpanY);

      const posAttr = tubeGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const ringVerts = radialSegments + 1;
      for (let seg = 0; seg <= tubularSegments; seg++) {
        const col =
          kml.colorMode === 'elevation' ? elevationColor(spacedNormEles[seg]) : solid;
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
        transparent: false,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      tubeMesh.renderOrder = 1;
      tubeRef.current = tubeMesh;
      group.add(tubeMesh);

      // 2. Crystal Glass Vertical Elevation Curtain (optical Fresnel rim + specular sheen, clear center)
      const n = spacedPts.length;
      const curtainPos = new Float32Array(n * 2 * 3);
      const curtainUvs = new Float32Array(n * 2 * 2);
      const curtainCols = new Float32Array(n * 2 * 3);
      const curtainIdx: number[] = [];

      for (let i = 0; i < n; i++) {
        const v = spacedPts[i];
        const col = kml.colorMode === 'elevation' ? elevationColor(spacedNormEles[i]) : solid;
        const u = i / Math.max(1, n - 1);

        const top = i * 2;
        curtainPos[top * 3] = v.x;
        curtainPos[top * 3 + 1] = v.y;
        curtainPos[top * 3 + 2] = v.z;
        curtainUvs[top * 2] = u;
        curtainUvs[top * 2 + 1] = 1.0;
        curtainCols[top * 3] = col.r;
        curtainCols[top * 3 + 1] = col.g;
        curtainCols[top * 3 + 2] = col.b;

        const bot = i * 2 + 1;
        curtainPos[bot * 3] = v.x;
        curtainPos[bot * 3 + 1] = 0;
        curtainPos[bot * 3 + 2] = v.z;
        curtainUvs[bot * 2] = u;
        curtainUvs[bot * 2 + 1] = 0.0;
        curtainCols[bot * 3] = col.r;
        curtainCols[bot * 3 + 1] = col.g;
        curtainCols[bot * 3 + 2] = col.b;

        if (i < n - 1) {
          const a = i * 2;
          const b = i * 2 + 1;
          const c = (i + 1) * 2;
          const d = (i + 1) * 2 + 1;
          curtainIdx.push(a, b, c, b, d, c);
        }
      }

      const curtainGeo = new THREE.BufferGeometry();
      curtainGeo.setAttribute('position', new THREE.BufferAttribute(curtainPos, 3));
      curtainGeo.setAttribute('uv', new THREE.BufferAttribute(curtainUvs, 2));
      curtainGeo.setAttribute('color', new THREE.BufferAttribute(curtainCols, 3));
      curtainGeo.setIndex(curtainIdx);
      curtainGeo.computeVertexNormals();

      const curtainMat = new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        vertexShader: `
          attribute vec3 color;
          varying vec3 vColor;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vColor = color;
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vec3 N = normalize(vNormalView);
            if (!gl_FrontFacing) N = -N;
            vec3 V = normalize(vViewDir);
            float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

            // Real optical glass Fresnel: ultra-clear head-on, luminous crystal edge at grazing curves
            float fresnel = pow(1.0 - ndotv, 2.2);
            vec3 lightDir = normalize(vec3(0.45, 0.72, 0.52));
            float spec = pow(max(dot(N, lightDir), 0.0), 12.0);

            // Crisp top & bottom glass pane edge reflection
            float edgeRim = smoothstep(0.90, 1.0, vUv.y) * 0.22 + smoothstep(0.08, 0.0, vUv.y) * 0.10;

            float alpha = clamp(0.065 + fresnel * 0.24 + spec * 0.16 + edgeRim, 0.0, 0.48);
            vec3 glassTint = mix(vColor, vec3(1.0), 0.35 + fresnel * 0.45);
            gl_FragColor = vec4(glassTint, alpha);
          }
        `,
      });
      const curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
      curtainMesh.renderOrder = 0;
      curtainRef.current = curtainMesh;
      group.add(curtainMesh);

      // 2B. Crisp Ground Projection Line at y = 0 (synced 1:1 with spacedPts)
      const groundPts = spacedPts.map((v) => new THREE.Vector3(v.x, 0, v.z));
      const groundCurve = new THREE.CatmullRomCurve3(groundPts);
      const groundRadialSegs = 6;
      const groundGeo = new THREE.TubeGeometry(
        groundCurve,
        tubularSegments,
        radius * 0.44,
        groundRadialSegs,
        false
      );
      const groundMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const groundMesh = new THREE.Mesh(groundGeo, groundMat);
      groundMesh.renderOrder = 1;
      groundTubeRef.current = groundMesh;
      group.add(groundMesh);

      // 3. Animated Runner Dot (always renders cleanly ABOVE tube & curtain, no line poking into dot)
      const markerGroup = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 3.1, 16, 16),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        })
      );
      ring.renderOrder = 10;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 2.1, 16, 16),
        new THREE.MeshBasicMaterial({
          color: '#F26430',
          transparent: true,
          depthTest: false,
          depthWrite: false,
        })
      );
      core.renderOrder = 11;
      markerGroup.add(ring, core);
      markerRef.current = markerGroup;
      group.add(markerGroup);
    }, [
      kml.loaded,
      kml.points,
      kml.colorMode,
      kml.solidColor,
      kml.lineWidth,
      kml.elevationScale,
      kml.curtainOpacity,
    ]);

    const renderScene = (progress: number, yawDeg: number): ProjectedCallout[] => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const group = groupRef.current;
      const cur = kmlRef.current;
      const pts = localPtsRef.current;

      if (!renderer || !scene || !camera || !group) return [];
      if (!cur.loaded || pts.length < 2) {
        renderer.clear();
        calloutsRef.current = [];
        return [];
      }

      const p = Math.max(0.005, Math.min(1, progress));
      const totalSegs = tubularSegsRef.current;
      const activeSegs = Math.max(1, Math.min(totalSegs, Math.round(totalSegs * p)));

      if (tubeRef.current) {
        tubeRef.current.visible = cur.visible;
        const idxAttr = tubeRef.current.geometry.index;
        if (idxAttr) {
          const perSeg = 8 * 6;
          tubeRef.current.geometry.setDrawRange(0, Math.min(idxAttr.count, activeSegs * perSeg));
        }
      }

      if (curtainRef.current) {
        curtainRef.current.visible = cur.visible && cur.showCurtain;
        const idxAttr = curtainRef.current.geometry.index;
        if (idxAttr) {
          curtainRef.current.geometry.setDrawRange(0, Math.min(idxAttr.count, activeSegs * 6));
        }
      }

      if (groundTubeRef.current) {
        groundTubeRef.current.visible = cur.visible && cur.showGroundLine;
        const idxAttr = groundTubeRef.current.geometry.index;
        if (idxAttr) {
          const perSeg = 6 * 6;
          groundTubeRef.current.geometry.setDrawRange(
            0,
            Math.min(idxAttr.count, activeSegs * perSeg)
          );
        }
      }

      if (markerRef.current) {
        markerRef.current.visible = cur.visible && cur.showMarker;
        const cPts = curvePtsRef.current;
        if (cPts.length > activeSegs) {
          markerRef.current.position.copy(cPts[activeSegs]);
        } else if (cPts.length > 0) {
          markerRef.current.position.copy(cPts[cPts.length - 1]);
        }
      }

      // Position camera in spherical orbit around center, auto-fitting both horizontal
      // and vertical FOV with ~10% safe margin on all sides (even on portrait photos & during orbit)
      const w = Math.max(2, Math.round(width));
      const h = Math.max(2, Math.round(height));
      const aspect = w / h;
      const centerY = 0.28;
      let maxR = 1.05;
      for (const v of pts) {
        const r = Math.hypot(v.x, v.z, v.y - centerY);
        if (r > maxR) maxR = r;
      }
      const tanV = Math.tan((camera.fov * Math.PI) / 360);
      const minTan = Math.min(tanV, tanV * aspect);
      const safeFill = 0.82; // ~9-10% safe margin on left/right/top/bottom
      const fitDist = maxR / (minTan * safeFill) + maxR * 0.35;
      const dist = fitDist / Math.max(0.35, cur.scale);

      const yawRad = (yawDeg * Math.PI) / 180;
      const tiltRad = (Math.max(8, Math.min(82, cur.tiltDeg)) * Math.PI) / 180;

      const camX = dist * Math.cos(tiltRad) * Math.sin(yawRad);
      const camY = dist * Math.sin(tiltRad);
      const camZ = dist * Math.cos(tiltRad) * Math.cos(yawRad);

      camera.setViewOffset(w, h, -cur.offsetX * w, cur.offsetY * h, w, h);

      camera.position.set(camX, camY + centerY, camZ);
      camera.lookAt(0, centerY, 0);
      camera.updateMatrixWorld();

      renderer.render(scene, camera);

      // Project max & min elevation points to 2D normalized coordinates [0..1]
      const nextCallouts: ProjectedCallout[] = [];
      if (cur.visible && cur.showPeakLabels) {
        const projectPt = (v: THREE.Vector3) => {
          const proj = v.clone().project(camera);
          return {
            x: (proj.x + 1) * 0.5,
            y: (1 - proj.y) * 0.5,
          };
        };

        const maxV = pts[maxPtIdxRef.current];
        const minV = pts[minPtIdxRef.current];
        if (maxV) {
          const pos = projectPt(maxV);
          nextCallouts.push({
            x: pos.x,
            y: pos.y,
            label: '最高海拔',
            value: `${cur.stats.maxEleM}m`,
          });
        }
        if (minV && Math.abs(cur.stats.maxEleM - cur.stats.minEleM) > 5) {
          const pos = projectPt(minV);
          nextCallouts.push({
            x: pos.x,
            y: pos.y,
            label: '最低海拔',
            value: `${cur.stats.minEleM}m`,
          });
        }
      }

      calloutsRef.current = nextCallouts;
      syncSvgCallouts(nextCallouts);
      return nextCallouts;
    };

    const syncSvgCallouts = (items: ProjectedCallout[]) => {
      const svg = overlaySvgRef.current;
      if (!svg) return;
      const isLight = textColor === 'light';
      const ink = isLight ? '#FFFFFF' : '#11161D';
      const sub = isLight ? 'rgba(255,255,255,0.85)' : 'rgba(17,22,29,0.8)';

      svg.innerHTML = items
        .map((c) => {
          const px = c.x * width;
          const py = c.y * height;
          const stemH = Math.max(36, height * 0.085);
          const topY = Math.max(18, py - stemH);
          // Always keep label consistently on the right of the stem (smooth edge clamp, never flips left/right)
          const tx = Math.max(10, Math.min(px + 8, width - 84));
          return `
            <g>
              <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${topY.toFixed(1)}" stroke="${ink}" stroke-opacity="0.72" stroke-width="1.2" />
              <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="${ink}" />
              <text x="${tx.toFixed(1)}" y="${(topY + 10).toFixed(1)}" fill="${sub}" font-size="11" font-weight="500" text-anchor="start" font-family="Inter, PingFang SC, sans-serif">▲ ${c.label}</text>
              <text x="${tx.toFixed(1)}" y="${(topY + 26).toFixed(1)}" fill="${ink}" font-size="13" font-weight="600" text-anchor="start" font-family="JetBrains Mono, monospace">${c.value}</text>
            </g>
          `;
        })
        .join('');
    };

    useImperativeHandle(ref, () => ({
      getCanvas: () => canvasRef.current,
      renderAt: (progress: number, yawDeg: number) => renderScene(progress, yawDeg),
      getCallouts: () => calloutsRef.current,
    }));

    // Re-render whenever any visual or camera parameter changes
    useEffect(() => {
      renderScene(kml.progress, kml.yawDeg);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      width,
      height,
      textColor,
      kml.loaded,
      kml.points,
      kml.visible,
      kml.colorMode,
      kml.solidColor,
      kml.lineWidth,
      kml.elevationScale,
      kml.showCurtain,
      kml.showGroundLine,
      kml.curtainOpacity,
      kml.showMarker,
      kml.showPeakLabels,
      kml.yawDeg,
      kml.tiltDeg,
      kml.scale,
      kml.offsetX,
      kml.offsetY,
      kml.progress,
    ]);

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!kml.loaded) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        mode: kml.dragMode,
        startX: e.clientX,
        startY: e.clientY,
        startYaw: kml.yawDeg,
        startTilt: kml.tiltDeg,
        startOffsetX: kml.offsetX,
        startOffsetY: kml.offsetY,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.mode === 'move') {
        const nextX = Math.max(-0.45, Math.min(0.45, d.startOffsetX + dx / Math.max(1, width)));
        const nextY = Math.max(-0.45, Math.min(0.45, d.startOffsetY - dy / Math.max(1, height)));
        onMoveDrag(nextX, nextY);
      } else {
        const nextYaw = d.startYaw - dx * 0.55;
        const nextTilt = Math.max(10, Math.min(80, d.startTilt + dy * 0.35));
        onOrbitDrag(nextYaw, nextTilt);
      }
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      if (!kml.loaded) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      const nextScale = Math.max(0.45, Math.min(1.8, Number((kml.scale + delta).toFixed(2))));
      onScaleWheel(nextScale);
    };

    return (
      <div className="kml-pure3d-host">
        <canvas
          ref={canvasRef}
          className="kml-pure3d-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        />
        <svg
          ref={overlaySvgRef}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="kml-callouts-svg"
        />
      </div>
    );
  }
);

KmlPure3DStage.displayName = 'KmlPure3DStage';
