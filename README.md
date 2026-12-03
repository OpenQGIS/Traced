# Traced（留迹）

一个**纯前端、零后端、无需付费 API Key** 的旅行摄影与户外轨迹海报工作台。以你的照片为背景，叠加透明交互式地图、3D KML 轨迹动画与户外运动数据排版，一键导出高清海报图片或 3D 轨迹视频。

> 在线体验：**https://openqgis.github.io/Traced/**  
> 源码仓库：**https://github.com/OpenQGIS/Traced**

---

## 核心功能

### 1. 照片 + 交互式地图海报 (`Map`)
- **双制图风格**：城市路网风（主次干道、水系、公园、地标）与自然地形风（DEM 实时等高线、湖泊、铁路、山峰海拔）。
- **定位与标注**：自动读取照片 EXIF GPS 坐标，支持 Nominatim 地名搜索，以及中文 / 英文 / 双语地图标注切换。
- **自由融合**：支持地图漫游（拖拽、缩放、旋转、3D 俯仰）、多边形区域裁剪遮罩、边缘柔化羽化与透明度调节。
- **制图 HUD**：实时比例尺、联动指北针、拍摄点标记、可编辑标题/坐标/文案与图例。

### 2. 照片背景 + KML 3D 轨迹与视频导出 (`KML 3D`)
- **轨迹解析**：纯前端解析 `.kml` / `.gpx` 文件，自动提取三维高程点、航点与统计数据（里程、爬升、下降、最高/最低海拔）。
- **悬浮 3D 渲染**：基于 Three.js 渲染 3D 轨迹管线、海拔渐变着色、垂直高程光幕、峰点标牌与动态领跑光点；支持自由旋转视角、缩放与拖拽摆放位置。
- **动画与导出**：支持「轨迹生长」「3D 环绕」「生长 + 环绕」三种运镜模式，可导出高清单帧图片（PNG / JPG）或动画视频（MP4 / WebM）。

### 3. 两步路截图 OCR 与户外数据排版 (`Stats`)
- **本地零隐私泄露识别**：支持拖拽或 `Ctrl+V` 粘贴两步路等户外 App 轨迹汇总截图，通过浏览器本地 WASM（Tesseract.js）自动提取里程、累计爬升/下降、平均速度、用时、最高海拔等字段，也支持一键从 KML 同步。
- **三套杂志级排版模板**：极简胶片底栏（Film Strip）、瑞士户外网格（Editorial Grid）、磨砂胶囊仪表盘（Glass Telemetry HUD），支持自由开关字段、切换位置并随图/视频一同导出。

---

## 技术栈与免费数据源

| 模块 | 方案 |
| :--- | :--- |
| 前端框架 | Vite 6 + React 18 + TypeScript 5 |
| 2D/3D 交互地图 | MapLibre GL JS + `maplibre-contour` |
| 3D 轨迹渲染 | Three.js |
| 免费底图与地形 | OpenFreeMap 矢量瓦片 + AWS Terrarium DEM |
| 轨迹解析 | `@tmcw/togeojson` |
| 本地 OCR | `tesseract.js`（浏览器端 WASM 运行） |
| EXIF & 地理编码 | `exifr` + OpenStreetMap Nominatim |
| 合成与导出 | HTML5 Canvas 2D + `captureStream` / `MediaRecorder` |

---

## 本地运行

需要 Node.js 20+：

```bash
# 安装依赖
npm install

# 启动开发服务器（默认 http://localhost:5173）
npm run dev

# 生产构建
npm run build

# 预览生产构建产物
npm run preview
```

---

## 项目结构

```text
Traced/
├── .github/workflows/deploy.yml   # GitHub Pages 自动构建部署
├── docs/implementation_plan.md    # 设计与实现方案
├── src/
│   ├── components/                # 画布、地图叠加、3D 舞台、遮罩编辑、HUD 与移动端控件
│   ├── map/                       # 透明地图样式、等高线协议、KML/GPX 解析与 Three.js 图层
│   ├── ocr/                       # Tesseract.js 本地 OCR 与两步路文本解析器
│   ├── styles/                    # 工作台样式
│   ├── types/                     # 全局状态与数据结构定义
│   └── utils/                     # 统一画布合成器、图片/视频导出器、遮罩与演示图
├── ROADMAP.md                     # 版本规划与路线图
└── vite.config.ts
```

---

## 部署

仓库已内置 [deploy.yml](.github/workflows/deploy.yml)。推送到 `main` 分支后，GitHub Actions 会自动执行 `npm ci && npm run build` 并将 `dist/` 部署到 GitHub Pages。

---

## 路线图

查看 [ROADMAP.md](./ROADMAP.md) 了解当前进度与后续计划。
