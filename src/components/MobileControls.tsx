import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Crop,
  Search,
  LocateFixed,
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
import {
  DEFAULT_CIRCLE_MASK,
  buildPresetPolygon,
  type MaskShapePreset,
} from '../utils/polygonMask';
import {
  CROP_ASPECT_OPTIONS,
  computeCoverSourceRect,
  getTargetAspect,
} from '../utils/cropMath';
import type {
  AnchorPosition,
  BlendState,
  CartoHudState,
  KmlState,
  MapLabelLang,
  MapMode,
  OutdoorStatsState,
  PhotoState,
  StudioState,
  ToolMode,
} from '../types/studio';

const ANCHOR_OPTIONS: Array<[AnchorPosition, string]> = [
  ['top-left', '左上'],
  ['top-center', '顶中'],
  ['top-right', '右上'],
  ['bottom-left', '左下'],
  ['bottom-center', '底中'],
  ['bottom-right', '右下'],
];
import { searchPlace, type GeocodeResult } from '../map/geoUtils';

interface MobileControlsProps {
  state: StudioState;
  ocrStatus: { running: boolean; progress: number; message: string };
  onUploadPhoto: (file: File) => void;
  onUpdatePhoto: (patch: Partial<PhotoState>) => void;
  onUploadKml: (file: File) => void;
  onLoadDemoKml: () => void;
  onUpload2Bulu: (file: File) => void;
  onToolChange: (tool: ToolMode) => void;
  onSwitchMapMode: (mode: MapMode) => void;
  onToggleMap3D: () => void;
  onRecenterPin: () => void;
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
  onUpdatePhoto,
  onUploadKml,
  onLoadDemoKml,
  onUpload2Bulu,
  onToolChange,
  onSwitchMapMode,
  onToggleMap3D,
  onRecenterPin,
  onChangeLabelLang,
  onSelectGeocode,
  onCameraSlider,
  onUpdateBlend,
  onUpdateKml,
  onUpdateStats,
  onUpdateHud,
}) => {
  const [mapPanel, setMapPanel] = useState<'style' | 'text'>('style');
  const [cropOpen, setCropOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const kmlInputRef = useRef<HTMLInputElement>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleUploadLogoFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateHud({
          watermark: { ...state.hud.watermark, src: reader.result },
        });
      }
    };
    reader.readAsDataURL(file);
  };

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

  const cropInfo = computeCoverSourceRect(
    state.photo.width,
    state.photo.height,
    getTargetAspect(state.photo),
    state.photo.cropOffsetX,
    state.photo.cropOffsetY
  );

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
      <input
        ref={logoInputRef}
        type="file"
        accept="image/svg+xml,image/png,image/webp,image/jpeg,.svg,.png"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadLogoFile(f);
          e.target.value = '';
        }}
      />

      {/* Compact collapsible aspect-ratio cropper shared across all 3 sub-apps */}
      {cropOpen && (
        <div className="simple-card" style={{ marginBottom: 8 }}>
          <div className="pill-row">
            {CROP_ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`pill-btn ${state.photo.cropAspect === opt.id ? 'active' : ''}`}
                style={{ fontSize: 11.5 }}
                onClick={() =>
                  onUpdatePhoto({
                    cropAspect: opt.id,
                    cropOffsetX: 0.5,
                    cropOffsetY: 0.5,
                  })
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
          {cropInfo.axis !== 'none' && (
            <div className="slider-row">
              <span>{cropInfo.axis === 'x' ? '左右裁切' : '上下裁切'}</span>
              <input
                type="range"
                className="range-input"
                min={0}
                max={1}
                step={0.01}
                value={cropInfo.axis === 'x' ? state.photo.cropOffsetX : state.photo.cropOffsetY}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  onUpdatePhoto(cropInfo.axis === 'x' ? { cropOffsetX: v } : { cropOffsetY: v });
                }}
              />
              <span className="val-mono">
                {Math.round(
                  (cropInfo.axis === 'x' ? state.photo.cropOffsetX : state.photo.cropOffsetY) * 100
                )}
                %
              </span>
            </div>
          )}
        </div>
      )}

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
              className={`chip-btn icon-only ${cropOpen || state.photo.cropAspect !== 'original' ? 'active' : ''}`}
              title="裁剪比例 (3:4 / 9:16 / 1:1 / 4:3)"
              onClick={() => setCropOpen((v) => !v)}
            >
              <Crop size={15} />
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
              {mapPanel === 'text' ? '调地图' : '文字/水印'}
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
              <div className="pill-row">
                {(
                  [
                    ['sky', '天空区'],
                    ['rect', '矩形'],
                    ['circle', '圆形'],
                    ['full', '全图'],
                  ] as Array<[MaskShapePreset, string]>
                ).map(([preset, label]) => (
                  <button
                    key={preset}
                    className={`pill-btn ${
                      preset === 'circle' && state.blend.maskType === 'circle' ? 'active' : ''
                    }`}
                    onClick={() => {
                      if (preset === 'circle') {
                        onUpdateBlend({
                          maskType: 'circle',
                          circle: { ...DEFAULT_CIRCLE_MASK },
                          selectedVertexIndex: null,
                          featherSize: 0.04,
                        });
                        return;
                      }
                      const aspect = state.photo.width / Math.max(1, state.photo.height);
                      onUpdateBlend({
                        maskType: 'polygon',
                        polygon: buildPresetPolygon(preset, aspect),
                        selectedVertexIndex: null,
                        featherSize: preset === 'rect' ? 0.05 : 0.28,
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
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
                {state.blend.maskType === 'polygon' && (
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
                )}
                <button
                  className="pill-btn"
                  onClick={onRecenterPin}
                >
                  <LocateFixed size={13} style={{ marginRight: 4 }} />
                  定位居中
                </button>
                <button
                  className="pill-btn"
                  onClick={() =>
                    onUpdateBlend({
                      maskType: 'polygon',
                      polygon: buildPresetPolygon('sky'),
                      selectedVertexIndex: null,
                      featherSize: 0.28,
                    })
                  }
                >
                  <RotateCcw size={13} style={{ marginRight: 4 }} />
                  重置边界
                </button>
              </div>
              <div className="hint-line">
                {state.blend.maskType === 'circle'
                  ? '拖中心「+」移圆框 · 拖黄点调大小 · 空白处直接缩放移动地图'
                  : '拖中心「+」移整框 · 拖白点调轮廓 · 空白处直接缩放移动地图'}
              </div>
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
                  title="定位点快速居中到地图框内"
                  onClick={onRecenterPin}
                >
                  <LocateFixed size={15} />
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

              <div className="slider-row" style={{ gap: 6 }}>
                <span>文字位置</span>
                <div className="grid-3-tight" style={{ flex: 1 }}>
                  {ANCHOR_OPTIONS.map(([pos, label]) => (
                    <button
                      key={pos}
                      className={`pill-btn ${state.hud.titlePosition === pos ? 'active' : ''}`}
                      style={{ height: 26, fontSize: 11 }}
                      onClick={() => onUpdateHud({ titlePosition: pos, showTitle: true })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="inline-form">
                <button
                  className="btn-compact"
                  onClick={() => logoInputRef.current?.click()}
                >
                  上传 Logo
                </button>
                <input
                  className="input"
                  placeholder="或粘贴 SVG / PNG 图片网址"
                  value={
                    state.hud.watermark.src.startsWith('data:')
                      ? '已上传本地 Logo'
                      : state.hud.watermark.src
                  }
                  onChange={(e) =>
                    onUpdateHud({
                      watermark: { ...state.hud.watermark, src: e.target.value },
                    })
                  }
                />
                {state.hud.watermark.src && (
                  <button
                    className="btn-compact"
                    onClick={() =>
                      onUpdateHud({ watermark: { ...state.hud.watermark, src: '' } })
                    }
                  >
                    清除
                  </button>
                )}
              </div>

              {state.hud.watermark.src && (
                <>
                  <div className="slider-row" style={{ gap: 6 }}>
                    <span>Logo位置</span>
                    <div className="grid-3-tight" style={{ flex: 1 }}>
                      {ANCHOR_OPTIONS.map(([pos, label]) => (
                        <button
                          key={pos}
                          className={`pill-btn ${state.hud.watermark.position === pos ? 'active' : ''}`}
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() =>
                            onUpdateHud({
                              watermark: { ...state.hud.watermark, position: pos },
                            })
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="slider-row">
                    <span>Logo大小</span>
                    <input
                      type="range"
                      className="range-input"
                      min={0.06}
                      max={0.32}
                      step={0.01}
                      value={state.hud.watermark.size}
                      onChange={(e) =>
                        onUpdateHud({
                          watermark: {
                            ...state.hud.watermark,
                            size: parseFloat(e.target.value),
                          },
                        })
                      }
                    />
                    <span className="val-mono">
                      {Math.round(state.hud.watermark.size * 100)}%
                    </span>
                  </div>
                </>
              )}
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
            <button
              className={`chip-btn icon-only ${cropOpen || state.photo.cropAspect !== 'original' ? 'active' : ''}`}
              title="裁剪比例 (3:4 / 9:16 / 1:1 / 4:3)"
              onClick={() => setCropOpen((v) => !v)}
            >
              <Crop size={15} />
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
              className={`chip-btn icon-only ${cropOpen || state.photo.cropAspect !== 'original' ? 'active' : ''}`}
              title="裁剪比例 (3:4 / 9:16 / 1:1 / 4:3)"
              onClick={() => setCropOpen((v) => !v)}
            >
              <Crop size={15} />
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
