# 记忆索引

> **开工先读本页（≤60 行），再读 `docs/board.md`，然后按关键词 grep 详情。**
> 规矩：只写「下次还会用到的结论」，不写过程；每条带日期；30 天没被引用的移 `docs/archive/`。

## 0. 开工顺序

```
① 本文件 → ② docs/board.md（当前任务）→ ③ 按关键词 grep（docs/kb、docs/decisions）
```

## 1. 铁律（违反就是错）

| # | 铁律 |
|---|---|
| 1 | 改了 蓝绿之间-亮马河蓝色港湾段三维交互场景 的东西必须留下依据（见 AGENTS.md 第 6 节） |
| 2 | 结论必须带依据行，查不到就写「未查到，需人工确认」，不许猜 |
| 3 | 高风险改动先获用户确认（数据迁移/依赖升级/构建配置/删除改名/接口变更） |
| 4 | 产物与密钥不进版本库 |

## 2. 当前状态（一句话，随任务更新）

- 2026-11-28：**001 三维可交互场景已交付**（功能轮 + 审查 + 两轮打磨全过）。双击 `index.html` 即可用。
- 关键事实：场地 = 北京蓝色港湾临亮马河约 1.5 公顷岸段（开题册 p14）；三层剖面 = 商业活动面/遮荫过渡面/近自然生境面；结构 = 一带三段（110/40/150 m）。
- 运行形态：**双击 index.html（file://）**，禁 CDN，three.js 本地 IIFE 打包（598 KB）。
- 场景口径：300 m × 派生进深 `D = 40.5 + P04 + P03`（默认 50 m = 1.5 ha）；河道水面宽 40 m **示意非实测**。
- 本机环境坑：**没有 `pwsh`**（用 `powershell.exe -File`）；**有 RTX 4070**（出图走 `--use-angle=d3d11`，别再用 `--disable-gpu` 出图）。

## 2.0 在线地址（2026-11-28 上线）

- **线上**：<https://starlit-voyager-ship.github.io/blue-green-between/>
- **仓库**：<https://github.com/Starlit-Voyager-ship/blue-green-between>（public，main 分支根目录发布）
- 发布方式：`git push` 到 main → GitHub Pages 自动重建（约 40 秒）；验证口径 = `degraded=false` + `trees=336` 的控制台行
- 单文件分发：`dist/standalone.html`（612 KB，微信/邮件发一个文件即可）
- 凭证：走 Windows 凭据管理器 `git:https://github.com`（账号 `Starlit-Voyager-ship`），**没有**任何 token 写进本项目文件

## 2.1 交付物指针

| 要什么 | 在哪 |
|---|---|
| 能双击打开的成品 | `index.html`（+ `dist/bundle.js`） |
| 想改默认值/加参数 | `src/config/scene.js`（所有数字的唯一来源） |
| 参数与尺寸依据 | `docs/specs/001-三维交互场景/design.md` |
| 审查记录 | `docs/review/001-功能轮审查.md` |
| 效果图 | `docs/shots/01-plan … 07-p05max.png` |

## 3. 踩过的坑（≤5 条，满了淘汰最旧）

| 日期 | 现象 | 根因 | 以后怎么做 |
|---|---|---|---|
| | | | |

## 4. 指针表：要做什么 → 读哪个

| 我要做什么 | 读这个 |
|---|---|
| 看当前任务/断点 | `docs/board.md` |
| 查为什么这么定 | `docs/decisions.md` |
| 查用户要求过的长期规则 | `docs/约定.md` |
| 统一叫法 | `docs/术语表.md` |
| 派单给员工 | `docs/team/<岗位>.md` |
| 外部资料结论 | `docs/research/` |
| 往日记录 | `docs/日志/` |

## 5. 维护规则

1. 本文件 **≤60 行**，超了先压缩
2. 每条带日期；**30 天未引用 → `docs/archive/`**
3. 新旧冲突：保留新的，旧的标 `[已废弃 日期]`
4. 收工时同步：本文件 + board + 员工档案 + 当天日志
