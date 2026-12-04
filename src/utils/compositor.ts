import type { StudioState } from '../types/studio';
import type { ProjectedCallout } from '../components/KmlPure3DStage';
import { buildStatEntries, type StatDisplayItem } from '../components/OutdoorStatsHUD';
import { drawStatsElevProfile, drawStatsTrack2D } from '../components/StatsTrack2D';
import { renderBlendMaskCanvas } from './polygonMask';
import { computeCoverSourceRect, getTargetAspect } from './cropMath';

export interface CompositeInput {
  state: StudioState;
  photoImage: HTMLImageElement;
  mapCanvas: HTMLCanvasElement | null;
  kml3dCanvas?: HTMLCanvasElement | null;
  kmlCallouts?: ProjectedCallout[];
  watermarkImage?: HTMLImageElement | null;
  targetWidth: number;
  targetHeight: number;
}

/**
 * Unified offscreen 2D compositor for high-res still export & video recording.
 */
export function renderCompositeFrame(
  ctx: CanvasRenderingContext2D,
  input: CompositeInput
): void {
  const {
    state,
    photoImage,
    mapCanvas,
    kml3dCanvas,
    kmlCallouts,
    watermarkImage,
    targetWidth: W,
    targetHeight: H,
  } = input;
  const scaleFactor = W / 900;
  const showMap = state.subApp === 'map';
  const showPureKml = state.subApp === 'kml';

  ctx.clearRect(0, 0, W, H);

  // 1. Base Photograph (exact cover-crop matching live preview)
  const targetAspect = getTargetAspect(state.photo);
  const srcRect = computeCoverSourceRect(
    photoImage.naturalWidth || photoImage.width,
    photoImage.naturalHeight || photoImage.height,
    targetAspect,
    state.photo.cropOffsetX,
    state.photo.cropOffsetY
  );
  ctx.drawImage(photoImage, srcRect.sx, srcRect.sy, srcRect.sw, srcRect.sh, 0, 0, W, H);

  // 2A. Transparent MapLibre WebGL Layer + Feathered Polygon Mask (#/map)
  if (showMap && mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
    const polyMask = renderBlendMaskCanvas(state.blend, W, H);

    // Optional frosted-glass backdrop blur clipped inside the exact map mask (iOS Safari compatible)
    if (state.blend.backdropBlur > 0) {
      const blurPx = Math.max(1, state.blend.backdropBlur * scaleFactor * 1.45);
      const divisor = Math.max(2, Math.min(24, Math.round(blurPx * 1.4)));
      const sw = Math.max(24, Math.round(W / divisor));
      const sh = Math.max(24, Math.round(H / divisor));

      const small = document.createElement('canvas');
      small.width = sw;
      small.height = sh;
      const sctx = small.getContext('2d');
      if (sctx) {
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(ctx.canvas, 0, 0, sw, sh);

        const blurLayer = document.createElement('canvas');
        blurLayer.width = W;
        blurLayer.height = H;
        const bctx = blurLayer.getContext('2d');
        if (bctx) {
          bctx.imageSmoothingEnabled = true;
          bctx.imageSmoothingQuality = 'high';
          bctx.drawImage(small, 0, 0, W, H);
          bctx.globalCompositeOperation = 'destination-in';
          bctx.drawImage(polyMask, 0, 0, W, H);
          bctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(blurLayer, 0, 0, W, H);
        }
      }
    }

    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const octx = off.getContext('2d');
    if (octx) {
      octx.drawImage(mapCanvas, 0, 0, W, H);

      octx.globalCompositeOperation = 'destination-in';
      octx.drawImage(polyMask, 0, 0, W, H);

      octx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.globalAlpha = state.blend.opacity;
      ctx.drawImage(off, 0, 0, W, H);
      ctx.restore();
    }
  }

  // 2B. Pure 3D Floating KML Trajectory + Elevation Callouts (#/kml, zero map tiles)
  if (showPureKml && kml3dCanvas && kml3dCanvas.width > 0 && kml3dCanvas.height > 0) {
    ctx.drawImage(kml3dCanvas, 0, 0, W, H);
    if (kmlCallouts && kmlCallouts.length > 0) {
      const isLight = state.hud.textColor === 'light';
      const ink = isLight ? '#FFFFFF' : '#11161D';
      const sub = isLight ? 'rgba(255,255,255,0.86)' : 'rgba(17,22,29,0.82)';

      ctx.save();
      ctx.shadowColor = isLight ? 'rgba(0,0,0,0.52)' : 'rgba(255,255,255,0.5)';
      ctx.shadowBlur = 8 * scaleFactor;

      for (const c of kmlCallouts) {
        const px = c.x * W;
        const py = c.y * H;
        const stemH = Math.max(70 * scaleFactor, H * 0.085);
        const topY = Math.max(36 * scaleFactor, py - stemH);
        const tx = Math.max(18 * scaleFactor, Math.min(px + 14 * scaleFactor, W - 155 * scaleFactor));

        ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.75)' : 'rgba(17,22,29,0.72)';
        ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, topY);
        ctx.stroke();

        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(px, py, 4.5 * scaleFactor, 0, Math.PI * 2);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = sub;
        ctx.font = `500 ${Math.round(20 * scaleFactor)}px "Inter", "PingFang SC", sans-serif`;
        ctx.fillText(`▲ ${c.label}`, tx, topY);

        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(25 * scaleFactor)}px "JetBrains Mono", monospace`;
        ctx.fillText(c.value, tx, topY + Math.round(26 * scaleFactor));
      }
      ctx.restore();
    }
  }

  // 3. Cartographic Typography (shown in #/map and #/stats)
  const isLight = state.hud.textColor === 'light';
  const ink = isLight ? '#FFFFFF' : '#11161D';
  const inkMuted = isLight ? 'rgba(255,255,255,0.78)' : 'rgba(17,22,29,0.74)';
  const inkSubtle = isLight ? 'rgba(255,255,255,0.52)' : 'rgba(17,22,29,0.48)';
  const shadowColor = isLight ? 'rgba(0,0,0,0.42)' : 'rgba(255,255,255,0.45)';
  const pad = Math.round(44 * scaleFactor);

  ctx.save();
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = 10 * scaleFactor;

  if (state.hud.showTitle) {
    const pos = state.hud.titlePosition;
    const isTop = pos.startsWith('top');
    const isLeft = pos.endsWith('left');
    const isRight = pos.endsWith('right');

    const padX = Math.round(W * 0.055);
    const padY = Math.round(H * 0.05);
    const titlePx = Math.round(W * 0.072);
    const subPx = Math.round(W * 0.025);
    const coordPx = Math.round(W * 0.02);
    const capPx = Math.round(W * 0.027);

    const lines: Array<{ text: string; font: string; color: string; lineH: number }> = [];
    if (state.hud.title) {
      lines.push({
        text: state.hud.title,
        font: `600 ${titlePx}px "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif`,
        color: ink,
        lineH: Math.round(titlePx * 1.12),
      });
    }
    if (state.hud.subtitle) {
      lines.push({
        text: state.hud.subtitle.toUpperCase(),
        font: `500 ${subPx}px "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`,
        color: inkMuted,
        lineH: Math.round(subPx * 1.45),
      });
    }
    if (showMap && state.hud.showCoords !== false && state.hud.coordText) {
      lines.push({
        text: state.hud.coordText,
        font: `500 ${coordPx}px "JetBrains Mono", monospace`,
        color: inkSubtle,
        lineH: Math.round(coordPx * 1.45),
      });
    }
    if (state.hud.caption) {
      lines.push({
        text: state.hud.caption,
        font: `italic 500 ${capPx}px "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif`,
        color: inkMuted,
        lineH: Math.round(capPx * 1.4),
      });
    }

    const totalH = lines.reduce((sum, l) => sum + l.lineH, 0);
    let cursorY = isTop ? padY : H - padY - totalH;
    const anchorX = isLeft ? padX : isRight ? W - padX : W / 2;

    ctx.textBaseline = 'top';
    ctx.textAlign = isLeft ? 'left' : isRight ? 'right' : 'center';
    // Restrained same-tone readability halo so dark contour lines/rivers never obscure subtitles
    ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.62)';
    ctx.shadowBlur = Math.round(11 * scaleFactor);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round((isLight ? 1.5 : 0) * scaleFactor);

    for (const line of lines) {
      ctx.fillStyle = line.color;
      ctx.font = line.font;
      ctx.fillText(line.text, anchorX, cursorY);
      cursorY += line.lineH;
    }
  }

  ctx.restore();

  // 3B. Custom Logo Watermark (SVG / PNG / URL)
  if (watermarkImage && watermarkImage.naturalWidth > 0 && watermarkImage.naturalHeight > 0) {
    const wm = state.hud.watermark;
    const wmW = Math.round(W * wm.size);
    const wmH = Math.round(wmW * (watermarkImage.naturalHeight / watermarkImage.naturalWidth));
    const isTop = wm.position.startsWith('top');
    const isLeft = wm.position.endsWith('left');
    const isRight = wm.position.endsWith('right');

    const wx = isLeft ? pad : isRight ? W - pad - wmW : Math.round((W - wmW) / 2);
    const wy = isTop ? pad : H - pad - wmH;

    ctx.save();
    ctx.globalAlpha = wm.opacity;
    ctx.drawImage(watermarkImage, wx, wy, wmW, wmH);
    ctx.restore();
  }

  // 3C. Optional lazy contours + 2D Planar Trajectory & Elevation Profile for #/stats
  if (state.subApp === 'stats' && state.stats.showContours && mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
    ctx.save();
    ctx.globalAlpha = state.stats.contoursOpacity;
    ctx.drawImage(mapCanvas, 0, 0, W, H);
    ctx.restore();
  }
  if (state.subApp === 'stats' && state.kml.loaded && state.stats.showTrack2D) {
    drawStatsTrack2D(ctx, state.kml.points, W, H, {
      colorMode: state.stats.track2DColorMode,
      textColor: state.hud.textColor,
      scale: state.stats.track2DScale,
      offsetX: state.stats.track2DOffsetX,
      offsetY: state.stats.track2DOffsetY,
    });
  }
  if (state.subApp === 'stats' && state.kml.loaded && state.stats.showElevProfile) {
    drawStatsElevProfile(
      ctx,
      state.kml.points,
      W,
      H,
      state.hud.textColor,
      state.stats.track2DColorMode
    );
  }

  // 4. Outdoor Stats HUD (respects master toggle state.stats.enabled)
  if (state.stats.enabled) {
    drawOutdoorStatsHud(ctx, state, W, H, scaleFactor);
  }
}

function drawOutdoorStatsHud(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  W: number,
  H: number,
  s: number
): void {
  const { stats, kml } = state;
  const { metaLine, items: entries } = buildStatEntries(state.subApp, stats, kml);
  if (entries.length === 0) return;

  const isLight = state.hud.textColor === 'light';
  const ink = isLight ? '#FFFFFF' : '#11161D';
  const inkMuted = isLight ? 'rgba(255,255,255,0.78)' : 'rgba(17,22,29,0.72)';
  const pad = Math.round(44 * s);
  const isDetailed = entries.length > 4;
  const hasMeta = Boolean(metaLine);

  const applyTextShadow = () => {
    ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.72)' : 'rgba(255, 255, 255, 0.65)';
    ctx.shadowBlur = Math.round(6 * s);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(1.5 * s);
  };
  const clearShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };

  // Soft borderless feathered mist + subtle blur helper for film-strip & editorial-grid
  const drawSoftFeatheredMist = (x: number, y: number, w: number, h: number) => {
    clearShadow();
    const padMx = Math.round(W * 0.035);
    const padMy = Math.round(W * 0.028);
    const mx = Math.max(0, x - padMx);
    const my = Math.max(0, y - padMy);
    const mw = Math.min(W - mx, w + padMx * 2);
    const mh = Math.min(H - my, h + padMy * 2);
    if (mw < 8 || mh < 8) return;

    // 1. Subtle feathered blur (downscale by 6 -> soft blur, feathered radially to 0 at edges)
    const sw = Math.max(16, Math.round(mw / 6));
    const sh = Math.max(8, Math.round(mh / 6));
    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext('2d');
    if (sctx) {
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(ctx.canvas, mx, my, mw, mh, 0, 0, sw, sh);

      const mistOff = document.createElement('canvas');
      mistOff.width = mw;
      mistOff.height = mh;
      const mctx = mistOff.getContext('2d');
      if (mctx) {
        mctx.imageSmoothingEnabled = true;
        mctx.imageSmoothingQuality = 'high';
        mctx.drawImage(small, 0, 0, mw, mh);

        // Soft elliptical feather mask
        mctx.globalCompositeOperation = 'destination-in';
        mctx.save();
        mctx.translate(mw / 2, mh / 2);
        mctx.scale(mw / 2, mh / 2);
        const maskGrad = mctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        maskGrad.addColorStop(0, 'rgba(0,0,0,1)');
        maskGrad.addColorStop(0.48, 'rgba(0,0,0,0.72)');
        maskGrad.addColorStop(0.78, 'rgba(0,0,0,0.18)');
        maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
        mctx.fillStyle = maskGrad;
        mctx.beginPath();
        mctx.arc(0, 0, 1, 0, Math.PI * 2);
        mctx.fill();
        mctx.restore();

        ctx.drawImage(mistOff, mx, my);
      }
    }

    // 2. Soft elliptical dark/light scrim with zero hard edges
    ctx.save();
    ctx.translate(mx + mw / 2, my + mh / 2);
    ctx.scale(mw / 2, mh / 2);
    const scrimGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    if (isLight) {
      scrimGrad.addColorStop(0, 'rgba(10, 14, 20, 0.42)');
      scrimGrad.addColorStop(0.55, 'rgba(10, 14, 20, 0.22)');
      scrimGrad.addColorStop(1, 'rgba(10, 14, 20, 0)');
    } else {
      scrimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
      scrimGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.26)');
      scrimGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = scrimGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  ctx.save();

  if (stats.template === 'film-strip') {
    const boxPadX = Math.round(W * 0.05);
    const boxBottom = Math.round(H * 0.045);
    const boxW = W - boxPadX * 2;
    const metaPx = Math.round(W * 0.022);
    const itemPx = Math.round(W * 0.027);
    const lineGap = Math.round(itemPx * 1.48);

    // Mirror preview's clean multi-row wrapping (at most 4 items per row when > 4 items)
    const rows: StatDisplayItem[][] =
      entries.length > 4 ? [entries.slice(0, 4), entries.slice(4)] : [entries];

    const padV = Math.round(W * 0.024);
    const metaBlockH = hasMeta ? Math.round(metaPx * 1.65) : 0;
    const dividerGap = hasMeta ? Math.round(W * 0.016) : 0;
    const rowsH = rows.length * lineGap;
    const boxH = padV * 2 + metaBlockH + dividerGap + rowsH;
    const boxX = boxPadX;
    const boxY = H - boxBottom - boxH;

    drawSoftFeatheredMist(boxX, boxY, boxW, boxH);

    let curY = boxY + padV;
    if (hasMeta) {
      applyTextShadow();
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${metaPx}px "JetBrains Mono", "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(metaLine, W / 2, curY + metaBlockH * 0.42);
      curY += metaBlockH;

      clearShadow();
      ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.28)' : 'rgba(17,22,29,0.22)';
      ctx.lineWidth = Math.max(1, s);
      ctx.beginPath();
      ctx.moveTo(boxX + Math.round(W * 0.025), curY);
      ctx.lineTo(boxX + boxW - Math.round(W * 0.025), curY);
      ctx.stroke();
      curY += dividerGap;
    }

    applyTextShadow();
    ctx.fillStyle = ink;
    ctx.font = `500 ${itemPx}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    rows.forEach((row, rIdx) => {
      const text = row
        .map((e) => `${e.value}${e.unit ? ' ' + e.unit.toUpperCase() : ''}`)
        .join('  ·  ');
      ctx.fillText(text, W / 2, curY + rIdx * lineGap + lineGap * 0.5);
    });
  } else if (stats.template === 'editorial-grid') {
    const cols = isDetailed ? Math.min(4, Math.ceil(entries.length / 2)) : entries.length;
    const rows = Math.ceil(entries.length / cols);
    const metaH = hasMeta ? Math.round(24 * s) : 0;
    const colW = Math.min(Math.round(150 * s), (W - pad * 2 - Math.round(28 * s)) / cols);
    const rowH = Math.round(52 * s);
    const boxW = Math.min(W - pad * 2, cols * colW + Math.round(28 * s));
    const boxH = Math.round(20 * s) + metaH + rows * rowH;
    const boxX = (W - boxW) / 2;
    const boxY = H - pad - boxH;
    const topY = boxY + Math.round(10 * s) + metaH;

    drawSoftFeatheredMist(boxX, boxY, boxW, boxH);

    applyTextShadow();
    if (hasMeta) {
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${Math.round(12 * s)}px "JetBrains Mono", "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(metaLine, W / 2, boxY + Math.round(10 * s));
    }

    entries.forEach((e, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const itemsInRow = Math.min(cols, entries.length - r * cols);
      const rowStartX = (W - itemsInRow * colW) / 2;
      const x = rowStartX + c * colW + colW * 0.5;
      const y = topY + r * rowH + Math.round(38 * s);
      ctx.textAlign = 'center';
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${Math.round(11 * s)}px "Inter", "PingFang SC", sans-serif`;
      ctx.textBaseline = 'bottom';
      ctx.fillText(e.label, x, y - Math.round(22 * s));

      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(19 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${e.value}${e.unit ? ' ' + e.unit : ''}`, x, y);
    });
  } else {
    const cols = isDetailed ? Math.min(4, Math.ceil(entries.length / 2)) : entries.length;
    const rows = Math.ceil(entries.length / cols);
    const metaH = hasMeta ? Math.round(24 * s) : 0;
    const rowH = Math.round(52 * s);
    const pillH = Math.round(20 * s) + metaH + rows * rowH;
    const itemW = Math.round(126 * s);
    const pillW = Math.min(W - pad * 2, cols * itemW + Math.round(32 * s));
    const px = (W - pillW) / 2;
    const py = H - pad - pillH;

    ctx.fillStyle = isLight ? 'rgba(15, 19, 26, 0.58)' : 'rgba(255, 255, 255, 0.76)';
    ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(17,22,29,0.16)';
    ctx.lineWidth = Math.max(1, s);

    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, Math.round(14 * s));
    ctx.fill();
    ctx.stroke();

    if (hasMeta) {
      ctx.textAlign = 'center';
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${Math.round(11 * s)}px "JetBrains Mono", "PingFang SC", sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(metaLine, W / 2, py + Math.round(10 * s));
    }

    const stepW = (pillW - Math.round(28 * s)) / cols;
    entries.forEach((e, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const itemsInRow = Math.min(cols, entries.length - r * cols);
      const rowStartX = (W - itemsInRow * stepW) / 2;
      const cx = rowStartX + stepW * c + stepW / 2;
      const ry = py + Math.round(12 * s) + metaH + r * rowH;
      ctx.textAlign = 'center';
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${Math.round(10 * s)}px "Inter", "PingFang SC", sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(e.label, cx, ry);

      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(16 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${e.value}${e.unit ? ' ' + e.unit : ''}`, cx, ry + Math.round(17 * s));
    });
  }

  ctx.restore();
}
