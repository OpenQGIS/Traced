import type { TracedAutomationAPI } from '../types/tracedApi';

export interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface NavigatorModelContext {
  registerTool?: (
    tool: WebMcpToolDefinition,
    options?: { signal?: AbortSignal }
  ) => void;
  unregisterTool?: (name: string) => void;
}

declare global {
  interface Navigator {
    modelContext?: NavigatorModelContext;
  }
}

/**
 * Progressive-enhancement adapter registering Traced's automation tools onto the
 * W3C / Chrome WebMCP standard (`navigator.modelContext.registerTool`), sharing the
 * exact same implementation as `window.__TRACED_API__`.
 */
export function registerTracedWebMcp(api: TracedAutomationAPI): () => void {
  if (typeof navigator === 'undefined') return () => undefined;
  const mc = navigator.modelContext;
  if (!mc || typeof mc.registerTool !== 'function') {
    return () => undefined;
  }

  const controller = new AbortController();
  const registeredNames: string[] = [];

  const tools: WebMcpToolDefinition[] = [
    {
      name: 'traced_get_state',
      description: 'Return a JSON snapshot of the current Traced workspace state (subApp, photo, map, blend, kml, stats, hud).',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute: () => api.getState(),
    },
    {
      name: 'traced_set_mode',
      description: "Switch active Traced workspace: 'map' (photo+map), 'kml' (3D KML trajectory), or 'stats' (outdoor activity HUD).",
      inputSchema: {
        type: 'object',
        required: ['mode'],
        properties: {
          mode: { type: 'string', enum: ['map', 'kml', 'stats'] },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setMode(args.mode as 'map' | 'kml' | 'stats');
        return { ok: true, mode: args.mode };
      },
    },
    {
      name: 'traced_load_photo',
      description: 'Load a background photo from a Data URL, Blob URL, or CORS-enabled HTTP(S) image URL.',
      inputSchema: {
        type: 'object',
        required: ['src'],
        properties: {
          src: { type: 'string', description: 'Data URL, Blob URL, or CORS-enabled image URL' },
          name: { type: 'string', description: 'Optional filename' },
        },
        additionalProperties: false,
      },
      execute: (args) =>
        api.loadPhoto(String(args.src), typeof args.name === 'string' ? args.name : undefined),
    },
    {
      name: 'traced_rotate_photo',
      description: 'Losslessly rotate the current background photo by +90 or -90 degrees.',
      inputSchema: {
        type: 'object',
        required: ['deltaDeg'],
        properties: {
          deltaDeg: { type: 'number', enum: [90, -90] },
        },
        additionalProperties: false,
      },
      execute: (args) => api.rotatePhoto(args.deltaDeg === -90 ? -90 : 90),
    },
    {
      name: 'traced_set_crop',
      description: 'Set non-destructive aspect ratio crop and pan offsets (0..1) on the background photo.',
      inputSchema: {
        type: 'object',
        properties: {
          cropAspect: { type: 'string', enum: ['original', '3:4', '9:16', '1:1', '4:3'] },
          cropOffsetX: { type: 'number', minimum: 0, maximum: 1 },
          cropOffsetY: { type: 'number', minimum: 0, maximum: 1 },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setCrop(args as Parameters<TracedAutomationAPI['setCrop']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_load_kml',
      description: 'Load raw KML, GPX, or GeoJSON trajectory text into the 3D KML and 2D stats layers.',
      inputSchema: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string', description: 'Raw KML / GPX / GeoJSON file contents' },
          fileName: { type: 'string', description: 'Optional source file name' },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.loadKmlText(String(args.text), typeof args.fileName === 'string' ? args.fileName : undefined);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_camera',
      description: 'Jump the MapLibre camera to a longitude/latitude center, zoom level, and optional 3D pitch (0..65).',
      inputSchema: {
        type: 'object',
        properties: {
          center: {
            type: 'array',
            items: { type: 'number' },
            minItems: 2,
            maxItems: 2,
            description: '[longitude, latitude]',
          },
          zoom: { type: 'number', minimum: 3, maximum: 18 },
          pitch: { type: 'number', minimum: 0, maximum: 65 },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setCamera(args as Parameters<TracedAutomationAPI['setCamera']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_map_options',
      description: 'Configure vector road/building opacity, contour opacity, map label language, and shooting pin.',
      inputSchema: {
        type: 'object',
        properties: {
          roadsOpacity: { type: 'number', minimum: 0, maximum: 1 },
          contoursOpacity: { type: 'number', minimum: 0, maximum: 1 },
          labelLang: { type: 'string', enum: ['off', 'zh', 'bilingual', 'en'] },
          showPin: { type: 'boolean' },
          pinCoord: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setMapOptions(args as Parameters<TracedAutomationAPI['setMapOptions']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_mask',
      description: 'Configure map cutout mask shape (polygon, circle, or 1/4 sector), opacity, edge feather, and frosted backdrop blur.',
      inputSchema: {
        type: 'object',
        properties: {
          maskType: { type: 'string', enum: ['polygon', 'circle', 'sector'] },
          opacity: { type: 'number', minimum: 0, maximum: 1 },
          featherSize: { type: 'number', minimum: 0, maximum: 0.5 },
          backdropBlur: { type: 'number', minimum: 0, maximum: 16 },
          polygon: {
            type: 'array',
            items: {
              type: 'object',
              required: ['x', 'y'],
              properties: { x: { type: 'number' }, y: { type: 'number' } },
            },
          },
          circle: {
            type: 'object',
            properties: {
              cx: { type: 'number' },
              cy: { type: 'number' },
              radius: { type: 'number' },
            },
          },
          sector: {
            type: 'object',
            properties: {
              corner: { type: 'string', enum: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] },
              radius: { type: 'number' },
            },
          },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setMask(args as Parameters<TracedAutomationAPI['setMask']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_hud',
      description: 'Configure poster title, subtitle, caption, 6-position anchor, light/dark ink theme, and coordinate line visibility.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          caption: { type: 'string' },
          showTitle: { type: 'boolean' },
          showCoords: { type: 'boolean', description: 'Show auto-rendered GPS coordinate line beneath subtitle' },
          textColor: { type: 'string', enum: ['light', 'dark'], description: "'light' = white ink for dark sky; 'dark' = charcoal ink for bright sky" },
          titlePosition: {
            type: 'string',
            enum: ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'],
          },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setHud(args as Parameters<TracedAutomationAPI['setHud']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_kml_options',
      description: 'Configure 3D KML ribbon color mode, crystal glass curtain, ground line, peak labels, camera yaw/tilt/scale, and animation.',
      inputSchema: {
        type: 'object',
        properties: {
          colorMode: { type: 'string', enum: ['solid', 'elevation'] },
          showCurtain: { type: 'boolean' },
          showGroundLine: { type: 'boolean' },
          showPeakLabels: { type: 'boolean' },
          yawDeg: { type: 'number' },
          tiltDeg: { type: 'number', minimum: 10, maximum: 80 },
          scale: { type: 'number', minimum: 0.4, maximum: 1.8 },
          offsetX: { type: 'number', minimum: -0.45, maximum: 0.45 },
          offsetY: { type: 'number', minimum: -0.45, maximum: 0.45 },
          cameraMode: { type: 'string', enum: ['grow', 'orbit', 'grow-orbit'] },
          durationSec: { type: 'number', enum: [3, 5, 8, 12] },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setKmlOptions(args as Parameters<TracedAutomationAPI['setKmlOptions']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_set_stats',
      description: 'Configure outdoor activity stats template, density, metrics, 2D planar track, elevation profile, and contour overlay.',
      inputSchema: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean' },
          template: { type: 'string', enum: ['film-strip', 'editorial-grid', 'glass-hud'] },
          density: { type: 'string', enum: ['simple', 'detailed'] },
          showTrack2D: { type: 'boolean' },
          showElevProfile: { type: 'boolean' },
          showContours: { type: 'boolean' },
          contoursOpacity: { type: 'number', minimum: 0.1, maximum: 1 },
          distanceKm: { type: 'string' },
          elevGainM: { type: 'string' },
          avgSpeedKmh: { type: 'string' },
          duration: { type: 'string' },
          maxEleM: { type: 'string' },
          calories: { type: 'string' },
          activityType: { type: 'string' },
          date: { type: 'string' },
        },
        additionalProperties: false,
      },
      execute: (args) => {
        api.setStats(args as Parameters<TracedAutomationAPI['setStats']>[0]);
        return { ok: true };
      },
    },
    {
      name: 'traced_export_png',
      description: 'Render and return the high-resolution composite poster as a Base64 Data URL with filename and dimensions.',
      inputSchema: {
        type: 'object',
        properties: {
          maxEdge: { type: 'number', minimum: 600, maximum: 3840, default: 2400 },
          format: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
        },
        additionalProperties: false,
      },
      execute: (args) =>
        api.exportPng({
          maxEdge: typeof args.maxEdge === 'number' ? args.maxEdge : undefined,
          format: args.format === 'jpeg' ? 'jpeg' : 'png',
        }),
    },
    {
      name: 'traced_geocode',
      description: 'Forward-geocode a city or landmark name via OpenStreetMap Nominatim (free, zero API key) to get [lng, lat] and display names.',
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'City, landmark, or place name (Chinese or English)' },
        },
        additionalProperties: false,
      },
      execute: (args) => api.geocode(String(args.query)),
    },
    {
      name: 'traced_wait_map_ready',
      description: 'Wait until MapLibre vector road and contour tiles finish loading before exporting, avoiding blank-road screenshots.',
      inputSchema: {
        type: 'object',
        properties: {
          timeoutMs: { type: 'number', minimum: 500, maximum: 30000, default: 8000 },
        },
        additionalProperties: false,
      },
      execute: (args) =>
        api.waitForMapReady(typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined),
    },
    {
      name: 'traced_export_gif',
      description: 'Render and return the animated 3D KML trajectory looping GIF as a Base64 Data URL.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute: () => api.exportGif(),
    },
    {
      name: 'traced_batch_render',
      description: 'Batch-render multiple custom posters in one call. Each job can specify mode, photo, query (auto-geocode), camera, mapOptions, mask, hud, kmlText, stats, maxEdge, format, and filename.',
      inputSchema: {
        type: 'object',
        required: ['jobs'],
        properties: {
          jobs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                mode: { type: 'string', enum: ['map', 'kml', 'stats'] },
                style: { type: 'string', enum: ['auto', 'sky', 'circle', 'sector', 'rect', 'full'] },
                photo: { type: 'string' },
                photoName: { type: 'string' },
                kmlText: { type: 'string' },
                kmlFileName: { type: 'string' },
                query: { type: 'string' },
                camera: { type: 'object' },
                mapOptions: { type: 'object' },
                mask: { type: 'object' },
                hud: { type: 'object' },
                kmlOptions: { type: 'object' },
                stats: { type: 'object' },
                maxEdge: { type: 'number', minimum: 600, maximum: 3840 },
                format: { type: 'string', enum: ['png', 'jpeg'] },
                filename: { type: 'string' },
                waitMs: { type: 'number', minimum: 500, maximum: 30000 },
              },
            },
          },
          stopOnError: { type: 'boolean', default: false },
          defaultWaitMs: { type: 'number', minimum: 500, maximum: 30000, default: 8000 },
        },
        additionalProperties: false,
      },
      execute: (args) =>
        api.batchRender(
          (Array.isArray(args.jobs) ? args.jobs : []) as Parameters<TracedAutomationAPI['batchRender']>[0],
          {
            stopOnError: Boolean(args.stopOnError),
            defaultWaitMs: typeof args.defaultWaitMs === 'number' ? args.defaultWaitMs : undefined,
          }
        ),
    },
  ];

  for (const tool of tools) {
    try {
      mc.registerTool(tool, { signal: controller.signal });
      registeredNames.push(tool.name);
    } catch {
      // Ignore if host browser rejects duplicate or unsupported option
    }
  }

  return () => {
    controller.abort();
    if (typeof mc.unregisterTool === 'function') {
      for (const name of registeredNames) {
        try {
          mc.unregisterTool(name);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  };
}
