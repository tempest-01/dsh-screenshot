window.__ModuleLoader__.load({
  id: '@local/dsh-screenshot',
  factory(require) {
    'use strict';
    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React;

    const NAMESPACE = 'dshScreenshot';
    const API_BASE = 'api/dsh-screenshot/';
    const LOCAL_SETTINGS_KEY = 'dsh.screenshot.settings.v1';
    const MAX_PNG_FILE_BYTES = 18 * 1024 * 1024;
    const MIN_SELECTION = 4;
    const HANDLE_HIT = 10;
    const MOSAIC_CELL = 14;
    const STROKE_COLOR = '#ff3b30';
    const STROKE_WIDTH = 3;

    const DEFAULT_SETTINGS = Object.freeze({
      enabled: true,
      annotations: true,
      magnifier: true,
      showSize: true,
      quickConfirm: false,
      debugLog: false,
    });
    const SETTINGS_KEYS = Object.freeze(Object.keys(DEFAULT_SETTINGS));

    const ZH = {
      'trigger.label': '截图',
      'trigger.off': '截图·关',
      'trigger.tooltip': '截图并添加到输入框',
      'trigger.off.tooltip': '截图功能已关闭，点击打开设置',
      'trigger.settings': '截图设置',
      'overlay.label': '截图区域选择',
      'overlay.loading': '正在载入屏幕快照…',
      'overlay.hint.adjust': '拖动选区可移动，拖边角可缩放 · 方向键微调（Shift 加速） · Enter 或双击确认 · Esc 取消',
      'overlay.hint.draw': '在选区内拖动绘制 · Ctrl+Z 撤销 · Enter 确认 · Esc 取消',
      'overlay.hint.quick': '拖动鼠标框选区域，松开即添加到输入框 · Esc 取消',
      'overlay.processing': '正在处理截图…',
      'overlay.cancel': '取消',
      'toolbar.adjust': '调整',
      'toolbar.pen': '画笔',
      'toolbar.arrow': '箭头',
      'toolbar.rect': '矩形',
      'toolbar.mosaic': '马赛克',
      'toolbar.undo': '撤销',
      'toolbar.clear': '清空',
      'toolbar.confirm': '添加到输入框',
      'toast.added': '截图已添加到输入框',
      'page.title': '截图',
      'page.subtitle': '在 DSH 内框选截图、标注，并直接加入当前会话输入框。',
      'page.back': '返回对话',
      'page.section.features': '功能开关',
      'page.section.usage': '使用说明',
      'page.usage.1': '点击输入框左侧「截图」抓取整屏快照（本版仅支持点击按钮触发，不注册键盘快捷键）。',
      'page.usage.2': '拖动框选区域；按住选区内部可移动，拖边角可缩放，方向键每次移动 1 像素（Shift 10 像素）。',
      'page.usage.3': '开启标注工具时可使用画笔、箭头、矩形、马赛克；Ctrl+Z 撤销，「清空」可全部移除。',
      'page.usage.4': '按 Enter、双击选区或点击「添加到输入框」，截图进入草稿附件栏；不会自动发送。',
      'page.usage.5': '按 Esc、右键或「取消」退出；原有 Ctrl+V 粘贴剪贴板图片的方式不受影响。',
      'page.footnote': '开关保存在 DSH 存储中（本机缓存仅作离线兜底）。截图接口仅接受本机同源请求，不读写剪贴板，不保存截图。',
      'settings.enabled.label': '启用截图功能',
      'settings.enabled.desc': '关闭后截图按钮显示为关闭状态；点击关闭态按钮会打开设置，可随时重新开启。',
      'settings.annotations.label': '标注工具',
      'settings.annotations.desc': '框选后可用画笔、箭头、矩形、马赛克标注，再添加到输入框。',
      'settings.magnifier.label': '取色放大镜',
      'settings.magnifier.desc': '指针在快照上移动或拖动时显示局部放大、像素坐标与颜色值。',
      'settings.showSize.label': '显示选区尺寸',
      'settings.showSize.desc': '框选与调整时显示选区的原始像素宽高。',
      'settings.quickConfirm.label': '松开即添加',
      'settings.quickConfirm.desc': '松开鼠标立即把选区加入输入框，跳过选区调整与标注（关闭后为 Enter/按钮确认）。',
      'settings.debugLog.label': '调试日志',
      'settings.debugLog.desc': '在浏览器控制台输出截图流程日志，仅用于排查问题。',
      'popover.title': '截图设置',
      'popover.close': '关闭',
      'popover.footer': '完整说明与用法：左侧边栏「截图」。',
      'error.network': '无法连接截图服务，请确认插件已启用并重启 DSH。',
      'error.capture': '截图失败，请重试。',
      'error.badImage': '截图数据无效，请重试。',
      'error.http': '截图服务返回错误（{status}）。',
      'error.unsupported': '当前系统不支持桌面截图（仅 Windows 可用）。',
      'error.timeout': '屏幕捕获超时，请重试。',
      'error.forbidden': '截图请求被拒绝：仅允许本机同源页面访问。',
      'error.cancelled': '截图已取消。',
      'error.busy': '输入框当前正在发送，稍后再试。',
      'error.noSession': '当前没有可用的会话。',
      'error.unavailable': '无法把截图加入输入框，请重试或改用手动粘贴。',
      'error.attach': '截图已生成，但未能加入输入框。',
      'error.spawn': '无法启动系统截图进程，请检查 PowerShell 是否可用。',
    };
    const EN = {
      'trigger.label': 'Screenshot',
      'trigger.off': 'Shot off',
      'trigger.tooltip': 'Capture a region and attach it to the composer',
      'trigger.off.tooltip': 'Screenshot is turned off. Click to open settings',
      'trigger.settings': 'Screenshot settings',
      'overlay.label': 'Screenshot region selection',
      'overlay.loading': 'Loading the screen snapshot…',
      'overlay.hint.adjust': 'Drag inside to move, drag edges or corners to resize · Arrow keys nudge (Shift faster) · Enter or double-click confirms · Esc cancels',
      'overlay.hint.draw': 'Drag inside the selection to draw · Ctrl+Z undoes · Enter confirms · Esc cancels',
      'overlay.hint.quick': 'Drag to select a region; release to attach it to the composer · Esc cancels',
      'overlay.processing': 'Processing the screenshot…',
      'overlay.cancel': 'Cancel',
      'toolbar.adjust': 'Adjust',
      'toolbar.pen': 'Pen',
      'toolbar.arrow': 'Arrow',
      'toolbar.rect': 'Box',
      'toolbar.mosaic': 'Mosaic',
      'toolbar.undo': 'Undo',
      'toolbar.clear': 'Clear',
      'toolbar.confirm': 'Add to composer',
      'toast.added': 'Screenshot added to the composer',
      'page.title': 'Screenshot',
      'page.subtitle': 'Select, annotate and attach screenshots to the current DSH composer.',
      'page.back': 'Back to chat',
      'page.section.features': 'Feature switches',
      'page.section.usage': 'How to use',
      'page.usage.1': 'Click Screenshot at the left of the composer to grab a full-screen snapshot (this version is button-triggered only and registers no keyboard shortcut).',
      'page.usage.2': 'Drag to select; drag inside to move, drag edges/corners to resize, arrow keys nudge by 1 px (Shift 10 px).',
      'page.usage.3': 'With annotations enabled, use pen, arrow, rectangle or mosaic; Ctrl+Z undoes and Clear removes all strokes.',
      'page.usage.4': 'Press Enter, double-click the selection or click Add to composer to place it in the draft rail; nothing is sent automatically.',
      'page.usage.5': 'Esc, right-click or Cancel exits. Existing Ctrl+V clipboard image pasting keeps working.',
      'page.footnote': 'Switches are stored in DSH storage (local cache is an offline fallback only). Screen capture accepts loopback same-origin requests only; the clipboard is never read and screenshots are never saved.',
      'settings.enabled.label': 'Enable screenshot',
      'settings.enabled.desc': 'When off, the trigger shows as disabled. Clicking the off-state trigger opens settings so it can be re-enabled at any time.',
      'settings.annotations.label': 'Annotation tools',
      'settings.annotations.desc': 'After selecting, draw with pen, arrow, rectangle or mosaic before adding the screenshot.',
      'settings.magnifier.label': 'Color magnifier',
      'settings.magnifier.desc': 'Show a zoomed pixel loupe with coordinates and hex color while hovering or dragging over the snapshot.',
      'settings.showSize.label': 'Show selection size',
      'settings.showSize.desc': 'Display the selection size in source pixels while selecting and adjusting.',
      'settings.quickConfirm.label': 'Attach on release',
      'settings.quickConfirm.desc': 'Release the mouse to attach immediately, skipping selection adjustment and annotations (otherwise confirm with Enter/button).',
      'settings.debugLog.label': 'Debug logging',
      'settings.debugLog.desc': 'Write screenshot flow diagnostics to the browser console for troubleshooting only.',
      'popover.title': 'Screenshot settings',
      'popover.close': 'Close',
      'popover.footer': 'Full guide and usage: Screenshot in the left sidebar.',
      'error.network': 'Cannot reach the screenshot service. Make sure the plugin is enabled and restart DSH.',
      'error.capture': 'Screenshot failed. Please try again.',
      'error.badImage': 'The screenshot data is invalid. Please try again.',
      'error.http': 'The screenshot service returned an error ({status}).',
      'error.unsupported': 'Desktop screenshot is only available on Windows.',
      'error.timeout': 'Screen capture timed out. Please try again.',
      'error.forbidden': 'Screenshot request refused: only loopback same-origin pages are allowed.',
      'error.cancelled': 'Screenshot cancelled.',
      'error.busy': 'The composer is currently submitting. Try again in a moment.',
      'error.noSession': 'No session is available right now.',
      'error.unavailable': 'Could not add the screenshot to the composer. Please retry or paste it manually.',
      'error.attach': 'The screenshot was created but could not be added to the composer.',
      'error.spawn': 'Could not start the system capture process. Check that PowerShell is available.',
    };

    const CSS = `
.dsh-shot-controls{display:inline-flex;align-items:center;gap:1px;}
.dsh-shot-trigger{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:500;line-height:1;white-space:nowrap;cursor:pointer;}
.dsh-shot-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dsh-shot-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.dsh-shot-trigger:disabled{opacity:.55;cursor:default;}
.dsh-shot-trigger svg{flex:none;color:var(--dsw-alias-brand-primary);}
.dsh-shot-trigger-off{color:var(--dsw-alias-label-tertiary);}
.dsh-shot-trigger-off svg{color:var(--dsw-alias-label-tertiary);}
.dsh-shot-caret{display:inline-flex;align-items:center;justify-content:center;width:18px;height:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;}
.dsh-shot-caret:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dsh-shot-caret:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.dsh-shot-spinner{flex:none;width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:dsh-shot-spin .8s linear infinite;}
@keyframes dsh-shot-spin{to{transform:rotate(360deg)}}
.dsh-shot-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483002;box-sizing:border-box;max-width:min(520px,calc(100vw - 32px));padding:9px 16px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28));border-radius:10px;background:var(--dsw-alias-bg-layer-2,#1c1f26);color:var(--dsw-alias-label-primary,#f2f3f5);font-size:13px;line-height:1.5;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.28);pointer-events:none;}
.dsh-shot-overlay{position:fixed;inset:0;z-index:2147483000;background:#08090c;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;}
.dsh-shot-img{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:block;max-width:100vw;max-height:100vh;width:auto;height:auto;pointer-events:none;user-select:none;-webkit-user-drag:none;}
.dsh-shot-anno{position:fixed;pointer-events:none;z-index:2;}
.dsh-shot-shade{position:fixed;inset:0;background:rgba(0,0,0,.52);pointer-events:none;z-index:3;}
.dsh-shot-sel{position:fixed;box-sizing:border-box;border:1.5px solid #4c9aff;box-shadow:0 0 0 100vmax rgba(0,0,0,.52);pointer-events:none;z-index:4;}
.dsh-shot-sel-draw{border-style:dashed;box-shadow:0 0 0 100vmax rgba(0,0,0,.42);}
.dsh-shot-handle{position:fixed;width:9px;height:9px;margin:0;box-sizing:border-box;border:1.5px solid #4c9aff;border-radius:2px;background:#fff;transform:translate(-50%,-50%);pointer-events:none;z-index:6;box-shadow:0 1px 2px rgba(0,0,0,.35);}
.dsh-shot-size{position:fixed;z-index:6;padding:2px 7px;border-radius:5px;background:rgba(10,12,18,.9);border:1px solid rgba(255,255,255,.16);color:#fff;font-size:11.5px;line-height:1.5;font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap;}
.dsh-shot-tip{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:6;max-width:calc(100vw - 180px);padding:8px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(16,18,24,.9);color:#fff;font-size:12.5px;line-height:1.45;text-align:center;pointer-events:none;backdrop-filter:blur(6px);}
.dsh-shot-toolbar{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:8;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 32px);padding:7px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(16,18,24,.94);box-shadow:0 10px 30px rgba(0,0,0,.4);color:#fff;font-size:12.5px;}
.dsh-shot-tools{display:inline-flex;align-items:center;gap:3px;padding-right:6px;margin-right:2px;border-right:1px solid rgba(255,255,255,.14);}
.dsh-shot-tool{height:28px;padding:0 9px;border:1px solid transparent;border-radius:7px;background:transparent;color:rgba(255,255,255,.82);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;}
.dsh-shot-tool:hover:not(:disabled){background:rgba(255,255,255,.1);color:#fff;}
.dsh-shot-tool:focus-visible{outline:2px solid #4c9aff;outline-offset:1px;}
.dsh-shot-tool[aria-pressed="true"]{background:#2563eb;border-color:#4c9aff;color:#fff;}
.dsh-shot-tool:disabled{opacity:.45;cursor:default;}
.dsh-shot-btn{height:30px;padding:0 12px;border:1px solid rgba(255,255,255,.2);border-radius:8px;background:transparent;color:#fff;font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;}
.dsh-shot-btn:hover:not(:disabled){background:rgba(255,255,255,.1);}
.dsh-shot-btn:focus-visible{outline:2px solid #4c9aff;outline-offset:1px;}
.dsh-shot-btn:disabled{opacity:.55;cursor:default;}
.dsh-shot-btn-primary{background:#2563eb;border-color:#3b82f6;color:#fff;}
.dsh-shot-btn-primary:hover:not(:disabled){background:#1d4ed8;}
.dsh-shot-mag{position:fixed;z-index:9;pointer-events:none;border-radius:8px;overflow:hidden;box-shadow:0 6px 18px rgba(0,0,0,.45);background:#0b0d12;}
.dsh-shot-mag canvas{display:block;width:150px;height:150px;}
.dsh-shot-pop-backdrop{position:fixed;inset:0;z-index:2147482600;background:transparent;}
.dsh-shot-pop{position:fixed;z-index:2147482601;box-sizing:border-box;width:min(320px,calc(100vw - 16px));max-height:min(72vh,520px);overflow:auto;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:12px;background:var(--dsw-alias-bg-layer-2,#1d2027);color:var(--dsw-alias-label-primary,#f2f3f5);box-shadow:0 16px 40px rgba(0,0,0,.35);font-size:12.5px;line-height:1.5;}
.dsh-shot-pop-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;}
.dsh-shot-pop-title{margin:0;font-size:13.5px;font-weight:600;}
.dsh-shot-pop-close{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#aab);font-size:16px;line-height:1;cursor:pointer;}
.dsh-shot-pop-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#fff);}
.dsh-shot-pop-foot{margin:8px 0 0;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b93a1);}
.dsh-shot-rows{display:flex;flex-direction:column;gap:8px;}
.dsh-shot-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));border-radius:9px;background:var(--dsw-alias-bg-base,transparent);}
.dsh-shot-row-text{min-width:0;display:flex;flex-direction:column;gap:2px;}
.dsh-shot-row-label{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);}
.dsh-shot-row-desc{font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b93a1);}
.dsh-shot-switch{position:relative;flex:none;width:38px;height:22px;margin-top:2px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.4));border-radius:999px;background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.2));cursor:pointer;transition:background .12s ease,border-color .12s ease;}
.dsh-shot-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c9aff);outline-offset:2px;}
.dsh-shot-switch-thumb{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#9aa);transition:transform .12s ease,background .12s ease;}
.dsh-shot-switch-on{background:var(--dsw-alias-brand-primary,#2563eb);border-color:var(--dsw-alias-brand-primary,#2563eb);}
.dsh-shot-switch-on .dsh-shot-switch-thumb{transform:translateX(16px);background:#fff;}
.dsh-shot-page{box-sizing:border-box;height:100%;overflow:auto;padding:26px 32px 48px;background:var(--dsw-alias-bg-base,#111318);color:var(--dsw-alias-label-primary,#f2f3f5);}
.dsh-shot-page-inner{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:16px;}
.dsh-shot-page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;}
.dsh-shot-page-brand{display:flex;align-items:center;gap:12px;min-width:0;}
.dsh-shot-page-mark{flex:none;width:40px;height:40px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-button-ghost-active-fill,rgba(76,154,255,.14));color:var(--dsw-alias-brand-primary,#4c9aff);}
.dsh-shot-page-title{margin:0;font-size:19px;font-weight:650;line-height:1.35;}
.dsh-shot-page-subtitle{margin:2px 0 0;font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#aab);}
.dsh-shot-page-back{flex:none;height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12.5px;cursor:pointer;}
.dsh-shot-page-back:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));}
.dsh-shot-page-back:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c9aff);outline-offset:1px;}
.dsh-shot-section{padding:14px 16px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:12px;background:var(--dsw-alias-bg-layer-2,transparent);}
.dsh-shot-section-title{margin:0 0 10px;font-size:13.5px;font-weight:650;}
.dsh-shot-usage{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary,#aab);}
.dsh-shot-usage li::marker{color:var(--dsw-alias-label-tertiary,#8b93a1);}
.dsh-shot-page-foot{margin:0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b93a1);}
`;

    // ---------------------------------------------------------------- helpers

    function formatText(lang, key, vars) {
      const dict = typeof lang === 'string' && lang.toLowerCase().startsWith('en') ? EN : ZH;
      let text = dict[key] ?? ZH[key] ?? key;
      if (vars && typeof vars === 'object') {
        text = text.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
      }
      return text;
    }

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    }

    function pad2(value) {
      return String(value).padStart(2, '0');
    }

    function screenshotName(extension) {
      const now = new Date();
      return `screenshot-${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}.${extension}`;
    }

    function apiUrl(path) {
      try {
        return new URL(`${API_BASE}${path}`, document.baseURI).href;
      } catch {
        return `/api/dsh-screenshot/${path}`;
      }
    }

    function canvasToBlob(canvas, type, quality) {
      return new Promise((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob), type, quality);
        } catch {
          resolve(null);
        }
      });
    }

    function mergeSettings(base, value) {
      const next = { ...base };
      if (value && typeof value === 'object') {
        for (const key of SETTINGS_KEYS) {
          if (typeof value[key] === 'boolean') next[key] = value[key];
        }
      }
      return next;
    }

    function debugLog(settings, ...args) {
      if (!settings || settings.debugLog !== true) return;
      try { console.debug('[dsh-screenshot]', ...args); } catch { /* console unavailable */ }
    }

    function mapHostError(code, status, fallbackMessage, tr) {
      switch (code) {
        case 'unsupported_platform': return tr('error.unsupported');
        case 'capture_timeout': return tr('error.timeout');
        case 'forbidden': return tr('error.forbidden');
        case 'cancelled': return tr('error.cancelled');
        case 'spawn_failed': case 'missing_script': return tr('error.spawn');
        case 'capture_failed': return fallbackMessage || tr('error.capture');
        default: return fallbackMessage || tr('error.http', { status: status || 0 });
      }
    }

    // ------------------------------------------------------- settings store

    function createSettingsStore() {
      let state = { ...DEFAULT_SETTINGS };
      try {
        const raw = window.localStorage ? window.localStorage.getItem(LOCAL_SETTINGS_KEY) : null;
        if (raw) state = mergeSettings(state, JSON.parse(raw));
      } catch {
        // Local cache unavailable (private mode / file://): keep defaults.
      }
      const listeners = new Set();
      let saveChain = Promise.resolve();
      let hydrated = false;

      const persistLocal = () => {
        try {
          if (window.localStorage) window.localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(state));
        } catch {
          // Best-effort offline cache only.
        }
      };
      const same = (a, b) => SETTINGS_KEYS.every((key) => a[key] === b[key]);
      const emit = () => {
        for (const listener of [...listeners]) {
          try { listener(); } catch { /* listener error must not break others */ }
        }
      };
      const store = {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => { listeners.delete(listener); };
        },
        update(patch) {
          const next = { ...state };
          let changed = false;
          for (const key of SETTINGS_KEYS) {
            if (Object.hasOwn(patch, key) && typeof patch[key] === 'boolean' && next[key] !== patch[key]) {
              next[key] = patch[key];
              changed = true;
            }
          }
          if (!changed) return Promise.resolve(state);
          state = next;
          persistLocal();
          emit();
          const body = JSON.stringify(patch);
          const request = async () => {
            try {
              const response = await fetch(apiUrl('settings'), {
                method: 'PUT', cache: 'no-store',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body,
              });
              if (!response.ok) return state;
              const data = await response.json();
              if (data && data.ok && data.settings) {
                const merged = mergeSettings(state, data.settings);
                if (!same(merged, state)) {
                  state = merged;
                  persistLocal();
                  emit();
                }
              }
            } catch {
              // Host persistence offline: localStorage keeps the choice for this origin.
            }
            return state;
          };
          saveChain = saveChain.then(request, request);
          return saveChain;
        },
        async hydrate() {
          if (hydrated) return state;
          hydrated = true;
          let remote = null;
          try {
            const response = await fetch(apiUrl('settings'), { method: 'GET', cache: 'no-store', headers: { accept: 'application/json' } });
            if (response.ok) {
              const data = await response.json();
              if (data && data.ok && data.settings) remote = mergeSettings(DEFAULT_SETTINGS, data.settings);
            }
          } catch {
            return state;
          }
          if (remote === null) return state;
          const localChanged = !same(state, DEFAULT_SETTINGS);
          const remoteChanged = !same(remote, DEFAULT_SETTINGS);
          if (remoteChanged || !localChanged) {
            if (!same(remote, state)) {
              state = remote;
              persistLocal();
              emit();
            }
          } else {
            try {
              await fetch(apiUrl('settings'), {
                method: 'PUT', cache: 'no-store',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify(state),
              });
            } catch {
              // Keep local state; next update retries the PUT.
            }
          }
          return state;
        },
      };
      return store;
    }

    // ---------------------------------------------------------- composer attach

    /**
     * Hand one captured image to the current composer.
     * 1. DSH 0.3+ routes document-level file pastes to the focused/main composer,
     *    so a synthetic paste traverses the exact intake validation path.
     * 2. Otherwise use the conversation draft service directly, matching the
     *    built-in composer's createDrafts + addAttachments sequence.
     */
    function attachFile(file, options) {
      const { sessionId, inputActions, ctx } = options;
      try {
        if (typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function' && document.body) {
          const transfer = new DataTransfer();
          transfer.items.add(file);
          const pasteEvent = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
          if (pasteEvent.clipboardData && pasteEvent.clipboardData.items && pasteEvent.clipboardData.items.length > 0) {
            const notCancelled = document.body.dispatchEvent(pasteEvent);
            if (notCancelled === false) return { ok: true, via: 'paste' };
          }
        }
      } catch {
        // Fall through to the direct draft API.
      }
      if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, reason: 'no-session' };
      let conversation;
      try {
        conversation = ctx && typeof ctx.get === 'function' ? ctx.get('conversation') : undefined;
      } catch {
        conversation = undefined;
      }
      if (!conversation || typeof conversation.createDrafts !== 'function'
        || !inputActions || typeof inputActions.addAttachments !== 'function') {
        return { ok: false, reason: 'unavailable' };
      }
      let drafts;
      try {
        drafts = conversation.createDrafts(sessionId, [file], true);
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
      if (!Array.isArray(drafts) || drafts.length === 0) return { ok: false, reason: 'unavailable' };
      if (inputActions.addAttachments(drafts.map((draft) => draft.id))) return { ok: true, via: 'drafts' };
      try {
        if (typeof conversation.releaseDraftAttachments === 'function') conversation.releaseDraftAttachments(drafts);
        else if (typeof conversation.releaseDraftAttachment === 'function') {
          for (const draft of drafts) conversation.releaseDraftAttachment(draft.id);
        }
      } catch {
        // Best-effort cleanup of the refused drafts.
      }
      return { ok: false, reason: 'busy' };
    }

    function focusComposer() {
      try {
        const editor = document.querySelector('[data-composer-card] [data-composer-input]');
        if (editor && typeof editor.focus === 'function') editor.focus({ preventScroll: true });
      } catch {
        // Focus restoration is a convenience only.
      }
    }

    // ------------------------------------------------------------- icons / atoms

    class SlotBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error) {
        try { console.error('[dsh-screenshot] slot render failed', error); } catch { /* noop */ }
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }

    function IconCamera(props) {
      const size = props && props.size ? props.size : 15;
      const off = !!(props && props.off);
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M5.2 3.3 6 2h4l.8 1.3H13A1.5 1.5 0 0 1 14.5 4.8v7.1A1.5 1.5 0 0 1 13 13.4H3a1.5 1.5 0 0 1-1.5-1.5V4.8A1.5 1.5 0 0 1 3 3.3h2.2Z',
          stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round',
        }),
        h('circle', { cx: 8, cy: 8.3, r: 2.5, stroke: 'currentColor', strokeWidth: 1.25 }),
        off ? h('path', { d: 'M2.5 13.5 13.5 2.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }) : null);
    }

    function IconChevron(props) {
      const size = props && props.size ? props.size : 12;
      return h('svg', { width: size, height: size, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.5 4.5 6 8l3.5-3.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }));
    }

    function ScreenshotGlyph(props) {
      const size = props && Number.isFinite(props.size) ? props.size : 18;
      return h('svg', { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M6.4 4.3 7.4 2.8h5.2l1 1.5h2.9A1.9 1.9 0 0 1 18.4 6v8.3a1.9 1.9 0 0 1-1.9 1.9H3.5a1.9 1.9 0 0 1-1.9-1.9V6a1.9 1.9 0 0 1 1.9-1.7h2.9Z',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round',
        }),
        h('circle', { cx: 10, cy: 10.2, r: 3.1, stroke: 'currentColor', strokeWidth: 1.5 }));
    }

    // --------------------------------------------------------- settings views

    const TOGGLE_ROWS = [
      { key: 'enabled', label: 'settings.enabled.label', desc: 'settings.enabled.desc' },
      { key: 'annotations', label: 'settings.annotations.label', desc: 'settings.annotations.desc' },
      { key: 'magnifier', label: 'settings.magnifier.label', desc: 'settings.magnifier.desc' },
      { key: 'showSize', label: 'settings.showSize.label', desc: 'settings.showSize.desc' },
      { key: 'quickConfirm', label: 'settings.quickConfirm.label', desc: 'settings.quickConfirm.desc' },
      { key: 'debugLog', label: 'settings.debugLog.label', desc: 'settings.debugLog.desc' },
    ];

    function SettingsList(props) {
      const { settings, tr, onToggle } = props;
      return h('div', { className: 'dsh-shot-rows' },
        TOGGLE_ROWS.map((row) => {
          const checked = settings[row.key] === true;
          return h('div', { className: 'dsh-shot-row', key: row.key, 'data-setting': row.key },
            h('span', { className: 'dsh-shot-row-text' },
              h('span', { className: 'dsh-shot-row-label' }, tr(row.label)),
              h('span', { className: 'dsh-shot-row-desc' }, tr(row.desc))),
            h('button', {
              type: 'button',
              className: 'dsh-shot-switch' + (checked ? ' dsh-shot-switch-on' : ''),
              role: 'switch',
              'aria-checked': checked ? 'true' : 'false',
              'aria-label': tr(row.label),
              'data-switch': row.key,
              onClick: (event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggle(row.key, !checked);
              },
            }, h('span', { className: 'dsh-shot-switch-thumb', 'aria-hidden': 'true' })));
        }));
    }

    function SettingsPopover(props) {
      const { tr, settings, store, anchorRect, onClose } = props;
      const popRef = useRef(null);
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
      }, [onClose]);
      const width = 320;
      let left = anchorRect ? anchorRect.left : 12;
      let top = anchorRect ? anchorRect.bottom + 6 : 48;
      try {
        left = clamp(left, 8, Math.max(8, window.innerWidth - width - 8));
        const maxTop = Math.max(8, window.innerHeight - 460);
        if (top > maxTop) top = Math.max(8, (anchorRect ? anchorRect.top : 48) - 446);
      } catch {
        // Viewport math is best effort.
      }
      return ReactDOM.createPortal(
        h(React.Fragment, null,
          h('div', { className: 'dsh-shot-pop-backdrop', onPointerDown: (event) => { event.preventDefault(); onClose(); } }),
          h('div', {
            ref: popRef,
            className: 'dsh-shot-pop',
            role: 'dialog',
            'aria-label': tr('popover.title'),
            style: { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` },
            onPointerDown: (event) => { event.stopPropagation(); },
            onDoubleClick: (event) => { event.stopPropagation(); },
          },
            h('div', { className: 'dsh-shot-pop-head' },
              h('h3', { className: 'dsh-shot-pop-title' }, tr('popover.title')),
              h('button', {
                type: 'button', className: 'dsh-shot-pop-close', 'aria-label': tr('popover.close'), title: tr('popover.close'),
                onClick: (event) => { event.preventDefault(); event.stopPropagation(); onClose(); },
              }, '×')),
            h(SettingsList, { settings, tr, onToggle: (key, value) => { void store.update({ [key]: value }); } }),
            h('p', { className: 'dsh-shot-pop-foot' }, tr('popover.footer')))
          ),
          document.body,
        );
    }

    function SettingsPage(props) {
      const { subscribe, getSnapshot, settingsStore, onBackToChat } = props;
      const localeSnapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
      const activeLocale = localeSnapshot && typeof localeSnapshot.active === 'string' ? localeSnapshot.active : 'zh';
      const tr = useCallback((key, vars) => formatText(activeLocale, key, vars), [activeLocale]);
      const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot, settingsStore.getSnapshot);
      return h('div', { className: 'dsh-shot-page' },
        h('div', { className: 'dsh-shot-page-inner' },
          h('div', { className: 'dsh-shot-page-head' },
            h('div', { className: 'dsh-shot-page-brand' },
              h('span', { className: 'dsh-shot-page-mark' }, h(IconCamera, { size: 20 })),
              h('div', null,
                h('h1', { className: 'dsh-shot-page-title' }, tr('page.title')),
                h('p', { className: 'dsh-shot-page-subtitle' }, tr('page.subtitle'))
              )
            ),
            h('button', { type: 'button', className: 'dsh-shot-page-back', onClick: onBackToChat }, tr('page.back'))
          ),
          h('section', { className: 'dsh-shot-section' },
            h('h2', { className: 'dsh-shot-section-title' }, tr('page.section.features')),
            h(SettingsList, { settings, tr, onToggle: (key, value) => { void settingsStore.update({ [key]: value }); } })
          ),
          h('section', { className: 'dsh-shot-section' },
            h('h2', { className: 'dsh-shot-section-title' }, tr('page.section.usage')),
            h('ol', { className: 'dsh-shot-usage' },
              [1, 2, 3, 4, 5].map((index) => h('li', { key: index }, tr(`page.usage.${index}`)))
            )
          ),
          h('p', { className: 'dsh-shot-page-foot' }, tr('page.footnote'))
        )
      );
    }

    // ------------------------------------------------------------ capture overlay

    let sampleCanvas = null;
    let sampleCtx = null;
    function getSampleCtx() {
      if (!sampleCanvas) {
        sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 1;
        sampleCanvas.height = 1;
        sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      }
      return sampleCtx;
    }

    function toHex(rgb) {
      return `#${[rgb[0], rgb[1], rgb[2]].map((part) => clamp(Math.round(part), 0, 255).toString(16).padStart(2, '0')).join('')}`;
    }

    function handleOffsets(handle, x, y, width, height) {
      return {
        x: handle.includes('w') ? x : handle.includes('e') ? x + width : x + width / 2,
        y: handle.includes('n') ? y : handle.includes('s') ? y + height : y + height / 2,
      };
    }

    function handleCursor(handle) {
      if (handle === 'nw' || handle === 'se') return 'nwse-resize';
      if (handle === 'ne' || handle === 'sw') return 'nesw-resize';
      if (handle === 'n' || handle === 's') return 'ns-resize';
      return 'ew-resize';
    }

    const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

    function drawStroke(context, stroke, img, rect) {
      const pts = Array.isArray(stroke.points) ? stroke.points : [];
      if (pts.length === 0) return;
      context.save();
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.strokeStyle = STROKE_COLOR;
      context.fillStyle = STROKE_COLOR;
      context.lineWidth = STROKE_WIDTH;
      if (stroke.tool === 'mosaic') {
        const seen = new Set();
        const sampler = getSampleCtx();
        for (const point of pts) {
          const gx = Math.floor((point.x * rect.width) / MOSAIC_CELL) * MOSAIC_CELL;
          const gy = Math.floor((point.y * rect.height) / MOSAIC_CELL) * MOSAIC_CELL;
          const key = `${gx}:${gy}`;
          if (seen.has(key)) continue;
          seen.add(key);
          let rgb = [40, 44, 52];
          try {
            const nx = clamp(Math.floor(((gx + MOSAIC_CELL / 2) / rect.width) * img.naturalWidth), 0, img.naturalWidth - 1);
            const ny = clamp(Math.floor(((gy + MOSAIC_CELL / 2) / rect.height) * img.naturalHeight), 0, img.naturalHeight - 1);
            sampler.drawImage(img, nx, ny, 1, 1, 0, 0, 1, 1);
            const data = sampler.getImageData(0, 0, 1, 1).data;
            rgb = [data[0], data[1], data[2]];
          } catch {
            // keep fallback colour when pixel sampling is unavailable
          }
          context.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          context.fillRect(gx, gy, MOSAIC_CELL, MOSAIC_CELL);
        }
        context.restore();
        return;
      }
      if (stroke.tool === 'pen') {
        context.beginPath();
        pts.forEach((point, index) => {
          const x = point.x * rect.width;
          const y = point.y * rect.height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        if (pts.length === 1) {
          context.beginPath();
          context.arc(pts[0].x * rect.width, pts[0].y * rect.height, STROKE_WIDTH / 2, 0, Math.PI * 2);
          context.fill();
        } else {
          context.stroke();
        }
      } else if (stroke.tool === 'arrow') {
        const a = pts[0];
        const b = pts[pts.length - 1];
        const ax = a.x * rect.width;
        const ay = a.y * rect.height;
        const bx = b.x * rect.width;
        const by = b.y * rect.height;
        context.beginPath();
        context.moveTo(ax, ay);
        context.lineTo(bx, by);
        context.stroke();
        const angle = Math.atan2(by - ay, bx - ax);
        const head = 12;
        context.beginPath();
        context.moveTo(bx, by);
        context.lineTo(bx - head * Math.cos(angle - 0.45), by - head * Math.sin(angle - 0.45));
        context.moveTo(bx, by);
        context.lineTo(bx - head * Math.cos(angle + 0.45), by - head * Math.sin(angle + 0.45));
        context.stroke();
      } else if (stroke.tool === 'rect') {
        const a = pts[0];
        const b = pts[pts.length - 1];
        const x = Math.min(a.x, b.x) * rect.width;
        const y = Math.min(a.y, b.y) * rect.height;
        const w = Math.abs(b.x - a.x) * rect.width;
        const hh = Math.abs(b.y - a.y) * rect.height;
        context.strokeRect(x, y, w, hh);
      }
      context.restore();
    }

    function CaptureOverlay(props) {
      const { url, tr, settings, onCancel, onComplete, onFailed } = props;
      const imgRef = useRef(null);
      const annoCanvasRef = useRef(null);
      const magCanvasRef = useRef(null);
      const dragRef = useRef(null);
      const selRef = useRef(null);
      const strokesRef = useRef([]);
      const liveRef = useRef(null);
      const pointerRef = useRef(null);
      const activeToolRef = useRef('adjust');
      const actionsRef = useRef(null);
      const finishedRef = useRef(false);
      const processingRef = useRef(false);

      const [loaded, setLoaded] = useState(false);
      const [processing, setProcessing] = useState(false);
      const [sel, setSel] = useState(null);
      const [strokes, setStrokes] = useState([]);
      const [activeTool, setActiveTool] = useState('adjust');
      const [pointer, setPointer] = useState(null);
      selRef.current = sel;
      strokesRef.current = strokes;
      pointerRef.current = pointer;
      activeToolRef.current = activeTool;

      const annotationsEnabled = settings.annotations === true;
      const quickConfirm = settings.quickConfirm === true;

      const imgRect = () => {
        const img = imgRef.current;
        if (!img) return null;
        const rect = img.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        return rect;
      };

      const applySel = (next) => {
        selRef.current = next;
        setSel(next);
      };
      const applyStrokes = (next) => {
        strokesRef.current = next;
        setStrokes(next);
      };

      const redrawAnnotations = () => {
        const canvas = annoCanvasRef.current;
        const img = imgRef.current;
        if (!canvas || !img || !img.naturalWidth) return;
        const rect = imgRect();
        if (!rect) return;
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
        const bw = Math.max(1, Math.round(rect.width * dpr));
        const bh = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        const context = canvas.getContext('2d');
        if (!context) return;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, bw, bh);
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        const list = strokesRef.current.concat(liveRef.current ? [liveRef.current] : []);
        for (const stroke of list) drawStroke(context, stroke, img, rect);
      };

      const undoStroke = () => {
        if (processingRef.current) return;
        const current = strokesRef.current;
        if (current.length === 0) return;
        applyStrokes(current.slice(0, -1));
        redrawAnnotations();
      };

      const clearStrokes = () => {
        if (processingRef.current || strokesRef.current.length === 0) return;
        applyStrokes([]);
        redrawAnnotations();
      };

      const commitSelection = (boxOverride) => {
        const box = boxOverride || selRef.current;
        const img = imgRef.current;
        if (!box || box.w < MIN_SELECTION || box.h < MIN_SELECTION) return;
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        if (processingRef.current || finishedRef.current) return;
        processingRef.current = true;
        setProcessing(true);
        const finish = async () => {
          try {
            const rect = imgRect();
            if (!rect) throw new Error(tr('error.capture'));
            const scaleX = img.naturalWidth / rect.width;
            const scaleY = img.naturalHeight / rect.height;
            const sx = clamp(Math.round(box.x * scaleX), 0, img.naturalWidth - 1);
            const sy = clamp(Math.round(box.y * scaleY), 0, img.naturalHeight - 1);
            const sw = clamp(Math.round(box.w * scaleX), 1, img.naturalWidth - sx);
            const sh = clamp(Math.round(box.h * scaleY), 1, img.naturalHeight - sy);
            const canvas = document.createElement('canvas');
            canvas.width = sw;
            canvas.height = sh;
            const context = canvas.getContext('2d');
            if (!context) throw new Error(tr('error.capture'));
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
            const anno = annoCanvasRef.current;
            const hasAnnotations = strokesRef.current.length > 0 || liveRef.current !== null;
            if (hasAnnotations && anno && anno.width > 0 && anno.height > 0) {
              const dprX = anno.width / rect.width;
              const dprY = anno.height / rect.height;
              context.drawImage(anno, box.x * dprX, box.y * dprY, box.w * dprX, box.h * dprY, 0, 0, sw, sh);
            }
            let blob = await canvasToBlob(canvas, 'image/png');
            if (!blob) throw new Error(tr('error.capture'));
            let extension = 'png';
            let type = 'image/png';
            if (blob.size > MAX_PNG_FILE_BYTES) {
              const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.92);
              if (jpeg && jpeg.size > 0 && jpeg.size < blob.size) {
                blob = jpeg;
                extension = 'jpg';
                type = 'image/jpeg';
              }
            }
            const file = new File([blob], screenshotName(extension), { type });
            if (finishedRef.current) return;
            finishedRef.current = true;
            onComplete(file);
          } catch (error) {
            if (finishedRef.current) return;
            finishedRef.current = true;
            onFailed && onFailed(error);
          }
        };
        void finish();
      };

      const nudge = (dx, dy) => {
        const current = selRef.current;
        const rect = imgRect();
        if (!current || !rect || processingRef.current) return;
        applySel({
          x: clamp(current.x + dx, 0, Math.max(0, rect.width - current.w)),
          y: clamp(current.y + dy, 0, Math.max(0, rect.height - current.h)),
          w: current.w,
          h: current.h,
        });
      };

      actionsRef.current = { commitSelection: () => commitSelection(), undoStroke, nudge, cancel: onCancel };

      // Keyboard shortcuts for the overlay.
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!finishedRef.current) onCancel();
            return;
          }
          const actions = actionsRef.current;
          if (!actions || processingRef.current || finishedRef.current) return;
          if (event.key === 'Enter') {
            const current = selRef.current;
            if (current && current.w >= MIN_SELECTION && current.h >= MIN_SELECTION) {
              event.preventDefault();
              event.stopPropagation();
              actions.commitSelection();
            }
            return;
          }
          if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'z') {
            if (strokesRef.current.length > 0) {
              event.preventDefault();
              event.stopPropagation();
              actions.undoStroke();
            }
            return;
          }
          if (/^Arrow(Left|Right|Up|Down)$/.test(event.key) && activeToolRef.current === 'adjust' && selRef.current) {
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 10 : 1;
            if (event.key === 'ArrowLeft') actions.nudge(-step, 0);
            else if (event.key === 'ArrowRight') actions.nudge(step, 0);
            else if (event.key === 'ArrowUp') actions.nudge(0, -step);
            else actions.nudge(0, step);
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
      }, [onCancel]);

      // Initial draw + resize redraw.
      useEffect(() => {
        if (!loaded) return undefined;
        redrawAnnotations();
        const onResize = () => redrawAnnotations();
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
      }, [loaded]);

      // Redraw when committed strokes change.
      useEffect(() => {
        if (loaded) redrawAnnotations();
      }, [strokes, loaded]);

      // Magnifier drawing (imperative canvas, avoids extra state per pixel).
      useEffect(() => {
        if (!settings.magnifier || !loaded || !pointer || !pointer.inside || processing) return;
        const canvas = magCanvasRef.current;
        const img = imgRef.current;
        if (!canvas || !img || !img.naturalWidth) return;
        const rect = imgRect();
        if (!rect) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        const nx = clamp(Math.floor((pointer.x / rect.width) * img.naturalWidth), 0, img.naturalWidth - 1);
        const ny = clamp(Math.floor((pointer.y / rect.height) * img.naturalHeight), 0, img.naturalHeight - 1);
        const span = 13;
        const sw = Math.min(span, img.naturalWidth);
        const sh = Math.min(span, img.naturalHeight);
        const sx = clamp(nx - Math.floor(span / 2), 0, Math.max(0, img.naturalWidth - sw));
        const sy = clamp(ny - Math.floor(span / 2), 0, Math.max(0, img.naturalHeight - sh));
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, 150, 150);
        context.imageSmoothingEnabled = false;
        context.fillStyle = '#000';
        context.fillRect(0, 0, 130, 130);
        const zoomX = Math.round(((nx - sx) / sw) * 130);
        const zoomY = Math.round(((ny - sy) / sh) * 130);
        context.drawImage(img, sx, sy, sw, sh, 0, 0, 130, 130);
        context.strokeStyle = 'rgba(76,154,255,.95)';
        context.lineWidth = 1;
        context.strokeRect(zoomX + 0.5, 0, 1, 130);
        context.strokeRect(0, zoomY + 0.5, 130, 1);
        let hex = '#000000';
        try {
          const sampler = getSampleCtx();
          sampler.drawImage(img, nx, ny, 1, 1, 0, 0, 1, 1);
          const data = sampler.getImageData(0, 0, 1, 1).data;
          hex = toHex([data[0], data[1], data[2]]);
        } catch {
          // sampling may be blocked by a tainted canvas; ignore
        }
        context.fillStyle = 'rgba(10,12,18,.96)';
        context.fillRect(0, 130, 150, 20);
        context.fillStyle = '#fff';
        context.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
        context.textBaseline = 'middle';
        context.fillText(`${nx},${ny}  ${hex}`, 6, 140.5);
      }, [pointer, loaded, processing, settings.magnifier]);

      const pointOf = (event) => {
        const rect = imgRect();
        if (!rect) return null;
        return {
          rect,
          x: clamp(event.clientX - rect.left, 0, rect.width),
          y: clamp(event.clientY - rect.top, 0, rect.height),
          inside: event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom,
        };
      };

      const hitHandle = (selBox, x, y) => {
        for (const handle of HANDLES) {
          const pos = handleOffsets(handle, selBox.x, selBox.y, selBox.w, selBox.h);
          if (Math.hypot(x - pos.x, y - pos.y) <= HANDLE_HIT) return handle;
        }
        return null;
      };

      const onPointerDown = (event) => {
        if (event.button !== 0 || processingRef.current || finishedRef.current || !loaded) return;
        const point = pointOf(event);
        if (!point || !point.inside) return;
        event.preventDefault();
        event.stopPropagation();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* optional */ }
        const current = selRef.current;
        if (activeToolRef.current !== 'adjust') {
          if (!current) return;
          queueMicrotask(() => {});
          const x = clamp(point.x, current.x, current.x + current.w);
          const y = clamp(point.y, current.y, current.y + current.h);
          const normalized = { x: x / point.rect.width, y: y / point.rect.height };
          const stroke = { tool: activeToolRef.current, points: [normalized] };
          liveRef.current = stroke;
          dragRef.current = { kind: 'draw', pointerId: event.pointerId, rect: point.rect, current };
          redrawAnnotations();
          return;
        }
        if (current) {
          const handle = hitHandle(current, point.x, point.y);
          if (handle) {
            dragRef.current = {
              kind: 'resize', pointerId: event.pointerId, handle, rect: point.rect,
              startX: point.x, startY: point.y, orig: { ...current },
            };
            return;
          }
          if (point.x >= current.x && point.x <= current.x + current.w && point.y >= current.y && point.y <= current.y + current.h) {
            dragRef.current = {
              kind: 'move', pointerId: event.pointerId, rect: point.rect,
              startX: point.x, startY: point.y, orig: { ...current },
            };
            return;
          }
        }
        dragRef.current = {
          kind: 'new', pointerId: event.pointerId, startX: point.x, startY: point.y, rect: point.rect,
        };
        applySel({ x: point.x, y: point.y, w: 0, h: 0 });
      };

      const onPointerMove = (event) => {
        const point = pointOf(event);
        if (point) setPointer({ x: point.x, y: point.y, inside: point.inside });
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId || !point) return;
        if (drag.kind === 'new') {
          const sx = clamp(point.x, 0, drag.rect.width);
          const sy = clamp(point.y, 0, drag.rect.height);
          applySel({
            x: Math.min(drag.startX, sx),
            y: Math.min(drag.startY, sy),
            w: Math.abs(sx - drag.startX),
            h: Math.abs(sy - drag.startY),
          });
        } else if (drag.kind === 'move') {
          const dx = point.x - drag.startX;
          const dy = point.y - drag.startY;
          applySel({
            x: clamp(drag.orig.x + dx, 0, Math.max(0, drag.rect.width - drag.orig.w)),
            y: clamp(drag.orig.y + dy, 0, Math.max(0, drag.rect.height - drag.orig.h)),
            w: drag.orig.w, h: drag.orig.h,
          });
        } else if (drag.kind === 'resize') {
          const orig = drag.orig;
          const dx = point.x - drag.startX;
          const dy = point.y - drag.startY;
          const right0 = orig.x + orig.w;
          const bottom0 = orig.y + orig.h;
          let left = orig.x;
          let top = orig.y;
          let right = right0;
          let bottom = bottom0;
          if (drag.handle.includes('w')) left = clamp(orig.x + dx, 0, right0 - MIN_SELECTION);
          if (drag.handle.includes('e')) right = clamp(right0 + dx, orig.x + MIN_SELECTION, drag.rect.width);
          if (drag.handle.includes('n')) top = clamp(orig.y + dy, 0, bottom0 - MIN_SELECTION);
          if (drag.handle.includes('s')) bottom = clamp(bottom0 + dy, orig.y + MIN_SELECTION, drag.rect.height);
          applySel({ x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top) });
        } else if (drag.kind === 'draw') {
          const current = drag.current;
          const x = clamp(point.x, current.x, current.x + current.w);
          const y = clamp(point.y, current.y, current.y + current.h);
          const normalized = { x: x / drag.rect.width, y: y / drag.rect.height };
          const stroke = liveRef.current;
          if (!stroke) return;
          if (stroke.tool === 'arrow' || stroke.tool === 'rect') {
            if (stroke.points.length < 2) stroke.points.push(normalized);
            else stroke.points[stroke.points.length - 1] = normalized;
          } else {
            const last = stroke.points[stroke.points.length - 1];
            const dist = Math.hypot((normalized.x - last.x) * drag.rect.width, (normalized.y - last.y) * drag.rect.height);
            if (dist >= 1.5) stroke.points.push(normalized);
          }
          redrawAnnotations();
        }
      };

      const finishDrag = (event, cancelled) => {
        const drag = dragRef.current;
        if (!drag || (event && drag.pointerId !== event.pointerId)) return;
        dragRef.current = null;
        try { if (event && event.currentTarget && event.currentTarget.releasePointerCapture) event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
        if (drag.kind === 'draw') {
          const stroke = liveRef.current;
          liveRef.current = null;
          if (cancelled || !stroke) {
            redrawAnnotations();
            return;
          }
          if (stroke.points.length === 1 && (stroke.tool === 'arrow' || stroke.tool === 'rect')) {
            redrawAnnotations();
            return;
          }
          applyStrokes(strokesRef.current.concat([stroke]));
          redrawAnnotations();
          return;
        }
        if (drag.kind === 'new') {
          const current = selRef.current;
          if (cancelled || !current || current.w < MIN_SELECTION || current.h < MIN_SELECTION) {
            if (!cancelled) applySel(null);
            return;
          }
          if (quickConfirm) {
            commitSelection(current);
          }
        }
      };

      const onPointerUp = (event) => {
        finishDrag(event, false);
        if (event && event.currentTarget && event.currentTarget.setPointerCapture) {
          // nothing else; pointer capture released inside finishDrag
        }
      };
      const onPointerCancel = (event) => finishDrag(event, true);
      const onPointerLeave = () => {
        setPointer((prev) => (prev && prev.inside ? { x: prev.x, y: prev.y, inside: false } : prev));
      };

      const onDoubleClick = (event) => {
        if (activeToolRef.current !== 'adjust' || processingRef.current || finishedRef.current) return;
        if (event && event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-shot-toolbar')) return;
        const current = selRef.current;
        const point = pointOf(event);
        if (!current || !point) return;
        if (point.x >= current.x && point.x <= current.x + current.w && point.y >= current.y && point.y <= current.y + current.h) {
          event.preventDefault();
          event.stopPropagation();
          commitSelection(current);
        }
      };

      const rect = loaded ? imgRect() : null;
      const selBox = sel && rect ? { left: rect.left + sel.x, top: rect.top + sel.y, width: sel.w, height: sel.h } : null;
      const hasSelection = !!(sel && sel.w >= MIN_SELECTION && sel.h >= MIN_SELECTION);
      const scaleX = rect && rect.width > 0 && imgRef.current ? imgRef.current.naturalWidth / rect.width : 1;
      const sizeText = selBox && settings.showSize ? `${Math.max(1, Math.round(selBox.width * scaleX))} × ${Math.max(1, Math.round(selBox.height * scaleX))}` : '';
      const sizeStyle = selBox && settings.showSize
        ? {
          left: `${Math.min(Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 1024) - 150), Math.max(8, selBox.left))}px`,
          top: `${selBox.top > 38 ? selBox.top - 28 : selBox.top + selBox.height + 8}px`,
        }
        : undefined;

      let cursor = 'crosshair';
      if (processing) cursor = 'progress';
      else if (activeTool === 'adjust' && hasSelection && pointer && pointer.inside && rect) {
        const handle = hitHandle(sel, pointer.x, pointer.y);
        if (handle) cursor = handleCursor(handle);
        else if (pointer.x >= sel.x && pointer.x <= sel.x + sel.w && pointer.y >= sel.y && pointer.y <= sel.y + sel.h) cursor = 'move';
      }

      const magVisible = settings.magnifier === true && loaded && pointer && pointer.inside && !processing && rect;
      let magStyle = { display: 'none' };
      if (magVisible) {
        let left = rect.left + pointer.x + 18;
        let top = rect.top + pointer.y + 18;
        try {
          if (left + 156 > window.innerWidth) left = rect.left + pointer.x - 156;
          if (top + 156 > window.innerHeight) top = rect.top + pointer.y - 156;
        } catch { /* viewport math */ }
        magStyle = { display: 'block', left: `${Math.max(4, Math.round(left))}px`, top: `${Math.max(4, Math.round(top))}px` };
      }

      const hintKey = processing ? null : !loaded ? 'overlay.loading' : quickConfirm ? 'overlay.hint.quick' : activeTool === 'adjust' ? 'overlay.hint.adjust' : 'overlay.hint.draw';
      const tipText = processing ? tr('overlay.processing') : tr(hintKey);

      const toolButtons = annotationsEnabled && !quickConfirm
        ? [
          ['adjust', 'toolbar.adjust'],
          ['pen', 'toolbar.pen'],
          ['arrow', 'toolbar.arrow'],
          ['rect', 'toolbar.rect'],
          ['mosaic', 'toolbar.mosaic'],
        ].map(([tool, labelKey]) => h('button', {
          key: tool,
          type: 'button',
          className: 'dsh-shot-tool',
          'data-tool': tool,
          'aria-pressed': activeTool === tool ? 'true' : 'false',
          disabled: !hasSelection || processing,
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            setActiveTool(tool);
          },
        }, tr(labelKey)))
        : null;

      return ReactDOM.createPortal(
        h('div', {
          className: 'dsh-shot-overlay',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': tr('overlay.label'),
          style: { cursor },
          onPointerDown,
          onPointerMove,
          onPointerUp,
          onPointerCancel,
          onPointerLeave,
          onDoubleClick,
          onContextMenu: (event) => {
            event.preventDefault();
            if (!processing && !finishedRef.current) onCancel();
          },
        },
          h('img', {
            ref: imgRef,
            className: 'dsh-shot-img',
            src: url,
            alt: '',
            draggable: false,
            onLoad: () => setLoaded(true),
            onError: () => {
              if (finishedRef.current) return;
              finishedRef.current = true;
              onFailed && onFailed(new Error(tr('error.badImage')));
            },
          }),
          h('canvas', {
            ref: annoCanvasRef,
            className: 'dsh-shot-anno',
            style: rect ? { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` } : { display: 'none' },
            'aria-hidden': 'true',
          }),
          selBox
            ? h('div', {
              className: 'dsh-shot-sel' + (activeTool !== 'adjust' ? ' dsh-shot-sel-draw' : ''),
              style: { left: `${selBox.left}px`, top: `${selBox.top}px`, width: `${selBox.width}px`, height: `${selBox.height}px` },
            })
            : h('div', { className: 'dsh-shot-shade' }),
          hasSelection && activeTool === 'adjust' && !processing
            ? HANDLES.map((handle) => {
              const pos = handleOffsets(handle, selBox.left, selBox.top, selBox.width, selBox.height);
              return h('div', {
                key: handle,
                className: 'dsh-shot-handle',
                'data-handle': handle,
                style: { left: `${pos.x}px`, top: `${pos.y}px`, cursor: handleCursor(handle) },
              });
            })
            : null,
          selBox && settings.showSize ? h('div', { className: 'dsh-shot-size', style: sizeStyle }, sizeText) : null,
          h('div', { className: 'dsh-shot-tip' }, tipText),
          h('div', { className: 'dsh-shot-mag', style: magStyle, 'aria-hidden': 'true' },
            h('canvas', { ref: magCanvasRef, width: 150, height: 150 })),
          hasSelection && !quickConfirm
            ? h('div', {
              className: 'dsh-shot-toolbar',
              role: 'toolbar',
              onPointerDown: (event) => { event.stopPropagation(); },
              onPointerMove: (event) => { event.stopPropagation(); },
              onPointerUp: (event) => { event.stopPropagation(); },
              onDoubleClick: (event) => { event.stopPropagation(); },
              onClick: (event) => { event.stopPropagation(); },
            },
              toolButtons ? h('div', { className: 'dsh-shot-tools' }, toolButtons) : null,
              annotationsEnabled && strokes.length > 0
                ? h(React.Fragment, null,
                  h('button', {
                    type: 'button', className: 'dsh-shot-tool', 'data-action': 'undo', disabled: processing,
                    onClick: (event) => { event.preventDefault(); event.stopPropagation(); undoStroke(); },
                  }, tr('toolbar.undo')),
                  h('button', {
                    type: 'button', className: 'dsh-shot-tool', 'data-action': 'clear', disabled: processing,
                    onClick: (event) => { event.preventDefault(); event.stopPropagation(); clearStrokes(); },
                  }, tr('toolbar.clear')))
                : null,
              h('button', {
                type: 'button', className: 'dsh-shot-btn', 'data-action': 'cancel', disabled: processing,
                onClick: (event) => { event.preventDefault(); event.stopPropagation(); if (!finishedRef.current) onCancel(); },
              }, tr('overlay.cancel')),
              h('button', {
                type: 'button', className: 'dsh-shot-btn dsh-shot-btn-primary dsh-shot-confirm', 'data-action': 'confirm', disabled: processing,
                onClick: (event) => { event.preventDefault(); event.stopPropagation(); commitSelection(); },
              }, processing ? tr('overlay.processing') : tr('toolbar.confirm')))
            : null
        ),
        document.body,
      );
    }

    // -------------------------------------------------------------- composer UI

    function ScreenshotControl(props) {
      const { subscribe, getSnapshot, pluginCtx, sessionId, inputActions, settingsStore } = props;
      const localeSnapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
      const activeLocale = localeSnapshot && typeof localeSnapshot.active === 'string' ? localeSnapshot.active : 'zh';
      const tr = useCallback((key, vars) => formatText(activeLocale, key, vars), [activeLocale]);
      const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot, settingsStore.getSnapshot);

      const [busy, setBusy] = useState(false);
      const [overlay, setOverlay] = useState(null);
      const [toast, setToast] = useState('');
      const [menuOpen, setMenuOpen] = useState(false);
      const anchorRef = useRef(null);
      const busyRef = useRef(false);
      const overlayRef = useRef(null);
      const abortRef = useRef(null);
      const toastTimerRef = useRef(null);
      const aliveRef = useRef(true);
      overlayRef.current = overlay;

      useEffect(() => {
        aliveRef.current = true;
        return () => {
          aliveRef.current = false;
          if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
          }
          if (abortRef.current) {
            try { abortRef.current.abort(); } catch { /* already aborted */ }
            abortRef.current = null;
          }
          const current = overlayRef.current;
          if (current && current.url) {
            try { URL.revokeObjectURL(current.url); } catch { /* already revoked */ }
          }
        };
      }, []);

      useEffect(() => {
        if (settings.enabled) return;
        if (abortRef.current) {
          try { abortRef.current.abort(); } catch { /* already aborted */ }
          abortRef.current = null;
        }
        const current = overlayRef.current;
        if (current) {
          overlayRef.current = null;
          if (current.url) {
            try { URL.revokeObjectURL(current.url); } catch { /* already revoked */ }
          }
          setOverlay(null);
        }
      }, [settings.enabled]);

      const showToast = useCallback((message) => {
        if (!aliveRef.current) return;
        setToast(message || '');
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = null;
        }
        if (message) {
          toastTimerRef.current = window.setTimeout(() => {
            toastTimerRef.current = null;
            if (aliveRef.current) setToast('');
          }, 3400);
        }
      }, []);

      const closeOverlay = useCallback(() => {
        const current = overlayRef.current;
        overlayRef.current = null;
        if (current && current.url) {
          try { URL.revokeObjectURL(current.url); } catch { /* already revoked */ }
        }
        if (aliveRef.current) setOverlay(null);
      }, []);

      const start = useCallback(async () => {
        const initialSettings = settingsStore.getSnapshot();
        if (!initialSettings.enabled) return;
        if (busyRef.current || overlayRef.current !== null) return;
        busyRef.current = true;
        if (aliveRef.current) setBusy(true);
        showToast('');
        debugLog(initialSettings, 'capture requested');
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          let response;
          try {
            response = await fetch(apiUrl('capture'), {
              method: 'GET', cache: 'no-store', headers: { accept: 'image/png' }, signal: controller.signal,
            });
          } catch (error) {
            if (error && error.name === 'AbortError') return;
            throw new Error(tr('error.network'));
          }
          if (!response.ok) {
            let detail = '';
            let code = '';
            try {
              const data = await response.json();
              if (data && data.error) {
                code = typeof data.error.code === 'string' ? data.error.code : '';
                if (typeof data.error.message === 'string') detail = data.error.message;
              }
            } catch {
              // Non-JSON error body.
            }
            throw new Error(mapHostError(code, response.status, detail, tr));
          }
          let blob;
          try {
            blob = await response.blob();
          } catch {
            throw new Error(tr('error.capture'));
          }
          if (!blob || blob.size === 0 || !/^image\//.test(blob.type || '')) throw new Error(tr('error.badImage'));
          const url = URL.createObjectURL(blob);
          if (!aliveRef.current || !settingsStore.getSnapshot().enabled) {
            try { URL.revokeObjectURL(url); } catch { /* already revoked */ }
            return;
          }
          const nextOverlay = { url };
          overlayRef.current = nextOverlay;
          setOverlay(nextOverlay);
          debugLog(settingsStore.getSnapshot(), 'capture ready', { bytes: blob.size });
        } catch (error) {
          if (error && error.name === 'AbortError') return;
          if (aliveRef.current) showToast(error && error.message ? error.message : tr('error.capture'));
          debugLog(settingsStore.getSnapshot(), 'capture failed', error);
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
          busyRef.current = false;
          if (aliveRef.current) setBusy(false);
        }
      }, [settingsStore, showToast, tr]);

      const handleComplete = useCallback((file) => {
        closeOverlay();
        const currentSettings = settingsStore.getSnapshot();
        const result = attachFile(file, { sessionId, inputActions, ctx: pluginCtx });
        debugLog(currentSettings, 'attach result', result, { type: file.type, bytes: file.size });
        if (result.ok) {
          showToast(tr('toast.added'));
          focusComposer();
          return;
        }
        if (result.reason === 'busy') showToast(tr('error.busy'));
        else if (result.reason === 'no-session') showToast(tr('error.noSession'));
        else if (result.reason === 'unavailable') showToast(tr('error.unavailable'));
        else showToast(result.message || tr('error.attach'));
      }, [closeOverlay, inputActions, pluginCtx, sessionId, settingsStore, showToast, tr]);

      const handleFailed = useCallback((error) => {
        closeOverlay();
        debugLog(settingsStore.getSnapshot(), 'overlay failed', error);
        showToast(error && error.message ? error.message : tr('error.capture'));
      }, [closeOverlay, settingsStore, showToast, tr]);

      const handleCancel = useCallback(() => { closeOverlay(); }, [closeOverlay]);

      const hasSession = typeof sessionId === 'string' && sessionId !== '';
      const anchorRect = menuOpen && anchorRef.current ? anchorRef.current.getBoundingClientRect() : null;
      const trigger = h('button', {
        type: 'button',
        className: 'dsh-shot-trigger' + (settings.enabled ? '' : ' dsh-shot-trigger-off'),
        title: settings.enabled ? tr('trigger.tooltip') : tr('trigger.off.tooltip'),
        'aria-label': settings.enabled ? tr('trigger.tooltip') : tr('trigger.off.tooltip'),
        'aria-busy': busy ? 'true' : undefined,
        'aria-pressed': settings.enabled ? undefined : 'false',
        disabled: !hasSession || busy,
        onMouseDown: (event) => { event.preventDefault(); },
        onClick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!settings.enabled) {
            setMenuOpen(true);
            return;
          }
          void start();
        },
      },
        h(IconCamera, { size: 15, off: !settings.enabled }),
        h('span', { className: 'dsh-shot-trigger-label' }, settings.enabled ? tr('trigger.label') : tr('trigger.off')),
        busy ? h('span', { className: 'dsh-shot-spinner', 'aria-hidden': 'true' }) : null);
      const caret = h('button', {
        type: 'button',
        className: 'dsh-shot-caret',
        title: tr('trigger.settings'),
        'aria-label': tr('trigger.settings'),
        'aria-haspopup': 'dialog',
        'aria-expanded': menuOpen ? 'true' : 'false',
        onMouseDown: (event) => { event.preventDefault(); },
        onClick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          setMenuOpen((open) => !open);
        },
      }, h(IconChevron, { size: 12 }));

      return h(React.Fragment, null,
        h('span', { className: 'dsh-shot-controls', ref: anchorRef }, trigger, caret),
        overlay
          ? h(CaptureOverlay, {
            url: overlay.url,
            tr,
            settings,
            onCancel: handleCancel,
            onComplete: handleComplete,
            onFailed: handleFailed,
          })
          : null,
        menuOpen
          ? h(SettingsPopover, {
            tr,
            settings,
            store: settingsStore,
            anchorRect,
            onClose: () => setMenuOpen(false),
          })
          : null,
        toast
          ? ReactDOM.createPortal(h('div', { className: 'dsh-shot-toast', role: 'status', 'aria-live': 'polite' }, toast), document.body)
          : null);
    }

    // -------------------------------------------------------------- plugin apply

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NAMESPACE, { zh: ZH, en: EN }), 'dsh-screenshot: locale dictionaries');
        const subscribe = (listener) => ctx.locale.subscribe(listener);
        const getSnapshot = () => ctx.locale.getSnapshot();
        const currentLang = () => {
          try {
            const snapshot = ctx.locale.getSnapshot();
            return snapshot && typeof snapshot.active === 'string' ? snapshot.active : 'zh';
          } catch {
            return 'zh';
          }
        };
        const translate = (key, vars) => formatText(currentLang(), key, vars);

        const settingsStore = createSettingsStore();
        void settingsStore.hydrate();

        ctx.effect(() => {
          const style = document.createElement('style');
          style.id = 'dsh-screenshot-style';
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => { try { style.remove(); } catch { /* already removed */ } };
        }, 'dsh-screenshot: styles');

        const onBackToChat = () => {
          try {
            const layout = typeof ctx.get === 'function' ? ctx.get('layout') : undefined;
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel('conversation');
          } catch {
            // The sidebar remains available if the layout service is absent.
          }
        };

        ctx.effect(() => {
          const disposers = [
            ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
              name: 'conversation.input.left',
              id: 'dsh-screenshot-trigger',
              order: 30,
            }, (slotProps) => h(SlotBoundary, null, h(ScreenshotControl, {
              ...slotProps,
              subscribe,
              getSnapshot,
              pluginCtx: ctx,
              settingsStore,
            })))),
            ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
              name: 'sidebar.panellist',
              id: 'dsh-screenshot',
              order: 43,
              label: () => translate('page.title'),
            }, (slotProps) => h(ScreenshotGlyph, { ...slotProps }))),
            ctx.slots.inject('main', () => ctx.slots.register({
              name: 'main',
              key: 'dsh-screenshot',
            }, (slotProps) => h(SlotBoundary, null, h(SettingsPage, {
              ...slotProps,
              subscribe,
              getSnapshot,
              settingsStore,
              onBackToChat,
            })))),
          ];
          return () => {
            for (const dispose of disposers) {
              if (typeof dispose === 'function') {
                try { dispose(); } catch { /* already removed */ }
              }
            }
          };
        }, 'dsh-screenshot: client slots');
      },
    };
  },
});
