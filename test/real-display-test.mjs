/**
 * Real-machine display test (Windows): multi-monitor capture + per-monitor DPI.
 *
 * 1. Compiles and runs display-probe.cs (per-monitor bounds + effective DPI).
 * 2. Starts the plugin's real host routes via a loopback HTTP server.
 * 3. Shows one solid-colour topmost fixture form on every physical monitor.
 * 4. Captures the full virtual desktop through GET /api/dsh-screenshot/capture.
 * 5. Samples the captured PNG at each fixture's mapped virtual-desktop
 *    coordinates and verifies the expected colour (proves negative-origin
 *    secondary monitors are captured in place).
 * 6. Reports whether the physical monitors actually have mixed DPI scaling.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(HERE, '..');
const POWERSHELL = process.env.SystemRoot
  ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : 'powershell.exe';

if (process.platform !== 'win32') {
  console.log('SKIP real display test: Windows only');
  process.exit(0);
}

function cscPath() {
  const candidates = [
    path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function parseJsonLines(text) {
  return String(text).split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('{')).map((line) => JSON.parse(line));
}

const dir = mkdtempSync(path.join(tmpdir(), 'dsh-display-test-'));
const disposers = [];
let fixture = null;
let server = null;
let worker = null;

try {
  // ---- 1. per-monitor DPI probe -------------------------------------------
  const csc = cscPath();
  if (!csc) throw new Error('csc.exe not found');
  const probeExe = path.join(dir, 'display-probe.exe');
  const probeSrc = path.join(HERE, 'display-probe.cs');
  const probeArgs = ['/nologo', '/optimize+', `/out:${probeExe}`, probeSrc];
  const compileLog = execFileSync(csc, probeArgs, { windowsHide: true, encoding: 'utf8' });
  const probeLines = parseJsonLines(execFileSync(probeExe, [], { windowsHide: true, encoding: 'utf8' }));
  const monitors = probeLines.filter((row) => typeof row.monitor === 'number');
  const virtual = probeLines.find((row) => typeof row.virtualWidth === 'number');
  const scales = [...new Set(monitors.map((row) => row.scalePercent))];
  const mixedDpiPresent = scales.length > 1;

  // ---- 2. plugin routes ----------------------------------------------------
  const plugin = await import(`${pathToFileURL(path.join(PLUGIN_DIR, 'index.js')).href}?t=${Date.now()}`);
  const routes = new Map();
  const fakeCtx = {
    webServer: { register(route) { routes.set(route.path, route.handler); return () => { routes.delete(route.path); }; } },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); },
    get() { return undefined; },
  };
  plugin.apply(fakeCtx);
  worker = true;
  server = http.createServer((req, res) => {
    const handler = routes.get(req.url.split('?')[0]);
    if (handler) handler(req, res);
    else { res.statusCode = 404; res.end('not found'); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const request = (pathname) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'GET', path: pathname,
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
  await sleep(900); // eager prewarm

  // ---- 3. on-screen fixture windows ---------------------------------------
  const fixtureScript = path.join(HERE, 'display-fixture.ps1');
  fixture = spawn(POWERSHELL, [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
    '-File', fixtureScript, '-HoldMs', '25000',
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let fixtureOut = '';
  let fixtureErr = '';
  fixture.stderr.on('data', (chunk) => { if (fixtureErr.length < 8192) fixtureErr += String(chunk); });
  const fixtureReady = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('fixture ready timeout: ' + fixtureErr.slice(0, 300))), 12_000);
    fixture.stdout.on('data', (chunk) => {
      fixtureOut += String(chunk);
      const match = fixtureOut.match(/\{.*"ok":true.*\}/);
      if (match) {
        clearTimeout(timer);
        try { resolve(JSON.parse(match[0])); } catch (error) { reject(error); }
      }
    });
    fixture.on('error', (error) => { clearTimeout(timer); reject(error); });
    fixture.on('exit', (code) => { if (!fixtureOut.includes('"ok":true')) { clearTimeout(timer); reject(new Error(`fixture exited early (${code}): ${fixtureErr.slice(0, 300)}`)); } });
  });
  await sleep(550); // let the forms paint above the desktop

  // ---- 4. capture full virtual desktop ------------------------------------
  const startedAt = Date.now();
  const capture = await request('/api/dsh-screenshot/capture');
  const totalMs = Date.now() - startedAt;
  if (capture.status !== 200) throw new Error(`capture status ${capture.status}: ${capture.body.toString().slice(0, 300)}`);
  const pngPath = path.join(dir, 'virtual-desktop.png');
  writeFileSync(pngPath, capture.body);

  // ---- 5. sample expected fixture pixels ----------------------------------
  const points = [];
  const expects = [];
  for (const screen of fixtureReady.screens) {
    const centerX = screen.centerX - Number(capture.headers['x-capture-left']);
    const centerY = screen.centerY - Number(capture.headers['x-capture-top']);
    points.push({ x: centerX, y: centerY });
    expects.push({ monitor: screen.index, primary: screen.primary, label: 'center', expected: { r: screen.r, g: screen.g, b: screen.b }, screenX: screen.screenX });
    const cornerX = (screen.screenX + 180 + 24) - Number(capture.headers['x-capture-left']);
    const cornerY = (screen.screenY + 160 + 24) - Number(capture.headers['x-capture-top']);
    points.push({ x: cornerX, y: cornerY });
    expects.push({ monitor: screen.index, primary: screen.primary, label: 'topLeftInset', expected: { r: screen.r, g: screen.g, b: screen.b }, screenX: screen.screenX });
  }
  const pointsFile = path.join(dir, 'points.json');
  writeFileSync(pointsFile, JSON.stringify(points), 'utf8');
  const sampleRaw = execFileSync(POWERSHELL, [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(HERE, 'png-sample.ps1'), '-Path', pngPath, '-PointsFile', pointsFile,
  ], { windowsHide: true, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const sample = parseJsonLines(sampleRaw).find((row) => row.ok === true && Array.isArray(row.pixels));
  if (!sample) throw new Error('png sampler returned no result: ' + sampleRaw.slice(0, 300));

  const samples = expects.map((item, index) => {
    const actual = sample.pixels[index];
    const ok = actual && actual.inBounds === true
      && Math.abs(actual.r - item.expected.r) <= 10
      && Math.abs(actual.g - item.expected.g) <= 10
      && Math.abs(actual.b - item.expected.b) <= 10;
    return { ...item, pngX: points[index].x, pngY: points[index].y, actual: actual ? { r: actual.r, g: actual.g, b: actual.b, inBounds: actual.inBounds } : null, ok };
  });

  const width = capture.headers['x-capture-width'];
  const height = capture.headers['x-capture-height'];
  const left = capture.headers['x-capture-left'];
  const top = capture.headers['x-capture-top'];
  const dimensionsOk = Number(width) === Number(virtual.virtualWidth)
    && Number(height) === Number(virtual.virtualHeight)
    && Number(left) === Number(virtual.virtualLeft)
    && Number(top) === Number(virtual.virtualTop)
    && sample.width === Number(width) && sample.height === Number(height);
  const allSamplesOk = samples.every((item) => item.ok);

  const report = {
    ok: dimensionsOk && allSamplesOk,
    monitorCount: monitors.length,
    monitors: monitors.map((row) => ({ monitor: row.monitor, primary: row.primary, bounds: `${row.left},${row.top} ${row.width}x${row.height}`, dpi: `${row.dpiX}x${row.dpiY}`, scalePercent: row.scalePercent })),
    virtualDesktop: { left: virtual.virtualLeft, top: virtual.virtualTop, width: virtual.virtualWidth, height: virtual.virtualHeight },
    scalePercentList: scales,
    mixedDpiPresent,
    mixedDpiNote: mixedDpiPresent
      ? 'Physical mixed-DPI configuration detected; multi-monitor capture was exercised across differing scales.'
      : 'Both/all monitors currently run at the same scale (100%), so physical mixed-DPI could not be reproduced without changing OS display settings; per-monitor-v2 DPI awareness mode and DPR=1.5 client mapping are verified separately.',
    capture: {
      status: capture.status, totalMs, pngBytes: capture.body.length,
      headers: {
        width, height, left, top,
        captureMs: capture.headers['x-capture-ms'],
        copyMs: capture.headers['x-capture-copy-ms'],
        saveMs: capture.headers['x-capture-save-ms'],
        worker: capture.headers['x-capture-worker'],
        dpiMode: capture.headers['x-capture-dpi-mode'],
      },
    },
    pngSample: { width: sample.width, height: sample.height },
    dimensionsOk,
    allSamplesOk,
    samples,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} catch (error) {
  console.error('real display test failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
} finally {
  if (fixture && fixture.pid) {
    try { execFileSync('taskkill', ['/PID', String(fixture.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* already exited */ }
  }
  for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } }
  if (server) { try { server.close(); } catch { /* ignore */ } }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
}
