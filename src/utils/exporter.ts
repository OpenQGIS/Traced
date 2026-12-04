import type maplibregl from 'maplibre-gl';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import type { StudioState } from '../types/studio';
import type { KmlPure3DHandle } from '../components/KmlPure3DStage';
import { renderCompositeFrame } from './compositor';
import { computeExportDimensions, getTargetAspect } from './cropMath';

export function buildExportFilename(rawTitle: string, ext: string, suffix = ''): string {
  const cleaned = (rawTitle || '')
    .trim()
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');
  const safeExt = ext.replace(/^\.+/, '') || 'png';
  if (!cleaned) return `traced-poster${suffix}.${safeExt}`;
  // Prefix with 'traced-' when slug contains no ASCII alphanumerics so strict ASCII-only
  // WebView download handlers never strip the entire basename down to bare 'png'.
  const base = /[A-Za-z0-9]/.test(cleaned) ? cleaned : `traced-${cleaned}`;
  return `${base}${suffix}.${safeExt}`;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const safeName = filename && /\.[a-z0-9]+$/i.test(filename) ? filename : 'traced-poster.png';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Sample average relative luminance (0..1) of the top 25% of a photo on a tiny 32x32 canvas.
 * Used to automatically switch bright overcast skies to dark ink/lines on photo upload.
 */
export function sampleTopSkyLuminance(img: HTMLImageElement): number {
  try {
    const w = 32;
    const h = 32;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0.35;
    ctx.drawImage(img, 0, 0, w, h);
    const skyRows = Math.max(1, Math.round(h * 0.25));
    const data = ctx.getImageData(0, 0, w, skyRows).data;
    let sum = 0;
    const count = w * skyRows;
    for (let i = 0; i < data.length; i += 4) {
      sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    }
    return count > 0 ? sum / count : 0.35;
  } catch {
    return 0.35;
  }
}

export function isMobileExportContext(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isTouchUa = /iPhone|iPad|iPod|Android|Mobile|MicroMessenger/i.test(ua);
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return isTouchUa || isCoarse;
}

export function supportsNativeImageShare(blob: Blob, filename: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  try {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    return typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
  } catch {
    return false;
  }
}

export async function shareImageToAlbum(blob: Blob, filename: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      files: [file],
      title: 'Traced 留迹',
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

export interface ExportedPosterResult {
  blob: Blob;
  url: string;
  filename: string;
  width: number;
  height: number;
}

/**
 * Load an HTMLImageElement from an image URL / data URL.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法加载底图用于导出'));
    img.src = src;
  });
}

/**
 * Safely preload an optional watermark image (SVG/PNG/URL). Returns null on error/CORS failure
 * so export never breaks even if a third-party URL blocks anonymous CORS.
 */
async function tryLoadWatermark(src: string): Promise<HTMLImageElement | null> {
  const clean = src.trim();
  if (!clean) return null;
  try {
    return await loadImageElement(clean);
  } catch {
    return null;
  }
}

/**
 * Wait for MapLibre to finish rendering a frame at the updated high pixelRatio.
 */
function waitMapHighResFrame(map: maplibregl.Map): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    map.once('idle', finish);
    map.triggerRepaint();
    // Fallback in case map is already idle or a background tile is slow
    setTimeout(() => {
      requestAnimationFrame(() => requestAnimationFrame(finish));
    }, 450);
  });
}

/**
 * Export a single high-resolution PNG or JPG still poster.
 * Temporarily boosts MapLibre's WebGL pixelRatio to match the target export resolution
 * so vector roads, contours, labels, and pins export razor-sharp instead of upscaled.
 */
export async function exportStillPoster(options: {
  state: StudioState;
  mapInstance: maplibregl.Map | null;
  kmlPure3D?: KmlPure3DHandle | null;
  format?: 'png' | 'jpeg';
  maxEdge?: number;
}): Promise<ExportedPosterResult> {
  const { state, mapInstance, kmlPure3D, format = 'png', maxEdge = 2400 } = options;
  const [img, watermarkImg] = await Promise.all([
    loadImageElement(state.photo.src),
    tryLoadWatermark(state.hud.watermark.src),
    // Ensure Google Fonts unicode-range subsets for the exact title/caption characters are loaded
    typeof document !== 'undefined' && document.fonts?.load
      ? Promise.allSettled([
          state.hud.title ? document.fonts.load('600 48px "Noto Serif SC"', state.hud.title) : null,
          state.hud.caption
            ? document.fonts.load('400 24px "Noto Serif SC"', state.hud.caption)
            : null,
          document.fonts.ready,
        ])
      : Promise.resolve(),
  ]);

  const targetAspect = getTargetAspect(state.photo);
  const { W, H } = computeExportDimensions(
    img.naturalWidth,
    img.naturalHeight,
    targetAspect,
    maxEdge,
    false
  );

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建导出画布');

  const needsMapCanvas =
    state.subApp === 'map' || (state.subApp === 'stats' && state.stats.showContours);
  let prevPixelRatio: number | null = null;
  try {
    if (mapInstance && needsMapCanvas) {
      prevPixelRatio = mapInstance.getPixelRatio();
      const container = mapInstance.getContainer();
      const cssW = Math.max(1, container.clientWidth);
      const cssH = Math.max(1, container.clientHeight);
      const desiredRatio = Math.max(W / cssW, H / cssH);
      const maxSafeRatio = Math.min(6, 3840 / Math.max(cssW, cssH));
      const targetRatio = Math.max(prevPixelRatio, Math.min(desiredRatio, maxSafeRatio));

      if (targetRatio > prevPixelRatio + 0.05) {
        mapInstance.setPixelRatio(targetRatio);
        mapInstance.resize();
        await waitMapHighResFrame(mapInstance);
      }
    }

    renderCompositeFrame(ctx, {
      state,
      photoImage: img,
      mapCanvas: needsMapCanvas ? mapInstance?.getCanvas() ?? null : null,
      kml3dCanvas: state.subApp === 'kml' ? kmlPure3D?.getCanvas() ?? null : null,
      kmlCallouts: state.subApp === 'kml' ? kmlPure3D?.getCallouts() ?? [] : [],
      watermarkImage: watermarkImg,
      targetWidth: W,
      targetHeight: H,
    });
  } finally {
    if (mapInstance && prevPixelRatio !== null) {
      mapInstance.setPixelRatio(prevPixelRatio);
      mapInstance.resize();
    }
  }

  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('画布导出失败'))),
      mime,
      format === 'jpeg' ? 0.94 : undefined
    );
  });

  const filename = buildExportFilename(state.hud.title, ext);
  const url = URL.createObjectURL(blob);
  return { blob, url, filename, width: W, height: H };
}

/**
 * Record an animated 3D KML trajectory video (MP4 H.264 if supported, else WebM VP9)
 * by driving the MapLibre camera & KML progress frame-by-frame into an offscreen Canvas.
 */
export async function exportKmlVideo(options: {
  state: StudioState;
  kmlPure3D: KmlPure3DHandle;
  onProgress: (ratio: number) => void;
}): Promise<string> {
  const { state, kmlPure3D, onProgress } = options;
  const [img, watermarkImg] = await Promise.all([
    loadImageElement(state.photo.src),
    tryLoadWatermark(state.hud.watermark.src),
    // Ensure Google Fonts unicode-range subsets for the exact title/caption characters are loaded
    typeof document !== 'undefined' && document.fonts?.load
      ? Promise.allSettled([
          state.hud.title ? document.fonts.load('600 48px "Noto Serif SC"', state.hud.title) : null,
          state.hud.caption
            ? document.fonts.load('400 24px "Noto Serif SC"', state.hud.caption)
            : null,
          document.fonts.ready,
        ])
      : Promise.resolve(),
  ]);

  const targetAspect = getTargetAspect(state.photo);
  const { W, H } = computeExportDimensions(
    img.naturalWidth,
    img.naturalHeight,
    targetAspect,
    1280,
    true
  );

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建视频录制画布');

  const candidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const chosen =
    candidates.find((c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) ??
    { mime: '', ext: 'webm' };

  const fps = state.kml.fps;
  const durationMs = state.kml.durationSec * 1000;
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    ...(chosen.mime ? { mimeType: chosen.mime } : {}),
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosen.mime || 'video/webm' }));
    };
  });

  const initialYaw = state.kml.yawDeg;
  const mode = state.kml.cameraMode;

  recorder.start();
  const startTime = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / durationMs);

      const progress = mode === 'orbit' ? 1 : t;
      const yawDeg =
        mode === 'orbit'
          ? initialYaw + t * 360
          : mode === 'grow-orbit'
            ? initialYaw + t * 65
            : initialYaw;

      const callouts = kmlPure3D.renderAt(progress, yawDeg);

      const frameState: StudioState = {
        ...state,
        kml: { ...state.kml, progress, yawDeg },
      };

      renderCompositeFrame(ctx, {
        state: frameState,
        photoImage: img,
        mapCanvas: null,
        kml3dCanvas: kmlPure3D.getCanvas(),
        kmlCallouts: callouts,
        watermarkImage: watermarkImg,
        targetWidth: W,
        targetHeight: H,
      });

      onProgress(t);

      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  const blob = await stoppedPromise;

  // Restore original frame
  kmlPure3D.renderAt(state.kml.progress, initialYaw);

  const filename = buildExportFilename(state.kml.fileName || 'traced', chosen.ext, '-3d');
  downloadBlobFile(blob, filename);
  return filename;
}

// 4x4 Ordered Bayer matrix normalized to [-0.5, 0.5] for temporally stable (zero-flicker) GIF dithering
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => (v + 0.5) / 16 - 0.5);

function applyOrderedDither(rgba: Uint8ClampedArray, w: number, h: number, strength = 14): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < h; y++) {
    const rowOff = (y & 3) * 4;
    const rowBase = y * w;
    for (let x = 0; x < w; x++) {
      const d = BAYER_4X4[rowOff + (x & 3)] * strength;
      const idx = (rowBase + x) * 4;
      out[idx] = Math.max(0, Math.min(255, rgba[idx] + d));
      out[idx + 1] = Math.max(0, Math.min(255, rgba[idx + 1] + d));
      out[idx + 2] = Math.max(0, Math.min(255, rgba[idx + 2] + d));
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Export an animated 3D KML trajectory as a high-quality looping GIF (pure frontend via gifenc).
 * Uses 800px resolution, 15fps, rgb565 quantization, stable 255-color global palette (+1 transparent
 * delta slot for inter-frame transparency compression), and 4x4 ordered Bayer dithering.
 */
export async function exportKmlGif(options: {
  state: StudioState;
  kmlPure3D: KmlPure3DHandle;
  onProgress: (ratio: number) => void;
}): Promise<ExportedPosterResult> {
  const { state, kmlPure3D, onProgress } = options;
  const [img, watermarkImg] = await Promise.all([
    loadImageElement(state.photo.src),
    tryLoadWatermark(state.hud.watermark.src),
    // Ensure Google Fonts unicode-range subsets for the exact title/caption characters are loaded
    typeof document !== 'undefined' && document.fonts?.load
      ? Promise.allSettled([
          state.hud.title ? document.fonts.load('600 48px "Noto Serif SC"', state.hud.title) : null,
          state.hud.caption
            ? document.fonts.load('400 24px "Noto Serif SC"', state.hud.caption)
            : null,
          document.fonts.ready,
        ])
      : Promise.resolve(),
  ]);

  const targetAspect = getTargetAspect(state.photo);
  const { W, H } = computeExportDimensions(
    img.naturalWidth,
    img.naturalHeight,
    targetAspect,
    800,
    true
  );

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法创建 GIF 导出画布');

  const fps = 15;
  const totalFrames = Math.max(30, Math.min(120, Math.round(state.kml.durationSec * fps)));
  const frameDelayMs = Math.round(1000 / fps);
  const initialYaw = state.kml.yawDeg;
  const mode = state.kml.cameraMode;

  const renderFrameAt = (t: number): Uint8ClampedArray => {
    const progress = mode === 'orbit' ? 1 : Math.max(0.01, t);
    const yawDeg =
      mode === 'orbit'
        ? initialYaw + t * 360
        : mode === 'grow-orbit'
          ? initialYaw + t * 65
          : initialYaw;

    const callouts = kmlPure3D.renderAt(progress, yawDeg);
    const frameState: StudioState = {
      ...state,
      kml: { ...state.kml, progress, yawDeg },
    };

    renderCompositeFrame(ctx, {
      state: frameState,
      photoImage: img,
      mapCanvas: null,
      kml3dCanvas: kmlPure3D.getCanvas(),
      kmlCallouts: callouts,
      watermarkImage: watermarkImg,
      targetWidth: W,
      targetHeight: H,
    });
    return ctx.getImageData(0, 0, W, H).data;
  };

  // Pre-compute ONE high-precision 255-color rgb565 global palette from the final frame
  // (contains full track + dot + photo), reserving the last slot as a dedicated transparent index
  // for inter-frame delta compression. Because ordered Bayer dithering is temporally stable,
  // unchanged background pixels quantize to identical indices across frames and compress away.
  const refRgba = renderFrameAt(1);
  const rawPalette = quantize(refRgba, 255, { format: 'rgb565' });
  const transparentIndex = rawPalette.length;
  const globalPalette = [...rawPalette, [0, 0, 0]];

  const gif = GIFEncoder();
  const diffBuffer = new Uint8Array(W * H);
  let prevIndex: Uint8Array | null = null;

  for (let i = 0; i < totalFrames; i++) {
    const t = totalFrames > 1 ? i / (totalFrames - 1) : 1;
    const rgba = i === totalFrames - 1 ? refRgba : renderFrameAt(t);
    const dithered = applyOrderedDither(rgba, W, H, 14);
    const index = applyPalette(dithered, rawPalette, 'rgb565');
    const delay = i === totalFrames - 1 ? 850 : frameDelayMs;

    if (i === 0 || !prevIndex) {
      gif.writeFrame(index, W, H, {
        palette: globalPalette,
        delay,
        repeat: 0,
        dispose: 1,
      });
    } else {
      for (let p = 0; p < index.length; p++) {
        diffBuffer[p] = index[p] === prevIndex[p] ? transparentIndex : index[p];
      }
      gif.writeFrame(diffBuffer, W, H, {
        delay,
        dispose: 1,
        transparent: true,
        transparentIndex,
      });
    }

    prevIndex = index;

    onProgress((i + 1) / totalFrames);
    if (i % 3 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.finish();
  kmlPure3D.renderAt(state.kml.progress, initialYaw);

  const bytes = gif.bytes();
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: 'image/gif' });
  const filename = buildExportFilename(state.kml.fileName || 'traced', 'gif', '-3d');
  const url = URL.createObjectURL(blob);
  return { blob, url, filename, width: W, height: H };
}

/**
 * Losslessly rotate the current background photo by +90 or -90 degrees into a fresh Blob URL,
 * returning swapped dimensions so cropping, preview, and PNG/video/GIF export stay 100% native.
 */
export async function rotatePhotoSource(
  src: string,
  deltaDeg: 90 | -90
): Promise<{ url: string; width: number; height: number }> {
  const img = await loadImageElement(src);
  const w = img.naturalWidth || 1200;
  const h = img.naturalHeight || 1600;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法旋转背景图');

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((deltaDeg * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('旋转导出失败'))),
      'image/jpeg',
      0.95
    );
  });
  return {
    url: URL.createObjectURL(blob),
    width: canvas.width,
    height: canvas.height,
  };
}
