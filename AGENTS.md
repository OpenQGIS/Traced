# AGENTS.md — Traced (留迹)

This repository builds **Traced**, a pure-frontend travel photography + interactive map / 3D KML trajectory / outdoor activity stats poster studio hosted at `https://openqgis.github.io/Traced/`.

- **Repository**: `https://github.com/OpenQGIS/Traced.git`
- **Live Web UI (for humans)**: `https://openqgis.github.io/Traced/`

## For Programmatic & AI Agent Automation

Read the concise automation guide at [`public/llms.txt`](public/llms.txt) (published at `https://openqgis.github.io/Traced/llms.txt`) and the JSON tool contract at [`public/agent-schema.json`](public/agent-schema.json) (`https://openqgis.github.io/Traced/agent-schema.json`).

Four supported control tiers (use the highest available; **programs should prefer Tier 0 over driving a web UI**):
0. **Headless Local CLI (Recommended for scripts & Coding Agents)**: Clone the repo, build `dist/`, and run `node public/traced-batch.mjs --photo <path> --out <dir>` (or `--photos <dir>` / `--jobs jobs.json`). Automatically serves local `dist/` on `127.0.0.1` and drives system Chrome/Edge via zero-dependency CDP with direct local file I/O (no remote web page load required).
1. **WebMCP**: `navigator.modelContext` (14 tools auto-registered on mount via `src/utils/webmcp.ts`).
2. **Direct JS API**: `window.__TRACED_API__` (defined in `src/types/tracedApi.ts`, mounted in `src/App.tsx`).
3. **UI-Only Sandbox**: Stable `data-testid` selectors (`nav-map`, `nav-kml`, `nav-stats`, `dock-media`, `dock-map`, `dock-boundary`, `dock-text`, `btn-save`, `input-photo`, `input-title`, `input-subtitle`, `toggle-ink-color`, `toggle-show-coords`, etc.).

## For Coding Agents

- Stack: Vite + React 19 + TypeScript + MapLibre GL v5 + Three.js + `maplibre-contour` + `gifenc`.
- Build check: `npx tsc --noEmit && npm run build`.
- Key technical invariants:
  - Never add `tileSize` to MapLibre v5 `type: 'vector'` sources (use `src/map/buildingsLoader.ts` GeoJSON source).
  - Keep `worker: false` in `src/map/contourProtocol.ts` (`maplibre-contour` inline Blob Worker breaks under Vite minification).
  - Keep frosted backdrop blur layer (`zIndex: 2`) strictly below `.map-layer-host` (`zIndex: 5`).
  - Never commit `data/` or `referPIC/`.
