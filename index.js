/**
 * Host half of the DSH screenshot plugin.
 *
 * Registers loopback-only HTTP routes:
 *   GET  /api/dsh-screenshot/capture   → full virtual desktop PNG (Windows)
 *   GET  /api/dsh-screenshot/health    → capability/version probe
 *   GET  /api/dsh-screenshot/settings  → persisted feature switches
 *   PUT  /api/dsh-screenshot/settings  → update feature switches (validated)
 *
 * Capture uses a persistent PowerShell worker (capture-worker.ps1) that loads
 * WinForms/GDI+ and compiles the DPI-awareness helper once, then serves later
 * capture commands over stdin/stdout. A one-shot capture.ps1 remains as the
 * fallback when the worker cannot start. Region selection, annotations and
 * cropping happen in the browser half (client.js) on the captured bitmap, so
 * the host capture route never accepts caller-chosen coordinates.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAPTURE_PATH,
  DEFAULT_SETTINGS,
  DOMAIN_SPEC,
  HEALTH_PATH,
  MAX_SETTINGS_BODY_BYTES,
  SETTINGS_PATH,
  STALE_CAPTURE_MAX_AGE_MS,
  TEMP_FILE_PREFIX,
  VERSION,
  isLocalOnlyRequest,
  isPlainObject,
  isPngBytes,
  isStaleCaptureFile,
  parseCaptureMeta,
  parseSettings,
  sanitizeSettingsPatch,
} from './logic.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAPTURE_SCRIPT = path.join(HERE, 'capture.ps1');
const CAPTURE_WORKER_SCRIPT = path.join(HERE, 'capture-worker.ps1');
const CAPTURE_TIMEOUT_MS = 15_000;
const WORKER_READY_TIMEOUT_MS = 20_000;
const WORKER_IDLE_MS = 20 * 60 * 1000;
const WINDOWS_POWERSHELL = process.env.SystemRoot
  ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : 'powershell.exe';

export const name = 'dsh-screenshot';
export const inject = ['webServer'];

class CaptureError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  if (!res || res.headersSent || res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  for (const [header, value] of Object.entries(extraHeaders)) res.setHeader(header, value);
  res.end(JSON.stringify(payload));
}

function failure(status, code, message) {
  return { ok: false, error: { code, message } };
}

function resolveTempDir() {
  const candidates = [
    process.env.TEMP,
    process.env.TMP,
    (() => { try { return os.tmpdir(); } catch { return undefined; } })(),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp') : undefined,
    (() => { try { return path.join(os.homedir(), 'AppData', 'Local', 'Temp'); } catch { return undefined; } })(),
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.trim() === '') continue;
    if (existsSync(candidate)) return candidate;
  }
  return os.homedir();
}

function powershellExecutable() {
  return existsSync(WINDOWS_POWERSHELL) ? WINDOWS_POWERSHELL : 'powershell.exe';
}

// ---------------------------------------------------------- persistent worker

/**
 * One long-lived PowerShell process. Startup cost (process + Add-Type compile +
 * WinForms/GDI+ load) is paid once; each capture is one JSON line in and one
 * JSON line out. The worker is killed on abort/timeout/plugin teardown and
 * re-spawned lazily on the next capture.
 */
function createCaptureWorker() {
  const state = {
    child: null,
    ready: null,
    resolveReady: null,
    rejectReady: null,
    readyTimer: null,
    pending: new Map(),
    seq: 0,
    buffer: '',
    stderr: '',
    lastUsed: Date.now(),
    idleTimer: null,
  };

  function clearReadyTimer() {
    if (state.readyTimer !== null) {
      clearTimeout(state.readyTimer);
      state.readyTimer = null;
    }
  }

  function clearIdleTimer() {
    if (state.idleTimer !== null) {
      clearTimeout(state.idleTimer);
      state.idleTimer = null;
    }
  }

  function rejectPending(error) {
    for (const pending of state.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    state.pending.clear();
  }

  function stop() {
    clearIdleTimer();
    const child = state.child;
    if (!child) return;
    try { child.kill(); } catch { /* already gone */ }
  }

  function scheduleIdle() {
    clearIdleTimer();
    state.idleTimer = setTimeout(() => {
      state.idleTimer = null;
      if (state.pending.size === 0 && Date.now() - state.lastUsed >= WORKER_IDLE_MS) {
        stop();
      } else if (state.child) {
        scheduleIdle();
      }
    }, WORKER_IDLE_MS);
    state.idleTimer.unref?.();
  }

  function handleLine(rawLine, child) {
    if (state.child !== child) return;
    const line = rawLine.trim();
    if (line === '') return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return; // Ignore any stray non-JSON line from PowerShell.
    }
    if (message !== null && typeof message === 'object' && message.ready === true) {
      clearReadyTimer();
      const resolveReady = state.resolveReady;
      state.resolveReady = null;
      state.rejectReady = null;
      if (resolveReady) {
        resolveReady({
          width: Number(message.width) || 0,
          height: Number(message.height) || 0,
          left: Number(message.left) || 0,
          top: Number(message.top) || 0,
          dpiMode: typeof message.dpiMode === 'string' ? message.dpiMode : '',
          initMs: Number(message.initMs) || 0,
        });
      }
      return;
    }
    if (message !== null && typeof message === 'object' && message.ready === false) {
      clearReadyTimer();
      const rejectReady = state.rejectReady;
      state.resolveReady = null;
      state.rejectReady = null;
      if (rejectReady) {
        rejectReady(new CaptureError(500, 'worker_init_failed', typeof message.error === 'string' && message.error ? message.error : '截图进程初始化失败。'));
      }
      try { child.kill(); } catch { /* already gone */ }
      return;
    }
    if (message !== null && typeof message === 'object' && typeof message.id === 'number') {
      const pending = state.pending.get(message.id);
      if (!pending) return;
      state.pending.delete(message.id);
      clearTimeout(pending.timer);
      state.lastUsed = Date.now();
      if (message.ok === true) {
        pending.resolve(message);
      } else {
        pending.reject(new CaptureError(500, 'capture_failed', typeof message.error === 'string' && message.error ? message.error : '屏幕捕获失败。'));
      }
    }
  }

  function onChildGone(child, error) {
    if (state.child !== child) return;
    state.child = null;
    clearIdleTimer();
    clearReadyTimer();
    const rejectReady = state.rejectReady;
    state.resolveReady = null;
    state.rejectReady = null;
    state.ready = null;
    if (rejectReady) rejectReady(error);
    rejectPending(error);
    state.buffer = '';
  }

  function spawnWorker() {
    const child = spawn(powershellExecutable(), [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
      '-File', CAPTURE_WORKER_SCRIPT,
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    state.child = child;
    state.buffer = '';
    state.stderr = '';
    state.ready = new Promise((resolve, reject) => {
      state.resolveReady = resolve;
      state.rejectReady = reject;
    });
    state.readyTimer = setTimeout(() => {
      state.readyTimer = null;
      const rejectReady = state.rejectReady;
      state.resolveReady = null;
      state.rejectReady = null;
      try { child.kill(); } catch { /* already gone */ }
      if (rejectReady) rejectReady(new CaptureError(504, 'worker_timeout', '截图进程启动超时。'));
    }, WORKER_READY_TIMEOUT_MS);
    state.readyTimer.unref?.();

    child.stdout.setEncoding?.('utf8');
    child.stdout.on('data', (chunk) => {
      state.buffer += String(chunk);
      let index;
      while ((index = state.buffer.indexOf('\n')) >= 0) {
        const line = state.buffer.slice(0, index).replace(/\r$/, '');
        state.buffer = state.buffer.slice(index + 1);
        handleLine(line, child);
      }
    });
    child.stderr.on('data', (chunk) => {
      if (state.stderr.length < 32_768) state.stderr += String(chunk);
    });
    child.on('error', (error) => {
      onChildGone(child, new CaptureError(500, 'spawn_failed', `无法启动截图进程：${error.message}`));
    });
    child.on('close', (code) => {
      const detail = state.stderr.trim();
      onChildGone(child, new CaptureError(500, 'worker_exited', `截图进程已退出（退出码 ${code}）${detail ? `：${detail.slice(0, 300)}` : '。'}`));
    });
    return state.ready;
  }

  function ensureReady() {
    if (state.child && state.ready) return state.ready;
    return spawnWorker();
  }

  function init() {
    return ensureReady();
  }

  function capture(outFile, signal, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new CaptureError(499, 'cancelled', '截图已取消。'));
        return;
      }
      ensureReady().then(() => {
        if (signal?.aborted) {
          reject(new CaptureError(499, 'cancelled', '截图已取消。'));
          return;
        }
        const child = state.child;
        if (!child || !child.stdin || child.stdin.destroyed) {
          reject(new CaptureError(500, 'worker_exited', '截图进程不可用。'));
          return;
        }
        const id = ++state.seq;
        let settled = false;
        const pending = { resolve: null, reject: null, timer: null };
        const cleanup = () => {
          clearTimeout(pending.timer);
          state.pending.delete(id);
          if (signal) signal.removeEventListener('abort', onAbort);
        };
        const finishResolve = (message) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(message);
        };
        const finishReject = (error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error);
        };
        const onAbort = () => {
          try { child.kill(); } catch { /* already gone */ }
          finishReject(new CaptureError(499, 'cancelled', '截图已取消。'));
        };
        pending.resolve = finishResolve;
        pending.reject = finishReject;
        pending.timer = setTimeout(() => {
          try { child.kill(); } catch { /* already gone */ }
          finishReject(new CaptureError(504, 'capture_timeout', '屏幕捕获超时，请重试。'));
        }, timeoutMs);
        pending.timer.unref?.();
        state.pending.set(id, pending);
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        state.lastUsed = Date.now();
        scheduleIdle();
        try {
          child.stdin.write(`${JSON.stringify({ id, out: outFile })}\n`);
        } catch (error) {
          try { child.kill(); } catch { /* already gone */ }
          finishReject(new CaptureError(500, 'worker_exited', `截图进程不可用：${error.message}`));
        }
      }, (error) => reject(error));
    });
  }

  function info() {
    return { running: state.child !== null, pending: state.pending.size, lastUsed: state.lastUsed };
  }

  return { init, capture, stop, info };
}

// ------------------------------------------------------------ one-shot fallback

function runPowerShell(outFile, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CaptureError(499, 'cancelled', '截图已取消。'));
      return;
    }
    let child;
    try {
      child = spawn(powershellExecutable(), [
        '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
        '-File', CAPTURE_SCRIPT, '-OutFile', outFile,
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      reject(new CaptureError(500, 'spawn_failed', `无法启动 PowerShell：${error instanceof Error ? error.message : String(error)}`));
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const finishReject = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => {
      try { child.kill(); } catch { /* already gone */ }
      finishReject(new CaptureError(499, 'cancelled', '截图已取消。'));
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* already gone */ }
      finishReject(new CaptureError(504, 'capture_timeout', '屏幕捕获超时，请重试。'));
    }, CAPTURE_TIMEOUT_MS);
    timer.unref?.();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (chunk) => { if (stdout.length < 32_768) stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { if (stderr.length < 32_768) stderr += String(chunk); });
    child.on('error', (error) => {
      finishReject(new CaptureError(500, 'spawn_failed', `无法启动 PowerShell：${error.message}`));
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ stdout, stderr, code });
    });
  });
}

async function performCapture(signal, worker) {
  if (process.platform !== 'win32') {
    throw new CaptureError(501, 'unsupported_platform', '当前系统不支持桌面截图（仅 Windows 可用）。');
  }
  if (!existsSync(CAPTURE_SCRIPT)) {
    throw new CaptureError(500, 'missing_script', '截图脚本 capture.ps1 缺失。');
  }
  if (signal?.aborted) throw new CaptureError(499, 'cancelled', '截图已取消。');
  const outFile = path.join(resolveTempDir(), `dsh-screenshot-${randomUUID()}.png`);
  const startedAt = Date.now();
  try {
    let meta = null;
    let captureMode = 'worker';
    if (worker && existsSync(CAPTURE_WORKER_SCRIPT)) {
      try {
        const response = await worker.capture(outFile, signal, CAPTURE_TIMEOUT_MS);
        meta = {
          ok: true,
          width: Number(response.width) || 0,
          height: Number(response.height) || 0,
          left: Number(response.left) || 0,
          top: Number(response.top) || 0,
          copyMs: Number(response.copyMs) || 0,
          saveMs: Number(response.saveMs) || 0,
          dpiMode: typeof response.dpiMode === 'string' ? response.dpiMode : '',
        };
      } catch (error) {
        if (error instanceof CaptureError && (error.status === 499 || error.code === 'capture_failed')) throw error;
        if (signal?.aborted) throw new CaptureError(499, 'cancelled', '截图已取消。');
        captureMode = 'fallback';
        console.warn(`[dsh-screenshot] persistent worker failed, falling back to one-shot: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      captureMode = 'one-shot';
    }
    if (meta === null) {
      const { stdout, stderr, code } = await runPowerShell(outFile, signal);
      meta = parseCaptureMeta(stdout);
      if (meta === null) {
        throw new CaptureError(500, 'capture_failed', String(stderr || '').trim() || `截图进程未返回结果（退出码 ${code}）。`);
      }
      if (meta.ok !== true) {
        throw new CaptureError(500, 'capture_failed', typeof meta.error === 'string' && meta.error !== '' ? meta.error : '屏幕捕获失败。');
      }
    }
    let bytes;
    try {
      bytes = await readFile(outFile);
    } catch {
      throw new CaptureError(500, 'capture_failed', '截图文件未能写入。');
    }
    if (!isPngBytes(bytes)) {
      throw new CaptureError(500, 'capture_failed', '截图文件不是有效的 PNG。');
    }
    return {
      bytes,
      meta: {
        width: Number(meta.width) || 0,
        height: Number(meta.height) || 0,
        left: Number(meta.left) || 0,
        top: Number(meta.top) || 0,
        elapsedMs: Date.now() - startedAt,
        copyMs: Number.isFinite(Number(meta.copyMs)) ? Number(meta.copyMs) : undefined,
        saveMs: Number.isFinite(Number(meta.saveMs)) ? Number(meta.saveMs) : undefined,
        dpiMode: typeof meta.dpiMode === 'string' ? meta.dpiMode : undefined,
        worker: captureMode,
      },
    };
  } finally {
    await unlink(outFile).catch(() => {});
  }
}

// One capture at a time; concurrent clicks queue instead of racing. A queued
// request aborted while waiting is rejected before spawning anything.
let captureChain = Promise.resolve();
function captureScreen(signal, worker) {
  const task = async () => {
    if (signal?.aborted) throw new CaptureError(499, 'cancelled', '截图已取消。');
    return performCapture(signal, worker);
  };
  const run = captureChain.then(task, task);
  captureChain = run.then(() => undefined, () => undefined);
  return run;
}

/** Best-effort cleanup of captures a crashed/interrupted caller left behind. */
async function cleanupStaleCaptures(now = Date.now()) {
  let removed = 0;
  try {
    const dir = resolveTempDir();
    const names = await readdir(dir);
    for (const fileName of names) {
      if (!fileName.startsWith(TEMP_FILE_PREFIX) || !fileName.toLowerCase().endsWith('.png')) continue;
      const full = path.join(dir, fileName);
      try {
        const info = await stat(full);
        if (!info.isFile()) continue;
        if (!isStaleCaptureFile(fileName, info.mtimeMs, now, STALE_CAPTURE_MAX_AGE_MS)) continue;
        await unlink(full);
        removed += 1;
      } catch {
        // A file disappearing concurrently is fine; keep scanning.
      }
    }
  } catch {
    // Temp directory unreadable: nothing to clean.
  }
  return removed;
}

async function readJsonBody(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) throw new CaptureError(413, 'payload_too_large', '请求内容过大。');
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (text === '') throw new CaptureError(400, 'empty_body', '请求内容不能为空。');
  try {
    return JSON.parse(text);
  } catch {
    throw new CaptureError(400, 'invalid_json', '请求内容不是合法的 JSON。');
  }
}

export function apply(ctx) {
  const webServer = ctx.webServer ?? (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined);
  if (!webServer || typeof webServer.register !== 'function') {
    console.warn('[dsh-screenshot] webServer service is unavailable; capture route not registered');
    return;
  }

  // ---- persistent capture worker lifecycle ----
  const worker = createCaptureWorker();
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      if (process.platform === 'win32' && existsSync(CAPTURE_WORKER_SCRIPT)) {
        worker.init().then((info) => {
          console.log(`[dsh-screenshot] capture worker ready (${info.width}x${info.height}, dpi ${info.dpiMode || 'unknown'}, init ${info.initMs}ms)`);
        }).catch((error) => {
          console.warn(`[dsh-screenshot] capture worker prewarm failed: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
      return () => { worker.stop(); };
    }, 'dsh-screenshot: capture worker');
  }

  // ---- settings persistence (DSH storage domain, with in-memory fallback) ----
  const memorySettings = { ...DEFAULT_SETTINGS };
  let settingsDomain = null;
  let storageWarning = '';
  let settingsChain = Promise.resolve();
  const storageDomain = typeof ctx.get === 'function' ? ctx.get('storageDomain') : undefined;
  if (storageDomain && typeof storageDomain.open === 'function') {
    try {
      Promise.resolve(storageDomain.open(DOMAIN_SPEC)).then((domain) => {
        if (domain) settingsDomain = domain;
      }).catch((error) => {
        storageWarning = error instanceof Error ? error.message : String(error);
        console.warn(`[dsh-screenshot] settings storage unavailable, using memory defaults: ${storageWarning}`);
      });
    } catch (error) {
      storageWarning = error instanceof Error ? error.message : String(error);
      console.warn(`[dsh-screenshot] settings storage unavailable, using memory defaults: ${storageWarning}`);
    }
  }
  ctx.effect(() => () => {
    const domain = settingsDomain;
    settingsDomain = null;
    if (domain && typeof domain.close === 'function') {
      try {
        const closing = domain.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch {
        // Storage facility closes leftovers during teardown.
      }
    }
  }, 'dsh-screenshot: settings storage close');

  function readSettingsSync() {
    if (settingsDomain) {
      try {
        return parseSettings(settingsDomain.global.get());
      } catch {
        // Fall through to the in-memory mirror.
      }
    }
    return { ...memorySettings };
  }

  function updateSettings(patch) {
    const task = async () => {
      const current = readSettingsSync();
      const next = parseSettings({ ...current, ...patch });
      if (settingsDomain) {
        await settingsDomain.global.set(next);
      }
      Object.assign(memorySettings, next);
      return next;
    };
    const run = settingsChain.then(task, task);
    settingsChain = run.then(() => undefined, () => undefined);
    return run;
  }

  // Cleanup old temp captures once per activation; never blocks plugin startup.
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      cleanupStaleCaptures().then((removed) => {
        if (removed > 0) console.log(`[dsh-screenshot] removed ${removed} stale temp capture(s)`);
      }).catch(() => {});
      return undefined;
    }, 'dsh-screenshot: stale temp cleanup');
  }

  const wrap = (label, allowedMethods, run) => async (req, res) => {
    try {
      if (!isLocalOnlyRequest(req)) {
        sendJson(res, 403, failure(403, 'forbidden', '截图接口仅接受本机同源请求。'));
        return;
      }
      if (!allowedMethods.includes(req.method)) {
        res.setHeader?.('allow', allowedMethods.join(', '));
        sendJson(res, 405, failure(405, 'method_not_allowed', `此接口仅支持 ${allowedMethods.join(' / ')} 请求。`));
        return;
      }
      await run(req, res);
    } catch (error) {
      const failureError = error instanceof CaptureError
        ? error
        : new CaptureError(500, 'internal_error', error instanceof Error ? error.message : String(error));
      if (failureError.code === 'cancelled') return;
      if (failureError.status >= 500) console.error(`[dsh-screenshot] ${label} failed: ${failureError.message}`);
      if (!res.headersSent && !res.writableEnded && !res.destroyed) {
        sendJson(res, failureError.status, failure(failureError.status, failureError.code, failureError.message));
      } else {
        try { res.end(); } catch { /* connection already gone */ }
      }
    }
  };

  ctx.effect(() => {
    const disposers = [
      webServer.register({
        kind: 'exact',
        path: CAPTURE_PATH,
        handler: wrap('capture', ['GET'], async (req, res) => {
          const controller = new AbortController();
          const onClose = () => {
            if (!res.writableEnded) controller.abort();
          };
          res.on?.('close', onClose);
          try {
            const result = await captureScreen(controller.signal, worker);
            if (controller.signal.aborted) return;
            const headers = {
              'content-type': 'image/png',
              'content-length': String(result.bytes.length),
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff',
              'x-capture-width': String(result.meta.width),
              'x-capture-height': String(result.meta.height),
              'x-capture-left': String(result.meta.left),
              'x-capture-top': String(result.meta.top),
              'x-capture-ms': String(result.meta.elapsedMs),
              'x-capture-worker': result.meta.worker || 'unknown',
            };
            if (result.meta.copyMs !== undefined) headers['x-capture-copy-ms'] = String(result.meta.copyMs);
            if (result.meta.saveMs !== undefined) headers['x-capture-save-ms'] = String(result.meta.saveMs);
            if (result.meta.dpiMode) headers['x-capture-dpi-mode'] = result.meta.dpiMode;
            res.writeHead(200, headers);
            res.end(result.bytes);
          } finally {
            res.off?.('close', onClose);
          }
        }),
      }),
      webServer.register({
        kind: 'exact',
        path: HEALTH_PATH,
        handler: wrap('health', ['GET'], async (_req, res) => {
          sendJson(res, 200, {
            ok: true,
            name,
            version: VERSION,
            platform: process.platform,
            captureSupported: process.platform === 'win32',
            scriptReady: existsSync(CAPTURE_SCRIPT),
            workerReady: existsSync(CAPTURE_WORKER_SCRIPT),
            worker: worker.info(),
            settingsSupported: true,
          });
        }),
      }),
      webServer.register({
        kind: 'exact',
        path: SETTINGS_PATH,
        handler: wrap('settings', ['GET', 'PUT'], async (req, res) => {
          if (req.method === 'GET') {
            sendJson(res, 200, { ok: true, settings: readSettingsSync() });
            return;
          }
          let body;
          try {
            body = await readJsonBody(req, MAX_SETTINGS_BODY_BYTES);
          } catch (error) {
            if (error instanceof CaptureError) throw error;
            throw new CaptureError(400, 'invalid_json', '请求内容不是合法的 JSON。');
          }
          if (!isPlainObject(body)) throw new CaptureError(400, 'invalid_settings', '设置内容格式不正确。');
          let patch;
          try {
            patch = sanitizeSettingsPatch(body);
          } catch (error) {
            throw new CaptureError(400, 'invalid_settings', error instanceof Error ? error.message : '设置内容格式不正确。');
          }
          let settings;
          try {
            settings = await updateSettings(patch);
          } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            console.warn(`[dsh-screenshot] settings write failed, using memory fallback: ${reason}`);
            Object.assign(memorySettings, patch);
            sendJson(res, 200, { ok: true, settings: readSettingsSync(), persisted: false, warning: reason });
            return;
          }
          sendJson(res, 200, { ok: true, settings, persisted: settingsDomain !== null });
        }),
      }),
    ];
    return () => {
      for (const dispose of disposers) {
        if (typeof dispose === 'function') {
          try { dispose(); } catch { /* already removed */ }
        }
      }
    };
  }, 'dsh-screenshot: http routes');
}
