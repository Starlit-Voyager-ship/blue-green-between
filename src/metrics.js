// 派生指标 M1–M8：答辩要报的数。
// 依据：docs/specs/001-三维交互场景/design.md·§3 派生指标表 = 公式与边界保护逐条照抄
// 硬规则：所有分母用常量或 clamp，任何输入都不许产出 NaN / Infinity（design §5 F1/F2）。

import { SITE, BASE_DEPTH, COPY } from './config/scene.js';

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

// 降级态下调实例上限（design §4.3 L_DEGRADED：实例上限降到 300）
let capOverride = null;
export function setCapOverride(cap) {
  capOverride = cap;
}
export const treeCap = () => (capOverride == null ? SITE.TREE_INSTANCE_CAP : capOverride);

// 数值兜底：非有限值一律回落到 fallback，指标条永不出现 NaN/Infinity
export function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

// design §1.4：D = 8 + 16 + 15 + P04 + P03 + 1.5 = 40.5 + P04 + P03
export function derivedDepth(p) {
  return BASE_DEPTH + safeNum(p.habitatWidth, 6) + safeNum(p.bankWidth, 3.5);
}

export function areaTotal(p) {
  return SITE.LENGTH * derivedDepth(p);
}

// A_green = L × (16 + P04 + 0.4 × 15)；A_hard = 常量 L × (8 + 0.2 × 16)
export function greenArea(p) {
  return SITE.LENGTH * (SITE.ZONE_SHADE + safeNum(p.habitatWidth, 6) + SITE.LAWN_GREEN_FACTOR * SITE.ZONE_LAWN);
}

export function hardArea() {
  return SITE.LENGTH * (SITE.ZONE_COMMERCE + SITE.HARD_SHADE_FACTOR * SITE.ZONE_SHADE);
}

// design §4.2 时段判定：顺序判断，先命中先返回；边界值归入后一段
export function timeStateKey(clockHour, offHour) {
  const h = safeNum(clockHour, 19);
  const off = safeNum(offHour, 22);
  if (h >= off || h < 6) return 'off';
  if (h >= 19.5) return 'night';
  if (h >= 17) return 'dusk';
  return 'day';
}

// 单个可栖节点面积占比等：所有除法都走这里
function ratio(numer, denom) {
  const d = safeNum(denom, 0);
  if (d <= 0) return 0;
  return clamp(safeNum(numer, 0) / d, 0, 1);
}

export function computeMetrics(p) {
  const depth = derivedDepth(p);
  const total = areaTotal(p); // = L × depth，恒 ≥ 13050 ㎡ > 0
  const hard = hardArea(); // 纯常量，恒 3360
  const soft = Math.max(0, total - hard);
  const green = greenArea(p);

  // M2：株数先算成整数 N 再撒点，保证「株数 = 密度 × 面积」误差 0
  const treeCount = Math.max(0, Math.round(safeNum(p.treeDensity, 4) * green / 100));
  // M1
  const habitatArea = SITE.LENGTH * (safeNum(p.habitatWidth, 6) + safeNum(p.bankWidth, 3.5) + SITE.ZONE_AQUATIC);
  const habitatRatio = ratio(habitatArea, total);
  // M4：冠面积 ∝ H²，clamp 到 [0,1]
  const crownR = (SITE.CROWN_RATIO * safeNum(p.treeHeight, 7)) / 2;
  const shadeRate = clamp((treeCount * Math.PI * crownR * crownR * SITE.CANOPY_OVERLAP) / hard, 0, 1);
  // M5
  const nodeArea = safeNum(p.habitatNodeCount, 3) * SITE.NODE_AREA;
  // M6
  const timeKey = timeStateKey(p.clockHour, p.habitatLightOff);
  // M7
  const nativeCount = Math.max(0, Math.round((treeCount * safeNum(p.nativeRatio, 60)) / 100));
  const ornamentalCount = Math.max(0, treeCount - nativeCount);
  // M8
  const commerceLit = Math.round((SITE.COMMERCE_LAMP_COUNT * safeNum(p.commerceLight, 80)) / 100);
  const habitatLit = safeNum(p.clockHour, 19) >= safeNum(p.habitatLightOff, 22) ? 0 : SITE.HABITAT_LAMP_COUNT;

  const lod = treeCount > treeCap();

  return {
    depth: safeNum(depth, BASE_DEPTH),
    areaTotal: safeNum(total, SITE.LENGTH * BASE_DEPTH),
    areaHabitat: safeNum(habitatArea, 0),
    areaGreen: safeNum(green, 0),
    areaHard: safeNum(hard, 0),
    areaSoft: safeNum(soft, 0),
    treeCount: safeNum(treeCount, 0),
    nativeCount: safeNum(nativeCount, 0),
    ornamentalCount: safeNum(ornamentalCount, 0),
    seatCount: Math.round((SITE.SEAT_SLOTS * safeNum(p.seatDensity, 50)) / 100),
    nodeCount: Math.max(0, Math.round(safeNum(p.habitatNodeCount, 3))),
    nodeArea: safeNum(nodeArea, 0),
    nodeRatio: ratio(nodeArea, total),
    habitatRatio: safeNum(habitatRatio, 0), // M1
    shadeRate: safeNum(shadeRate, 0), // M4
    softRatio: ratio(soft, total), // M3：软质百分比
    timeKey,
    commerceLit,
    habitatLit,
    lod,
  };
}

// 给 UI 用的短标签（单位与小数位在这里定，渲染层不再格式化）
export function formatMetrics(m) {
  const pct = (v) => `${(safeNum(v, 0) * 100).toFixed(1)}%`;
  return {
    M1: pct(m.habitatRatio),
    M2: `${m.treeCount}`,
    M3: `软 ${pct(m.softRatio)} : 硬 ${pct(1 - safeNum(m.softRatio, 0))}`,
    M4: pct(m.shadeRate),
    M5: `${m.nodeCount} 个 / ${m.nodeArea} ㎡`,
    M6: COPY.timeStates[m.timeKey] || m.timeKey, // 显示中文时段名，别把 dusk/night 这种键摆到答辩截图上
    M7: `${m.nativeCount} / ${m.ornamentalCount}`,
    M8: `商业 ${m.commerceLit} 盏 · 生境 ${m.habitatLit} 盏`,
    area: `${m.areaTotal.toLocaleString('zh-CN')} ㎡ （${(m.areaTotal / 10000).toFixed(2)} ha）`,
    depth: `${m.depth.toFixed(1)} m`,
  };
}