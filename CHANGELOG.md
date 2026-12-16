# Changelog

## 0.2.2 — 2026-12-16

- **移除截图快捷键功能**（用户反馈真实 DSH 窗口中快捷键不生效）：客户端模块 `inject` 去掉 `shortcuts`；删除 `ctx.shortcuts.register(...)` 调用、快捷键命令 `dsh-screenshot.capture` 与控制器映射；`package.json` 的 `dsh.client.inject` 移除 `@deepseek-ai/dsh-client-shortcuts`。
- **设置项 7 → 6**：删除 `shortcutEnabled` 开关及其 UI 行与文案；旧存储中残留的 `shortcutEnabled` 键会被 `parseSettings` 忽略并在下次写入时丢弃；其余 6 个开关（enabled/annotations/magnifier/showSize/quickConfirm/debugLog）不变。版本/文档相关描述更新。
- **清理测试与文档**：删除 `test/web-shortcut-test.mjs`、`test/web-shortcut-input.ps1` 与 `npm run test:web-shortcut`；Chromium 组件测试改为断言未注入 `shortcuts`、未注册快捷键命令、设置弹层 6 个开关且无 `shortcutEnabled`；README/locale 移除快捷键说明并注明仅按钮触发。
- 其余功能保持：常驻捕获 worker 提速、双屏/DPI 测试、标注、放大镜、设置页与入口、两段式入草稿、安全边界。`node:test` 14/14、Chromium 组件测试 5/5、实机双屏测试通过。

## 0.2.1 — 2026-12-16

- **响应提速**：新增常驻 `capture-worker.ps1`（插件激活即预热、一次完成 DPI 感知/Add-Type/WinForms 加载；20 分钟空闲自动回收；异常回退一次性 `capture.ps1`）。双屏 5120×1440 整屏捕获端到端从 569–607 ms 降至 136–179 ms（约 3.7–4.3 倍；copy 35–47 ms、PNG 保存 87–92 ms，worker 初始化 149 ms）。`GET /capture` 新增 `x-capture-worker/copy-ms/save-ms/dpi-mode` 响应头，`/health` 增加 `workerReady`、`worker` 状态。
- **客户端去重解码**：截取响应到达后直接创建 object URL 并显示遮罩，去掉显示前额外的 `new Image()` 预加载解码。
- **Web 模式快捷键**：实机审计确认 Microsoft Edge 占用 Ctrl+Shift+S（页面收不到且后续输入被抢），Chrome 可送达；因此 `web:macos`/`web:windows` 默认改为 `primary+alt+S`（Ctrl+Alt+S，经 Edge/Chrome 实测可用），Desktop 默认保持 `primary+shift+S`，`web:linux` 保持不绑定。相关 UI 文案、locale 与 README 同步更新。
- **新增实机测试**：`test/real-display-test.mjs`（双屏负坐标捕获 + 置顶纯色夹具像素校验 + 每屏 DPI 探测；`npm run test:display`）；`test/web-shortcut-test.mjs`（有头 Edge/Chrome 物理按键注入 + 后续键检测；`npm run test:web-shortcut`）；Chromium 组件测试支持 `DSH_HARNESS_SCALE=1.5` 强制 DPR。
- 实测结果：双屏 2×2560×1440（主屏 0,0 / 副屏 -2560,0，均 100%），捕获 5120×1440 189 ms，双屏夹具四点 RGB 完全一致；DPR=1 与 1.5 组件测试均 5/5 通过；`node:test` 14/14 通过。本机两屏均 100%，物理混合 DPI 需把任一屏调至 125%/150% 后重跑脚本复测。

## 0.2.0 — 2026-12-16

### 新增

- **功能开关入口（双入口）**：输入框「截图」按钮右侧 `▾` 弹出设置面板；左侧边栏「截图」入口打开完整设置页（含使用说明与返回对话）。
- **7 个持久化开关**：启用截图功能（总开关）、标注工具、取色放大镜、快捷键 Ctrl+Shift+S、显示选区尺寸、松开即添加、调试日志。宿主新增 `GET/PUT /api/dsh-screenshot/settings`，校验布尔键后存入 DSH 存储域 `dsh_screenshot`（`domain.global`），浏览器 `localStorage` 作离线兜底；存储不可用时退化为内存态并返回 `persisted:false`。
- **选区二次调整**：松手后选区保留，8 个边角手柄缩放、选区内部拖动移动、方向键 1px / Shift 10px 微调、双击或 Enter 确认、`Ctrl+Z` 撤销标注。
- **取色放大镜**：指针移动/拖动/绘制时显示 13px 源区域放大、像素坐标与 `#RRGGBB`。
- **标注工具**：画笔、箭头、矩形、马赛克、撤销、清空；标注按整图归一化坐标保存，调整选区不会错位；最终与裁剪底图合成输出。
- **总开关关闭态**：按钮显示「截图·关」并保留入口，点击打开设置；快捷键 `pass`；重开即恢复。
- **图标 `icon.svg`**（`exports["./icon"]`）与中英文插件页说明更新。
- **测试与工程化**：`logic.js` 纯函数拆分；`node:test` 14 项测试（纯函数 8 + 真实 HTTP/PowerShell 路由 6）；真实 Chromium（Edge headless + React 18.3.1 UMD）组件端到端 5 项测试；`package.json` 增加 `test` / `test:client` 脚本。

### 改进

- 捕获取消链路：客户端 `AbortController` 断开或遮盖关闭时，宿主 `res close` 中止 PowerShell 子进程；排队请求出队先检查取消。
- 临时文件清扫：插件激活时清理超过 1 小时的 `dsh-screenshot-*.png` 残留。
- 错误码映射：客户端按宿主 `error.code`（`unsupported_platform`、`capture_timeout`、`forbidden`、`spawn_failed` 等）显示本地化提示；仅 5xx 在宿主日志报错。
- 调试日志开关（默认关）：仅在浏览器控制台输出 `[dsh-screenshot]` 诊断，不落盘不联网。

### 修复

- 修复选区移动/缩放手柄拖动时缺少显示矩形导致无法调整的问题（由 Chromium 组件测试发现）。

## 0.1.0 — 2026-12-16

- 首个版本：DSH Desktop 0.3.0-rc.2 Windows 截图插件。
- 宿主：仅本机同源可用的 `GET /api/dsh-screenshot/capture`（虚拟桌面 PNG）与 `/health`；PowerShell 5.1 截屏、DPI 感知、15 秒超时、并发串行化、临时文件即用即删。
- 客户端：输入框左侧「截图」按钮与可自定义快捷键（默认主修饰键 + Shift + S）；全窗口框选遮罩、实时像素尺寸提示、Esc/右键/按钮取消；Canvas 按原图像素裁剪，PNG 超 18 MiB 时回退 JPEG。
- 入草稿：优先合成文档级 paste 事件复用 DSH 输入框原生校验；失败回退 `conversation.createDrafts` + `inputActions.addAttachments`，被拒绝时释放草稿并提示。
- 安全：拒绝跨源、非回环 Host/连接、转发头与远程连接信任；不读取/写入剪贴板，不持久化截图。
