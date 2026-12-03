import { createWorker } from 'tesseract.js';
import { parse2BuluText, type Parsed2BuluMetrics } from './parse2BuluText';

/**
 * Preprocess screenshot on an offscreen canvas:
 * 2x upscale + grayscale + contrast enhancement + auto-invert dark-mode screenshots
 * to significantly boost Chinese & numeric OCR accuracy.
 */
async function preprocessScreenshot(file: File | Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取截图图像'));
      el.src = url;
    });

    const scale = img.width < 900 ? 2 : 1.5;
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D 上下文不可用');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Estimate average luminance in lower 60% (where activity summary card sits on 行者 / 两步路)
    let lumSum = 0;
    let sampleCount = 0;
    const startRow = Math.floor(h * 0.4);
    for (let y = startRow; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        lumSum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        sampleCount++;
      }
    }
    const isDarkTheme = sampleCount > 0 && lumSum / sampleCount < 125;

    // Normalize against card background and apply gamma curve so BOTH bright values
    // AND muted gray labels become crisp dark text on pure white (never washed out!).
    if (isDarkTheme) {
      // Sample inverted background level (85th percentile of lower 60% is the dark card bg)
      const hist = new Uint32Array(256);
      for (let y = startRow; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const idx = (y * w + x) * 4;
          const lum = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
          hist[255 - lum]++;
        }
      }
      let total = 0;
      for (let b = 0; b < 256; b++) total += hist[b];
      let acc = 0;
      let bgInv = 220;
      for (let b = 0; b < 256; b++) {
        acc += hist[b];
        if (acc >= total * 0.8) {
          bgInv = Math.max(165, b);
          break;
        }
      }
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const inv = 255 - lum;
        const norm = Math.max(0, Math.min(1, inv / bgInv));
        const gray = Math.round(Math.pow(norm, 2.8) * 255);
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }
    } else {
      // Light mode: normalize against white background (~242) with gamma 1.9 so light-gray labels pop
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const norm = Math.max(0, Math.min(1, lum / 242));
        const gray = Math.round(Math.pow(norm, 1.9) * 255);
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Run local browser WASM OCR (Tesseract.js) on a 2Bulu screenshot and return structured metrics.
 */
export async function recognize2BuluScreenshot(
  file: File | Blob,
  onProgress?: (progress: number, statusText: string) => void
): Promise<Parsed2BuluMetrics> {
  onProgress?.(0.08, '正在增强截图清晰度...');
  const canvas = await preprocessScreenshot(file);

  onProgress?.(0.15, '正在加载本地 OCR 引擎 (首次约需数秒)...');
  const worker = await createWorker('chi_sim+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(0.25 + m.progress * 0.72, `本地识别中 ${Math.round(m.progress * 100)}%`);
      } else if (m.status) {
        onProgress?.(0.2, `准备中: ${m.status}`);
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(canvas);
    onProgress?.(1, '识别完成');
    return parse2BuluText(text);
  } finally {
    await worker.terminate();
  }
}
