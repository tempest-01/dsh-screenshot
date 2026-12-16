import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  DOMAIN_SPEC,
  PNG_SIGNATURE,
  SETTINGS_KEYS,
  VERSION,
  isLocalOnlyRequest,
  isLoopbackHost,
  isLoopbackRemote,
  isPlainObject,
  isPngBytes,
  isStaleCaptureFile,
  parseCaptureMeta,
  parseSettings,
  sanitizeSettingsPatch,
} from '../logic.js';

test('version and defaults are stable', () => {
  assert.equal(VERSION, '0.2.2');
  assert.deepEqual(SETTINGS_KEYS, ['enabled', 'annotations', 'magnifier', 'showSize', 'quickConfirm', 'debugLog']);
  for (const key of SETTINGS_KEYS) assert.equal(typeof DEFAULT_SETTINGS[key], 'boolean');
});

test('parseSettings merges partial values and rejects non-booleans', () => {
  assert.deepEqual(parseSettings({}), DEFAULT_SETTINGS);
  const next = parseSettings({ annotations: false, quickConfirm: true });
  assert.equal(next.annotations, false);
  assert.equal(next.quickConfirm, true);
  assert.equal(next.enabled, true);
  assert.throws(() => parseSettings({ enabled: 'yes' }), /enabled must be a boolean/);
  assert.throws(() => parseSettings(null), /settings must be an object/);
});

test('sanitizeSettingsPatch ignores unknown keys and validates known ones', () => {
  assert.deepEqual(sanitizeSettingsPatch({ annotations: false, unknown: 1 }), { annotations: false });
  assert.deepEqual(sanitizeSettingsPatch({}), {});
  assert.throws(() => sanitizeSettingsPatch({ magnifier: 1 }), /magnifier must be a boolean/);
  assert.throws(() => sanitizeSettingsPatch([]), /settings patch must be an object/);
});

test('storage domain spec carries the settings schema and initial values', () => {
  assert.equal(DOMAIN_SPEC.name, 'dsh_screenshot');
  assert.equal(DOMAIN_SPEC.version, 1);
  assert.equal(DOMAIN_SPEC.global.initial.annotations, true);
  const parsed = DOMAIN_SPEC.global.schema.safeParse({ enabled: false });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.enabled, false);
  const bad = DOMAIN_SPEC.global.schema.safeParse({ enabled: 1 });
  assert.equal(bad.success, false);
});

test('parseCaptureMeta reads the last JSON metadata line', () => {
  assert.deepEqual(parseCaptureMeta('noise\n{"ok":true,"width":2560,"height":1440}\n'), { ok: true, width: 2560, height: 1440 });
  assert.deepEqual(parseCaptureMeta('{"ok":false,"error":"boom"}'), { ok: false, error: 'boom' });
  assert.equal(parseCaptureMeta(''), null);
  assert.equal(parseCaptureMeta('{"noOk":true}'), null);
});

test('isPngBytes checks the PNG signature', () => {
  const good = Buffer.concat([Buffer.from(PNG_SIGNATURE), Buffer.from([0, 0, 0, 0])]);
  assert.equal(isPngBytes(good), true);
  assert.equal(isPngBytes(Buffer.from('not a png at all')), false);
  assert.equal(isPngBytes(Buffer.from(PNG_SIGNATURE)), false);
  assert.equal(isPngBytes(null), false);
});

test('loopback and local-only request checks', () => {
  assert.equal(isLoopbackHost('127.0.0.1:3000'), true);
  assert.equal(isLoopbackHost('localhost:3000'), true);
  assert.equal(isLoopbackHost('[::1]:3000'), true);
  assert.equal(isLoopbackHost('example.com'), false);
  assert.equal(isLoopbackHost(''), false);
  assert.equal(isLoopbackRemote('127.0.0.1'), true);
  assert.equal(isLoopbackRemote('::ffff:127.0.0.1'), true);
  assert.equal(isLoopbackRemote('10.0.0.2'), false);

  const base = {
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' },
    socket: { remoteAddress: '127.0.0.1' },
  };
  assert.equal(isLocalOnlyRequest(base), true);
  assert.equal(isLocalOnlyRequest({ headers: { host: '127.0.0.1:3000' }, socket: { remoteAddress: '::1' } }), true);
  assert.equal(isLocalOnlyRequest({ ...base, headers: { ...base.headers, origin: 'http://evil.example' } }), false);
  assert.equal(isLocalOnlyRequest({ ...base, headers: { ...base.headers, 'sec-fetch-site': 'cross-site' } }), false);
  assert.equal(isLocalOnlyRequest({ ...base, headers: { ...base.headers, 'x-forwarded-for': '1.2.3.4' } }), false);
  assert.equal(isLocalOnlyRequest({ ...base, headers: { ...base.headers, forwarded: 'for=1.2.3.4' } }), false);
  assert.equal(isLocalOnlyRequest({ ...base, headers: { ...base.headers, host: 'example.com' } }), false);
  assert.equal(isLocalOnlyRequest({ ...base, socket: { remoteAddress: '10.0.0.2' } }), false);
  assert.equal(isLocalOnlyRequest({ headers: { host: 'localhost:3000', origin: 'http://localhost:3000' }, socket: { remoteAddress: '127.0.0.1' } }), true);
});

test('stale capture detection only matches our temp PNG prefix', () => {
  const now = 10_000_000;
  assert.equal(isStaleCaptureFile('dsh-screenshot-abc.png', now - 3_600_001, now), true);
  assert.equal(isStaleCaptureFile('dsh-screenshot-abc.png', now - 1_000, now), false);
  assert.equal(isStaleCaptureFile('other.png', now - 9_999_999, now), false);
  assert.equal(isStaleCaptureFile('dsh-screenshot-abc.PNG', now - 9_999_999, now), true);
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject([]), false);
});
