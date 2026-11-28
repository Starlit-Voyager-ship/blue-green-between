// 场景唯一数字源：场地尺寸 / 15 个参数 / 常量 / 文案 / 昼夜关键帧。
// 依据：AGENTS.md·§3 = 「数据/配置放 src/config/scene.js（场地尺寸、参数默认值与 ranges、色板、文案）——所有数字只在这里出现一次」
// 依据：docs/specs/001-三维交互场景/design.md·§2.2 = 参数总表（§2.3 = 不进面板的常量）
// 渲染代码只允许出现 0/1/2（与数组下标、折半、取整），其它数字一律从这里读。

import { PALETTE } from './palette.js';

// ---------------------------------------------------------------- 场地尺寸
export const SITE = {
  LENGTH: 300, // 岸段长 L（X 向），design §1.2：由 1.5 ha 推算，固定常量
  ZONE_COMMERCE: 8, // design §1.3 第 0/1 层：商业界面带
  ZONE_SHADE: 16, // 第 2 层：遮荫过渡带（台地种植池 + 木廊架）
  ZONE_LAWN: 15, // 第 3 层：弹性草坪 / 林下缓冲
  ZONE_AQUATIC: 1.5, // 第 6 层：水生植物带（原 spec P09 降级为常量）
  LAWN_LEVEL: 0.3, // 草坪标高（相对高差，design §1.3「+0.30 缓坡」）
  TERRACE_STEP_H: 0.3, // 每级台地高（示意）
  TERRACE_BASE: 0.15, // 第一级台地顶标高（design §1.3 台地 +0.15/+0.45/+0.75）
  HABITAT_RIPPLE: 0.2, // 生境带微地形起伏 ±0.20（design §1.3）
  HABITAT_RIPPLE_WAVE: 20, // 起伏波长（m，示意）
  WATER_LEVEL: -1.5, // 水面相对高差（**非绝对标高**）
  AQUATIC_DROP: 0.3, // 水生带从 −1.50 再降到 −1.80
  RIVER_WIDTH: 40, // 河道水面宽；**示意，非实测**；可改 30–50（design §2.3）
  WATER_EXTEND: 10, // 水面比场地两端各多伸出 10 m，避免看到边缘
  // design §1.7-2 建议水面做微弯：三点中心线（沿岸线方向的 Z 走向），其余由这三点插值
  RIVER_CURVE: { XS: [0, 150, 300], ZS: [55, 48, 56], SEGMENTS: 48 },
  SLOPE_DEG: 20, // 原 spec P04 驳岸坡度（降级为常量，仅用于算退台踏步数）
  BANK_STEP_MAX: 8, // 退台踏步数上限（防极值下踏面碎成一丝）
  // 场地「土体」厚度：剖面要看到实体断面，但太厚会让米色土体压掉半屏（T-007b）。
  // 1.5 m 是「水面 −1.50 之下再留 1.5 m 基底」→ 土体底 −3.00 m，够表达基底又不抢画面。
  GROUND_THICKNESS: 1.5,
  GRID_STEP: 10, // 总平网格间距（m）
  SCALE_TICKS: [0, 50, 100], // 比例尺刻度（m）
  SCALE_BAR_PX: [60, 420], // 比例尺在屏幕上的像素宽度上下限
  BLUEPRINT_GRID_Y: 0.02, // 网格线渲染高度（贴地）

  // —— 派生指标用到的常量（design §3）——
  CROWN_RATIO: 0.45, // 冠幅 = 0.45 × 树高
  CANOPY_OVERLAP: 0.6, // 树冠重叠折扣系数
  LAWN_GREEN_FACTOR: 0.4, // A_green 里草坪只算 40%
  HARD_SHADE_FACTOR: 0.2, // A_hard 里遮荫带只算 20% 硬质
  CLEAR_RATIO: 0.45, // 冠下高 = 0.45H
  CANOPY_RATIO: 0.55, // 冠高 = 0.55H
  NATIVE_CROWN_SCALE: 1.1, // 乡土 = 团状、冠幅大
  ORNAMENTAL_CROWN_SCALE: 0.85, // 观赏 = 整形式、冠幅小
  TREE_INSTANCE_CAP: 800, // 实例上限，超了降 LOD
  DEGRADED_TREE_CAP: 300, // 降级态（软件渲染）下的实例上限（design §4.3 L_DEGRADED）
  SEAT_SLOTS: 40, // 座椅候选点位（常量）
  NODE_AREA: 25, // 单个可栖节点面积（㎡）
  COMMERCE_LAMP_COUNT: 48, // 商业侧灯具常量（M8 分子）
  HABITAT_LAMP_COUNT: 16, // 生境侧灯具常量（M8 分子）
  SEED: 20261128, // 泊松盘固定种子，保证同参数每次位置一致
  TRUNK_R: 0.18, // 树干半径（示意）
  SHRUB_H_RANGE: [0.6, 1.2], // 灌木层高度
  WETLAND_H_RANGE: [0.4, 0.9], // 湿生/水生植物高度
  SHRUB_COUNT: 420, // 台地种植池内灌木实例数
  WETLAND_PER_M: 3, // 退台驳岸湿生植物：每米幅宽实例数
  AQUATIC_PER_M: 2, // 水生带每米实例数
  VEG_CAP: 1400, // 植被实例上限（防极值拖爆）
};

// ---------------------------------------------------------------- 剖面显示口径
// 只是「显示变换」：几何与指标一律按真实米数算，剖面视角里把 Y 乘上倍数只为看清分层（D-008）。
export const SECTION = {
  Z_EXAG: 3, // 竖向放大倍数：90 m × 6 m 的断面 1:1 上屏只有约 100 px 高
  SURFACE_BAND: 0.8, // 地表着色带厚度（m）：地面层以上用层色，以下土体统一 C19
  LABEL_MIN_H: 30, // 单条标注的高度下限（px）≈ 中文 13×1.2 + 英文 10×1.2 + 内边距
  LABEL_MIN_W: 120, // 单条标注的宽度下限（px），量不到 offsetWidth 时兜底
  LABEL_GAP: 4, // 相邻两条标注之间的间隙（px）
  LABEL_EDGE: 8, // 标注距画面右边缘的安全距离（px），小于它就翻到锚点左侧
  LABEL_EDGE_HALF: 6, // 锚点圆点到标注框的水平间隙（px），与 index.html 里 .txt 的 left 一致
  EPS: 0.02, // 填充面相对切面前移的距离（m），避免与实体断面 z-fighting
};

// ---------------------------------------------------------------- 构造细节尺寸
// 判据 1 收尾：structures.js 里剩下的裸小数集中到这里（0/1/2 与折半仍留在代码里）
export const DETAIL = {
  // 城市 / 北岸地面铺装尺寸（m）：只铺场地四周的缓冲带（T-007b）。
  // 以前是 4000×2000，总平俯视里一大块死灰平面。现在按总平两种画幅（舞台 1.44 / 抽屉态 2.1）的
  // 画面角点落到地面的位置反算：东西各 230 m、纵深 260 m（远角落到 z ≈ −190、x ≈ −190）。
  // 比原来小 5–8 倍；画面里看到的那一圈才是「缓冲」，更外的地方根本不在画幅内。
  GROUND_W: 760,
  GROUND_D: 260,
  WALL_T: 0.4, // 南边界挡墙 / 北岸挡墙厚度
  MALL_CORNICE_TIMES: 6, // 檐口高 = corniceW × 6
  MALL_LOW_OFFSET: 1, // 低层小体量再往街区内退的距离
  MALL_ROOF_SCALE: 0.78, // 坡屋顶底宽 = lowW × 0.78
  MALL_ROOF_SEG: 4,
  BLOCK_SEG: 12, // 圆形体块径向分段
  DECK_T: 0.04, // 木铺装厚度
  DECK_LIFT: 0.02, // 木铺装抬高（贴地防 z-fighting）
  ENT_MAIN_W: 6, // 主入口铺装宽
  ENT_SEC_W: 4, // 次级出入口铺装宽
  ENT_MAIN_T: 0.04,
  ENT_SEC_T: 0.03,
  ENT_MAIN_Y: 0.025, // 主入口铺装中心标高（贴地）
  ENT_SEC_Y: 0.03,
  RAIL_W: 0.06, // 桥栏杆截面宽
  RAIL_TOP_H: 0.08, // 桥栏杆扶手高
  RAIL_POST_STEP: 2, // 桥栏杆立柱间距（m）
  SIGN_T: 0.06, // 说明牌厚度
  PLANTER_INSET: 0.4, // 种植池压顶内缩
  PLANTER_CAP_T: 0.2, // 压顶厚度
  TABLE_ROW_STEP: 2, // 外摆排数 = ceil(退界 / 2)
};

// 静态进深（不含参数）：D = 40.5 + P04 + P03（design §1.4）
export const BASE_DEPTH =
  SITE.ZONE_COMMERCE + SITE.ZONE_SHADE + SITE.ZONE_LAWN + SITE.ZONE_AQUATIC;

// ---------------------------------------------------------------- 15 个参数
// 组 id → 组名 / 色点 / 默认折叠（design §6.2）
export const GROUPS = [
  { id: 'vertical', name: '竖向剖面', dot: PALETTE.ui.groupVertical, open: true },
  { id: 'planting', name: '植物生境', dot: PALETTE.ui.groupPlanting, open: true },
  { id: 'light', name: '照明时间', dot: PALETTE.ui.groupLight, open: false },
  { id: 'people', name: '人流家具', dot: PALETTE.ui.groupPeople, open: false },
  { id: 'camera', name: '镜头视角', dot: PALETTE.ui.groupCamera, open: false },
];

// 编号 / 组 / 中文名 / 英文键名 / 单位 / 默认 / 最小 / 最大 / 步长（design §2.2 逐行照抄）
// 额外字段：stepper = 带 −/＋ 的步进滑块（design §6.2）；sectionOnly = 仅剖面视角可用
export const PARAMS = [
  { id: 'P01', group: 'vertical', key: 'moundRise', name: '微地形抬升高度', unit: 'm', def: 0.6, min: 0.0, max: 1.5, step: 0.05 },
  { id: 'P02', group: 'vertical', key: 'terraceCount', name: '台地级数', unit: '级', def: 3, min: 1, max: 4, step: 1, stepper: true },
  { id: 'P03', group: 'vertical', key: 'bankWidth', name: '退台驳岸宽度', unit: 'm', def: 3.5, min: 1.0, max: 8.0, step: 0.5 },
  { id: 'P04', group: 'planting', key: 'habitatWidth', name: '生境带宽度', unit: 'm', def: 6.0, min: 2.0, max: 15.0, step: 0.5 },
  { id: 'P05', group: 'planting', key: 'treeDensity', name: '乔木密度', unit: '棵/100㎡', def: 4.0, min: 1.0, max: 10.0, step: 0.5 },
  { id: 'P06', group: 'planting', key: 'treeHeight', name: '乔木平均高度', unit: 'm', def: 7.0, min: 4.0, max: 12.0, step: 0.5 },
  { id: 'P07', group: 'planting', key: 'nativeRatio', name: '乡土植物比例', unit: '%', def: 60, min: 0, max: 100, step: 5 },
  { id: 'P08', group: 'light', key: 'clockHour', name: '时刻', unit: 'h', def: 19.0, min: 0, max: 24, step: 0.5, timeline: true },
  { id: 'P09', group: 'light', key: 'commerceLight', name: '商业区照度', unit: '%', def: 80, min: 0, max: 100, step: 5 },
  { id: 'P10', group: 'light', key: 'habitatLightOff', name: '生境区熄灯时刻', unit: 'h', def: 22.0, min: 18, max: 24, step: 0.5 },
  { id: 'P11', group: 'people', key: 'seatDensity', name: '座椅密度', unit: '%', def: 50, min: 0, max: 100, step: 5 },
  { id: 'P12', group: 'people', key: 'habitatNodeCount', name: '可栖节点数量', unit: '个', def: 3, min: 0, max: 6, step: 1, stepper: true },
  { id: 'P13', group: 'people', key: 'setbackDepth', name: '外摆商业退界', unit: 'm', def: 2.0, min: 0.0, max: 6.0, step: 0.5 },
  { id: 'P14', group: 'camera', key: 'sectionCutX', name: '剖切位置', unit: '%', def: 55, min: 0, max: 100, step: 1, sectionOnly: true },
  { id: 'P15', group: 'camera', key: 'cameraFov', name: '视野角度', unit: '°', def: 45, min: 30, max: 75, step: 1 },
];

export const PARAM_BY_KEY = {};
PARAMS.forEach((p) => {
  PARAM_BY_KEY[p.key] = p;
});

// 默认参数对象（重置、首帧都用它）
export const DEFAULTS = (() => {
  const o = {};
  PARAMS.forEach((p) => {
    o[p.key] = p.def;
  });
  return o;
})();

// ---------------------------------------------------------------- 相机
export const CAMERA = {
  // 总平俯视：从南侧偏东的高位俯瞰，仰角 65°（D-010 取景重设计，要在 60–70° 之间）。
  // 65° 时平面关系读得出来，又不是正投影那种「一张图」：300 m × 90 m 岸带 + 40 m 河道整条入画。
  // T-007b 取景重算：机位由「岸带 + 河道四角不裁切」二分反算（画幅按 1440×900 扣掉参数面板后的
  // 舞台 1.44 算，更宽的窗口只会多留边、不会裁四角）。取景中心 (145, 0, 32)：横向 14° 偏东，
  // 河道远岸几乎压到画面底边（画面底部只剩一条窄地面），上半屏是商业街区，不再是大块死灰平面。
  // 65° 下 300 m 岸带的屏幕高度上限 = 300/1.44×0.906 ≈ 19% 画高 —— 这是几何上限（四角不裁切时）。
  // 取景中心 X = 145 落在 S2 桥下过渡段（110–150），总平左上角段落浮层因此按 S2 显示。
  PLAN_POS: [174, 258, 149],
  PLAN_TARGET: [145, 0, 32],
  SCALE_BAR_Z: 25, // 比例尺按这个 Z 的地面投影算像素宽度（落在陆地上，不压水面）
  SECTION_OFFSET_X: 25, // 相机在切面 +X 前方 25 m
  SECTION_HEIGHT: 12, // 切面视角高度
  WALK_EYE: 1.65, // 人眼高
  WALK_START: [10, 4.2], // X / Z：让开 S1/S2 的座椅线 Z=6（座椅深 0.55，中心在 6），否则视点从座椅里穿出来
  WALK_SPEED: 14, // m/s
  WALK_TURN: 0.0032, // 鼠标拖动灵敏度
  WALK_BOUNDS: { x: [2, 298], z: [1, 46] },
  TRANSITION_MS: 500, // 视角切换缓动
  VIEW_THROTTLE_MS: 200, // 连点保护
  MIN_DISTANCE: 4,
  MAX_DISTANCE: 900,
};

// ---------------------------------------------------------------- 昼夜关键帧
// design §4.2 四个时段态的色/光强度 → 转成按小时线性插值的关键帧，保证 0→24 连续不跳变（spec §6 验收 5）
export const DAYNIGHT = {
  KEYS: [
    { h: 0, sky: '#1E2638', ground: '#141A26', ambient: 0.1, hemi: 0.05, sun: 0.02, water: '#2A3446' },
    { h: 5, sky: '#1E2638', ground: '#141A26', ambient: 0.1, hemi: 0.05, sun: 0.02, water: '#2A3446' },
    { h: 7, sky: '#DCE6EC', ground: '#B9C4C9', ambient: 0.9, hemi: 0.5, sun: 1.1, water: '#9FB6C0' },
    { h: 16, sky: '#DCE6EC', ground: '#B9C4C9', ambient: 0.9, hemi: 0.5, sun: 1.1, water: '#9FB6C0' },
    { h: 17, sky: '#E8C9A8', ground: '#B9AE9C', ambient: 0.45, hemi: 0.3, sun: 0.5, water: '#A8B2AE' },
    { h: 18.5, sky: '#8E7FA8', ground: '#6E6880', ambient: 0.3, hemi: 0.2, sun: 0.2, water: '#6E7A88' },
    { h: 19.5, sky: '#2A3550', ground: '#1B2233', ambient: 0.18, hemi: 0.1, sun: 0.05, water: '#2E3A50' },
    { h: 22, sky: '#1E2638', ground: '#141A26', ambient: 0.1, hemi: 0.05, sun: 0.02, water: '#2A3446' },
    { h: 24, sky: '#1E2638', ground: '#141A26', ambient: 0.1, hemi: 0.05, sun: 0.02, water: '#2A3446' },
  ],
  // 灯具强度系数（design §4.2 四个时段态，乘 P09%）
  LAMP: {
    day: { commerce: 0.0, habitat: 0.0 },
    dusk: { commerce: 0.7, habitat: 0.25 },
    night: { commerce: 1.0, habitat: 0.5 },
    off: { commerce: 0.85, habitat: 0.0 },
  },
  IDLE_EMISSIVE: 0.15, // 未点亮时灯罩自发光，表示「灯还在」
  FADE_SECONDS: 0.6, // 生境灯熄灯淡出时长
  TINT_HEMI: '#FFFFFF', // 半球光天色掺白（图纸感，不追物理日照）
  TINT_SUN_WARM: '#FFD7A8', // 黄昏暖光
  TINT_SUN_COOL: '#C8D4E8', // 正午冷光
  SUN_POS: [120, 160, 240],
  LIGHT_POOLS: [
    // 少量真实点光源做地面光斑（实例灯具只做自发光，控性能）
    { x: 70, z: 5, group: 'commerce' },
    { x: 220, z: 5, group: 'commerce' },
    { x: 165, z: 42, group: 'habitat' },
    { x: 260, z: 42, group: 'habitat' },
  ],
  // three r155+ 的光强是物理单位（illuminance = I / d²），点光源要给到几百才看得见光斑
  POOL_INTENSITY: { commerce: 620, habitat: 180 },
  POOL_DISTANCE: { commerce: 46, habitat: 26 },
};

// ---------------------------------------------------------------- 文案
export const COPY = {
  title: '蓝绿之间 · 亮马河蓝色港湾段',
  subtitle: '水岸叠合 · 一带三段',
  disclaimer: '示意，非实测',
  loading: '正在准备场景…',
  reset: '恢复默认',
  resetPanel: '恢复默认参数',
  panelToggle: '参数',
  views: { plan: '总平俯视', section: '剖面剖切', walk: '人视漫游' },
  // 三层剖面名（中文 + 英文小字，design §1.3 / spec §8 A4）
  layers: [
    { key: 'commerce', name: '商业活动面', en: 'Commerce activity surface' },
    { key: 'shade', name: '遮荫过渡面', en: 'Shaded transition surface' },
    { key: 'habitat', name: '近自然生境面', en: 'Near-natural habitat surface' },
    { key: 'bank', name: '退台驳岸', en: 'Stepped revetment' },
    { key: 'river', name: '河道水面', en: 'River surface' },
  ],
  // 三段名（方案命名，开题册未给名 → spec §8/A2）
  segments: {
    S1: { name: '商业前场段', note: '紧邻商业体量 · 外摆最密 · 廊架连排' },
    S2: { name: '桥下过渡段', note: '桥头集散 · 通过性强 · 照明过渡' },
    S3: { name: '生境岸线段', note: '脱开商业 · 生境带加宽 · 退台驳岸最完整' },
  },
  timeStates: {
    day: '白天',
    dusk: '黄昏（暮色）',
    night: '夜晚',
    off: '熄灯后',
  },
  stateNotes: {
    off: '生境休憩 · 仅月光',
    degraded: '已降级：为兼容当前设备关闭阴影与水面反射',
    lod: '已简化显示：树木实例上限 {n} 棵（指标照实显示）',
  },
  // 剖面竖向放大的角标（数字来自 SECTION.Z_EXAG，不写死）
  exag: '竖向放大 {n}×，非等比',
  metricNames: {
    M1: '生境带面积占比',
    M2: '乔木株数',
    M3: '软硬比',
    M4: '遮荫率',
    M5: '可栖节点',
    M6: '当前时段',
    M7: '乡土 / 观赏',
    M8: '夜间亮灯',
  },
  error: {
    title: '这台电脑的浏览器现在不能显示三维画面',
    webgl: [
      '用 Chrome / Edge 最新版打开本文件',
      '在浏览器设置里打开「使用硬件加速」，然后重启浏览器',
      '换一台电脑，或答辩时改用投屏',
    ],
    engineTitle: '场景引擎文件没有找到（dist/bundle.js）',
    engine: [
      '请确认 dist/bundle.js 与 index.html 在同一目录',
      '若文件被杀毒软件改名/删除，请重新双击 index.html 所在文件夹里的 dist 目录',
      '仍然不行：让开发同学重新执行 tools/build.ps1',
    ],
    retry: '重试',
    panelFrozen: '场景未启动，参数不会生效',
  },
  tips: {
    sectionOnly: '切到剖面视图后可用',
    clickToStart: 'W A S D 行走 · 拖动鼠标转视角 · Esc 回总平俯视',
  },
  keys: '1/2/3 切视角 · Esc 回总平 · R 恢复默认',
  toggles: {
    grid: '显示比例尺与网格',
    labels: '显示中文标注',
  },
  units: { sqm: '㎡', ha: 'ha', pct: '%', none: '' },
};