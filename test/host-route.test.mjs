import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PNG_SIGNATURE } from '../logic.js';

const plugin = await import('../index.js');
const routes = new Map();
const disposers = [];
const ctx = {
  webServer: {
    register(route) {
      routes.set(route.path, route.handler);
      return () => { routes.delete(route.path); };
    },
  },
  effect(fn) {
    const dispose = fn();
    if (typeof dispose === 'function') disposers.push(dispose);
  },
  get() { return undefined; },
};
plugin.apply(ctx);

const server = http.createServer((req, res) => {
  const handler = routes.get(req.url.split('?')[0]);
  if (handler) handler(req, res);
  else { res.statusCode = 404; res.end('nf'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const sameOrigin = { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' };

function request(method, path, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

test.after(() => {
  server.close();
  for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } }
});

test('health route reports version and capabilities', async () => {
  const res = await request('GET', '/api/dsh-screenshot/health', sameOrigin);
  assert.equal(res.status, 200);
  const data = JSON.parse(res.body.toString());
  assert.equal(data.ok, true);
  assert.equal(data.name, 'dsh-screenshot');
  assert.equal(data.version, '0.2.2');
  assert.equal(data.settingsSupported, true);
  assert.equal(data.captureSupported, process.platform === 'win32');
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('settings GET returns defaults and PUT persists validated switches in memory fallback', async () => {
  const initial = await request('GET', '/api/dsh-screenshot/settings', sameOrigin);
  assert.equal(initial.status, 200);
  const initialData = JSON.parse(initial.body.toString());
  assert.equal(initialData.ok, true);
  assert.equal(initialData.settings.enabled, true);
  assert.equal(initialData.settings.annotations, true);

  const put = await request('PUT', '/api/dsh-screenshot/settings', { ...sameOrigin, 'content-type': 'application/json' }, JSON.stringify({ annotations: false, quickConfirm: true, ignored: 1 }));
  assert.equal(put.status, 200);
  const putData = JSON.parse(put.body.toString());
  assert.equal(putData.ok, true);
  assert.equal(putData.settings.annotations, false);
  assert.equal(putData.settings.quickConfirm, true);
  assert.equal(putData.settings.enabled, true);
  assert.equal(Object.hasOwn(putData.settings, 'ignored'), false);

  const after = await request('GET', '/api/dsh-screenshot/settings', sameOrigin);
  const afterData = JSON.parse(after.body.toString());
  assert.equal(afterData.settings.annotations, false);

  // Restore defaults so later runs start clean.
  const restore = await request('PUT', '/api/dsh-screenshot/settings', { ...sameOrigin, 'content-type': 'application/json' }, JSON.stringify({ annotations: true, quickConfirm: false }));
  assert.equal(restore.status, 200);
});

test('settings PUT rejects non-boolean and invalid JSON', async () => {
  const badType = await request('PUT', '/api/dsh-screenshot/settings', { ...sameOrigin, 'content-type': 'application/json' }, JSON.stringify({ enabled: 'yes' }));
  assert.equal(badType.status, 400);
  assert.equal(JSON.parse(badType.body.toString()).error.code, 'invalid_settings');
  const badJson = await request('PUT', '/api/dsh-screenshot/settings', { ...sameOrigin, 'content-type': 'application/json' }, '{oops');
  assert.equal(badJson.status, 400);
  assert.equal(JSON.parse(badJson.body.toString()).error.code, 'invalid_json');
});

test('authorization matrix rejects cross-origin, non-loopback, forwarded and cross-site requests', async () => {
  for (const [label, headers] of [
    ['cross-origin', { ...sameOrigin, origin: 'http://evil.example' }],
    ['bad-host', { host: 'example.com', origin: 'http://example.com' }],
    ['forwarded', { ...sameOrigin, 'x-forwarded-for': '1.2.3.4' }],
    ['cross-site', { ...sameOrigin, 'sec-fetch-site': 'cross-site' }],
  ]) {
    const res = await request('GET', '/api/dsh-screenshot/settings', headers);
    assert.equal(res.status, 403, label);
    assert.equal(JSON.parse(res.body.toString()).error.code, 'forbidden', label);
  }
});

test('method restrictions return 405 with Allow', async () => {
  const postCapture = await request('POST', '/api/dsh-screenshot/capture', { ...sameOrigin, 'content-length': '0' });
  assert.equal(postCapture.status, 405);
  assert.equal(postCapture.headers.allow, 'GET');
  const postSettings = await request('POST', '/api/dsh-screenshot/settings', { ...sameOrigin, 'content-length': '0' });
  assert.equal(postSettings.status, 405);
  assert.equal(postSettings.headers.allow, 'GET, PUT');
});

test('capture returns a valid PNG with matching dimensions (Windows)', async (t) => {
  if (process.platform !== 'win32') {
    t.skip('Windows-only desktop capture');
    return;
  }
  const res = await request('GET', '/api/dsh-screenshot/capture', sameOrigin);
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/png');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(Buffer.from(PNG_SIGNATURE).equals(res.body.subarray(0, 8)));
  const width = res.body.readUInt32BE(16);
  const height = res.body.readUInt32BE(20);
  assert.ok(width > 0 && height > 0);
  assert.equal(Number(res.headers['x-capture-width']), width);
  assert.equal(Number(res.headers['x-capture-height']), height);
  assert.ok(res.body.length > 100);
});
