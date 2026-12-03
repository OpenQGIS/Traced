import type { CropAspect, PhotoState } from '../types/studio';

export const CROP_ASPECT_OPTIONS: Array<{ id: CropAspect; label: string }> = [
  { id: 'original', label: '原图' },
  { id: '3:4', label: '3:4 竖' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1 方' },
  { id: '4:3', label: '4:3 横' },
];

export function getTargetAspect(photo: PhotoState): number {
  const orig = photo.width / Math.max(1, photo.height);
  switch (photo.cropAspect) {
    case '3:4':
      return 3 / 4;
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    default:
      return orig;
  }
}

/**
 * Compute the exact CSS object-fit: cover + object-position source rectangle
 * on the original image so Canvas export matches the live preview pixel-for-pixel.
 */
export function computeCoverSourceRect(
  imgW: number,
  imgH: number,
  targetAspect: number,
  offsetX = 0.5,
  offsetY = 0.5
): { sx: number; sy: number; sw: number; sh: number; axis: 'x' | 'y' | 'none' } {
  const imgAspect = imgW / Math.max(1, imgH);
  if (Math.abs(imgAspect - targetAspect) < 0.005) {
    return { sx: 0, sy: 0, sw: imgW, sh: imgH, axis: 'none' };
  }

  if (imgAspect > targetAspect) {
    // Source is wider than target -> crop horizontally
    const sw = imgH * targetAspect;
    const maxShift = Math.max(0, imgW - sw);
    return {
      sx: maxShift * Math.max(0, Math.min(1, offsetX)),
      sy: 0,
      sw,
      sh: imgH,
      axis: 'x',
    };
  }

  // Source is taller than target -> crop vertically
  const sh = imgW / targetAspect;
  const maxShift = Math.max(0, imgH - sh);
  return {
    sx: 0,
    sy: maxShift * Math.max(0, Math.min(1, offsetY)),
    sw: imgW,
    sh,
    axis: 'y',
  };
}

/**
 * Compute output dimensions (W, H) given original image dimensions, target aspect,
 * and max edge limit (optionally forcing even dimensions for H.264 video encoding).
 */
export function computeExportDimensions(
  imgW: number,
  imgH: number,
  targetAspect: number,
  maxEdge: number,
  evenOnly = false
): { W: number; H: number } {
  const crop = computeCoverSourceRect(imgW, imgH, targetAspect, 0.5, 0.5);
  const scale = Math.min(1, maxEdge / Math.max(crop.sw, crop.sh));
  let W = Math.max(2, Math.round(crop.sw * scale));
  let H = Math.max(2, Math.round(crop.sh * scale));
  if (evenOnly) {
    W = Math.max(2, Math.floor(W / 2) * 2);
    H = Math.max(2, Math.floor(H / 2) * 2);
  }
  return { W, H };
}
