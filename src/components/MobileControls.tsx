import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Search,
  Pentagon,
  Hand,
  Trash2,
  RotateCcw,
  Route,
  Sparkles,
  Play,
  Pause,
  ScanText,
  Sun,
  Moon,
} from 'lucide-react';
import { DEFAULT_SKY_POLYGON } from '../utils/polygonMask';
import type {
  BlendState,
  CartoHudState,
  KmlState,
  MapLabelLang,
  MapMode,
  OutdoorStatsState,
  StudioState,
  ToolMode,
} from '../types/studio';
import { searchPlace, type GeocodeResult } from '../map/geoUtils';

interface MobileControlsProps {
  state: StudioState;
  ocrStatus: { running: boolean; progress: number; message: string };
  onUploadPhoto: (file: File) => void;
  onUploadKml: (file: File) => void;
  onLoadDemoKml: () => void;
  onUpload2Bulu: (file: File) => void;
  onToolChange: (tool: ToolMode) => void;
  onSwitchMapMode: (mode: MapMode) => void;
  onToggleMap3D: () => void;
  onChangeLabelLang: (lang: MapLabelLang) => void;
  onSelectGeocode: (result: GeocodeResult) => void;
  onCameraSlider: (patch: { pitch?: number }) => void;
  onUpdateBlend: (patch: Partial<BlendState>) => void;
  onUpdateKml: (patch: Partial<KmlState>) => void;
  onUpdateStats: (patch: Partial<OutdoorStatsState>) => void;
  onUpdateHud: (patch: Partial<CartoHudState>) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  state,
  ocrStatus,
  onUploadPhoto,
  onUploadKml,
  onLoadDemoKml,
  onUpload2Bulu,
  onToolChange,
  onSwitchMapMode,
  onToggleMap3D,
  onChangeLabelLang,
  onSelectGeocode,
  onCameraSlider,
  onUpdateBlend,
  onUpdateKml,
  onUpdateStats,
  onUpdateHud,
}) => {
  const [mapPanel, setMapPanel] = useState<'style' | 'text'>('style');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const kmlInputRef = useRef<HTMLInputElement>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await searchPlace(query);
      setResults(res);
    } finally {
      setSearching(false);
    }
  };

  return (
    <section className="mobile-dock" aria-label="编辑控制区">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadPhoto(f);
          e.target.value = '';
        }}
      />
      <input
        ref={kmlInputRef}
        type="file"
        accept=".kml,.gpx,.geojson,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadKml(f);
          e.target.value = '';
        }}
      />
      <input
        ref={ocrInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload2Bulu(f);
          e.target.value = '';
        }}
      />

      {/* ==================== SUB-APP 1: MAP POSTER (#/map) ==================== */}
      {state.subApp === 'map' && (
        <div className="dock-content">
          {/* Primary action row */}
          <div className="action-row">
            <button
              className={`chip-btn ${state.photo.isDemo ? 'primary' : ''}`}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus size={15} />
              {state.photo.isDemo ? '上传照片' : '换照片'}
            </button>
            <button
              className={`chip-btn ${searchOpen ? 'active' : ''}`}
              onClick={() => setSearchOpen((v) => !v)}
            >
              <Search size={15} />
              搜地名
            </button>
            <button
              className={`chip-btn ${state.tool === 'polygon' ? 'active' : ''}`}
              onClick={() => onToolChange(state.tool === 'polygon' ? 'pan' : 'polygon')}
            >
              {state.tool === 'polygon' ? <Hand size={15} /> : <Pentagon size={15} />}
              {state.tool === 'polygon' ? '回地图' : '调边界'}
            </button>
            <button
              className={`chip-btn ${mapPanel === 'text' ? 'active' : ''}`}
              onClick={() => setMapPanel((p) => (p === 'style' ? 'text' : 'style'))}
            >
              {mapPanel === 'text' ? '调地图' : '改文字'}
            </button>
          </div>

          {searchOpen && (
            <div className="search-box">
              <form onSubmit={handleSearch} className="inline-form">
                <input
                  className="input"
                  placeholder="输入城市或地点，如 墨尔本 / 洞爷湖"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button className="btn-compact" type="submit" disabled={searching}>
                  定位
                </button>
              </form>
              {results.length > 0 && (
                <div className="search-results">
                  {results.slice(0, 3).map((r, i) => (
                    <button
                      key={`${r.lng}-${r.lat}-${i}`}
                      className="search-result-item"
                      onClick={() => {
                        onSelectGeocode(r);
                        setResults([]);
                        setSearchOpen(false);
                      }}
                    >
                      <span>{r.shortName}</span>
                      <span className="search-result-sub">{r.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {state.tool === 'polygon' ? (
            <div className="simple-card">
              <div className="slider-row">
                <span>边界羽化</span>
                <input
                  type="range"
                  className="range-input"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={state.blend.featherSize}
                  onChange={(e) => onUpdateBlend({ featherSize: parseFloat(e.target.value) })}
                />
                <span className="val-mono">{Math.round(state.blend.featherSize * 100)}%</span>
              </div>
              <div className="pill-row">
                <button
                  className="pill-btn"
                  disabled={
                    state.blend.selectedVertexIndex === null || state.blend.polygon.length <= 3
                  }
                  onClick={() => {
                    if (
                      state.blend.selectedVertexIndex === null ||
                      state.blend.polygon.length <= 3
                    ) {
                      return;
                    }
                    const next = state.blend.polygon.filter(
                      (_, i) => i !== state.blend.selectedVertexIndex
                    );
                    onUpdateBlend({ polygon: next, selectedVertexIndex: null });
                  }}
                >
                  <Trash2 size={13} style={{ marginRight: 4 }} />
                  删选中点
                </button>
                <button
                  className="pill-btn"
                  onClick={() =>
                    onUpdateBlend({
                      polygon: DEFAULT_SKY_POLYGON.map((p) => ({ ...p })),
                      selectedVertexIndex: null,
                    })
                  }
                >
                  <RotateCcw size={13} style={{ marginRight: 4 }} />
                  重置边界
                </button>
              </div>
              <div className="hint-line">拖动白点贴合天际线 · 点边上「+」新增节点</div>
            </div>
          ) : mapPanel === 'style' ? (
            <div className="simple-card">
              <div className="pill-row">
                <button
                  className={`pill-btn ${state.map.mode === 'city' ? 'active' : ''}`}
                  onClick={() => onSwitchMapMode('city')}
                >
                  城市路网
                </button>
                <button
                  className={`pill-btn ${state.map.mode === 'terrain' ? 'active' : ''}`}
                  onClick={() => onSwitchMapMode('terrain')}
                >
                  自然等高线
                </button>
                <button
                  className={`pill-btn ${state.map.pitch > 5 || state.map.terrain3D ? 'active' : ''}`}
                  onClick={onToggleMap3D}
                >
                  3D视角
                </button>
                <button
                  className="pill-btn icon-only"
                  title="切换深浅字色"
                  onClick={() =>
                    onUpdateHud({ textColor: state.hud.textColor === 'light' ? 'dark' : 'light' })
                  }
                >
                  {state.hud.textColor === 'light' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
              </div>

              {(state.map.pitch > 5 || state.map.terrain3D) && (
                <div className="slider-row">
                  <span>3D俯仰</span>
                  <input
                    type="range"
                    className="range-input"
                    min={0}
                    max={72}
                    step={1}
                    value={state.map.pitch}
                    onChange={(e) => onCameraSlider({ pitch: parseFloat(e.target.value) })}
                  />
                  <span className="val-mono">{Math.round(state.map.pitch)}°</span>
                </div>
              )}

              <div className="pill-row">
                {(
                  [
                    ['zh', '中文地名'],
                    ['bilingual', '中英双语'],
                    ['en', 'EN'],
                  ] as const
                ).map(([lang, label]) => (
                  <button
                    key={lang}
                    className={`pill-btn ${state.map.labelLang === lang ? 'active' : ''}`}
                    onClick={() => onChangeLabelLang(lang)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="slider-row">
                <span>透明度</span>
                <input
                  type="range"
                  className="range-input"
                  min={0.2}
                  max={1}
                  step={0.02}
                  value={state.blend.opacity}
                  onChange={(e) => onUpdateBlend({ opacity: parseFloat(e.target.value) })}
                />
                <span className="val-mono">{Math.round(state.blend.opacity * 100)}%</span>
              </div>

              <div className="slider-row">
                <span>羽化</span>
                <input
                  type="range"
                  className="range-input"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={state.blend.featherSize}
                  onChange={(e) => onUpdateBlend({ featherSize: parseFloat(e.target.value) })}
                />
                <span className="val-mono">{Math.round(state.blend.featherSize * 100)}%</span>
              </div>
            </div>
          ) : (
            <div className="simple-card">
              <div className="grid-2">
                <input
                  className="input"
                  placeholder="主标题"
                  value={state.hud.title}
                  onChange={(e) => onUpdateHud({ title: e.target.value })}
                />
                <input
                  className="input"
                  placeholder="副标题 / 地区"
                  value={state.hud.subtitle}
                  onChange={(e) => onUpdateHud({ subtitle: e.target.value })}
                />
              </div>
              <input
                className="input"
                placeholder="一句话记录（可留空）"
                value={state.hud.caption}
                onChange={(e) => onUpdateHud({ caption: e.target.value })}
              />
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-APP 2: PURE 3D KML (#/kml, NO MAP) ==================== */}
      {state.subApp === 'kml' && (
        <div className="dock-content">
          <div className="action-row">
            <button
              className={`chip-btn ${state.photo.isDemo ? 'primary' : ''}`}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus size={15} />
              {state.photo.isDemo ? '上传照片' : '换照片'}
            </button>
            <button className="chip-btn primary" onClick={() => kmlInputRef.current?.click()}>
              <Route size={15} />
              导入 KML
            </button>
            <button className="chip-btn" onClick={onLoadDemoKml}>
              <Sparkles size={15} />
              示例
            </button>
            {state.kml.loaded && (
              <button
                className={`chip-btn ${state.kml.isPlaying ? 'active' : ''}`}
                onClick={() => onUpdateKml({ isPlaying: !state.kml.isPlaying })}
              >
                {state.kml.isPlaying ? <Pause size={15} /> : <Play size={15} />}
                {state.kml.isPlaying ? '暂停' : '播放'}
              </button>
            )}
          </div>

          <div className="simple-card">
            <div className="pill-row">
              <button
                className={`pill-btn ${state.kml.dragMode === 'orbit' ? 'active' : ''}`}
                onClick={() => onUpdateKml({ dragMode: 'orbit' })}
              >
                拖动旋转
              </button>
              <button
                className={`pill-btn ${state.kml.dragMode === 'move' ? 'active' : ''}`}
                onClick={() => onUpdateKml({ dragMode: 'move' })}
              >
                移动位置
              </button>
              <button
                className={`pill-btn ${state.kml.showPeakLabels ? 'active' : ''}`}
                onClick={() => onUpdateKml({ showPeakLabels: !state.kml.showPeakLabels })}
              >
                海拔标注
              </button>
              <button
                className="pill-btn icon-only"
                title="切换深浅字色"
                onClick={() =>
                  onUpdateHud({ textColor: state.hud.textColor === 'light' ? 'dark' : 'light' })
                }
              >
                {state.hud.textColor === 'light' ? <Sun size={15} /> : <Moon size={15} />}
              </button>
            </div>

            <div className="pill-row">
              <button
                className={`pill-btn ${state.kml.colorMode === 'solid' ? 'active' : ''}`}
                onClick={() => onUpdateKml({ colorMode: 'solid', solidColor: '#FFFFFF' })}
              >
                纯白轨迹
              </button>
              <button
                className={`pill-btn ${state.kml.colorMode === 'elevation' ? 'active' : ''}`}
                onClick={() => onUpdateKml({ colorMode: 'elevation' })}
              >
                海拔渐变
              </button>
              <button
                className="pill-btn"
                onClick={() => onUpdateKml({ offsetX: 0, offsetY: 0.08, scale: 0.95 })}
              >
                居中复位
              </button>
            </div>

            <div className="slider-row">
              <span>轨迹大小</span>
              <input
                type="range"
                className="range-input"
                min={0.45}
                max={1.7}
                step={0.05}
                value={state.kml.scale}
                onChange={(e) => onUpdateKml({ scale: parseFloat(e.target.value) })}
              />
              <span className="val-mono">{state.kml.scale.toFixed(2)}x</span>
            </div>

            <div className="slider-row">
              <span>海拔起伏</span>
              <input
                type="range"
                className="range-input"
                min={0.8}
                max={3.5}
                step={0.1}
                value={state.kml.elevationScale}
                onChange={(e) => onUpdateKml({ elevationScale: parseFloat(e.target.value) })}
              />
              <span className="val-mono">{state.kml.elevationScale.toFixed(1)}x</span>
            </div>

            <div className="pill-row">
              {(
                [
                  ['grow', '轨迹生长'],
                  ['orbit', '3D 环绕'],
                  ['grow-orbit', '生长+环绕'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  className={`pill-btn ${state.kml.cameraMode === mode ? 'active' : ''}`}
                  onClick={() => onUpdateKml({ cameraMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="hint-line">
              {state.kml.dragMode === 'move'
                ? '直接在照片上拖动，自由移动 3D 轨迹位置'
                : '直接在照片上拖动可 360° 旋转与调整立体角度'}
            </div>
          </div>
        </div>
      )}

      {/* ==================== SUB-APP 3: ACTIVITY STATS OCR (#/stats) ==================== */}
      {state.subApp === 'stats' && (
        <div className="dock-content">
          <div className="action-row">
            <button
              className={`chip-btn ${state.photo.isDemo ? 'primary' : ''}`}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus size={15} />
              {state.photo.isDemo ? '上传照片' : '换照片'}
            </button>
            <button
              className="chip-btn primary"
              style={{ flex: 1.5 }}
              onClick={() => ocrInputRef.current?.click()}
            >
              <ScanText size={15} />
              {ocrStatus.running ? ocrStatus.message : '识别运动截图'}
            </button>
            <button
              className="chip-btn icon-only"
              title="切换深浅字色"
              onClick={() =>
                onUpdateHud({ textColor: state.hud.textColor === 'light' ? 'dark' : 'light' })
              }
            >
              {state.hud.textColor === 'light' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>

          {ocrStatus.running && (
            <div className="progress-bar-track">
              <div
                className="progress-bar-fill"
                style={{ width: `${Math.round(ocrStatus.progress * 100)}%` }}
              />
            </div>
          )}

          <div className="simple-card">
            <div className="pill-row">
              {(
                [
                  ['film-strip', '胶片底栏'],
                  ['editorial-grid', '瑞士网格'],
                  ['glass-hud', '磨砂胶囊'],
                ] as const
              ).map(([tpl, label]) => (
                <button
                  key={tpl}
                  className={`pill-btn ${state.stats.template === tpl ? 'active' : ''}`}
                  onClick={() => onUpdateStats({ template: tpl, enabled: true })}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid-4-compact">
              <label className="mini-field">
                <span>里程 km</span>
                <input
                  className="input"
                  value={state.stats.distanceKm}
                  onChange={(e) => onUpdateStats({ distanceKm: e.target.value })}
                />
              </label>
              <label className="mini-field">
                <span>爬升 m</span>
                <input
                  className="input"
                  value={state.stats.elevGainM}
                  onChange={(e) => onUpdateStats({ elevGainM: e.target.value })}
                />
              </label>
              <label className="mini-field">
                <span>均速 km/h</span>
                <input
                  className="input"
                  value={state.stats.avgSpeedKmh}
                  onChange={(e) => onUpdateStats({ avgSpeedKmh: e.target.value })}
                />
              </label>
              <label className="mini-field">
                <span>用时</span>
                <input
                  className="input"
                  value={state.stats.duration}
                  onChange={(e) => onUpdateStats({ duration: e.target.value })}
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
