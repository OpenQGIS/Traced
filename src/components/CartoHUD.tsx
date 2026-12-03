import React from 'react';
import type { CartoHudState, SubAppMode } from '../types/studio';

interface CartoHUDProps {
  subApp: SubAppMode;
  hud: CartoHudState;
}

export const CartoHUD: React.FC<CartoHUDProps> = ({ subApp, hud }) => {
  const showCoords = subApp !== 'stats';

  if (!hud.showTitle) return null;

  return (
    <div className={`carto-hud ${hud.textColor}`}>
      <div className="hud-title-block">
        {hud.title && <h1 className="hud-title">{hud.title}</h1>}
        {hud.subtitle && <div className="hud-subtitle">{hud.subtitle}</div>}
        {showCoords && hud.coordText && <div className="hud-coords">{hud.coordText}</div>}
        {hud.caption && <div className="hud-caption">{hud.caption}</div>}
      </div>
    </div>
  );
};
