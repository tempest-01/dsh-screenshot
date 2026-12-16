/**
 * Real-Chromium component harness for client.js.
 *
 * Serves React 18 UMD, react-dom UMD, client.js and the browser harness from a
 * loopback HTTP server, opens the harness in headless Edge/Chrome, and waits
 * for the page to POST its JSON results to /__result. Requires local React UMD
 * builds + Edge/Chrome; skips cleanly (exit 0 with SKIP) when a prerequisite is
 * missing.
 */
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(HERE, '..');

const BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const REACT_UMD_CANDIDATES = [
  'D:\\software\\dsh\\deepseek-harness\\node_modules\\.pnpm\\react@18.3.1\\node_modules\\react\\umd\\react.development.js',
  'C:\\Users\\TEMPE\\.dsh\\profiles\\desktop\\node_modules\\react\\umd\\react.development.js',
  'C:\\Users\\TEMPE\\.dsh\\profiles\\node_modules\\react\\umd\\react.development.js',
];
const REACT_DOM_UMD_CANDIDATES = [
  'C:\\Users\\TEMPE\\.dsh\\profiles\\node_modules\\react-dom\\umd\\react-dom.development.js',
  'C:\\Users\\TEMPE\\.dsh\\profiles\\desktop\\node_modules\\react-dom\\umd\\react-dom.development.js',
];
const reactPath = REACT_UMD_CANDIDATES.find((candidate) => existsSync(candidate));
const reactDomPath = REACT_DOM_UMD_CANDIDATES.find((candidate) => existsSync(candidate));
const browser = BROWSERS.find((candidate) => existsSync(candidate));

if (!reactPath || !reactDomPath || !browser) {
  console.log('SKIP client harness: missing prerequisite', { react: Boolean(reactPath), reactDom: Boolean(reactDomPath), browser: Boolean(browser) });
  process.exit(0);
}

const dir = mkdtempSync(path.join(tmpdir(), 'dsh-shot-harness-'));
const profileDir = path.join(dir, 'profile');

// Whitelisted in-memory static files, keyed by request pathname.
const files = new Map();
files.set('/harness.html', '<!doctype html>\n<html><head><meta charset="utf-8"><title>dsh-screenshot harness</title></head>\n<body>\n<div id="root"></div>\n<pre id="out">pending</pre>\n<script src="react.development.js"></script>\n<script src="react-dom.development.js"></script>\n<script>window.__ModuleLoader__ = { load: function (record) { window.__loadedModule = record; } };</script>\n<script src="client.js"></script>\n<script src="client-harness-page.js"></script>\n</body></html>\n');
files.set('/react.development.js', readFileSync(reactPath, 'utf8'));
files.set('/react-dom.development.js', readFileSync(reactDomPath, 'utf8'));
files.set('/client.js', readFileSync(path.join(PLUGIN_DIR, 'client.js'), 'utf8'));
files.set('/client-harness-page.js', readFileSync(path.join(HERE, 'client-harness-page.js'), 'utf8'));

let resolveResult;
const resultPromise = new Promise((resolve) => { resolveResult = resolve; });

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (req.method === 'POST' && pathname === '/__result') {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      res.writeHead(204);
      res.end();
      resolveResult(Buffer.concat(chunks).toString('utf8'));
    });
    return;
  }
  if (req.method === 'GET' && files.has(pathname)) {
    const body = files.get(pathname);
    const type = pathname.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const pageUrl = `http://127.0.0.1:${port}/harness.html`;

let child = null;
let exitCode = 0;
try {
  const scaleArg = Number(process.env.DSH_HARNESS_SCALE);
  const forceScale = Number.isFinite(scaleArg) && scaleArg > 0 ? [`--force-device-scale-factor=${scaleArg}`] : [];
  child = spawn(browser, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update',
    ...forceScale,
    `--user-data-dir=${profileDir}`,
    pageUrl,
  ], { windowsHide: true, stdio: 'ignore' });

  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('client harness timed out after 60s')), 60_000);
  });
  let raw;
  try {
    raw = await Promise.race([resultPromise, timeout]);
  } finally {
    clearTimeout(timer);
  }
  let result;
  try {
    result = JSON.parse(raw);
  } catch (error) {
    console.error('invalid harness JSON:', String(raw).slice(0, 1200));
    exitCode = 1;
  }
  if (result) {
    console.log(JSON.stringify(result, null, 12));
    if (result.ok !== true) exitCode = 1;
  }
} catch (error) {
  console.error('client harness failed:', error && error.message ? error.message : error);
  exitCode = 1;
} finally {
  if (child && child.pid) {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* already exited */ }
  }
  try { server.close(); } catch { /* already closed */ }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  process.exit(exitCode);
}
