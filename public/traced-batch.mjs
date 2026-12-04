#!/usr/bin/env node
/**
 * Traced (留迹) — Zero-Dependency Standalone Headless Batch Poster Runner (v0.3.0)
 * Live copy: https://openqgis.github.io/Traced/traced-batch.mjs
 *
 * ZERO npm install required! Automatically uses installed Chrome / Edge / Chromium
 * via Chrome DevTools Protocol (CDP), or falls back to Playwright / Puppeteer if present.
 *
 * Usage:
 *   node traced-batch.mjs --jobs jobs.json --out ./output
 *   node traced-batch.mjs --photos ./my-photos --out ./output
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_URL = 'https://openqgis.github.io/Traced/#/map';
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const STATIC_MIMES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

function parseArgs(argv) {
  const opts = {
    jobs: null,
    photo: null,
    photos: null,
    out: './traced-output',
    url: null,
    dist: null,
    chrome: process.env.CHROME_PATH || null,
    style: 'auto',
    maxEdge: 2400,
    format: 'png',
    waitMs: 20000,
    headed: false,
    verbose: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--headed') opts.headed = true;
    else if (a === '--verbose') opts.verbose = true;
    else if (a === '--jobs' && argv[i + 1]) opts.jobs = argv[++i];
    else if (a === '--photo' && argv[i + 1]) opts.photo = argv[++i];
    else if (a === '--photos' && argv[i + 1]) opts.photos = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (a === '--dist' && argv[i + 1]) opts.dist = argv[++i];
    else if (a === '--chrome' && argv[i + 1]) opts.chrome = argv[++i];
    else if (a === '--style' && argv[i + 1]) opts.style = argv[++i].toLowerCase();
    else if (a === '--max-edge' && argv[i + 1]) opts.maxEdge = Number(argv[++i]) || 2400;
    else if (a === '--format' && argv[i + 1]) opts.format = argv[++i] === 'jpeg' ? 'jpeg' : 'png';
    else if (a === '--wait' && argv[i + 1]) opts.waitMs = Number(argv[++i]) || 20000;
  }
  return opts;
}

function printUsage() {
  console.log(`Traced Zero-Dependency Headless Batch Runner (v0.3.1)

Usage:
  node traced-batch.mjs --photo ./trip.jpg --out ./output
  node traced-batch.mjs --photos ./photos-dir --out ./output
  node traced-batch.mjs --jobs jobs.json --out ./output

Options:
  --photo <file>      Single local photo to render (auto-reads EXIF GPS & sky ink)
  --photos <dir>      Folder of local photos to turn into posters automatically
  --jobs <file>       JSON file containing an array of job objects (or { "jobs": [...] })
  --out <dir>         Output directory (default: ./traced-output)
  --dist <dir>        Local built dist/ directory to serve over 127.0.0.1 (auto-detected if present)
  --url <url>         Explicit Traced URL (overrides auto-detected local dist/; fallback: ${DEFAULT_URL})
  --chrome <path>     Optional Chrome/Edge executable path (auto-detected by default)
  --style <mode>      Map-frame style: auto (default) | all | cycle | sky | circle | sector | rect | full
  --max-edge <px>     Default output max edge 600..3840 (default: 2400)
  --format <png|jpeg> Default output format (default: png)
  --wait <ms>         Max ms to wait for map tiles per job (default: 20000)
  --headed            Show browser window instead of headless mode
  --verbose           Print browser console/exception logs to stderr
`);
}

async function resolveLocalDistDir(explicitDist) {
  const candidates = [];
  if (explicitDist) {
    candidates.push(path.resolve(process.cwd(), explicitDist));
  } else {
    candidates.push(
      path.resolve(SCRIPT_DIR, '..', 'dist'),
      path.resolve(process.cwd(), 'dist')
    );
  }
  for (const dir of candidates) {
    try {
      await fs.access(path.join(dir, 'index.html'));
      return dir;
    } catch {
      // Try next
    }
  }
  if (explicitDist) {
    throw new Error(`No index.html found in --dist directory: ${path.resolve(process.cwd(), explicitDist)}`);
  }
  return null;
}

async function startLocalDistServer(distDir) {
  const root = path.resolve(distDir);
  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname);
      if (relPath === '/' || relPath === '') relPath = '/index.html';
      const target = path.resolve(root, `.${relPath}`);
      if (!target.startsWith(root)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const data = await fs.readFile(target);
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': STATIC_MIMES[ext] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}/#/map`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function mimeForExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.avif') return 'image/avif';
  return 'image/jpeg';
}

async function resolveLocalFileToDataUrl(photoRef, baseDir) {
  if (!photoRef || typeof photoRef !== 'string') return undefined;
  if (/^(data:|blob:|https?:\/\/)/i.test(photoRef)) return photoRef;
  const fullPath = path.resolve(baseDir, photoRef);
  const buf = await fs.readFile(fullPath);
  return `data:${mimeForExt(fullPath)};base64,${buf.toString('base64')}`;
}

async function resolveLocalText(fileRef, baseDir) {
  if (!fileRef || typeof fileRef !== 'string') return undefined;
  const fullPath = path.resolve(baseDir, fileRef);
  return fs.readFile(fullPath, 'utf8');
}

function sanitizeFilename(name, fallback) {
  const clean = String(name || fallback)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim();
  return clean || fallback;
}

/* -------------------------------------------------------------------------- */
/* Minimal Zero-Dependency RFC 6455 WebSocket + Chrome DevTools Protocol      */
/* Works on Node.js 18 / 20 / 22+ without any npm packages                    */
/* -------------------------------------------------------------------------- */

function connectMinimalWs(wsUrl) {
  const u = new URL(wsUrl);
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const req = http.request({
      host: u.hostname,
      port: Number(u.port) || 80,
      path: `${u.pathname}${u.search}`,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': key,
        'Sec-WebSocket-Version': '13',
      },
    });

    req.on('error', reject);
    req.on('upgrade', (_res, socket, head) => {
      let buffer = head?.length ? Buffer.from(head) : Buffer.alloc(0);
      let fragChunks = [];
      const listeners = new Set();

      const writeFrame = (opcode, payloadBuf) => {
        const len = payloadBuf.length;
        const mask = crypto.randomBytes(4);
        let header;
        if (len < 126) {
          header = Buffer.alloc(2);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | len;
        } else if (len < 65536) {
          header = Buffer.alloc(4);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | 126;
          header.writeUInt16BE(len, 2);
        } else {
          header = Buffer.alloc(10);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | 127;
          header.writeBigUInt64BE(BigInt(len), 2);
        }
        const masked = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i += 1) {
          masked[i] = payloadBuf[i] ^ mask[i & 3];
        }
        socket.write(Buffer.concat([header, mask, masked]));
      };

      const drain = () => {
        while (buffer.length >= 2) {
          const b0 = buffer[0];
          const b1 = buffer[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let payloadLen = b1 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (buffer.length < 4) return;
            payloadLen = buffer.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (buffer.length < 10) return;
            payloadLen = Number(buffer.readBigUInt64BE(2));
            offset = 10;
          }
          const maskOffset = offset;
          if (masked) offset += 4;
          if (buffer.length < offset + payloadLen) return;

          const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
          if (masked) {
            for (let i = 0; i < payloadLen; i += 1) {
              payload[i] ^= buffer[maskOffset + (i & 3)];
            }
          }
          buffer = buffer.subarray(offset + payloadLen);

          if (opcode === 0x8) {
            socket.end();
            return;
          }
          if (opcode === 0x9) {
            writeFrame(0x0a, payload);
            continue;
          }
          if (opcode === 0x0a) continue;

          if (opcode === 0x1 || opcode === 0x0) {
            fragChunks.push(payload);
            if (fin) {
              const text = Buffer.concat(fragChunks).toString('utf8');
              fragChunks = [];
              for (const fn of listeners) fn(text);
            }
          }
        }
      };

      socket.on('error', () => {
        // Ignore ECONNRESET when Chrome process is terminated on close()
      });

      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        drain();
      });

      resolve({
        send(text) {
          writeFrame(0x1, Buffer.from(text, 'utf8'));
        },
        onMessage(fn) {
          listeners.add(fn);
        },
        close() {
          try {
            writeFrame(0x8, Buffer.alloc(0));
            socket.end();
          } catch {
            // Ignore
          }
        },
      });
    });

    req.end();
  });
}

async function findSystemBrowser(customPath) {
  const candidates = [];
  if (customPath) candidates.push(customPath);

  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LocalAppData || '';
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      local ? path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    );
  }

  for (const p of candidates) {
    if (!p) continue;
    try {
      await fs.access(p);
      return p;
    } catch {
      // Try next
    }
  }
  return null;
}

async function launchDirectCdp(opts) {
  const bin = await findSystemBrowser(opts.chrome);
  if (!bin) return null;

  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'traced-cdp-'));
  const args = [
    ...(opts.headed ? [] : ['--headless=new']),
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--window-size=1280,900',
    'about:blank',
  ];

  const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools endpoint')), 20000);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (code ${code}): ${stderrBuf.slice(-300)}`));
    });
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });

  // Get first page target WS endpoint from HTTP JSON list
  const httpBase = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');
  const listRes = await fetch(`${httpBase}/json/list`);
  const targets = await listRes.json();
  let pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!pageTarget) {
    const newRes = await fetch(`${httpBase}/json/new?about:blank`, { method: 'PUT' });
    pageTarget = await newRes.json();
  }

  const ws = await connectMinimalWs(pageTarget.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  ws.onMessage((raw) => {
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (opts.verbose && msg.method === 'Runtime.consoleAPICalled') {
      const text = (msg.params?.args || [])
        .map((a) => a.value ?? a.description ?? '')
        .join(' ');
      console.error(`[browser:${msg.params?.type}] ${text}`);
    } else if (opts.verbose && msg.method === 'Runtime.exceptionThrown') {
      const desc =
        msg.params?.exceptionDetails?.exception?.description ||
        msg.params?.exceptionDetails?.text ||
        '';
      console.error(`[browser:exception] ${desc}`);
    }
  });

  const cdp = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  return {
    kind: `cdp (${path.basename(bin)})`,
    async goto(url) {
      await cdp('Page.navigate', { url });
    },
    async evaluate(fnSource, arg) {
      const expression = `(${fnSource})(${JSON.stringify(arg)})`;
      const res = await cdp('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result?.value;
    },
    async waitForApi(timeoutMs = 30000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          const ok = await this.evaluate('() => Boolean(window.__TRACED_API__?.batchRender)', null);
          if (ok) return;
        } catch {
          // Page still navigating
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error('Timed out waiting for window.__TRACED_API__.batchRender on page');
    },
    async close() {
      ws.close();
      try {
        proc.kill();
      } catch {
        // Ignore
      }
      await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

async function launchFallbackDriver(opts) {
  const launchArgs = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
  ];
  for (const modName of ['playwright', 'playwright-core']) {
    try {
      const pw = await import(modName);
      const chromium = pw.chromium ?? pw.default?.chromium;
      if (!chromium) continue;
      const browser = await chromium.launch({ headless: !opts.headed, args: launchArgs });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      return {
        kind: modName,
        goto: (url) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }),
        evaluate: (fnSource, arg) => page.evaluate(`(${fnSource})(${JSON.stringify(arg)})`),
        waitForApi: (ms = 30000) =>
          page.waitForFunction(() => Boolean(window.__TRACED_API__?.batchRender), { timeout: ms }),
        close: () => browser.close(),
      };
    } catch {
      // Try next
    }
  }
  throw new Error(
    'Could not find Chrome/Edge locally and neither playwright nor playwright-core is installed.\n' +
      'Pass --chrome /path/to/chrome or install playwright-core.'
  );
}

const STYLE_CYCLE = ['sky', 'circle', 'sector', 'rect'];

function expandPhotoJobs(baseJobs, styleOpt, format) {
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  if (styleOpt === 'all') {
    const out = [];
    for (const base of baseJobs) {
      const stem = path.parse(base.filename || base.photoName || 'poster').name;
      for (const preset of STYLE_CYCLE) {
        out.push({
          ...base,
          style: preset,
          filename: `${stem}-${preset}.${ext}`,
        });
      }
    }
    return out;
  }
  if (styleOpt === 'cycle') {
    return baseJobs.map((base, idx) => ({
      ...base,
      style: STYLE_CYCLE[idx % STYLE_CYCLE.length],
    }));
  }
  return baseJobs.map((base) => ({
    ...base,
    style: base.style ?? styleOpt,
  }));
}

async function loadJobs(opts) {
  if (opts.jobs) {
    const jobsPath = path.resolve(process.cwd(), opts.jobs);
    const baseDir = path.dirname(jobsPath);
    const raw = JSON.parse(await fs.readFile(jobsPath, 'utf8'));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.jobs) ? raw.jobs : null;
    if (!list) {
      throw new Error('jobs JSON must be an array or an object with a "jobs" array');
    }
    const prepared = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = { ...list[i] };
      if (item.photo) {
        item.photoName = item.photoName || path.basename(item.photo);
        item.photo = await resolveLocalFileToDataUrl(item.photo, baseDir);
      }
      if (item.kmlFile && !item.kmlText) {
        item.kmlFileName = item.kmlFileName || path.basename(item.kmlFile);
        item.kmlText = await resolveLocalText(item.kmlFile, baseDir);
        delete item.kmlFile;
      }
      prepared.push({
        maxEdge: opts.maxEdge,
        format: opts.format,
        waitMs: opts.waitMs,
        ...item,
      });
    }
    return prepared;
  }

  if (opts.photo) {
    const fullPath = path.resolve(process.cwd(), opts.photo);
    const file = path.basename(fullPath);
    const stem = path.parse(file).name;
    const baseJobs = [
      {
        mode: 'map',
        photo: await resolveLocalFileToDataUrl(fullPath, process.cwd()),
        photoName: file,
        maxEdge: opts.maxEdge,
        format: opts.format,
        waitMs: opts.waitMs,
        filename: `${stem}.${opts.format === 'jpeg' ? 'jpg' : 'png'}`,
      },
    ];
    return expandPhotoJobs(baseJobs, opts.style, opts.format);
  }

  if (opts.photos) {
    const photosDir = path.resolve(process.cwd(), opts.photos);
    const entries = await fs.readdir(photosDir, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort();
    if (files.length === 0) {
      throw new Error(`No supported images found in ${photosDir}`);
    }
    const baseJobs = [];
    for (const file of files) {
      const stem = path.parse(file).name;
      baseJobs.push({
        mode: 'map',
        photo: await resolveLocalFileToDataUrl(file, photosDir),
        photoName: file,
        maxEdge: opts.maxEdge,
        format: opts.format,
        waitMs: opts.waitMs,
        filename: `${stem}.${opts.format === 'jpeg' ? 'jpg' : 'png'}`,
      });
    }
    return expandPhotoJobs(baseJobs, opts.style, opts.format);
  }

  return null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.jobs && !opts.photo && !opts.photos)) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  const jobs = await loadJobs(opts);
  const outDir = path.resolve(process.cwd(), opts.out);
  await fs.mkdir(outDir, { recursive: true });

  let localServer = null;
  let targetUrl = opts.url;
  if (!targetUrl) {
    const localDist = await resolveLocalDistDir(opts.dist);
    if (localDist) {
      localServer = await startLocalDistServer(localDist);
      targetUrl = localServer.url;
      console.error(`[traced-batch] Serving local dist (${localDist}) at ${targetUrl}`);
    } else {
      targetUrl = DEFAULT_URL;
    }
  }

  console.error(`[traced-batch] Launching headless browser for ${jobs.length} job(s)...`);
  const driver = (await launchDirectCdp(opts)) ?? (await launchFallbackDriver(opts));
  console.error(`[traced-batch] Driver: ${driver.kind}`);

  try {
    console.error(`[traced-batch] Loading ${targetUrl}`);
    await driver.goto(targetUrl);
    await driver.waitForApi(30000);

    const summary = { total: jobs.length, succeeded: 0, failed: 0, outputs: [] };

    for (let i = 0; i < jobs.length; i += 1) {
      const job = jobs[i];
      const t0 = Date.now();
      console.error(
        `[traced-batch] (${i + 1}/${jobs.length}) Rendering ${job.filename || job.query || job.hud?.title || `item-${i + 1}`}...`
      );

      const batchOut = await driver.evaluate(
        'async (singleJob) => window.__TRACED_API__.batchRender([singleJob])',
        job
      );
      const item = batchOut?.results?.[0];
      if (!item || !item.ok || !item.dataUrl) {
        summary.failed += 1;
        const errMsg = item?.error || 'Unknown render error';
        console.error(`[traced-batch]   FAILED: ${errMsg}`);
        summary.outputs.push({ index: i, ok: false, error: errMsg });
        continue;
      }

      const ext = job.format === 'jpeg' ? 'jpg' : 'png';
      const rawName = sanitizeFilename(item.filename, `traced-${String(i + 1).padStart(2, '0')}.${ext}`);
      const finalName = path.extname(rawName) ? rawName : `${rawName}.${ext}`;
      const outPath = path.join(outDir, finalName);

      const base64 = item.dataUrl.slice(item.dataUrl.indexOf(',') + 1);
      await fs.writeFile(outPath, Buffer.from(base64, 'base64'));

      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      const styleNote = item.appliedStyle ? `, style=${item.appliedStyle}` : '';
      console.error(`[traced-batch]   OK -> ${outPath} (${item.width}x${item.height}, ${elapsed}s${styleNote})`);
      summary.succeeded += 1;
      summary.outputs.push({
        index: i,
        ok: true,
        path: outPath,
        width: item.width,
        height: item.height,
        ...(item.appliedStyle ? { style: item.appliedStyle } : {}),
        elapsedSec: Number(elapsed),
      });
    }

    console.log(JSON.stringify(summary, null, 2));
    if (summary.failed > 0) process.exitCode = 1;
  } finally {
    await driver.close();
    if (localServer) await localServer.close();
  }
}

main().catch((err) => {
  console.error(`[traced-batch] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
