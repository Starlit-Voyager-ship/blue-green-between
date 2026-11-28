# 蓝绿之间 · 亮马河蓝色港湾段滨水绿地 · 三维可交互场景

> 毕业设计配套的**三维可交互方案呈现**。双击 `index.html` 即可运行，不联网、不装任何东西。
>
> **在线体验**：<https://starlit-voyager-ship.github.io/blue-green-between/>

## 这是什么

把景观方案《蓝绿之间——亮马河蓝色港湾段滨水绿地景观设计》做成可以**拖着滑块调参数**的三维场景，用于开题 / 答辩 / 展板演示。

- 场地：北京市朝阳区，蓝色港湾临亮马河侧 **约 1.5 公顷岸段**
- 总概念：**水岸叠合**；结构：**一带三段**（商业前场段 110 m / 桥下过渡段 40 m / 生境岸线段 150 m）
- 三层剖面：**商业活动面 → 遮荫过渡面 → 近自然生境面**
- 三条策略：剖面叠合 / 时间兼容 / 可栖性节点

## 怎么用

| 想干什么 | 怎么做 |
|---|---|
| 看在线版 | 打开 <https://starlit-voyager-ship.github.io/blue-green-between/> |
| 本地打开 | 双击 `index.html` |
| 发给别人（单文件） | 发 `dist/standalone.html`，对方双击即开 |
| 切机位 | 右上角：总平俯视 / 剖面剖切 / 人视漫游 |
| 调参数 | 左侧 15 个滑块，分 5 组折叠 |
| 看剖面 | 点「剖面剖切」，画面上会标注三层中文名（竖向放大 3×，非等比） |
| 调时间 | 「照明时间」组的时段滑块，0–24 时连续过渡 |

## 15 个参数（5 组）

| 组 | 参数 |
|---|---|
| 竖向剖面 | P01 微地形抬升高度 · P02 台地级数 · P03 退台驳岸宽度 |
| 植物生境 | P04 生境带宽度 · P05 乔木密度 · P06 乔木平均高度 · P07 乡土植物比例 |
| 照明时间 | P08 时段 · P09 商业区照度 · P10 生境区熄灯时刻 |
| 人流家具 | P11 座椅密度 · P12 可栖节点数量 · P13 外摆商业退界 |
| 镜头视角 | P14 剖切位置 · P15 视野角度 |

底部指标条实时反馈：生境带面积占比、乔木株数、软硬质比、遮荫率、可栖节点、当前时段、场地面积。

## 技术说明

- **HTML + Three.js 0.180**，本地打包成 IIFE 单文件（`dist/bundle.js`），无 CDN、无在线字体、无外部贴图
- 双击 `file://` 直接运行（不用 `type="module"`，避免 file:// 下的 CORS 拦截）
- 1 场景单位 = 1 米；进深为派生量 `D = 40.5 + P04 + P03`（默认 50 m → 300 × 50 = 15 000 ㎡ = 1.5 ha）

### 重新构建 / 自检

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\smoke.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\capture.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\build-standalone.ps1 -Verify
```

## 数据说明（重要，勿当实测引用）

- 场地面积 **1.5 ha** 来自开题册（p14）
- **河道水面宽 40 m、岸线绝对标高、三段长度、桥位均为示意**，页面右下角常驻「示意，非实测」角标
- 竖向一律用**相对高差**表达（商业活动面 = 0.00，水面 = −1.50 m）
- 该段属亮马河夜游核心段，**夜间照明是既有条件**；方案做的是「分区控光 + 错峰」，不是「关灯」

## 目录

| 路径 | 说明 |
|---|---|
| `index.html` | 入口（+ `dist/bundle.js`） |
| `dist/standalone.html` | 单文件版，可单独分发 |
| `src/config/scene.js` | 所有数字的唯一来源（尺寸 / 参数 / 色板 / 文案） |
| `src/scene/` | 地形、水面、植被、构筑物 |
| `src/render/` | 昼夜、剖切 |
| `src/ui/` | 参数面板、指标条 |
| `tools/` | 构建、冒烟、出图、单文件打包 |
| `docs/specs/001-三维交互场景/` | 需求规格 + 设计三表（参数/状态/失败） |
| `docs/research/` | 场地外部资料检索（含来源与可信度） |

## 许可

代码与场景模型：毕业设计作品，仅供学术展示。第三方库 three.js 为 MIT 许可（产物内已保留其许可声明）。