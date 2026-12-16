/* Browser-side component harness for @local/dsh-screenshot (run in real Chromium). */
(function () {
  'use strict';

  var state = {
    drafts: [],
    attachments: [],
    pastes: [],
    pasteConsumed: [],
    requests: [],
    draftSeq: 0,
  };
  var baseCanvas = document.createElement('canvas');
  var baseCtx = null;
  var nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  function writeOut(payload) {
    var out = document.getElementById('out');
    out.textContent = JSON.stringify(payload);
    window.__HARNESS_DONE__ = true;
    if (nativeFetch && /^https?:/.test(location.protocol)) {
      try {
        nativeFetch('__result', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(function () {});
      } catch (error) { /* report channel is best effort */ }
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function waitFor(fn, label, timeout) {
    var limit = timeout || 6000;
    var start = Date.now();
    while (Date.now() - start < limit) {
      var value;
      try { value = fn(); } catch (error) { value = null; }
      if (value) return value;
      await sleep(10);
    }
    throw new Error('waitFor timeout: ' + label);
  }

  function assert(condition, message) {
    if (!condition) throw new Error('assertion failed: ' + message);
  }

  function pointer(el, type, x, y, extra) {
    var init = {
      bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y,
      button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
      pointerId: 7, pointerType: 'mouse', isPrimary: true,
    };
    if (extra) for (var key in extra) init[key] = extra[key];
    el.dispatchEvent(new PointerEvent(type, init));
  }

  function key(keyName, options) {
    var init = { key: keyName, bubbles: true, cancelable: true };
    if (options) for (var name in options) init[name] = options[name];
    window.dispatchEvent(new KeyboardEvent('keydown', init));
  }

  function parseSize() {
    var el = document.querySelector('.dsh-shot-size');
    if (!el) return null;
    var match = String(el.textContent).match(/(\d+)\s*×\s*(\d+)/);
    return match ? { w: Number(match[1]), h: Number(match[2]) } : null;
  }

  function viewportRect(el) {
    var rect = el.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }

  function pixelAt(canvas, x, y) {
    var ctx = canvas.getContext('2d');
    return ctx.getImageData(Math.max(0, Math.min(canvas.width - 1, x)), Math.max(0, Math.min(canvas.height - 1, y)), 1, 1).data;
  }

  function findRedNear(canvas, cx, cy, radius) {
    for (var dy = -radius; dy <= radius; dy++) {
      for (var dx = -radius; dx <= radius; dx++) {
        var d = pixelAt(canvas, Math.round(cx) + dx, Math.round(cy) + dy);
        if (d[0] > 170 && d[1] < 140 && d[2] < 140) return true;
      }
    }
    return false;
  }

  async function cleanupOverlay() {
    if (document.querySelector('.dsh-shot-overlay')) {
      key('Escape');
      try { await waitFor(function () { return !document.querySelector('.dsh-shot-overlay'); }, 'overlay cleanup', 1500); } catch (error) { /* ignore */ }
    }
    if (document.querySelector('.dsh-shot-pop')) {
      var close = document.querySelector('.dsh-shot-pop-close');
      if (close) close.click();
      await sleep(30);
    }
  }

  function setupBaseCanvas() {
    baseCanvas.width = 800;
    baseCanvas.height = 600;
    baseCtx = baseCanvas.getContext('2d');
    var grad = baseCtx.createLinearGradient(0, 0, 800, 600);
    grad.addColorStop(0, '#204060');
    grad.addColorStop(1, '#6080a0');
    baseCtx.fillStyle = grad;
    baseCtx.fillRect(0, 0, 800, 600);
    baseCtx.fillStyle = '#e0b040';
    baseCtx.fillRect(60, 40, 180, 120);
    baseCtx.fillStyle = '#3a9a5a';
    baseCtx.fillRect(560, 420, 180, 120);
    baseCtx.fillStyle = '#ffffff';
    baseCtx.font = '28px sans-serif';
    baseCtx.fillText('DSH screenshot harness', 180, 300);
  }

  function baseBlob() {
    return new Promise(function (resolve, reject) {
      baseCanvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('base blob failed')); }, 'image/png');
    });
  }

  function jsonResponse(payload) {
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  }

  async function main() {
    setupBaseCanvas();
    var captureBlob = await baseBlob();

    document.body.addEventListener('paste', function (event) {
      var items = event.clipboardData && event.clipboardData.items ? event.clipboardData.items.length : 0;
      var files = event.clipboardData && event.clipboardData.files ? event.clipboardData.files : [];
      var name = files[0] ? files[0].name : '';
      state.pastes.push({ items: items, name: name });
      if (window.__consumePaste === true) {
        event.preventDefault();
        state.pasteConsumed.push(name);
      }
    });

    // Synthetic host: fetch serves the in-memory PNG and settings endpoints.
    window.fetch = async function (input, init) {
      var url = String(input);
      var method = (init && init.method) || 'GET';
      if (url.indexOf('/api/dsh-screenshot/capture') !== -1) {
        state.requests.push({ method: method, path: '/api/dsh-screenshot/capture' });
        return new Response(captureBlob, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (url.indexOf('/api/dsh-screenshot/settings') !== -1) {
        var body = null;
        if (init && typeof init.body === 'string') {
          try { body = JSON.parse(init.body); } catch (error) { body = null; }
        }
        state.requests.push({ method: method, path: '/api/dsh-screenshot/settings', body: body });
        if (method === 'PUT' && body) {
          var next = { enabled: true, annotations: true, magnifier: true, showSize: true, quickConfirm: false, debugLog: false };
          for (var keyName in body) next[keyName] = body[keyName];
          return jsonResponse({ ok: true, settings: next, persisted: true });
        }
        return jsonResponse({ ok: true, settings: { enabled: true, annotations: true, magnifier: true, showSize: true, quickConfirm: false, debugLog: false } });
      }
      state.requests.push({ method: method, path: url });
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    };

    // ---- DSH mocks ----
    var localeSnapshot = { active: 'zh' };
    var slotRegs = [];
    var shortcuts = [];
    var disposers = [];
    var conversation = {
      createDrafts: function (sessionId, files, uploadImages) {
        return files.map(function (file) {
          state.draftSeq += 1;
          var id = 'draft-' + state.draftSeq;
          state.drafts.push({ id: id, sessionId: sessionId, uploadImages: uploadImages, file: file });
          return { id: id };
        });
      },
      releaseDraftAttachments: function () {},
      releaseDraftAttachment: function () {},
    };
    var inputActions = {
      addAttachments: function (ids) {
        state.attachments.push(ids.slice());
        return true;
      },
      removeAttachment: function () {},
      pruneAttachments: function () {},
      setDraft: function () {},
      submit: function () {},
    };
    var fakeCtx = {
      locale: {
        register: function () { return function () {}; },
        subscribe: function () { return function () {}; },
        getSnapshot: function () { return localeSnapshot; },
      },
      shortcuts: {
        register: function (command) { shortcuts.push(command); return function () {}; },
      },
      slots: {
        inject: function (name, factory) { return factory(); },
        register: function (meta, component) { slotRegs.push({ meta: meta, comp: component }); return function () {}; },
      },
      get: function (name) {
        if (name === 'conversation') return conversation;
        if (name === 'layout') return { selectPanel: function () {} };
        return undefined;
      },
      effect: function (fn) {
        var dispose = fn();
        if (typeof dispose === 'function') disposers.push(dispose);
      },
    };

    var moduleRecord = window.__loadedModule;
    if (!moduleRecord || typeof moduleRecord.factory !== 'function') throw new Error('client.js did not register via __ModuleLoader__');
    var plugin = moduleRecord.factory(function (id) { return id === 'react' ? window.React : window.ReactDOM; });
    assert(Array.isArray(plugin.inject) && plugin.inject.indexOf('shortcuts') === -1, 'module inject list omits shortcuts (shortcut feature removed)');
    plugin.apply(fakeCtx);

    var triggerReg = slotRegs.find(function (reg) { return reg.meta && reg.meta.id === 'dsh-screenshot-trigger'; });
    assert(triggerReg, 'conversation.input.left registration exists');
    assert(slotRegs.some(function (reg) { return reg.meta && reg.meta.name === 'sidebar.panellist' && reg.meta.id === 'dsh-screenshot'; }), 'sidebar.panellist settings entry registered');
    assert(slotRegs.some(function (reg) { return reg.meta && reg.meta.name === 'main' && reg.meta.key === 'dsh-screenshot'; }), 'main settings page registered');
    assert(shortcuts.length === 0, 'no shortcut command is registered');

    var rootEl = document.getElementById('root');
    var root = window.ReactDOM.createRoot(rootEl);
    var slotProps = {
      sessionId: 'session-1',
      occurrence: 'main',
      inputActions: inputActions,
      useInput: function (selector) { return selector({ draft: '', attachmentIds: [] }); },
      useConversation: function () { return null; },
    };
    root.render(triggerReg.comp(slotProps));
    await waitFor(function () { return document.querySelector('#root .dsh-shot-trigger'); }, 'trigger rendered');
    await sleep(80);

    function openCapture() {
      var trigger = document.querySelector('#root .dsh-shot-trigger');
      trigger.click();
      return waitFor(function () { return document.querySelector('.dsh-shot-overlay'); }, 'overlay opened').then(function (overlay) {
        return waitFor(function () {
          var img = document.querySelector('.dsh-shot-img');
          return img && img.complete && img.naturalWidth > 0 ? img : null;
        }, 'overlay image loaded').then(function (img) {
          return sleep(70).then(function () {
            return { overlay: document.querySelector('.dsh-shot-overlay'), img: img, rect: img.getBoundingClientRect() };
          });
        });
      });
    }

    async function dragNew(overlay, rect, x1, y1, x2, y2) {
      pointer(overlay, 'pointerdown', rect.left + x1, rect.top + y1);
      pointer(overlay, 'pointermove', rect.left + (x1 + x2) / 2, rect.top + (y1 + y2) / 2);
      pointer(overlay, 'pointermove', rect.left + x2, rect.top + y2);
      pointer(overlay, 'pointerup', rect.left + x2, rect.top + y2);
      await sleep(50);
    }

    var results = [];
    async function test(name, fn) {
      try {
        var detail = await fn();
        results.push({ name: name, ok: true, detail: detail || '' });
      } catch (error) {
        results.push({ name: name, ok: false, error: String(error && error.message ? error.message : error) });
      }
      await cleanupOverlay();
    }

    await test('select → resize → nudge → Enter → cropped PNG attached via draft API', async function () {
      var beforeDrafts = state.drafts.length;
      var opened = await openCapture();
      await dragNew(opened.overlay, opened.rect, Math.round(opened.rect.width * 0.15), Math.round(opened.rect.height * 0.15), Math.round(opened.rect.width * 0.55), Math.round(opened.rect.height * 0.55));
      await waitFor(function () { return document.querySelector('.dsh-shot-toolbar'); }, 'toolbar appears');
      var size0 = parseSize();
      assert(size0 && size0.w > 0 && size0.h > 0, 'size badge present');
      assert(document.querySelectorAll('.dsh-shot-handle').length === 8, '8 resize handles rendered');

      // Drag the SE handle by +30×+24 display px (selection starts at 55% so it stays in bounds).
      var handle = document.querySelector('.dsh-shot-handle[data-handle="se"]');
      var hr = handle.getBoundingClientRect();
      pointer(opened.overlay, 'pointerdown', hr.left + hr.width / 2, hr.top + hr.height / 2);
      pointer(opened.overlay, 'pointermove', hr.left + hr.width / 2 + 30, hr.top + hr.height / 2 + 24);
      pointer(opened.overlay, 'pointerup', hr.left + hr.width / 2 + 30, hr.top + hr.height / 2 + 24);
      await sleep(60);
      var size1 = parseSize();
      assert(size1 && size1.w > size0.w + 10 && size1.h > size0.h + 8, 'resize enlarges selection (before ' + JSON.stringify(size0) + ' after ' + JSON.stringify(size1) + ')');

      var beforeNudge = viewportRect(document.querySelector('.dsh-shot-sel'));
      key('ArrowRight');
      await sleep(40);
      var afterRight = viewportRect(document.querySelector('.dsh-shot-sel'));
      assert(Math.abs((afterRight.left - beforeNudge.left) - 1) < 0.02, 'ArrowRight nudges 1px (got ' + (afterRight.left - beforeNudge.left) + ')');
      key('ArrowDown', { shiftKey: true });
      await sleep(40);
      var afterDown = viewportRect(document.querySelector('.dsh-shot-sel'));
      assert(Math.abs((afterDown.top - afterRight.top) - 10) < 0.02, 'Shift+ArrowDown nudges 10px');
      var size2 = parseSize();
      assert(size2.w === size1.w && size2.h === size1.h, 'nudging keeps selection size');

      key('Enter');
      await waitFor(function () { return state.drafts.length === beforeDrafts + 1; }, 'draft attached after Enter');
      await waitFor(function () { return !document.querySelector('.dsh-shot-overlay'); }, 'overlay closed');
      var draft = state.drafts[state.drafts.length - 1];
      assert(draft.sessionId === 'session-1' && draft.uploadImages === true, 'createDrafts got sessionId and uploadImages=true');
      assert(draft.file.type === 'image/png' && /\.png$/.test(draft.file.name), 'draft is a PNG File');
      assert(state.attachments.some(function (ids) { return ids.indexOf(draft.id) !== -1; }), 'inputActions.addAttachments called with draft id');
      assert(state.pastes.length >= 1 && state.pastes[state.pastes.length - 1].items === 1, 'synthetic paste event carried one file');
      assert(/^screenshot-/.test(state.pastes[state.pastes.length - 1].name), 'synthetic paste file named screenshot-*.png');

      var bitmap = await createImageBitmap(draft.file);
      assert(Math.abs(bitmap.width - size2.w) <= 1 && Math.abs(bitmap.height - size2.h) <= 1, 'decoded PNG dims ' + bitmap.width + 'x' + bitmap.height + ' match badge ' + size2.w + 'x' + size2.h);
      var canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      // Pixel check: output centre matches the same source pixel on the base canvas.
      var srcX = Math.round(((afterDown.left + afterDown.width / 2) - opened.rect.left) * 800 / opened.rect.width);
      var srcY = Math.round(((afterDown.top + afterDown.height / 2) - opened.rect.top) * 600 / opened.rect.height);
      var expected = baseCtx.getImageData(Math.max(0, Math.min(799, srcX)), Math.max(0, Math.min(599, srcY)), 1, 1).data;
      var actual = pixelAt(canvas, Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2));
      assert(Math.abs(actual[0] - expected[0]) <= 14 && Math.abs(actual[1] - expected[1]) <= 14 && Math.abs(actual[2] - expected[2]) <= 14, 'cropped pixels match base image');
      return { draft: draft.id, size: bitmap.width + 'x' + bitmap.height, paste: state.pastes[state.pastes.length - 1].name };
    });

    await test('annotations: pen stroke + undo + confirm composites stroke into output', async function () {
      var beforeDrafts = state.drafts.length;
      var opened = await openCapture();
      await dragNew(opened.overlay, opened.rect, Math.round(opened.rect.width * 0.15), Math.round(opened.rect.height * 0.15), Math.round(opened.rect.width * 0.7), Math.round(opened.rect.height * 0.65));
      await waitFor(function () { return document.querySelector('.dsh-shot-toolbar'); }, 'toolbar appears');
      ['adjust', 'pen', 'arrow', 'rect', 'mosaic'].forEach(function (tool) {
        assert(document.querySelector('.dsh-shot-tool[data-tool="' + tool + '"]'), 'tool button exists: ' + tool);
      });
      var pen = document.querySelector('.dsh-shot-tool[data-tool="pen"]');
      pen.click();
      await sleep(40);
      assert(pen.getAttribute('aria-pressed') === 'true', 'pen tool active');

      var sel = viewportRect(document.querySelector('.dsh-shot-sel'));
      function drawStroke() {
        pointer(opened.overlay, 'pointerdown', sel.left + sel.width * 0.15, sel.top + sel.height * 0.25);
        pointer(opened.overlay, 'pointermove', sel.left + sel.width * 0.35, sel.top + sel.height * 0.35);
        pointer(opened.overlay, 'pointermove', sel.left + sel.width * 0.7, sel.top + sel.height * 0.55);
        pointer(opened.overlay, 'pointerup', sel.left + sel.width * 0.7, sel.top + sel.height * 0.55);
      }
      drawStroke();
      await waitFor(function () { return document.querySelector('.dsh-shot-tool[data-action="undo"]'); }, 'undo appears after pen stroke');

      // Undo removes the only stroke.
      document.querySelector('.dsh-shot-tool[data-action="undo"]').click();
      await sleep(80);
      assert(!document.querySelector('.dsh-shot-tool[data-action="undo"]'), 'undo removes stroke and hides undo');

      // Draw again for the pixel check.
      drawStroke();
      await waitFor(function () { return document.querySelector('.dsh-shot-tool[data-action="undo"]'); }, 'undo appears after second stroke');

      document.querySelector('.dsh-shot-confirm').click();
      await waitFor(function () { return state.drafts.length === beforeDrafts + 1; }, 'annotated draft attached via confirm button');
      var draft = state.drafts[state.drafts.length - 1];
      var bitmap = await createImageBitmap(draft.file);
      var canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      // The stroke passes through (35% of selection width, 35% of selection height).
      var expectedX = 0.35 * bitmap.width;
      var expectedY = 0.35 * bitmap.height;
      assert(findRedNear(canvas, expectedX, expectedY, 5), 'red annotation stroke present near expected output pixel (' + Math.round(expectedX) + ',' + Math.round(expectedY) + ')');
      return { draft: draft.id, size: bitmap.width + 'x' + bitmap.height, expected: Math.round(expectedX) + ',' + Math.round(expectedY) };
    });

    await test('settings popover: 6 switches, master switch blocks capture, state restores', async function () {
      var captureBefore = state.requests.filter(function (r) { return r.path === '/api/dsh-screenshot/capture'; }).length;
      document.querySelector('#root .dsh-shot-caret').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'settings popover opens');
      assert(document.querySelectorAll('.dsh-shot-switch[data-switch]').length === 6, 'popover shows 6 switches');
      assert(!document.querySelector('.dsh-shot-switch[data-switch="shortcutEnabled"]'), 'removed shortcut switch is absent');
      var enabledSwitch = document.querySelector('.dsh-shot-switch[data-switch="enabled"]');
      assert(enabledSwitch.getAttribute('aria-checked') === 'true', 'enabled defaults to true');
      enabledSwitch.click();
      await waitFor(function () { return document.querySelector('#root .dsh-shot-trigger').classList.contains('dsh-shot-trigger-off'); }, 'trigger shows off state');
      await waitFor(function () { return state.requests.some(function (r) { return r.method === 'PUT' && r.body && r.body.enabled === false; }); }, 'PUT enabled=false persisted');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);
      assert(!document.querySelector('.dsh-shot-pop'), 'popover closed');

      // Off trigger opens settings instead of capturing.
      document.querySelector('#root .dsh-shot-trigger').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'off trigger opens settings');
      await sleep(80);
      assert(!document.querySelector('.dsh-shot-overlay'), 'off trigger must not open capture overlay');
      assert(state.requests.filter(function (r) { return r.path === '/api/dsh-screenshot/capture'; }).length === captureBefore, 'off trigger must not fetch capture');

      document.querySelector('.dsh-shot-switch[data-switch="enabled"]').click();
      await waitFor(function () { return !document.querySelector('#root .dsh-shot-trigger').classList.contains('dsh-shot-trigger-off'); }, 'trigger back on');
      await waitFor(function () { return state.requests.some(function (r) { return r.method === 'PUT' && r.body && r.body.enabled === true; }); }, 'PUT enabled=true persisted');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);
    });

    await test('switch: quickConfirm attaches on pointer release without confirmation', async function () {
      document.querySelector('#root .dsh-shot-caret').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'popover opens');
      document.querySelector('.dsh-shot-switch[data-switch="quickConfirm"]').click();
      await waitFor(function () { return state.requests.some(function (r) { return r.method === 'PUT' && r.body && r.body.quickConfirm === true; }); }, 'PUT quickConfirm=true');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);

      var beforeDrafts = state.drafts.length;
      var opened = await openCapture();
      pointer(opened.overlay, 'pointerdown', opened.rect.left + opened.rect.width * 0.2, opened.rect.top + opened.rect.height * 0.2);
      pointer(opened.overlay, 'pointermove', opened.rect.left + opened.rect.width * 0.65, opened.rect.top + opened.rect.height * 0.65);
      pointer(opened.overlay, 'pointerup', opened.rect.left + opened.rect.width * 0.65, opened.rect.top + opened.rect.height * 0.65);
      await waitFor(function () { return state.drafts.length === beforeDrafts + 1; }, 'draft attached on release in quick mode');
      await waitFor(function () { return !document.querySelector('.dsh-shot-overlay'); }, 'overlay closed after quick attach');

      document.querySelector('#root .dsh-shot-caret').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'popover opens for reset');
      document.querySelector('.dsh-shot-switch[data-switch="quickConfirm"]').click();
      await waitFor(function () { return state.requests.some(function (r) { return r.method === 'PUT' && r.body && r.body.quickConfirm === false; }); }, 'PUT quickConfirm=false');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);
    });

    await test('primary path: consumed synthetic paste attaches without draft fallback', async function () {
      document.querySelector('#root .dsh-shot-caret').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'popover opens');
      document.querySelector('.dsh-shot-switch[data-switch="quickConfirm"]').click();
      await waitFor(function () { return state.requests.filter(function (r) { return r.method === 'PUT' && r.body && r.body.quickConfirm === true; }).length >= 2; }, 'PUT quickConfirm=true again');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);

      window.__consumePaste = true;
      var draftsBefore = state.drafts.length;
      var consumedBefore = state.pasteConsumed.length;
      var opened = await openCapture();
      pointer(opened.overlay, 'pointerdown', opened.rect.left + opened.rect.width * 0.2, opened.rect.top + opened.rect.height * 0.2);
      pointer(opened.overlay, 'pointermove', opened.rect.left + opened.rect.width * 0.6, opened.rect.top + opened.rect.height * 0.6);
      pointer(opened.overlay, 'pointerup', opened.rect.left + opened.rect.width * 0.6, opened.rect.top + opened.rect.height * 0.6);
      await waitFor(function () { return state.pasteConsumed.length === consumedBefore + 1; }, 'document paste route consumed the synthetic file');
      await sleep(150);
      assert(state.drafts.length === draftsBefore, 'consumed paste must not fall back to createDrafts');
      await waitFor(function () { return !document.querySelector('.dsh-shot-overlay'); }, 'overlay closed after paste attach');
      assert(/^screenshot-/.test(state.pasteConsumed[state.pasteConsumed.length - 1]), 'consumed paste carried screenshot-*.png');
      window.__consumePaste = false;

      // Reset quickConfirm off.
      document.querySelector('#root .dsh-shot-caret').click();
      await waitFor(function () { return document.querySelector('.dsh-shot-pop'); }, 'popover opens for final reset');
      document.querySelector('.dsh-shot-switch[data-switch="quickConfirm"]').click();
      await waitFor(function () { return state.requests.some(function (r) { return r.method === 'PUT' && r.body && r.body.quickConfirm === false; }); }, 'PUT quickConfirm=false again');
      document.querySelector('.dsh-shot-pop-close').click();
      await sleep(40);
    });

    writeOut({ ok: results.every(function (item) { return item.ok; }), dpr: window.devicePixelRatio, innerWidth: window.innerWidth, innerHeight: window.innerHeight, results: results, drafts: state.drafts.length, attachments: state.attachments.length, pastes: state.pastes.length });
  }

  main().catch(function (error) {
    writeOut({ ok: false, harnessError: String(error && error.stack ? error.stack : error) });
  });
})();
