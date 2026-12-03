import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Crop,
  Map as MapIcon,
  Pentagon,
  Type,
  Search,
  LocateFixed,
  Trash2,
  RotateCcw,
  Route,
  Sparkles,
  Play,
  Pause,
  ScanText,
  Sliders,
  Compass,
  Sun,
  Moon,
  ChevronDown,
  Hash,
} from 'lucide-react';
import {
  DEFAULT_CIRCLE_MASK,
  DEFAULT_SECTOR_MASK,
  buildPresetPolygon,
  pickAutoSectorCorner,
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
  SectorCorner,
  StudioState,
} from '../types/studio';
import { searchPlace, type GeocodeResult } from '../map/geoUtils';

export type ControlSheet =
  | 'media'
  | 'map'
  | 'boundary'
  | 'text'
  | 'crop'
  | 'kml-track'
  | 'kml-view'
  | 'stats-style'
  | 'stats-data';

const ANCHOR_OPTIONS: Array<[AnchorPosition, string]> = [
  ['top-left', '左上'],
  ['top-center', '顶中'],
  ['top-right', '右上'],
  ['bottom-left', '左下'],
  ['bottom-center', '底中'],
  ['bottom-right', '右下'],
];

const SECTOR_CORNER_OPTIONS: Array<[SectorCorner, string]> = [
  ['top-left', '左上角'],
  ['top-right', '右上角'],
  ['bottom-left', '左下角'],
  ['bottom-right', '右下角'],
];

const SHEET_TITLES: Record<ControlSheet, string> = {
  media: '导入素材',
  map: '地图样式与定位',
  boundary: '地图框边界',
  text: '文字与 Logo 水印',
  crop: '照片比例裁剪',
  'kml-track': '3D 轨迹与动画',
  'kml-view': '3D 视角与位置',
  'stats-style': '运动数据排版',
  'stats-data': '运动指标数值',
};

interface MobileControlsProps {
  state: StudioState;
  activeSheet: ControlSheet | null;
  ocrStatus: { running: boolean; progress: number; message: string };
  onSelectSheet: (sheet: ControlSheet | null) => void;
  onUploadPhoto: (file: File) => void;
  onUpdatePhoto: (patch: Partial<PhotoState>) => void;
  onUploadKml: (file: File) => void;
  onLoadDemoKml: () => void;
  onUpload2Bulu: (file: File) => void;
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
  activeSheet,
  ocrStatus,
  onSelectSheet,
  onUploadPhoto,
  onUpdatePhoto,
  onUploadKml,
  onLoadDemoKml,
  onUpload2Bulu,
  onSwitchMapMode,
  onRecenterPin,
  onChangeLabelLang,
  onSelectGeocode,
  onCameraSlider,
  onUpdateBlend,
  onUpdateKml,
  onUpdateStats,
  onUpdateHud,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [showMapSearch, setShowMapSearch] = useState(false);
  const [mapSliderKey, setMapSliderKey] = useState<'opacity' | 'pitch'>('opacity');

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

  const toggleSheet = (sheet: ControlSheet) => {
    onSelectSheet(activeSheet === sheet ? null : sheet);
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
      {/* Hidden file inputs */}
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

      {/* ==================== EXPANDABLE PARAMETER SHEET ==================== */}
      {activeSheet && (
        <div className="dock-sheet">
          <div className="sheet-header">
            <span className="sheet-title">{SHEET_TITLES[activeSheet]}</span>
            <button
              className="sheet-close-btn"
              onClick={() => onSelectSheet(null)}
              title="收起面板"
            >
              <ChevronDown size={15} />
              收起
            </button>
          </div>

          <div className="sheet-body">
            {/* SHEET: MEDIA IMPORT (PHOTO / TRACK / OCR SCREENSHOT) */}
            {activeSheet === 'media' && (
              <div className="simple-card">
                <div className="pill-row">
                  <button
                    className="pill-btn active"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <ImagePlus size={14} />
                    {state.photo.isDemo ? '导入背景照片' : '更换背景照片'}
                  </button>

                  {state.subApp === 'kml' && (
                    <>
                      <button
                        className="pill-btn"
                        onClick={() => kmlInputRef.current?.click()}
                      >
                        <Route size={14} />
                        导入轨迹
                      </button>
                      <button
                        className="pill-btn"
                        style={{ flex: '0 0 auto', padding: '0 10px' }}
                        onClick={onLoadDemoKml}
                      >
                        <Sparkles size={13} />
                        示例
                      </button>
                    </>
                  )}

                  {state.subApp === 'stats' && (
                    <button
                      className="pill-btn"
                      disabled={ocrStatus.running}
                      onClick={() => ocrInputRef.current?.click()}
                    >
                      <ScanText size={14} />
                      识别运动截图
                    </button>
                  )}
                </div>

                <div className="hint-text">
                  {state.photo.isDemo
                    ? '当前为示例背景图，点击上方按钮导入你的照片'
                    : `当前照片：${state.photo.name}（${state.photo.width}×${state.photo.height}）`}
                  {state.subApp === 'map' && state.photo.exifGps ? ' · 已自动读取 EXIF GPS' : ''}
                  {state.subApp === 'kml' && state.kml.loaded
                    ? ` · 轨迹：${state.kml.fileName || '已加载'}（${state.kml.stats.distanceKm.toFixed(1)} km）`
                    : ''}
                  {state.subApp === 'stats' ? ' · 支持两步路 / 行者截图，或直接 Ctrl+V 粘贴' : ''}
                </div>
              </div>
            )}

            {/* SHEET: CROP */}
            {activeSheet === 'crop' && (
              <div className="simple-card">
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
                      value={
                        cropInfo.axis === 'x' ? state.photo.cropOffsetX : state.photo.cropOffsetY
                      }
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onUpdatePhoto(cropInfo.axis === 'x' ? { cropOffsetX: v } : { cropOffsetY: v });
                      }}
                    />
                    <span className="val-mono">
                      {Math.round(
                        (cropInfo.axis === 'x' ? state.photo.cropOffsetX : state.photo.cropOffsetY) *
                          100
                      )}
                      %
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* SHEET: MAP STYLE & SEARCH (3-row compact layout) */}
            {activeSheet === 'map' && (
              <div className="simple-card">
                {showMapSearch && (
                  <>
                    <form onSubmit={handleSearch} className="inline-form">
                      <input
                        className="input"
                        autoFocus
                        placeholder="搜城市 / 景点定位（如 成都 / 洞爷湖）"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <button className="btn-compact" type="submit" disabled={searching}>
                        <Search size={13} />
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
                              setShowMapSearch(false);
                            }}
                          >
                            <span>{r.shortName}</span>
                            <span className="search-result-sub">{r.displayName}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Row 1: Style + Language + Quick Icons */}
                <div className="setting-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div className="seg-switch">
                    <button
                      className={`seg-opt ${state.map.mode === 'city' ? 'active' : ''}`}
                      onClick={() => onSwitchMapMode('city')}
                    >
                      城市路网
                    </button>
                    <button
                      className={`seg-opt ${state.map.mode === 'terrain' ? 'active' : ''}`}
                      onClick={() => onSwitchMapMode('terrain')}
                    >
                      等高线
                    </button>
                  </div>

                  <div className="seg-switch">
                    {(
                      [
                        ['zh', '中'],
                        ['bilingual', '双'],
                        ['en', 'EN'],
                      ] as const
                    ).map(([lang, label]) => (
                      <button
                        key={lang}
                        className={`seg-opt ${state.map.labelLang === lang ? 'active' : ''}`}
                        style={{ padding: '0 8px' }}
                        onClick={() => onChangeLabelLang(lang)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
                    <button
                      className={`pill-btn icon-only ${showMapSearch ? 'active' : ''}`}
                      style={{ height: 28, flex: '0 0 30px' }}
                      title="搜索城市或景点"
                      onClick={() => setShowMapSearch((v) => !v)}
                    >
                      <Search size={14} />
                    </button>
                    <button
                      className="pill-btn icon-only"
                      style={{ height: 28, flex: '0 0 30px' }}
                      title="定位点快速居中"
                      onClick={onRecenterPin}
                    >
                      <LocateFixed size={14} />
                    </button>
                    <button
                      className="pill-btn icon-only"
                      style={{ height: 28, flex: '0 0 30px' }}
                      title="切换深浅字色"
                      onClick={() =>
                        onUpdateHud({
                          textColor: state.hud.textColor === 'light' ? 'dark' : 'light',
                        })
                      }
                    >
                      {state.hud.textColor === 'light' ? <Sun size={14} /> : <Moon size={14} />}
                    </button>
                  </div>
                </div>

                {/* Row 2: Shared slider parameter selector */}
                <div className="setting-row">
                  <div className="seg-switch" style={{ width: '100%' }}>
                    <button
                      className={`seg-opt ${mapSliderKey === 'opacity' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setMapSliderKey('opacity')}
                    >
                      透明度 {Math.round(state.blend.opacity * 100)}%
                    </button>
                    <button
                      className={`seg-opt ${mapSliderKey === 'pitch' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setMapSliderKey('pitch')}
                    >
                      3D俯仰 {state.map.pitch > 0 ? `${Math.round(state.map.pitch)}°` : '2D'}
                    </button>
                  </div>
                </div>

                {/* Row 3: Single shared range slider */}
                {mapSliderKey === 'opacity' ? (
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
                ) : (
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
                    <span className="val-mono">
                      {state.map.pitch > 0 ? `${Math.round(state.map.pitch)}°` : '0°'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* SHEET: BOUNDARY MASK (SKY / RECT / CIRCLE / 1/4 SECTOR / FULL) */}
            {activeSheet === 'boundary' && (
              <div className="simple-card">
                <div className="pill-row">
                  {(
                    [
                      ['sky', '天空'],
                      ['rect', '矩形'],
                      ['circle', '圆形'],
                      ['sector', '1/4扇形'],
                      ['full', '全图'],
                    ] as Array<[MaskShapePreset, string]>
                  ).map(([preset, label]) => (
                    <button
                      key={preset}
                      className={`pill-btn ${
                        (preset === 'circle' && state.blend.maskType === 'circle') ||
                        (preset === 'sector' && state.blend.maskType === 'sector')
                          ? 'active'
                          : ''
                      }`}
                      style={{ fontSize: 11.5 }}
                      onClick={() => {
                        if (preset === 'circle') {
                          onUpdateBlend({
                            maskType: 'circle',
                            circle: { ...DEFAULT_CIRCLE_MASK },
                            selectedVertexIndex: null,
                            featherSize: 0.08,
                          });
                          setTimeout(onRecenterPin, 30);
                          return;
                        }
                        if (preset === 'sector') {
                          const autoCorner = pickAutoSectorCorner(state.hud.titlePosition);
                          onUpdateBlend({
                            maskType: 'sector',
                            sector: { ...DEFAULT_SECTOR_MASK, corner: autoCorner },
                            selectedVertexIndex: null,
                            featherSize: 0.14,
                          });
                          setTimeout(onRecenterPin, 30);
                          return;
                        }
                        const aspect = state.photo.width / Math.max(1, state.photo.height);
                        onUpdateBlend({
                          maskType: 'polygon',
                          polygon: buildPresetPolygon(preset, aspect),
                          selectedVertexIndex: null,
                          featherSize: preset === 'rect' ? 0.06 : 0.28,
                        });
                        setTimeout(onRecenterPin, 30);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* 1/4 Sector 4-corner selector + smart auto-avoid */}
                {state.blend.maskType === 'sector' && (
                  <div className="pill-row">
                    {SECTOR_CORNER_OPTIONS.map(([corner, label]) => (
                      <button
                        key={corner}
                        className={`pill-btn ${state.blend.sector.corner === corner ? 'active' : ''}`}
                        style={{ fontSize: 11 }}
                        onClick={() => {
                          onUpdateBlend({
                            sector: { ...state.blend.sector, corner },
                          });
                          setTimeout(onRecenterPin, 30);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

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
                      删节点
                    </button>
                  )}
                  <button className="pill-btn" onClick={onRecenterPin}>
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
                    重置
                  </button>
                </div>

                <div className="hint-line">
                  {state.blend.maskType === 'sector'
                    ? '已自动避开文字角落 · 拖弧线黄点调大小 · 空白处缩放地图'
                    : state.blend.maskType === 'circle'
                      ? '拖中心「+」移圆框 · 拖黄点调大小 · 空白处缩放移动地图'
                      : '拖中心「+」移整框 · 拖白点调轮廓 · 空白处缩放移动地图'}
                </div>
              </div>
            )}

            {/* SHEET: TEXT & LOGO WATERMARK */}
            {activeSheet === 'text' && (
              <div className="simple-card">
                {state.subApp !== 'kml' && (
                  <>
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
                  </>
                )}

                <div className="inline-form">
                  <button className="btn-compact" onClick={() => logoInputRef.current?.click()}>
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
                            className={`pill-btn ${
                              state.hud.watermark.position === pos ? 'active' : ''
                            }`}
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

            {/* SHEET: KML TRACK & ANIMATION — clean 3-row hierarchy */}
            {activeSheet === 'kml-track' && (() => {
              const hasGrow =
                state.kml.cameraMode === 'grow' || state.kml.cameraMode === 'grow-orbit';
              const hasOrbit =
                state.kml.cameraMode === 'orbit' || state.kml.cameraMode === 'grow-orbit';

              const toggleGrow = () => {
                if (hasGrow && hasOrbit) onUpdateKml({ cameraMode: 'orbit' });
                else if (hasGrow && !hasOrbit) onUpdateKml({ cameraMode: 'orbit' });
                else onUpdateKml({ cameraMode: hasOrbit ? 'grow-orbit' : 'grow' });
              };
              const toggleOrbit = () => {
                if (hasOrbit && hasGrow) onUpdateKml({ cameraMode: 'grow' });
                else if (hasOrbit && !hasGrow) onUpdateKml({ cameraMode: 'grow' });
                else onUpdateKml({ cameraMode: hasGrow ? 'grow-orbit' : 'orbit' });
              };

              return (
                <div className="simple-card">
                  {/* Row 1: File & Style */}
                  <div className="setting-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        className="btn-compact"
                        style={{
                          height: 30,
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                        onClick={() => kmlInputRef.current?.click()}
                      >
                        <Route size={13} />
                        导入 KML
                      </button>
                      <button className="link-subtle" onClick={onLoadDemoKml}>
                        <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 2 }} />
                        示例
                      </button>
                    </div>

                    <div className="seg-switch">
                      <button
                        className={`seg-opt ${state.kml.colorMode === 'solid' ? 'active' : ''}`}
                        onClick={() => onUpdateKml({ colorMode: 'solid', solidColor: '#FFFFFF' })}
                      >
                        纯白
                      </button>
                      <button
                        className={`seg-opt ${state.kml.colorMode === 'elevation' ? 'active' : ''}`}
                        onClick={() => onUpdateKml({ colorMode: 'elevation' })}
                      >
                        海拔色
                      </button>
                    </div>
                  </div>

                  <div className="divider-line" />

                  {/* Row 2: Checkboxes for Annotation + Animation Behavior */}
                  <div className="setting-row">
                    <label className="check-toggle">
                      <input
                        type="checkbox"
                        checked={state.kml.showPeakLabels}
                        onChange={() =>
                          onUpdateKml({ showPeakLabels: !state.kml.showPeakLabels })
                        }
                      />
                      <span>海拔标注</span>
                    </label>

                    <label className="check-toggle">
                      <input type="checkbox" checked={hasGrow} onChange={toggleGrow} />
                      <span>轨迹生长</span>
                    </label>

                    <label className="check-toggle">
                      <input type="checkbox" checked={hasOrbit} onChange={toggleOrbit} />
                      <span>3D 旋转</span>
                    </label>
                  </div>

                  <div className="divider-line" />

                  {/* Row 3: Play + Duration unified row */}
                  <div className="setting-row">
                    <button
                      className={`play-cta ${state.kml.isPlaying ? 'playing' : ''}`}
                      disabled={!state.kml.loaded}
                      onClick={() => onUpdateKml({ isPlaying: !state.kml.isPlaying })}
                    >
                      {state.kml.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                      {state.kml.isPlaying ? '暂停' : '播放预览'}
                    </button>

                    <div className="seg-switch">
                      {([3, 5, 8, 12] as const).map((sec) => (
                        <button
                          key={sec}
                          className={`seg-opt ${state.kml.durationSec === sec ? 'active' : ''}`}
                          onClick={() => onUpdateKml({ durationSec: sec })}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* SHEET: KML VIEW & POSITION */}
            {activeSheet === 'kml-view' && (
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
              </div>
            )}

            {/* SHEET: STATS STYLE */}
            {activeSheet === 'stats-style' && (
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

                <div className="setting-row">
                  <span className="setting-label">信息主题</span>
                  <div className="seg-switch">
                    <button
                      className={`seg-opt ${state.stats.density === 'simple' ? 'active' : ''}`}
                      onClick={() => onUpdateStats({ density: 'simple', enabled: true })}
                    >
                      简易（4项）
                    </button>
                    <button
                      className={`seg-opt ${state.stats.density === 'detailed' ? 'active' : ''}`}
                      onClick={() => onUpdateStats({ density: 'detailed', enabled: true })}
                    >
                      详细（全指标）
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* SHEET: STATS DATA */}
            {activeSheet === 'stats-data' && (
              <div className="simple-card">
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

                {state.stats.density === 'detailed' && (
                  <>
                    <div className="grid-4-compact">
                      <label className="mini-field">
                        <span>配速</span>
                        <input
                          className="input"
                          placeholder="34'23&quot;"
                          value={state.stats.avgPace}
                          onChange={(e) => onUpdateStats({ avgPace: e.target.value })}
                        />
                      </label>
                      <label className="mini-field">
                        <span>极速 km/h</span>
                        <input
                          className="input"
                          placeholder="38.6"
                          value={state.stats.maxSpeedKmh}
                          onChange={(e) => onUpdateStats({ maxSpeedKmh: e.target.value })}
                        />
                      </label>
                      <label className="mini-field">
                        <span>热量 kcal</span>
                        <input
                          className="input"
                          placeholder="876"
                          value={state.stats.calories}
                          onChange={(e) => onUpdateStats({ calories: e.target.value })}
                        />
                      </label>
                      <label className="mini-field">
                        <span>最高海拔 m</span>
                        <input
                          className="input"
                          placeholder="1420"
                          value={state.stats.maxEleM}
                          onChange={(e) => onUpdateStats({ maxEleM: e.target.value })}
                        />
                      </label>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr', gap: 6 }}>
                      <label className="mini-field">
                        <span>运动类型</span>
                        <input
                          className="input"
                          placeholder="徒步 / 骑行"
                          value={state.stats.activityType}
                          onChange={(e) => onUpdateStats({ activityType: e.target.value })}
                        />
                      </label>
                      <label className="mini-field">
                        <span>日期</span>
                        <input
                          className="input"
                          placeholder="2026.08.08"
                          value={state.stats.date}
                          onChange={(e) => onUpdateStats({ date: e.target.value })}
                        />
                      </label>
                      <label className="mini-field">
                        <span>天气</span>
                        <input
                          className="input"
                          placeholder="30°C 60%"
                          value={state.stats.weather}
                          onChange={(e) => onUpdateStats({ weather: e.target.value })}
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== NATIVE MOBILE BOTTOM ICON BAR ==================== */}
      <nav className="icon-dock-bar" aria-label="功能模块栏">
        <button
          className={`dock-icon-btn ${activeSheet === 'media' ? 'active' : ''}`}
          onClick={() => toggleSheet('media')}
        >
          <ImagePlus size={18} />
          <span>素材</span>
        </button>

        {state.subApp === 'map' && (
          <>
            <button
              className={`dock-icon-btn ${activeSheet === 'map' ? 'active' : ''}`}
              onClick={() => toggleSheet('map')}
            >
              <MapIcon size={18} />
              <span>地图</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'boundary' ? 'active' : ''}`}
              onClick={() => toggleSheet('boundary')}
            >
              <Pentagon size={18} />
              <span>边界</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'text' ? 'active' : ''}`}
              onClick={() => toggleSheet('text')}
            >
              <Type size={18} />
              <span>文字</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'crop' ? 'active' : ''}`}
              onClick={() => toggleSheet('crop')}
            >
              <Crop size={18} />
              <span>裁切</span>
            </button>
          </>
        )}

        {state.subApp === 'kml' && (
          <>
            <button
              className={`dock-icon-btn ${activeSheet === 'kml-track' ? 'active' : ''}`}
              onClick={() => toggleSheet('kml-track')}
            >
              <Route size={18} />
              <span>轨迹</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'kml-view' ? 'active' : ''}`}
              onClick={() => toggleSheet('kml-view')}
            >
              <Compass size={18} />
              <span>视角</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'text' ? 'active' : ''}`}
              onClick={() => toggleSheet('text')}
            >
              <Type size={18} />
              <span>水印</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'crop' ? 'active' : ''}`}
              onClick={() => toggleSheet('crop')}
            >
              <Crop size={18} />
              <span>裁切</span>
            </button>
          </>
        )}

        {state.subApp === 'stats' && (
          <>
            <button
              className={`dock-icon-btn ${activeSheet === 'stats-style' ? 'active' : ''}`}
              onClick={() => toggleSheet('stats-style')}
            >
              <Sliders size={18} />
              <span>样式</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'stats-data' ? 'active' : ''}`}
              onClick={() => toggleSheet('stats-data')}
            >
              <Hash size={18} />
              <span>数值</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'text' ? 'active' : ''}`}
              onClick={() => toggleSheet('text')}
            >
              <Type size={18} />
              <span>文字</span>
            </button>
            <button
              className={`dock-icon-btn ${activeSheet === 'crop' ? 'active' : ''}`}
              onClick={() => toggleSheet('crop')}
            >
              <Crop size={18} />
              <span>裁切</span>
            </button>
          </>
        )}
      </nav>

      {/* Blocking progress overlay during OCR recognition so user cannot tap controls mid-scan */}
      {ocrStatus.running && (
        <div
          className="dock-busy-overlay"
          role="status"
          aria-live="polite"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="dock-busy-card">
            <div className="dock-busy-header">
              <span>{ocrStatus.message || '正在识别运动截图...'}</span>
              <span className="dock-busy-pct">{Math.round(ocrStatus.progress * 100)}%</span>
            </div>
            <div className="progress-bar-track" style={{ height: 5 }}>
              <div
                className="progress-bar-fill"
                style={{ width: `${Math.max(6, Math.round(ocrStatus.progress * 100))}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
