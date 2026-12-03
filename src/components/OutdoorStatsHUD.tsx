import React from 'react';
import type { KmlState, OutdoorStatsState, SubAppMode } from '../types/studio';

interface OutdoorStatsHUDProps {
  subApp: SubAppMode;
  stats: OutdoorStatsState;
  kml: KmlState;
  textColor: 'light' | 'dark';
  onTapStats?: () => void;
}

export const OutdoorStatsHUD: React.FC<OutdoorStatsHUDProps> = ({
  subApp,
  stats,
  kml,
  textColor,
  onTapStats,
}) => {
  if (subApp !== 'stats' && !stats.enabled) return null;

  const factor =
    subApp === 'kml' && stats.dynamicWithTrack && kml.loaded ? Math.max(0.05, kml.progress) : 1;
  const scaleNum = (val: string, decimals: number) => {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return val || '--';
    return (n * factor).toFixed(decimals);
  };

  const entries: Array<{ label: string; value: string; unit: string }> = [];
  if (stats.visibleFields.distance && stats.distanceKm) {
    entries.push({ label: 'DISTANCE', value: scaleNum(stats.distanceKm, 2), unit: 'KM' });
  }
  if (stats.visibleFields.elevGain && stats.elevGainM) {
    entries.push({ label: 'ELEV GAIN', value: `↑${scaleNum(stats.elevGainM, 0)}`, unit: 'M' });
  }
  if (stats.visibleFields.avgSpeed && stats.avgSpeedKmh) {
    entries.push({ label: 'AVG SPEED', value: stats.avgSpeedKmh, unit: 'KM/H' });
  }
  if (stats.visibleFields.duration && stats.duration) {
    entries.push({ label: 'DURATION', value: stats.duration, unit: '' });
  }
  if (stats.visibleFields.maxEle && stats.maxEleM) {
    entries.push({ label: 'MAX ELEV', value: stats.maxEleM, unit: 'M' });
  }

  if (entries.length === 0) return null;

  return (
    <div
      className={`stats-hud ${textColor}`}
      style={{
        pointerEvents: onTapStats ? 'auto' : 'none',
        cursor: onTapStats ? 'pointer' : 'default',
      }}
      onClick={(e) => {
        if (!onTapStats) return;
        e.stopPropagation();
        onTapStats();
      }}
      title="点击编辑运动数据排版"
    >
      {stats.template === 'film-strip' && (
        <div className="stats-film-strip">
          {entries.map((e, i) => (
            <React.Fragment key={e.label}>
              <span>
                {e.value}
                {e.unit ? ` ${e.unit}` : ''}
              </span>
              {i < entries.length - 1 && <span style={{ opacity: 0.4 }}>·</span>}
            </React.Fragment>
          ))}
        </div>
      )}

      {stats.template === 'editorial-grid' && (
        <div className="stats-editorial-grid">
          {entries.map((e) => (
            <div key={e.label} className="stats-editorial-cell">
              <span className="stats-editorial-label">{e.label}</span>
              <span className="stats-editorial-val">
                {e.value}
                {e.unit && <span className="stats-editorial-unit">{e.unit}</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {stats.template === 'glass-hud' && (
        <div className="stats-glass-pill">
          {entries.map((e) => (
            <div key={e.label} className="stats-editorial-cell" style={{ alignItems: 'center' }}>
              <span className="stats-editorial-label">{e.label}</span>
              <span className="stats-editorial-val" style={{ fontSize: 13 }}>
                {e.value}
                {e.unit && <span className="stats-editorial-unit">{e.unit}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
