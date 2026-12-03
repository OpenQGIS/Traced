import React from 'react';
import { ArrowUpRight, Moon, Sun } from 'lucide-react';
import type { SubAppMode } from '../types/studio';

interface HomePortalProps {
  uiTheme: 'dark' | 'light';
  onToggleTheme: () => void;
  onEnterSubApp: (mode: SubAppMode) => void;
}

export const HomePortal: React.FC<HomePortalProps> = ({
  uiTheme,
  onToggleTheme,
  onEnterSubApp,
}) => {
  return (
    <div className="home-portal">
      <div className="home-inner">
        <header className="home-header">
          <div className="home-brand-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span className="home-brand-title">traced</span>
              <span className="home-brand-cn">留迹</span>
            </div>
            <button
              className="btn-compact"
              onClick={onToggleTheme}
              title="切换浅色 / 深色界面"
              style={{ height: 30, borderRadius: 99 }}
            >
              {uiTheme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {uiTheme === 'dark' ? '浅色' : '深色'}
            </button>
          </div>
          <p className="home-tagline">
            把城市路网、3D 立体轨迹与运动数据，克制地叠进你的旅行照片里。
          </p>
        </header>

        <div className="home-cards">
          {/* Card 1: Photo + Interactive Map */}
          <button className="home-card" onClick={() => onEnterSubApp('map')}>
            <div className="home-card-preview">
              <svg viewBox="0 0 320 180" className="home-preview-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="skyMap" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1B2E46" />
                    <stop offset="65%" stopColor="#3D5975" />
                    <stop offset="100%" stopColor="#151C25" />
                  </linearGradient>
                  <linearGradient id="mapFade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                    <stop offset="72%" stopColor="#ffffff" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                  <mask id="skyMask">
                    <rect x="0" y="0" width="320" height="135" fill="url(#mapFade)" />
                  </mask>
                </defs>
                <rect width="320" height="180" fill="url(#skyMap)" />
                {/* Stylized road network + water */}
                <g mask="url(#skyMask)" fill="none">
                  <path d="M180 0 C175 45 215 70 198 125" stroke="#87C3F0" strokeWidth="10" strokeOpacity="0.32" />
                  <path d="M0 44 L320 38 M0 82 L320 90 M92 0 L84 130 M155 0 L162 130 M242 0 L254 130" stroke="#FFFFFF" strokeWidth="1.8" strokeOpacity="0.78" />
                  <path d="M26 24 L290 18 M30 62 L300 66 M124 0 L120 120 M205 0 L215 120 M280 0 L286 120" stroke="#FFFFFF" strokeWidth="0.9" strokeOpacity="0.42" />
                  <circle cx="158" cy="60" r="10" fill="#E8453C" fillOpacity="0.28" />
                  <circle cx="158" cy="60" r="4.2" fill="#E8453C" stroke="#FFFFFF" strokeWidth="1.5" />
                </g>
                {/* Silhouette horizon */}
                <path d="M0 148 L45 148 L45 132 L78 132 L78 144 L118 144 L118 122 L152 122 L152 140 L205 140 L205 128 L244 128 L244 146 L320 146 L320 180 L0 180 Z" fill="#10151C" />
                <text x="16" y="34" fill="#FFFFFF" fontSize="18" fontFamily="Cormorant Garamond, Noto Serif SC, serif" fontWeight="600" letterSpacing="1">墨尔本</text>
                <text x="16" y="48" fill="rgba(255,255,255,0.68)" fontSize="8" fontFamily="JetBrains Mono, monospace">37.8136° S, 144.9631° E</text>
              </svg>
            </div>
            <div className="home-card-body">
              <div className="home-card-head">
                <span className="home-card-title">照片地图</span>
                <span className="home-card-tag">
                  进入 <ArrowUpRight size={13} />
                </span>
              </div>
              <p className="home-card-desc">
                自动读取照片 GPS 定位，叠加透明城市路网或实时等高线，支持圆形/多边形羽化框、中文地名与 3D 俯瞰。
              </p>
            </div>
          </button>

          {/* Card 2: Pure 3D KML Track */}
          <button className="home-card" onClick={() => onEnterSubApp('kml')}>
            <div className="home-card-preview">
              <svg viewBox="0 0 320 180" className="home-preview-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="duskKml" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1B1E35" />
                    <stop offset="56%" stopColor="#5D4963" />
                    <stop offset="76%" stopColor="#D39660" />
                    <stop offset="100%" stopColor="#12141A" />
                  </linearGradient>
                  <linearGradient id="curtainGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <rect width="320" height="180" fill="url(#duskKml)" />
                {/* Mountain silhouette */}
                <path d="M0 145 Q70 120 140 138 T260 128 L320 142 L320 180 L0 180 Z" fill="#101319" />
                {/* 3D Elevation Curtain */}
                <path d="M58 106 L96 86 L134 94 L182 54 L224 72 L262 100 L262 136 L58 136 Z" fill="url(#curtainGrad)" />
                {/* 3D White Track */}
                <path d="M58 106 L96 86 L134 94 L182 54 L224 72 L262 100" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                {/* Peak Callout */}
                <line x1="182" y1="54" x2="182" y2="20" stroke="#FFFFFF" strokeOpacity="0.8" strokeWidth="1" />
                <circle cx="182" cy="54" r="2.5" fill="#FFFFFF" />
                <text x="190" y="28" fill="rgba(255,255,255,0.85)" fontSize="8.5" fontFamily="Inter, PingFang SC, sans-serif">▲ 最高海拔</text>
                <text x="190" y="40" fill="#FFFFFF" fontSize="10.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">3066m</text>
                {/* Runner dot */}
                <circle cx="262" cy="100" r="6" fill="#FFFFFF" />
                <circle cx="262" cy="100" r="3.8" fill="#F26430" />
              </svg>
            </div>
            <div className="home-card-body">
              <div className="home-card-head">
                <span className="home-card-title">3D 悬浮轨迹</span>
                <span className="home-card-tag">
                  进入 <ArrowUpRight size={13} />
                </span>
              </div>
              <p className="home-card-desc">
                导入 KML / GPX 生成零底图纯 3D 立体轨迹、高程光幕与最高/最低海拔标注，支持自由旋转移动与录制视频。
              </p>
            </div>
          </button>

          {/* Card 3: Activity Stats OCR */}
          <button className="home-card" onClick={() => onEnterSubApp('stats')}>
            <div className="home-card-preview">
              <svg viewBox="0 0 320 180" className="home-preview-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="statsBg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#263B4D" />
                    <stop offset="60%" stopColor="#5E7A8D" />
                    <stop offset="100%" stopColor="#1B2833" />
                  </linearGradient>
                </defs>
                <rect width="320" height="180" fill="url(#statsBg)" />
                <path d="M0 118 Q85 88 165 108 T320 96 L320 180 L0 180 Z" fill="#18242E" />
                {/* Frosted glass telemetry pill preview */}
                <rect x="26" y="114" width="268" height="46" rx="10" fill="rgba(12, 16, 22, 0.64)" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                <text x="64" y="130" fill="rgba(255,255,255,0.62)" fontSize="7" textAnchor="middle" fontFamily="JetBrains Mono, monospace">DISTANCE</text>
                <text x="64" y="146" fill="#FFFFFF" fontSize="12" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontWeight="600">12.68 KM</text>
                <text x="132" y="130" fill="rgba(255,255,255,0.62)" fontSize="7" textAnchor="middle" fontFamily="JetBrains Mono, monospace">ELEV GAIN</text>
                <text x="132" y="146" fill="#FFFFFF" fontSize="12" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontWeight="600">↑865 M</text>
                <text x="198" y="130" fill="rgba(255,255,255,0.62)" fontSize="7" textAnchor="middle" fontFamily="JetBrains Mono, monospace">AVG SPEED</text>
                <text x="198" y="146" fill="#FFFFFF" fontSize="12" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontWeight="600">3.4 KM/H</text>
                <text x="260" y="130" fill="rgba(255,255,255,0.62)" fontSize="7" textAnchor="middle" fontFamily="JetBrains Mono, monospace">DURATION</text>
                <text x="260" y="146" fill="#FFFFFF" fontSize="11.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontWeight="600">03:45:12</text>
              </svg>
            </div>
            <div className="home-card-body">
              <div className="home-card-head">
                <span className="home-card-title">运动数据排版</span>
                <span className="home-card-tag">
                  进入 <ArrowUpRight size={13} />
                </span>
              </div>
              <p className="home-card-desc">
                上传或粘贴任意运动软件截图，本地 OCR 提取里程、爬升、均速与用时，一键套用胶片底栏、网格或磨砂胶囊排版。
              </p>
            </div>
          </button>
        </div>

        <footer className="home-footer">
          <span>纯前端本地处理 · 照片不上传服务器</span>
          <span>·</span>
          <a
            href="https://github.com/OpenQGIS/Traced"
            target="_blank"
            rel="noreferrer"
            className="home-footer-link"
          >
            OpenQGIS/Traced
          </a>
        </footer>
      </div>
    </div>
  );
};
