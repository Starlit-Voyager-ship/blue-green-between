# AGENTS.md — 蓝绿之间·亮马河蓝色港湾段三维交互场景

> 接手先读 `docs/MEMORY.md`（记忆索引），再按关键词 grep 详情。
> 本文件是**唯一入口**：项目是什么、怎么跑、什么不许动。

## 1. 这是什么

- 一句话：把毕设《蓝绿之间——亮马河蓝色港湾段滨水绿地景观设计》做成**一个能双击打开的三维可交互场景**，用滑块调方案参数，用于开题/答辩与展板演示。
- 语言/框架：**HTML + Three.js**（本地打包，禁 CDN）；无后端、无数据库、无构建服务器。
- 平台/运行方式：**浏览器直接打开 `index.html`（file:// 双击即可）**，不依赖本地服务器、不依赖网络。
- 场地：北京市朝阳区，蓝色港湾临亮马河侧约 **1.5 公顷岸段**（依据：开题小册子·p14「设计范围选取蓝色港湾临水侧约1.5公顷岸段」）
- 方案内核：**水岸叠合**；**一带三段**；三层剖面 = 商业活动面 / 遮荫过渡面 / 近自然生境面（依据：开题小册子·p14）

## 2. 怎么跑（**已实测，2026-11-28**）

> ⚠️ 本机**没有 `pwsh`**，只有 PowerShell 5.1 → 一律用 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File`

| 想干什么 | 命令 | 实测判定 |
|---|---|---|
| **跑起来（给用户）** | 双击 `index.html`，或 Chrome 打开 `file:///D:/Download/毕设/index.html` | 出现三维场景 + 左侧 15 滑块 + 底部指标条 |
| 重新打包 | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1` | 输出 `OK dist/bundle.js = 598.2 KB` + `OK license banner = /*! three.js 0.180.0 | MIT License` |
| 冒烟测试 | `... -File tools\smoke.ps1` | `[smoke] PASS  exit 0`，且 `SEVERE\|Uncaught\|TypeError\|CORS` 零匹配 |
| 出证据图（真 GPU） | `... -File tools\capture.ps1` | `docs/shots/*.png` 7 张，控制台 `degraded=false` + `renderer=ANGLE (NVIDIA RTX 4070 … D3D11)` |
| 出证据图（无显卡机器） | `... -File tools\capture.ps1 -Software` | 同上但 `degraded=true`，无阴影，实例上限 300 |
| 性能自检 | 打开 `index.html?selftest=1` | 控制台打印 `{maxMs, nan:[], extremeOk, viewClicks, leak:{drags,geometries}}`；**量性能不要开 `--virtual-time-budget`** |

**判定标准**：`smoke.ps1` exit 0 + 控制台零硬错误 + 拖滑块画面有变化 + 三个机位按钮都能切。
**依赖**：`pnpm install`（three 0.180.0 / esbuild 0.25.10）。pnpm 不在 PATH 时用 `C:\Users\yansh\AppData\Local\pnpm\.tools\pnpm\10.12.1\bin\pnpm.CMD`。

## 2.1 不可协商的交付形态

- `dist/bundle.js`（≈598 KB）**必须随代码一起交付**——用户双击的就是它，`.gitignore` 里已特意**不**忽略 `dist/`
- `index.html` 只用普通 `<script src>`，**不许 `type="module"`**（`file://` 下会被 CORS 拦死）
- 构建必须带 `--legal-comments=inline`（three 是 MIT，产物里要留声明），`build.ps1` 有断言

## 3. 约定

- **数据/配置放哪**：`src/config/scene.js`（场地尺寸、参数默认值与 ranges、色板、文案）——**所有数字只在这里出现一次**，别散落在渲染代码里
- **代码里只留什么**：读配置失败时的兜底值，且注释标明 `// 兜底`
- **打包**：three.js 必须本地化并用 **IIFE 单文件**（esbuild `--bundle --format=iife`）引入；`file://` 下 `<script type="module">` 会被 CORS 拦死
- **密钥**：本项目不需要任何密钥；出现即违规
- **命名与注释**：中文界面文案 + 英文变量名；注释解释「为什么」，不复述「做了什么」
- **单位**：1 场景单位 = 1 米

## 4. 硬性禁令

- ❌ 不许引入 CDN / 在线字体 / 在线贴图（答辩现场可能断网）
- ❌ 不许改 `docs/constitution.md`（若存在）与 `docs/specs/001-三维交互场景/spec.md` 的验收标准（要改先说明影响，等用户点头）
- ❌ 不把产物 / 日志 / 截图 / `node_modules` 提交进版本库
- ❌ 不许把「示意尺寸」写成「实测」（页面要标「示意，非实测」）
- ❌ 不许发明方案理念：只能用开题册里的水岸叠合 / 剖面叠合 / 时间兼容 / 可栖性节点 / 一带三段
- ✅ 每次改动必须：打开页面看一遍 + 自己过一遍 diff + 留截图

## 5. 现在该干什么

**不要看本节找活。** 当前任务与断点见 `docs/board.md`，状态见 `docs/MEMORY.md` 第 2 节。

## 6. 规矩（违反即错）

1. 结论要带依据：`依据：<文件>·<键> = <值>`；查不到就写「未查到，需人工确认」
2. 高风险改动（数据迁移 / 依赖升级 / 构建配置 / 删除改名文件 / 接口变更）先获用户确认
3. 同一个文件同一时间只让一个 Agent 改
4. 子任务最多重试 2 次，不过就停下上报
5. 收工要更新 `docs/board.md` + `docs/MEMORY.md` + 当天 `docs/日志/`
6. 交付必须两轮：**功能轮（跑通允许丑）→ 打磨轮（只改品质）**

## 7. 原始材料位置（只读，别搬进项目）

| 材料 | 路径 |
|---|---|
| 开题小册子（25 页） | `D:\微信\xwechat_files\wxid_1lofj99fwben22_73a1\msg\file\2026-11\开题小册子.陈鑫泰.pdf` |
| 开题展板（1 页 7 图） | `D:\微信\xwechat_files\wxid_1lofj99fwben22_73a1\msg\file\2026-11\开题展板.陈鑫泰.pdf` |
| 展板图渲染件 | `docs/assets/pdf-fig/` |