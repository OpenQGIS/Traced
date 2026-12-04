import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Map as MapIcon,
  Pentagon,
  Type,
  Search,
  LocateFixed,
  Trash2,
  RotateCcw,
  RotateCw,
  Route,
  Sparkles,
  Play,
  Pause,
  Film,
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
  media: '背景图与裁切',
  map: '地图样式与定位',
  boundary: '地图框边界',
  text: '文字与 Logo 水印',
  crop: '背景图与裁切',
  'kml-track': '3D 轨迹与动画',
  'kml-view': '3D 视角与位置',
  'stats-style': '运动数据排版',
  'stats-data': '运动指标数值',
};

interface MobileControlsProps {
  state: StudioState;
  activeSheet: ControlSheet | null;
  ocrStatus: { running: boolean; progress: number; message: string };
  isExporting: boolean;
  exportLabel: string;
  onSelectSheet: (sheet: ControlSheet | null) => void;
  onUploadPhoto: (file: File) => void;
  onRotatePhoto: (deltaDeg: 90 | -90) => void;
  onExportGif: () => void;
  onUpdatePhoto: (patch: Partial<PhotoState>) => void;
  onUploadKml: (file: File) => void;
  onLoadDemoKml: () => void;
  onUpload2Bulu: (file: File) => void;
  onSwitchMapMode: (mode: MapMode) => void;
  onToggleMapLayer: (key: 'roads' | 'contours') => void;
  onUpdateMapOpacities: (patch: { roadsOpacity?: number; contoursOpacity?: number }) => void;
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
  isExporting,
  exportLabel,
  onSelectSheet,
  onUploadPhoto,
  onRotatePhoto,
  onExportGif,
  onUpdatePhoto,
  onUploadKml,
  onLoadDemoKml,
  onUpload2Bulu,
  onUpdateMapOpacities,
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
  const [mapSliderKey, setMapSliderKey] = useState<'roads' | 'contours' | 'pitch'>('roads');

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
        data-testid="input-photo"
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
        data-testid="input-kml"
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
        data-testid="input-logo"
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
            {/* SHEET: BACKGROUND PHOTO (IMPORT + ROTATE + ASPECT CROP — unified across all 3 sub-apps) */}
            {(activeSheet === 'media' || activeSheet === 'crop') && (
              <div className="simple-card">
                <div className="pill-row">
                  <button
                    className="pill-btn active"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <ImagePlus size={14} />
                    {state.photo.isDemo ? '导入背景图' : '更换背景图'}
                  </button>
                  <button
                    className="pill-btn"
                    style={{ flex: '0 0 auto', padding: '0 10px' }}
                    title="逆时针旋转 90°"
                    onClick={() => onRotatePhoto(-90)}
                  >
                    <RotateCcw size={13} />
                    左旋
                  </button>
                  <button
                    className="pill-btn"
                    style={{ flex: '0 0 auto', padding: '0 10px' }}
                    title="顺时针旋转 90°"
                    onClick={() => onRotatePhoto(90)}
                  >
                    <RotateCw size={13} />
                    右旋
                  </button>
                </div>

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
                        onUpdatePhoto(
                          cropInfo.axis === 'x' ? { cropOffsetX: v } : { cropOffsetY: v }
                        );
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

                {/* Row 1: Language + Search + Recenter + Light/Dark */}
                <div className="setting-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div className="seg-switch">
                    {(
                      [
                        ['off', '关'],
                        ['zh', '中文'],
                        ['bilingual', '双语'],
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

                {/* Row 2: Decoupled Road / Contour Opacity + 3D Pitch selector (0% = hidden) */}
                <div className="setting-row">
                  <div className="seg-switch" style={{ width: '100%' }}>
                    <button
                      className={`seg-opt ${mapSliderKey === 'roads' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setMapSliderKey('roads')}
                    >
                      路网 {Math.round(state.map.roadsOpacity * 100)}%
                    </button>
                    <button
                      className={`seg-opt ${mapSliderKey === 'contours' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setMapSliderKey('contours')}
                    >
                      等高线 {Math.round(state.map.contoursOpacity * 100)}%
                    </button>
                    <button
                      className={`seg-opt ${mapSliderKey === 'pitch' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setMapSliderKey('pitch')}
                    >
                      3D {state.map.pitch > 0 ? `${Math.round(state.map.pitch)}°` : '2D'}
                    </button>
                  </div>
                </div>

                {/* Row 3: Single shared range slider */}
                {mapSliderKey === 'roads' ? (
                  <div className="slider-row">
                    <span>路网显示</span>
                    <input
                      type="range"
                      className="range-input"
                      min={0}
                      max={1}
                      step={0.05}
                      value={state.map.roadsOpacity}
                      onChange={(e) =>
                        onUpdateMapOpacities({ roadsOpacity: parseFloat(e.target.value) })
                      }
                    />
                    <span className="val-mono">
                      {state.map.roadsOpacity === 0
                        ? '隐藏'
                        : `${Math.round(state.map.roadsOpacity * 100)}%`}
                    </span>
                  </div>
                ) : mapSliderKey === 'contours' ? (
                  <div className="slider-row">
                    <span>等高线</span>
                    <input
                      type="range"
                      className="range-input"
                      min={0}
                      max={1}
                      step={0.05}
                      value={state.map.contoursOpacity}
                      onChange={(e) =>
                        onUpdateMapOpacities({ contoursOpacity: parseFloat(e.target.value) })
                      }
                    />
                    <span className="val-mono">
                      {state.map.contoursOpacity === 0
                        ? '隐藏'
                        : `${Math.round(state.map.contoursOpacity * 100)}%`}
                    </span>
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

                <div className="slider-row">
                  <span>背景模糊</span>
                  <input
                    type="range"
                    className="range-input"
                    min={0}
                    max={16}
                    step={1}
                    value={state.blend.backdropBlur}
                    onChange={(e) => onUpdateBlend({ backdropBlur: parseFloat(e.target.value) })}
                  />
                  <span className="val-mono">
                    {state.blend.backdropBlur > 0 ? `${state.blend.backdropBlur}px` : '关'}
                  </span>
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

            {/* SHEET: TEXT & LOGO WATERMARK (unified across all 3 sub-apps) */}
            {activeSheet === 'text' && (
              <div className="simple-card">
                <div className="grid-2">
                  <input
                    data-testid="input-title"
                    className="input"
                    placeholder="主标题"
                    value={state.hud.title}
                    onChange={(e) => onUpdateHud({ title: e.target.value })}
                  />
                  <input
                    data-testid="input-subtitle"
                    className="input"
                    placeholder="副标题 / 地区"
                    value={state.hud.subtitle}
                    onChange={(e) => onUpdateHud({ subtitle: e.target.value })}
                  />
                </div>
                <input
                  data-testid="input-caption"
                  className="input"
                  placeholder="一句话记录（可留空）"
                  value={state.hud.caption}
                  onChange={(e) => onUpdateHud({ caption: e.target.value })}
                />

                <div className="setting-row">
                  <button
                    data-testid="toggle-ink-color"
                    className="btn-compact"
                    style={{ height: 28 }}
                    onClick={() =>
                      onUpdateHud({
                        textColor: state.hud.textColor === 'light' ? 'dark' : 'light',
                      })
                    }
                    title="切换浅色 / 深色文字与地图线条"
                  >
                    {state.hud.textColor === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                    {state.hud.textColor === 'light' ? '浅色字 · 切深色' : '深色字 · 切浅色'}
                  </button>

                  {state.subApp === 'map' && (
                    <label className="check-toggle">
                      <input
                        data-testid="toggle-show-coords"
                        type="checkbox"
                        checked={state.hud.showCoords !== false}
                        onChange={(e) => onUpdateHud({ showCoords: e.target.checked })}
                      />
                      <span>显示经纬度</span>
                    </label>
                  )}
                </div>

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

                  {/* Row 2A: Visual Layer Toggles (static appearance) */}
                  <div className="setting-row">
                    <span className="setting-label">显示</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <label className="check-toggle">
                        <input
                          type="checkbox"
                          checked={state.kml.showCurtain}
                          onChange={() =>
                            onUpdateKml({ showCurtain: !state.kml.showCurtain })
                          }
                        />
                        <span>玻璃垂帘</span>
                      </label>

                      <label className="check-toggle">
                        <input
                          type="checkbox"
                          checked={state.kml.showGroundLine}
                          onChange={() =>
                            onUpdateKml({ showGroundLine: !state.kml.showGroundLine })
                          }
                        />
                        <span>投影线</span>
                      </label>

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
                    </div>
                  </div>

                  <div className="divider-line" />

                  {/* Row 2B: Animation Mode (distinct pill toggles grouped with playback) */}
                  <div className="setting-row">
                    <span className="setting-label">动画</span>
                    <div className="seg-switch">
                      <button
                        className={`seg-opt ${hasGrow ? 'active' : ''}`}
                        onClick={toggleGrow}
                      >
                        轨迹生长
                      </button>
                      <button
                        className={`seg-opt ${hasOrbit ? 'active' : ''}`}
                        onClick={toggleOrbit}
                      >
                        3D 旋转
                      </button>
                    </div>
                  </div>

                  {/* Row 3: Play + Duration + GIF Export unified row */}
                  <div className="setting-row" style={{ gap: 6 }}>
                    <button
                      className={`play-cta ${state.kml.isPlaying ? 'playing' : ''}`}
                      disabled={!state.kml.loaded || isExporting}
                      onClick={() => onUpdateKml({ isPlaying: !state.kml.isPlaying })}
                    >
                      {state.kml.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                      {state.kml.isPlaying ? '暂停' : '播放'}
                    </button>

                    <div className="seg-switch">
                      {([3, 5, 8, 12] as const).map((sec) => (
                        <button
                          key={sec}
                          className={`seg-opt ${state.kml.durationSec === sec ? 'active' : ''}`}
                          style={{ padding: '0 7px' }}
                          onClick={() => onUpdateKml({ durationSec: sec })}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <button
                      className="btn-compact"
                      style={{ height: 30, padding: '0 8px' }}
                      disabled={!state.kml.loaded || isExporting}
                      onClick={onExportGif}
                      title="导出 3D 轨迹 GIF 动图（手机端可长按存相册）"
                    >
                      <Film size={13} />
                      {isExporting && exportLabel.startsWith('GIF') ? exportLabel : 'GIF'}
                    </button>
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
                  <label className="check-toggle">
                    <input
                      type="checkbox"
                      checked={state.stats.enabled}
                      onChange={(e) => onUpdateStats({ enabled: e.target.checked })}
                    />
                    <span>显示数据</span>
                  </label>

                  <div className="seg-switch">
                    <button
                      className={`seg-opt ${state.stats.density === 'simple' ? 'active' : ''}`}
                      onClick={() =>
                        onUpdateStats({
                          density: 'simple',
                          enabled: true,
                          visibleFields: {
                            ...state.stats.visibleFields,
                            distance: true,
                            elevGain: true,
                            avgSpeed: true,
                            duration: true,
                            avgPace: false,
                            maxSpeed: false,
                            calories: false,
                            maxEle: false,
                            elevLoss: false,
                            steps: false,
                            activityType: false,
                            date: false,
                            weather: false,
                          },
                        })
                      }
                    >
                      简易
                    </button>
                    <button
                      className={`seg-opt ${state.stats.density === 'detailed' ? 'active' : ''}`}
                      onClick={() =>
                        onUpdateStats({
                          density: 'detailed',
                          enabled: true,
                          visibleFields: {
                            ...state.stats.visibleFields,
                            distance: true,
                            elevGain: true,
                            avgSpeed: true,
                            duration: true,
                            avgPace: Boolean(state.stats.avgPace),
                            maxSpeed: Boolean(state.stats.maxSpeedKmh),
                            calories: Boolean(state.stats.calories),
                            maxEle: Boolean(state.stats.maxEleM),
                            activityType: Boolean(state.stats.activityType),
                            date: Boolean(state.stats.date),
                            weather: Boolean(state.stats.weather),
                          },
                        })
                      }
                    >
                      详细
                    </button>
                  </div>
                </div>

                <div className="setting-row" style={{ flexWrap: 'wrap', gap: '8px 12px' }}>
                  <label className="check-toggle">
                    <input
                      type="checkbox"
                      checked={state.stats.showContours}
                      onChange={(e) => onUpdateStats({ showContours: e.target.checked })}
                    />
                    <span>地理等高线</span>
                  </label>

                  {state.kml.loaded && (
                    <>
                      <label className="check-toggle">
                        <input
                          type="checkbox"
                          checked={state.stats.showTrack2D}
                          onChange={(e) => onUpdateStats({ showTrack2D: e.target.checked })}
                        />
                        <span>2D 轨迹</span>
                      </label>

                      <label className="check-toggle">
                        <input
                          type="checkbox"
                          checked={state.stats.showElevProfile}
                          onChange={(e) => onUpdateStats({ showElevProfile: e.target.checked })}
                        />
                        <span>海拔剖面</span>
                      </label>
                    </>
                  )}
                </div>

                {state.kml.loaded && (state.stats.showTrack2D || state.stats.showElevProfile) && (
                  <div className="setting-row">
                    <span className="setting-label">线条色</span>
                    <div className="seg-switch">
                      <button
                        className={`seg-opt ${state.stats.track2DColorMode === 'solid' ? 'active' : ''}`}
                        onClick={() => onUpdateStats({ track2DColorMode: 'solid' })}
                      >
                        纯白
                      </button>
                      <button
                        className={`seg-opt ${state.stats.track2DColorMode === 'elevation' ? 'active' : ''}`}
                        onClick={() => onUpdateStats({ track2DColorMode: 'elevation' })}
                      >
                        海拔渐变
                      </button>
                    </div>
                  </div>
                )}

                {state.stats.showContours && (
                  <div className="slider-row">
                    <span>等高线</span>
                    <input
                      type="range"
                      className="range-input"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={state.stats.contoursOpacity}
                      onChange={(e) =>
                        onUpdateStats({ contoursOpacity: parseFloat(e.target.value) })
                      }
                    />
                    <span className="val-mono">
                      {Math.round(state.stats.contoursOpacity * 100)}%
                    </span>
                  </div>
                )}

                {state.kml.loaded && state.stats.showTrack2D && (
                  <div className="slider-row">
                    <span>轨迹大小</span>
                    <input
                      type="range"
                      className="range-input"
                      min={0.4}
                      max={1.55}
                      step={0.05}
                      value={state.stats.track2DScale}
                      onChange={(e) =>
                        onUpdateStats({ track2DScale: parseFloat(e.target.value) })
                      }
                    />
                    <span className="val-mono">{state.stats.track2DScale.toFixed(2)}x</span>
                  </div>
                )}
              </div>
            )}

            {/* SHEET: STATS DATA (with per-field click-label toggle!) */}
            {activeSheet === 'stats-data' && (() => {
              const vf = state.stats.visibleFields;
              const toggleField = (key: keyof typeof vf) =>
                onUpdateStats({
                  visibleFields: { ...vf, [key]: !vf[key] },
                });
              const renderField = (
                key: keyof typeof vf,
                label: string,
                value: string,
                onChangeVal: (v: string) => void,
                placeholder?: string
              ) => {
                const active = vf[key];
                return (
                  <div className={`mini-field ${active ? '' : 'is-off'}`}>
                    <button
                      type="button"
                      className={`field-toggle-lbl ${active ? 'active' : ''}`}
                      onClick={() => toggleField(key)}
                      title={active ? '点击在海报中隐藏该项（保留数值）' : '点击在海报中显示该项'}
                    >
                      <span className="field-toggle-dot" />
                      <span>{label}</span>
                    </button>
                    <input
                      className="input"
                      placeholder={placeholder}
                      value={value}
                      onChange={(e) => {
                        onChangeVal(e.target.value);
                        if (!active && e.target.value.trim()) {
                          onUpdateStats({
                            visibleFields: { ...vf, [key]: true },
                          });
                        }
                      }}
                    />
                  </div>
                );
              };

              return (
                <div className="simple-card">
                  <div className="setting-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        className="btn-compact"
                        style={{
                          height: 28,
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                        onClick={() => kmlInputRef.current?.click()}
                      >
                        <Route size={13} />
                        导入 KML / GPX 算数据
                      </button>
                      <button className="link-subtle" onClick={onLoadDemoKml}>
                        <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 2 }} />
                        示例
                      </button>
                    </div>
                  </div>
                  <div className="grid-4-compact">
                    {renderField('distance', '里程 km', state.stats.distanceKm, (v) =>
                      onUpdateStats({ distanceKm: v })
                    )}
                    {renderField('elevGain', '爬升 m', state.stats.elevGainM, (v) =>
                      onUpdateStats({ elevGainM: v })
                    )}
                    {renderField('avgSpeed', '均速 km/h', state.stats.avgSpeedKmh, (v) =>
                      onUpdateStats({ avgSpeedKmh: v })
                    )}
                    {renderField('duration', '用时', state.stats.duration, (v) =>
                      onUpdateStats({ duration: v })
                    )}
                  </div>

                  {state.stats.density === 'detailed' && (
                    <>
                      <div className="grid-4-compact">
                        {renderField(
                          'avgPace',
                          '配速',
                          state.stats.avgPace,
                          (v) => onUpdateStats({ avgPace: v }),
                          "34'23\""
                        )}
                        {renderField(
                          'maxSpeed',
                          '极速 km/h',
                          state.stats.maxSpeedKmh,
                          (v) => onUpdateStats({ maxSpeedKmh: v }),
                          '38.6'
                        )}
                        {renderField(
                          'calories',
                          '热量 kcal',
                          state.stats.calories,
                          (v) => onUpdateStats({ calories: v }),
                          '876'
                        )}
                        {renderField(
                          'maxEle',
                          '最高海拔 m',
                          state.stats.maxEleM,
                          (v) => onUpdateStats({ maxEleM: v }),
                          '1420'
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr', gap: 6 }}>
                        {renderField(
                          'activityType',
                          '运动类型',
                          state.stats.activityType,
                          (v) => onUpdateStats({ activityType: v }),
                          '徒步 / 骑行'
                        )}
                        {renderField(
                          'date',
                          '日期',
                          state.stats.date,
                          (v) => onUpdateStats({ date: v }),
                          '2026.08.08'
                        )}
                        {renderField(
                          'weather',
                          '天气',
                          state.stats.weather,
                          (v) => onUpdateStats({ weather: v }),
                          '30°C 60%'
                        )}
                      </div>
                    </>
                  )}
                  <div className="hint-text">点击指标名称可单独激活或关闭（数值会自动保留）</div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ==================== UNIFIED 4-SLOT BOTTOM ICON BAR ==================== */}
      <nav className="icon-dock-bar" aria-label="功能模块栏">
        {/* Slot 1 (Fixed Left): Background Photo + Rotate + Crop */}
        <button
          data-testid="dock-media"
          className={`dock-icon-btn ${activeSheet === 'media' || activeSheet === 'crop' ? 'active' : ''}`}
          onClick={() => toggleSheet('media')}
        >
          <ImagePlus size={18} />
          <span>背景</span>
        </button>

        {/* Slots 2-3 (Module-Specific Controls) */}
        {state.subApp === 'map' && (
          <>
            <button
              data-testid="dock-map"
              className={`dock-icon-btn ${activeSheet === 'map' ? 'active' : ''}`}
              onClick={() => toggleSheet('map')}
            >
              <MapIcon size={18} />
              <span>地图</span>
            </button>
            <button
              data-testid="dock-boundary"
              className={`dock-icon-btn ${activeSheet === 'boundary' ? 'active' : ''}`}
              onClick={() => toggleSheet('boundary')}
            >
              <Pentagon size={18} />
              <span>边界</span>
            </button>
          </>
        )}

        {state.subApp === 'kml' && (
          <>
            <button
              data-testid="dock-kml-track"
              className={`dock-icon-btn ${activeSheet === 'kml-track' ? 'active' : ''}`}
              onClick={() => toggleSheet('kml-track')}
            >
              <Route size={18} />
              <span>轨迹</span>
            </button>
            <button
              data-testid="dock-kml-view"
              className={`dock-icon-btn ${activeSheet === 'kml-view' ? 'active' : ''}`}
              onClick={() => toggleSheet('kml-view')}
            >
              <Compass size={18} />
              <span>视角</span>
            </button>
          </>
        )}

        {state.subApp === 'stats' && (
          <>
            <button
              data-testid="dock-stats-style"
              className={`dock-icon-btn ${activeSheet === 'stats-style' ? 'active' : ''}`}
              onClick={() => toggleSheet('stats-style')}
            >
              <Sliders size={18} />
              <span>样式</span>
            </button>
            <button
              data-testid="dock-stats-data"
              className={`dock-icon-btn ${activeSheet === 'stats-data' ? 'active' : ''}`}
              onClick={() => toggleSheet('stats-data')}
            >
              <Hash size={18} />
              <span>数值</span>
            </button>
          </>
        )}

        {/* Slot 4 (Fixed Right): Title & Logo Watermark */}
        <button
          data-testid="dock-text"
          className={`dock-icon-btn ${activeSheet === 'text' ? 'active' : ''}`}
          onClick={() => toggleSheet('text')}
        >
          <Type size={18} />
          <span>文字</span>
        </button>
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
