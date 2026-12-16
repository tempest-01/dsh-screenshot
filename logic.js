/**
 * Pure, dependency-free helpers shared by the host entry (index.js) and the
 * node:test suite. No I/O, no Electron, no DOM.
 */

export const VERSION = '0.2.2';
export const CAPTURE_PATH = '/api/dsh-screenshot/capture';
export const HEALTH_PATH = '/api/dsh-screenshot/health';
export const SETTINGS_PATH = '/api/dsh-screenshot/settings';
export const STORE_DOMAIN = 'dsh_screenshot';
export const TEMP_FILE_PREFIX = 'dsh-screenshot-';
export const STALE_CAPTURE_MAX_AGE_MS = 60 * 60 * 1000;
export const MAX_SETTINGS_BODY_BYTES = 8 * 1024;

/** PNG file signature (8 bytes). */
export const PNG_SIGNATURE = Object.freeze([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Client-visible feature switches. The host only persists/validates them; the
 * browser half owns their UX semantics so the host stays free of UI state.
 */
export const DEFAULT_SETTINGS = Object.freeze({
  /** Master switch: hides the composer trigger (off-state button opens settings). */
  enabled: true,
  /** Annotation toolbar (pen / arrow / rectangle / mosaic / undo / clear). */
  annotations: true,
  /** Pixel magnifier with coordinates and hex color under the cursor. */
  magnifier: true,
  /** Selection size badge in source pixels. */
  showSize: true,
  /** Skip selection editing and attach immediately on pointer release. */
  quickConfirm: false,
  /** Console diagnostics in the renderer (no files, no network). */
  debugLog: false,
});
export const SETTINGS_KEYS = Object.freeze(Object.keys(DEFAULT_SETTINGS));

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Validate a complete settings object, inheriting absent fields from `fallback`. */
export function parseSettings(value, fallback = DEFAULT_SETTINGS) {
  if (!isPlainObject(value)) throw new TypeError('dsh_screenshot: settings must be an object');
  const next = { ...fallback };
  for (const key of SETTINGS_KEYS) {
    if (!Object.hasOwn(value, key)) continue;
    if (typeof value[key] !== 'boolean') throw new TypeError(`dsh_screenshot: ${key} must be a boolean`);
    next[key] = value[key];
  }
  return next;
}

/** Extract known boolean switches from a partial PUT body; unknown keys are ignored. */
export function sanitizeSettingsPatch(value) {
  if (!isPlainObject(value)) throw new TypeError('dsh_screenshot: settings patch must be an object');
  const patch = {};
  for (const key of SETTINGS_KEYS) {
    if (!Object.hasOwn(value, key)) continue;
    if (typeof value[key] !== 'boolean') throw new TypeError(`dsh_screenshot: ${key} must be a boolean`);
    patch[key] = value[key];
  }
  return patch;
}

/** Schemastery-compatible schema facade expected by DSH storageDomain globals. */
export function makeSchema(parse) {
  return {
    parse,
    safeParse(value) {
      try {
        return { success: true, data: parse(value) };
      } catch (error) {
        return { success: false, error };
      }
    },
  };
}

export const settingsSchema = makeSchema((value) => parseSettings(value));

/** Storage domain declaration for the host-persisted feature switches. */
export const DOMAIN_SPEC = Object.freeze({
  name: STORE_DOMAIN,
  version: 1,
  tables: {},
  global: {
    schema: settingsSchema,
    initial: { ...DEFAULT_SETTINGS },
  },
});

export function isPngBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length <= PNG_SIGNATURE.length) return false;
  for (let index = 0; index < PNG_SIGNATURE.length; index++) {
    if (bytes[index] !== PNG_SIGNATURE[index]) return false;
  }
  return true;
}

/** Parse the last JSON metadata line printed by capture.ps1. */
export function parseCaptureMeta(stdout) {
  const lines = String(stdout ?? '').trim().split(/\r?\n/).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index--) {
    try {
      const parsed = JSON.parse(lines[index]);
      if (parsed !== null && typeof parsed === 'object' && Object.hasOwn(parsed, 'ok')) return parsed;
    } catch {
      // Not the metadata line; keep scanning upward.
    }
  }
  return null;
}

export function isLoopbackHost(hostHeader) {
  if (typeof hostHeader !== 'string' || hostHeader.trim() === '') return false;
  let hostUrl;
  try {
    hostUrl = new URL(`http://${hostHeader.trim()}`);
  } catch {
    return false;
  }
  return hostUrl.hostname === '127.0.0.1'
    || hostUrl.hostname === 'localhost'
    || hostUrl.hostname === '::1'
    || hostUrl.hostname === '[::1]';
}

export function isLoopbackRemote(remoteAddress) {
  if (typeof remoteAddress !== 'string' || remoteAddress === '') return false;
  const address = remoteAddress.toLowerCase();
  return address === '::1'
    || address.startsWith('127.')
    || address.startsWith('::ffff:127.');
}

/**
 * Screen pixels are host-private. Only a same-origin page served on the
 * loopback interface may request them: remote DSH connections, tunnels, and
 * cross-site browser requests are refused without consulting connection trust.
 */
export function isLocalOnlyRequest(req) {
  try {
    const host = typeof req?.headers?.host === 'string' ? req.headers.host.trim() : '';
    if (host === '' || !isLoopbackHost(host)) return false;
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    if (req.headers['x-forwarded-for'] !== undefined
      || req.headers['x-forwarded-host'] !== undefined
      || req.headers['forwarded'] !== undefined
      || req.headers['via'] !== undefined) return false;
    if (!isLoopbackRemote(req.socket?.remoteAddress)) return false;
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== null && origin !== '') {
      let originUrl;
      try {
        originUrl = new URL(origin);
      } catch {
        return false;
      }
      if (originUrl.host !== new URL(`http://${host}`).host) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Whether a temp file is a screenshot capture left behind longer than `maxAgeMs`. */
export function isStaleCaptureFile(name, mtimeMs, now = Date.now(), maxAgeMs = STALE_CAPTURE_MAX_AGE_MS) {
  if (typeof name !== 'string' || !name.startsWith(TEMP_FILE_PREFIX) || !name.toLowerCase().endsWith('.png')) return false;
  if (!Number.isFinite(mtimeMs) || !Number.isFinite(now)) return false;
  return now - mtimeMs > maxAgeMs;
}
