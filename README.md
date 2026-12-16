# 截图（dsh-screenshot）

DeepSeek Harness（DSH）插件：在 DSH 内一键截取屏幕区域，可选标注，并把截图作为图片草稿直接加入当前会话输入框，免去“用别的软件截图 → 保存/复制 → 再拖进 DSH”的来回切换。

当前版本：**v0.2.2**。变更见 [CHANGELOG.md](./CHANGELOG.md)。本版已移除截图快捷键功能，仅保留点击「截图」按钮触发。

## 使用方式

启用插件并刷新 DSH 窗口后，当前会话输入框左侧工具栏出现「截图」按钮（相机图标 + 文字），右侧带一个 `▾` 设置入口：

1. 点击输入框左侧的「截图」按钮抓取整屏快照。**v0.2.2 起不再注册任何键盘快捷键**（实测在真实 DSH 窗口内快捷键不生效，故整体移除；`shortcuts` 注入、快捷键命令、`shortcutEnabled` 开关与相关文案/测试均已删除）。触发后 DSH 窗口铺开刚抓到的整屏快照。
2. **框选**：按住鼠标左键拖动生成选区。
3. **调整选区**（默认模式，松开鼠标后选区保留）：
   - 按住选区内部拖动可移动；拖动 8 个边角手柄可缩放；
   - 方向键每次移动 1 像素，`Shift` + 方向键每次 10 像素；
   - 右上/选区旁实时显示选区原始像素尺寸；指针在快照上时显示**取色放大镜**（局部像素放大、坐标、十六进制颜色值）。
4. **标注**（可在设置中关闭）：选区工具条提供「调整 / 画笔 / 箭头 / 矩形 / 马赛克」。选中画笔、箭头、矩形或马赛克后在选区内部拖动即可绘制；`Ctrl+Z`（macOS 为 Cmd+Z）撤销上一笔，「清空」移除全部标注。标注以整图坐标为基准，之后再移动或缩放选区，已画内容仍留在原图位置。
5. **确认**：按 `Enter`、在选区内双击或点击工具条「添加到输入框」。截图（含标注）按原图像素裁剪、编码为 PNG 加入当前会话草稿附件栏，可继续删除、追加、配合文字一起发送；不会自动发送。
6. **取消**：按 `Esc`、右键或点击「取消」退出，不产生任何附件。

可选模式：在设置中开启「松开即添加」后，拖动框选并松开鼠标就立即把选区加入输入框，跳过选区调整与标注（适合快速连拍）。

> DSH 本身已支持把剪贴板里的图片文件直接粘贴进输入框（输入框编辑器处理 `paste` 事件中的文件项）。本插件补齐的是“在 DSH 里直接框选、标注并一步进入草稿”的链路，不抢系统快捷键、不读写剪贴板，也不影响原有 Ctrl+V 粘贴方式。

## 功能开关入口

有两个入口，操作同一份持久化设置：

1. **输入框按钮右侧 `▾`**：打开紧凑设置面板，列全部开关；点击面板外部或按 `Esc` 关闭。
2. **左侧边栏「截图」**：打开完整设置页，包含全部开关、使用步骤与说明，可点「返回对话」。

| 开关 | 默认 | 作用 |
|---|---|---|
| 启用截图功能（总开关） | 开 | 关闭后输入框「截图」按钮变为「截图·关」；点击关闭态按钮会打开设置面板，可随时重新开启。总开关关闭或重开都不影响设置入口本身。 |
| 标注工具 | 开 | 显示/隐藏画笔、箭头、矩形、马赛克、撤销、清空工具条。关闭后仅保留选区调整与确认。 |
| 取色放大镜 | 开 | 指针在快照上移动、拖动或绘制时显示局部放大、像素坐标与 `#RRGGBB` 颜色值。 |
| 显示选区尺寸 | 开 | 显示选区原始像素宽高标签。 |
| 松开即添加 | 关 | 开启后松开鼠标立即加入输入框，跳过调整与标注。 |
| 调试日志 | 关 | 在浏览器控制台输出截图流程日志（`[dsh-screenshot]`），不落盘、不联网，仅排查用。 |

持久化：宿主侧 `settings` 路由把开关写入 DSH 存储域 `dsh_screenshot`（全局 `domain.global`，带布尔 schema 校验）；插件条目里 `logic.js` 的 `DOMAIN_SPEC` 声明该域。浏览器同时把最新值缓存到本机 `localStorage` 作为离线兜底；若宿主存储暂不可用，路由退化为内存态并返回 `persisted:false`，不阻塞使用。

## 架构与数据流

| 文件 | 运行位置 | 职责 |
|---|---|---|
| `logic.js` | 宿主 & 测试（ESM，纯函数） | 默认开关、设置校验、存储域声明、PNG 魔数校验、截屏元数据解析、回环同源判定、过期临时文件判定 |
| `index.js` | DSH 宿主进程 | 注册仅本机同源可用的 HTTP 路由：捕获、健康检查、设置读写；管理常驻 PowerShell 捕获 worker（预热、20 分钟空闲回收、取消/超时终止、异常回退一次性脚本）、超时/取消、串行队列、临时文件清理与设置持久化 |
| `capture-worker.ps1` | Windows PowerShell 5.1（常驻、`-STA`、隐藏窗口） | 进程启动时一次完成 DPI 感知（per-monitor-v2）、`Add-Type` 与 WinForms/GDI+ 加载；从 stdin 读取 `{id,out}` 命令，`VirtualScreen → CopyFromScreen → PNG`，stdout 输出带耗时与尺寸的 JSON |
| `capture.ps1` | Windows PowerShell 5.1（一次性回退） | worker 无法启动/异常退出时使用：置 DPI 感知、截取虚拟桌面 PNG、输出 JSON 元数据 |
| `client.js` | DSH Web 客户端（`window.__ModuleLoader__.load`） | 输入框按钮 + `▾` 面板、侧边栏/主页面设置页、设置 store、全窗口框选/调整/放大镜/标注遮罩、Canvas 裁剪合成与两段式入草稿 |
| `package.json`、`cordis.patch.yml`、`icon.svg`、`locale/*.json` | 插件清单与元数据 | bundle 插入条目 `dsh-screenshot` → `@local/dsh-screenshot`、client 入口与注入依赖、图标、中英文插件页说明 |
| `test/*.test.mjs`、`test/client-harness*.{mjs,js}` | 自动化测试 | `node:test` 纯函数与真实 HTTP 路由测试；真实 Chromium（Edge headless）组件端到端测试 |

### 宿主路由

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/dsh-screenshot/health` | 版本、平台、捕获/设置能力探针 |
| `GET` | `/api/dsh-screenshot/capture` | 捕获整个 Windows 虚拟桌面为 PNG；响应头 `x-capture-width/height/left/top/ms`，`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`；不接收任何调用方坐标参数 |
| `GET` | `/api/dsh-screenshot/settings` | 读取当前功能开关（默认值合并） |
| `PUT` | `/api/dsh-screenshot/settings` | 提交部分开关（仅接受 7 个已知布尔键，忽略未知键，非布尔返回 400 `invalid_settings`）；写入 DSH 存储域，返回合并后的完整设置 |

捕获请求带取消链路：客户端 `AbortController` 断开时，宿主收到 `res` 的 `close` 事件即 `abort`，终止正在运行的 PowerShell 子进程；排队中的请求在出队时发现已取消则直接结束。客户端在关闭/卸载时中止进行中的捕获并回收 object URL。

### 客户端数据流

```text
点击「截图」按钮（总开关开启时）
        │  fetch GET /api/dsh-screenshot/capture（同源，AbortController）
        ▼
宿主 index.js ── 串行队列 ── 常驻 capture-worker.ps1（插件激活即预热，一次初始化 149 ms）
        │                        stdin {id,out} → VirtualScreen → CopyFromScreen（约 35–47 ms）→ PNG 保存（约 87–92 ms）
        │                        stdout JSON + 元数据；读文件校验 PNG 魔数 → 删除临时文件
        │                        （worker 启动失败/退出时回退一次性 capture.ps1）
        ▼
响应 image/png + 尺寸/耗时响应头
        │
        ▼
客户端：Blob → object URL → 预加载 Image → 全窗口框选遮罩
        │  框选/移动/缩放手柄/方向键微调 + 取色放大镜 + 标注（画笔/箭头/矩形/马赛克）
        │  Enter / 双击 / 「添加到输入框」确认
        ▼
Canvas：按 naturalWidth / 显示宽度裁剪原图选区 → 叠加整图坐标的标注 Canvas → PNG Blob
        （>18 MiB 时回退 JPEG 质量 0.92）→ File
        │
        ▼
attachFile(file)
  ① 首选：document.body 派发带 DataTransfer(File) 的合成 paste 事件
     → DSH 0.3+ 文档级 paste 路由把它交给聚焦/主输入框 → 走 InputBar 原生 intake 校验并建草稿
  ② 回退：ctx.get('conversation').createDrafts(sessionId, [file], true)
     + slotProps.inputActions.addAttachments(ids)
     （被拒绝时释放草稿；无控制器/无会话时给出明确 toast）
        │
        ▼
草稿附件栏出现缩略图 → 用户按原有方式发送（宿主复核单张 ≤20 MiB、单条 ≤20 张、合计 ≤200 MiB）
```

### 关键设计选择

- **宿主捕获，而不是浏览器 `getDisplayMedia` / Electron `desktopCapturer`**：DSH Desktop preload 只暴露受限产品 API，没有截图/剪贴板能力，也没有为 `getDisplayMedia` 安装主进程处理器。宿主插件启动系统自带 PowerShell 5.1 + `System.Drawing` 最稳，无需原生模块或额外安装。
- **常驻捕获 worker 提速（v0.2.1）**：一次性 PowerShell 每次点击都要重新启动进程、`Add-Type` 编译 DPI P/Invoke、加载 WinForms/GDI+，在双屏 5120×1440 下实测每次 569–607 ms。改为插件激活即预热一个常驻 worker 并复用 stdin/stdout 通道后，双屏整屏捕获端到端降至 136–179 ms（复制 35–47 ms + PNG 保存 87–92 ms），约 **3.7–4.3 倍**加速；客户端同时去掉重复的图片预加载解码，收到响应即显示遮罩与载入提示。
- **整屏捕获一次，在 DSH 内框选**：系统级置顶透明选区窗口需要 Electron 主进程创建 `BrowserWindow`，超出插件边界。插件在不透明遮罩中显示整屏快照，所有选区/标注坐标最终映射回原图像素裁剪，支持多显示器虚拟桌面（含负坐标）；标注按整图归一化坐标存储，因此调整选区不会错位标注。
- **两段式入草稿**：首选合成 `paste` 事件复用 DSH 自己的文档级路由与校验；无该路由时回退草稿服务公开方法。两条路径都由 DSH 草稿注册表管理内存与提交。
- **设置双入口 + DSH 存储**：`▾` 弹层用于就地切换，侧边栏页面用于查看说明与完整开关；总开关关闭时按钮保留为「截图·关」并打开设置，避免“关掉后找不到入口”。
- **不碰剪贴板、不保存截图**：临时 PNG 只落系统临时目录、读完即删，启动时顺带清扫超过 1 小时的 `dsh-screenshot-*.png` 残留；插件不保存任何截图或历史。

## 安全与隐私边界

- 所有路由（含设置读写）只接受**本机回环 + 同源**请求：`Host` 必须是 `127.0.0.1`/`localhost`/`::1`；`remoteAddress` 必须是回环地址；`Origin` 若存在必须与 `Host` 同源；`Sec-Fetch-Site: cross-site` 拒绝；携带 `X-Forwarded-For` / `X-Forwarded-Host` / `Forwarded` / `Via` 的代理或隧道请求拒绝。
- **不采用** DSH 连接信任准入：远程接入或端口转发的客户端即使已通过 DSH 认证，也不会拿到宿主屏幕画面（403）。桌面载具 `dsh-app://app/api/...` 由主进程 `forwardWebRequest` 转发到宿主回环地址并剥离 `origin/host/sec-fetch-site`，因此正常桌面调用通过，而跨源/隧道请求仍被拒。
- 捕获路由仅 `GET`，设置路由仅 `GET`/`PUT`；其他方法 405 并带 `Allow`；响应统一 `no-store` 与 `nosniff`；请求体上限 8 KiB。
- 总开关关闭时点击关闭态按钮只打开设置，不发起捕获；框选遮罩关闭前不写入附件。v0.2.2 已完全移除快捷键注册与相关注入。
- 已知残余面：同一台机器的任意本地进程本身就能调用 Windows 截图 API，本机回环端点不额外防“本机恶意进程”；它防的是网页跨站读取与远程/隧道访问。更强隔离需 DSH 上游提供 per-page token 或 Electron IPC 截图桥，本插件已把捕获封装为独立路由/脚本，后续可替换。

## 兼容性

- **DSH Desktop 0.3.0-rc.2（Windows）**：按其已安装客户端源码核对实现：
  - `conversation.input.left`、`sidebar.panellist`、`main` 列表/键控 slot 的注册形式（与已安装的 `requirement-coach` 一致）；
  - v0.2.2 起不再注入或调用 `ctx.shortcuts`（已移除快捷键命令注册；`dsh.client.inject` 仅保留 conversation 与 locale）。
  - 输入框文档级 paste 路由（`createComposerFileIntake` + `InputBar registerFileIntake`）；
  - `ConversationController.createDrafts(sessionId, files, uploadImages)` 与 `InputActions.addAttachments(ids)`；
  - 宿主 `ctx.webServer.register({ kind:'exact', path, handler })` 与 `ctx.storageDomain.open(DOMAIN_SPEC)`（`domain.global.get()/set()`；`tables:{}` + `global` 受 `dsh-storage-domain` 支持）。
- **系统**：Windows 10/11，自带 Windows PowerShell 5.1（`powershell.exe`）。非 Windows 宿主捕获路由返回 501，客户端映射为明确提示，不影响 DSH 其他功能。
- **DSH Web（本机浏览器访问本机 DSH 服务）**：可用，前提是页面与宿主同机同源；其他设备经远程通道访问返回 403。
- **图片限制**：遵循 DSH 宿主默认上限（单张 20 MiB、单条 20 张、合计 200 MiB；PNG/JPEG/WebP/GIF）。选区 PNG 超过 18 MiB 时客户端自动回退 JPEG（0.92）。

## 自动化验证（2026-12-16，v0.2.2）

1. **`node --test test/*.test.mjs`：14/14 通过**
   - `logic.test.mjs`（8 项）：默认开关与键集合（6 个：enabled/annotations/magnifier/showSize/quickConfirm/debugLog）、设置解析/部分更新/非布尔拒绝、补丁清洗、存储域 schema、截屏元数据解析、PNG 魔数校验、回环/同源请求判定矩阵、过期临时文件判定（版本断言 0.2.2）。
   - `host-route.test.mjs`（6 项，真实 `http.createServer` + 真实 PowerShell 捕获）：`/health` 返回 0.2.2 与能力；`/settings` GET 默认值、PUT 部分更新与回读（内存回退模式）、非布尔 400 `invalid_settings`、非法 JSON 400、跨源/非法 Host/代理头/跨站 403、`POST` 405 与 `Allow`、`GET /capture` 返回有效 PNG 且 IHDR 尺寸与 `x-capture-width/height` 一致（走常驻 worker，首次含初始化约 0.44 秒）。
2. **`node test/client-harness.mjs`：真实 Chromium（Edge headless）+ React 18.3.1 UMD 组件端到端 5/5 通过（DPR=1 与 `DSH_HARNESS_SCALE=1.5` 强制 150% 设备缩放均通过）**
   - 用真实 `client.js` 的模块注册与 `apply(fakeCtx)`，渲染实际输入框槽位组件；`fetch` 由测试桩注入 800×600 渐变的 PNG 与设置接口；测试坐标按视口比例生成，适配不同 DPR 下的 CSS 视口。
   - ① 框选 → 拖动 SE 手柄放大 → 方向键 +1px / Shift+方向键 +10px（尺寸不变）→ Enter → 合成粘贴尝试后回退草稿 API：`createDrafts('session-1', [File], true)`、`addAttachments(['draft-1'])`；解码 PNG 尺寸与选区标签一致，中心像素与底图对应位置误差 ≤14。
   - ② 标注：工具条含调整/画笔/箭头/矩形/马赛克；画笔绘制 → 撤销后撤销按钮消失 → 再绘 → 点击「添加到输入框」；输出 PNG 在笔迹中点映射像素附近检出标注红色。
   - ③ 设置弹层：7 个开关；关闭总开关后按钮变为 `dsh-shot-trigger-off`、发出 `PUT {enabled:false}`；点击关闭态按钮只打开设置不发捕获请求；重开后恢复。
   - ④ 「松开即添加」开启后拖动松手即入草稿、遮罩自动关闭，无需 Enter。
   - ⑤ 模拟 DSH 文档级 paste 路由消费合成事件时，仅走 paste 路径、不回退 `createDrafts`。
   - 另断言插件 `inject` 不含 `shortcuts`、未注册快捷键命令；设置弹层为 **6 个开关**且不存在已移除的 `shortcutEnabled`。
   - 说明：本环境 CUA 桌面自动化 `cua.getApp(...)` 超时不可用，无法驱动真实 DSH 窗口点击；因此以真实 Chromium 组件测试 + 真实 HTTP/宿主测试 + 实机显示测试 + 已安装源码核对组合验收。
3. **延迟优化实测（双屏 5120×1440，同一宿主路由）**
   - 优化前一次性 PowerShell（4 次顺序）：总耗时 607 / 584 / 583 / 569 ms，`x-capture-ms` 587 / 567 / 567 / 554 ms。
   - 常驻 worker 预热后（4 次顺序）：总耗时 179 / 136 / 152 / 157 ms，`x-capture-ms` 171 / 130 / 127 / 136 ms；其中复制 35–47 ms、PNG 保存 87–92 ms；worker 首次初始化 149 ms（插件激活时预热，不计入首次点击）。
   - 加速约 3.7–4.3 倍；客户端同时移除显示前的重复 `new Image()` 预加载解码。
4. **多显示器与 DPI 实机测试（`node test/real-display-test.mjs`，通过）**
   - 硬件：2 台 2560×1440；主屏 `0,0`，副屏 `-2560,0`；虚拟桌面 `-2560,0 5120×1440`；`GetDpiForMonitor` 两屏均为 96 DPI（100%）。
   - worker 报告 `per-monitor-v2` 感知；`GET /capture` 返回 5120×1440 PNG（3,752,416 B），总耗时 189 ms（捕获头 173 ms、copy 52 ms、save 91 ms），`x-capture-left=-2560`、`x-capture-top=0`。
   - 在双屏分别显示纯色置顶测试窗口（主屏红 232,36,36；副屏绿 36,196,72），按虚拟桌面负坐标映射到 PNG 采样：主屏 2920/280 与 2764/184、副屏 360/280 与 204/184 四点 RGB 全部与预期完全一致（`dimensionsOk=true`、`allSamplesOk=true`）。
   - **混合 DPI 限制**：本机两块屏当前均为 100%，未擅自修改系统缩放，因此无法在物理上复现混合缩放；已实测 per-monitor-v2 模式、双屏负坐标捕获，并用 `DSH_HARNESS_SCALE=1.5` 强制设备缩放验证客户端 DPR=1.5 映射 5/5 通过。将任一显示器改为 125%/150% 后重跑 `node test/real-display-test.mjs` 即自动判定并验证混合 DPI。
5. **快捷键功能移除（v0.2.2）**：因真实 DSH 窗口内截图快捷键不生效，按要求整体移除：客户端 `inject` 去掉 `shortcuts`、删除 `ctx.shortcuts.register(...)` 与控制器映射、移除 `shortcutEnabled` 设置（7 → 6 个开关）、删除 `test/web-shortcut-test.mjs` / `test/web-shortcut-input.ps1` / `npm run test:web-shortcut`，并同步 README、locale、CHANGELOG。移除后 `node:test` 14/14、Chromium 组件测试 5/5 仍通过，`/health` 返回版本 0.2.2。
6. **安装**：开发时通过 `plugin_manager` 以 `link:` 方式安装；v0.2.2 通过 `set_plugin` 关闭再启用重载宿主；原始输出与完整验证记录保存在本机日志目录 `logs/dsh-screenshot/`（不随仓库提交）。

### 真机确认清单（刷新窗口后）

- 输入框左侧出现「截图」按钮与 `▾`；左侧边栏出现「截图」入口。
- 点击「截图」→ 遮罩显示桌面 → 框选 → 手柄缩放/选区移动/方向键微调 → 放大镜显示坐标与色值 → 画笔绘制 → Enter → 草稿栏出现缩略图 → 删除或发送。
- 打开 `▾` 与侧边栏设置页切换开关，重启/刷新后状态保持。
- 多显示器、负坐标、125%/150% 混合 DPI 下选区与原图内容对齐。

## 安装

- **DSH Desktop 插件页**：添加以下 GitHub 源，或让 agent 调 `plugin_manager install_bundle`（安装 spec）：
  - `github:tempest-01/dsh-screenshot`
- **DSH CLI**：`dsh plugin --profile <profile> add github:tempest-01/dsh-screenshot`（DSH Desktop 请使用应用内插件页，不要把桌面 profile 当成 `web` profile 直接注入）。
- **本机开发/调试**：可用 `link:F:/DSH/plugins/dsh-screenshot`，或在 `%USERPROFILE%\.dsh\profiles\desktop\package.json` 的 `dependencies` 加 `"@local/dsh-screenshot": "link:F:/DSH/plugins/dsh-screenshot"`、在 `dsh.profile.bundles` 末尾加 `"@local/dsh-screenshot"` 后执行 `pnpm install`。

安装/更新后若 DSH 未热加载，刷新窗口（Ctrl+R）或重启 DSH Desktop。停用或卸载插件不删除任何用户数据（本插件仅保存功能开关；如需清除可在 profile 的 DSH 存储中移除 `dsh_screenshot` 域或忽略）。

## 已知限制与后续迭代

- **选区发生在 DSH 窗口内的整屏快照上**，不是覆盖整个桌面的原生置顶窗口；快照包含点击前的 DSH 窗口本身。要原生置顶框选需 DSH Desktop 暴露 `desktopCapturer`/透明窗口 IPC 桥；当前已将捕获隔离在 `index.js` + `capture.ps1`，便于未来替换。
- **系统截图通道（`ms-screenclip:`）暂未实现**：本机 Windows 11 22631 未注册 `ms-screenclip` 协议键（`HKCR\ms-screenclip\shell\open\command` 不存在，虽有 SnippingTool.exe）。未验证前不引入会占用剪贴板的第二通道；现有自绘选区 + 放大镜 + 标注已覆盖主要场景。
- 标注工具为画笔、箭头、矩形、马赛克、撤销、清空；**文字、序号、颜色/线宽选择、重做**尚未提供。马赛克为按格采样纯色像素块。
- 暂不支持滚动长截图、贴图钉在桌面、OCR。**v0.2.2 已移除插件内截图快捷键**（真实 DSH 窗口实测不生效），当前仅支持点击输入框「截图」按钮触发。
- 依赖 Windows PowerShell 5.1；若系统策略禁用 PowerShell 或缺失 `System.Drawing`，捕获返回 500 并提示。
- **常驻 worker 的资源取舍**：插件激活时预热一个 PowerShell 捕获进程（本次实测初始化 149 ms），20 分钟无捕获后自动退出并在下次捕获时重建；worker 启动/退出异常时自动回退一次性 `capture.ps1`，不阻塞截图功能。
- **混合 DPI 物理场景未在本机出现**：双屏当前均为 2560×1440 @100%（96 DPI），未擅自修改系统显示缩放；已实测双屏负坐标捕获、worker per-monitor-v2 感知与客户端 DPR=1.5 映射。把任一显示器改为 125%/150% 后运行 `node test/real-display-test.mjs` 即可复测真实混合 DPI。
- **仓库与许可**：源码托管于 https://github.com/tempest-01/dsh-screenshot（MIT License）；安装或使用问题请在该仓库提交 Issue。

## 文件

- `index.js`、`logic.js`、`capture-worker.ps1`、`capture.ps1`：宿主路由、常驻捕获 worker 与一次性回退、纯函数校验、存储域、Windows 截屏脚本。
- `client.js`：按钮/`▾` 设置面板、侧边栏与完整设置页、设置 store、框选/调整/放大镜/标注遮罩、裁剪合成与入草稿。
- `package.json`、`cordis.patch.yml`、`icon.svg`、`locale/zh.json`、`locale/en.json`：插件/组合包清单、图标与元数据。
- `test/logic.test.mjs`、`test/host-route.test.mjs`、`test/client-harness.mjs`、`test/client-harness-page.js`：自动化测试。
- `test/real-display-test.mjs`、`test/display-probe.cs`、`test/display-fixture.ps1`、`test/png-sample.ps1`：真实多显示器/DPI 实机测试。
- `CHANGELOG.md`、`LICENSE`、`README.md`。

## 许可证

MIT License © 2026
