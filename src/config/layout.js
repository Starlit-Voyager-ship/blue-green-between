// 一带三段 / 地标 / 点位表：内容级数据表（不是 copy-paste 的代码）。
// 依据：docs/specs/001-三维交互场景/design.md·§1.5（三段 110/40/150）、§1.6（桥/码头/出入口）、§8 判据 2 = 「加第二个同类东西 → 改配置」
// 加一段：往 SEGMENTS push 一条并把 SITE.LENGTH 改掉即可，几何/座椅/节点/指标/段落名全部自动跟上。

import { SITE, BASE_DEPTH } from './scene.js';

export const SEGMENTS = [
  {
    id: 'S1',
    x0: 0,
    x1: 110,
    character: 'commerce',
    seatSlots: 22,
    nodeSlots: 1,
    treeBias: 0.4,
    seatZ: 6,
    pergolaSpacing: 12,
  },
  {
    id: 'S2',
    x0: 110,
    x1: 150,
    character: 'bridge',
    seatSlots: 6,
    nodeSlots: 0,
    treeBias: 0.2,
    seatZ: 6,
    pergolaSpacing: 20,
  },
  {
    id: 'S3',
    x0: 150,
    x1: 300,
    character: 'habitat',
    seatSlots: 12,
    nodeSlots: 5,
    treeBias: 1.0,
    seatZ: 13,
    pergolaSpacing: 16,
  },
];

// 出口（design §1.6）：主入口 3 处 + 商业侧次级出入口 7 处
export const ENTRANCES = { main: [8, 130, 292], secondary: [40, 70, 100, 170, 200, 230, 260] };

// 蓝梦桥（桥名可考、桥位与尺寸为示意，design §1.6 / §9 R3）
export const BRIDGE = {
  x: 130,
  width: 4,
  span: SITE.RIVER_WIDTH, // 跨度 40 m
  deckRise: 1.2, // 桥面相对高差 +1.20
  thickness: 0.5,
  railH: 1.1,
  pierCount: 2,
  pierW: 1.2,
};

// 蓝港码头（浮动平台，8 × 4 m，design §1.6）
export const QUAY = { x: 95, offset: 3, w: 8, d: 4, thickness: 0.35 };

// 遮荫过渡带的廊架阵（design §1.3 第 2 层 / 展板图6「连续排列的木质花架」）
export const PERGOLA = {
  rows: [11, 19], // 两排，落在 Z 8–24 的遮荫带内
  width: 4,
  depth: 6,
  post: 0.15,
  beam: 0.2,
  height: 3.2,
  slat: 0.12,
  slatGap: 0.6,
};

// 商业体量（蓝色港湾，背景体块 + 檐口线，design §1.7-7）
export const MALL = {
  pitch: 34,
  blockW: 28,
  blockD: 18,
  blockH: 14,
  corniceW: 0.1,
  lowW: 10,
  lowD: 8,
  lowH: 5,
  lowRoofH: 2.4,
  gapLow: 1,
};

// 北岸文体公建集群（圆形/椭圆低层体量，design §1.7-3）
export const NORTH_BANK = {
  xs: [40, 95, 150, 205, 255, 295],
  zOffset: 12, // 从水面对岸岸边再往外 12 m
  radius: [16, 13, 20, 15, 12, 18],
  height: [10, 8, 12, 9, 8, 10],
};

// 朝阳公园湖面（南向远景，design §1.1 / §7 C22）
export const SOUTH_LAKE = {
  z0: -120,
  z1: -40,
  x0: -60,
  x1: 360,
  blockCount: 19, // 检索 [S2]「19 座地中海式建筑依湖而建」
  blockZ: -34,
  blockH: [6, 9],
  blockR: [7, 11],
};

// 灯具布置（常量 48 + 16，design §3 M8）
export const LAMPS = {
  commerceRows: [1.4, 21.5], // 商业界面带靠建筑侧一排 + 遮荫带一排（不挡人视漫游的行走线 Z=6）
  commerceH: 4,
  commerceR: 0.09,
  headR: 0.42,
  habitatZ: 40, // 紧贴生境带前沿
  habitatH: 0.8,
  habitatR: 0.06,
  habitatHeadR: 0.22,
};

// 座椅点位（40 个候选点，按段 seatSlots 分配；design §2.2 P11）
export const SEAT = { w: 1.8, d: 0.55, h: 0.45, backH: 0.5 };

// 外摆（桌椅 + 遮阳伞，design §2.2 P13）
export const FURNITURE = { pitch: 6, startZ: 1.0, tableR: 0.45, tableH: 0.75, umbrellaR: 1.5, umbrellaH: 2.4 };

// 可栖节点（座椅 + 种植池 + 说明牌；design §2.2 P12，NODE_AREA=25 ㎡）
export const NODES = { xs: [30, 75, 120, 170, 220, 270], side: SITE.ZONE_SHADE * 0.5, planterW: 5, planterD: 4, planterH: 0.45, signW: 0.8, signH: 1.1 };

// 由内容表派生的点位数组（几何只遍历这些数组，不写死段数）
export function seatSlots() {
  const out = [];
  SEGMENTS.filter((s) => s.x1 - s.x0 > 0 && s.seatSlots > 0).forEach((s) => {
    const n = s.seatSlots;
    const step = (s.x1 - s.x0) / n;
    for (let i = 0; i < n; i += 1) {
      out.push({ x: s.x0 + step * (i + 0.5), z: s.seatZ, seg: s.id });
    }
  });
  return out;
}

export function lampSlots() {
  const commerce = [];
  const perRow = Math.max(1, Math.round(SITE.COMMERCE_LAMP_COUNT / LAMPS.commerceRows.length));
  const step = SITE.LENGTH / SITE.COMMERCE_LAMP_COUNT;
  LAMPS.commerceRows.forEach((z, row) => {
    for (let i = 0; i < perRow; i += 1) {
      const x = step * (i + 0.5) + (row % 2 === 0 ? 0 : step * 0.5);
      commerce.push({ x: Math.min(SITE.LENGTH - step * 0.5, x), z });
    }
  });
  const habitat = [];
  const hStep = SITE.LENGTH / SITE.HABITAT_LAMP_COUNT;
  for (let i = 0; i < SITE.HABITAT_LAMP_COUNT; i += 1) {
    habitat.push({ x: hStep * (i + 0.5), z: LAMPS.habitatZ });
  }
  return { commerce: commerce.slice(0, SITE.COMMERCE_LAMP_COUNT), habitat };
}

// 北岸体块 / 南湖体块：位置由数据表派生，深度变化时跟着水面走
export function northBlocks(depth) {
  return NORTH_BANK.xs.map((x, i) => ({
    x,
    z: depth + SITE.RIVER_WIDTH + NORTH_BANK.zOffset + NORTH_BANK.radius[i],
    r: NORTH_BANK.radius[i],
    h: NORTH_BANK.height[i],
  }));
}

export function southLakeBlocks() {
  const span = SOUTH_LAKE.x1 - SOUTH_LAKE.x0;
  return Array.from({ length: SOUTH_LAKE.blockCount }, (_, i) => {
    const t = (i + 0.5) / SOUTH_LAKE.blockCount;
    return {
      x: SOUTH_LAKE.x0 + span * t,
      z: SOUTH_LAKE.blockZ - ((i % 3) * 3),
      r: SOUTH_LAKE.blockR[0] + ((SOUTH_LAKE.blockR[1] - SOUTH_LAKE.blockR[0]) * (i % 4)) / 3,
      h: SOUTH_LAKE.blockH[0] + ((SOUTH_LAKE.blockH[1] - SOUTH_LAKE.blockH[0]) * (i % 3)) / 2,
    };
  });
}

export const STATIC_DEPTH = BASE_DEPTH; // 便于别处引用（不含参数部分）