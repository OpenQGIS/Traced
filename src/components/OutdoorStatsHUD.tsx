import React from 'react';
import type { KmlState, OutdoorStatsState, SubAppMode } from '../types/studio';

interface OutdoorStatsHUDProps {
  subApp: SubAppMode;
  stats: OutdoorStatsState;
  kml: KmlState;
  textColor: 'light' | 'dark';
  onTapStats?: () => void;
}

export interface StatDisplayItem {
  label: string;
  value: string;
  unit: string;
}

export function buildStatEntries(
  subApp: SubAppMode,
  stats: OutdoorStatsState,
  kml: KmlState
): { metaLine: string; items: StatDisplayItem[] } {
  const factor =
    subApp === 'kml' && stats.dynamicWithTrack && kml.loaded ? Math.max(0.05, kml.progress) : 1;
  const scaleNum = (val: string, decimals: number) => {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return val || '--';
    return (n * factor).toFixed(decimals);
  };

  const items: StatDisplayItem[] = [];
  if (stats.distanceKm) {
    items.push({ label: '距离', value: scaleNum(stats.distanceKm, 2), unit: 'km' });
  }
  if (stats.elevGainM) {
    items.push({ label: '累计爬升', value: `↑${scaleNum(stats.elevGainM, 0)}`, unit: 'm' });
  }
  if (stats.avgSpeedKmh) {
    items.push({ label: '均速', value: stats.avgSpeedKmh, unit: 'km/h' });
  }
  if (stats.duration) {
    items.push({ label: '耗时', value: stats.duration, unit: '' });
  }

  if (stats.density === 'detailed') {
    if (stats.avgPace) {
      items.push({ label: '配速', value: stats.avgPace, unit: '' });
    } else if (stats.maxSpeedKmh) {
      items.push({ label: '极速', value: stats.maxSpeedKmh, unit: 'km/h' });
    }
    if (stats.calories) {
      items.push({ label: '热量', value: stats.calories, unit: 'kcal' });
    }
    if (stats.maxEleM) {
      items.push({ label: '最高海拔', value: stats.maxEleM, unit: 'm' });
    } else if (stats.steps) {
      items.push({ label: '步数', value: stats.steps, unit: '' });
    }
    if (stats.elevLossM && items.length < 8) {
      items.push({ label: '累计下降', value: `↓${stats.elevLossM}`, unit: 'm' });
    }
  }

  const metaLine = [stats.activityType, stats.date, stats.weather].filter(Boolean).join('  ·  ');
  return { metaLine, items };
}

export const OutdoorStatsHUD: React.FC<OutdoorStatsHUDProps> = ({
  subApp,
  stats,
  kml,
  textColor,
  onTapStats,
}) => {
  if (subApp !== 'stats' && !stats.enabled) return null;

  const { metaLine, items } = buildStatEntries(subApp, stats, kml);
  if (items.length === 0) return null;

  const isDetailed = stats.density === 'detailed';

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
        <div className="stats-film-wrap">
          {isDetailed && metaLine && <div className="stats-meta-line">{metaLine}</div>}
          <div className="stats-film-strip">
            {items.map((e, i) => (
              <React.Fragment key={e.label}>
                <span>
                  {e.value}
                  {e.unit ? ` ${e.unit.toUpperCase()}` : ''}
                </span>
                {i < items.length - 1 && <span style={{ opacity: 0.4 }}>·</span>}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {stats.template === 'editorial-grid' && (
        <div className="stats-editorial-wrap">
          {isDetailed && metaLine && <div className="stats-meta-line">{metaLine}</div>}
          <div className={`stats-editorial-grid ${isDetailed ? 'is-detailed' : ''}`}>
            {items.map((e) => (
              <div key={e.label} className="stats-editorial-cell">
                <span className="stats-editorial-label">{e.label}</span>
                <span className="stats-editorial-val">
                  {e.value}
                  {e.unit && <span className="stats-editorial-unit">{e.unit}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {stats.template === 'glass-hud' && (
        <div className={`stats-glass-pill ${isDetailed ? 'is-detailed' : ''}`}>
          {isDetailed && metaLine && <div className="stats-meta-line">{metaLine}</div>}
          <div className={`stats-glass-grid ${isDetailed ? 'is-detailed' : ''}`}>
            {items.map((e) => (
              <div key={e.label} className="stats-editorial-cell" style={{ alignItems: 'center' }}>
                <span className="stats-editorial-label">{e.label}</span>
                <span className="stats-editorial-val" style={{ fontSize: 13 }}>
                  {e.value}
                  {e.unit && <span className="stats-editorial-unit">{e.unit}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
