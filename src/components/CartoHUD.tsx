import React from 'react';
import type { AnchorPosition, CartoHudState, SubAppMode } from '../types/studio';

interface CartoHUDProps {
  subApp: SubAppMode;
  hud: CartoHudState;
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

export const CartoHUD: React.FC<CartoHUDProps> = ({ subApp, hud }) => {
  const showCoords = subApp === 'map';
  const showTitleBlock = subApp !== 'kml' && hud.showTitle;
  const hasWatermark = Boolean(hud.watermark.src.trim());

  if (!showTitleBlock && !hasWatermark) return null;

  return (
    <div className={`carto-hud ${hud.textColor}`}>
      {showTitleBlock && (
        <div className="hud-title-block" style={getAnchorStyle(hud.titlePosition)}>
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
          }}
        />
      )}
    </div>
  );
};
