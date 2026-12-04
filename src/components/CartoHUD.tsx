import React from 'react';
import type { AnchorPosition, CartoHudState, SubAppMode } from '../types/studio';

interface CartoHUDProps {
  subApp: SubAppMode;
  hud: CartoHudState;
  onTapTitle?: () => void;
  onTapWatermark?: () => void;
}

function getAnchorStyle(pos: AnchorPosition): React.CSSProperties {
  const isTop = pos.startsWith('top');
  const isLeft = pos.endsWith('left');
  const isRight = pos.endsWith('right');
  const isCenter = pos.endsWith('center');

  return {
    position: 'absolute',
    ...(isTop ? { top: '5%' } : { bottom: '5%' }),
    ...(isLeft ? { left: '5.5%', textAlign: 'left' } : {}),
    ...(isRight ? { right: '5.5%', textAlign: 'right' } : {}),
    ...(isCenter
      ? { left: '50%', transform: 'translateX(-50%)', textAlign: 'center', width: '84%' }
      : {}),
  };
}

function getWatermarkAnchorStyle(pos: AnchorPosition, size: number): React.CSSProperties {
  const isTop = pos.startsWith('top');
  const isLeft = pos.endsWith('left');
  const isRight = pos.endsWith('right');
  const isCenter = pos.endsWith('center');

  return {
    position: 'absolute',
    width: `${Math.round(size * 100)}%`,
    height: 'auto',
    objectFit: 'contain',
    pointerEvents: 'none',
    ...(isTop ? { top: '4.5%' } : { bottom: '4.5%' }),
    ...(isLeft ? { left: '5%' } : {}),
    ...(isRight ? { right: '5%' } : {}),
    ...(isCenter ? { left: '50%', transform: 'translateX(-50%)' } : {}),
  };
}

export const CartoHUD: React.FC<CartoHUDProps> = ({
  subApp,
  hud,
  onTapTitle,
  onTapWatermark,
}) => {
  const showCoords = subApp === 'map' && hud.showCoords !== false;
  const showTitleBlock = hud.showTitle;
  const hasWatermark = Boolean(hud.watermark.src.trim());

  if (!showTitleBlock && !hasWatermark) return null;

  return (
    <div className={`carto-hud ${hud.textColor}`}>
      {showTitleBlock && (
        <div
          className="hud-title-block"
          style={{
            ...getAnchorStyle(hud.titlePosition),
            pointerEvents: onTapTitle ? 'auto' : 'none',
            cursor: onTapTitle ? 'pointer' : 'default',
          }}
          onClick={(e) => {
            if (!onTapTitle) return;
            e.stopPropagation();
            onTapTitle();
          }}
          title="点击编辑文字与位置"
        >
          {hud.title && <h1 className="hud-title">{hud.title}</h1>}
          {hud.subtitle && <div className="hud-subtitle">{hud.subtitle}</div>}
          {showCoords && hud.coordText && <div className="hud-coords">{hud.coordText}</div>}
          {hud.caption && <div className="hud-caption">{hud.caption}</div>}
        </div>
      )}

      {hasWatermark && (
        <img
          src={hud.watermark.src}
          alt="logo watermark"
          crossOrigin="anonymous"
          style={{
            ...getWatermarkAnchorStyle(hud.watermark.position, hud.watermark.size),
            opacity: hud.watermark.opacity,
            pointerEvents: onTapWatermark ? 'auto' : 'none',
            cursor: onTapWatermark ? 'pointer' : 'default',
          }}
          onClick={(e) => {
            if (!onTapWatermark) return;
            e.stopPropagation();
            onTapWatermark();
          }}
          title="点击编辑 Logo 水印"
        />
      )}
    </div>
  );
};
