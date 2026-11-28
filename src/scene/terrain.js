// 场地横断面：6 层进深带的剖面多边形 + 地形网格。
// 依据：docs/specs/001-三维交互场景/design.md·§1.3 进深分层表 + §1.4 派生进深公式 D = 40.5 + P04 + P03
// 关键几何关系：X = 沿河（三段），Z = 进深（三层剖面），Y = 相对高差（商业面 0.00、水面 −1.50）

import * as THREE from 'three';
import { SITE, DEFAULTS } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';
import { derivedDepth } from '../metrics.js';

// NaN 兜底：非有限值回落到下界；参数入口（main.js）已经拦过一次，这里再兜一层
const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
// 兜底值统一取 scene.js 的默认值，避免「代码里的数」和配置分叉
const safe = (v, fallback) => (Number.isFinite(v) ? v : fallback);

// 生境带微地形起伏（±0.20 m）
function ripple(x, z, z0, z1, amp, wave) {
  if (amp <= 0 || z1 <= z0) return 0;
  const t = (z - z0) / (z1 - z0);
  return amp * Math.sin((Math.PI * 2 * x) / wave) * Math.sin(Math.PI * clamp(t, 0, 1));
}

/**
 * 由参数生成断面：返回 strips（每段一条纵向条带）+ yAt() 查询。
 * strip.kind ∈ commerce | terrace | lawn | habitat | bank | aquatic
 */
export function buildProfile(p) {
  const depth = derivedDepth(p);
  const terraces = clamp(Math.round(p.terraceCount || 1), 1, 4);
  const terraceW = SITE.ZONE_SHADE / terraces;
  const habitatW = Math.max(0.5, safe(p.habitatWidth, DEFAULTS.habitatWidth));
  const bankW = Math.max(0.2, safe(p.bankWidth, DEFAULTS.bankWidth));
  const mound = safe(p.moundRise, DEFAULTS.moundRise);

  const strips = [];
  let z = 0;

  // 0/1 商业界面 + 商业活动面（同一带，Z 0→8，0.00）
  strips.push({ kind: 'commerce', layer: 'commerce', z0: z, z1: z + SITE.ZONE_COMMERCE, y0: 0, y1: 0 });
  z += SITE.ZONE_COMMERCE;

  // 2 遮荫过渡面：P02 级台地，每级高 0.30（+0.15 起）
  for (let j = 0; j < terraces; j += 1) {
    const y = SITE.TERRACE_BASE + j * SITE.TERRACE_STEP_H;
    strips.push({ kind: 'terrace', layer: 'shade', z0: z, z1: z + terraceW, y0: y, y1: y });
    z += terraceW;
  }

  // 3 弹性草坪 / 林下缓冲（+0.30）
  strips.push({ kind: 'lawn', layer: 'shade', z0: z, z1: z + SITE.ZONE_LAWN, y0: SITE.LAWN_LEVEL, y1: SITE.LAWN_LEVEL });
  z += SITE.ZONE_LAWN;

  // 4 近自然生境面：标高 = P01，起伏 ±0.20
  strips.push({
    kind: 'habitat',
    layer: 'habitat',
    z0: z,
    z1: z + habitatW,
    y0: mound,
    y1: mound,
    ripple: SITE.HABITAT_RIPPLE,
  });
  z += habitatW;

  // 5 退台驳岸：从 P01 分 N 级踏步降到 −1.50；N = ceil(降差 / (P03 × tan20°))（design §5 F2）
  const drop = Math.max(0.01, mound - SITE.WATER_LEVEL);
  const tan = Math.tan((SITE.SLOPE_DEG * Math.PI) / 180);
  const steps = clamp(Math.ceil(drop / Math.max(0.01, bankW * tan)), 1, SITE.BANK_STEP_MAX);
  const stepW = bankW / steps;
  for (let j = 0; j < steps; j += 1) {
    const y = mound - (drop * (j + 1)) / steps;
    strips.push({ kind: 'bank', layer: 'bank', z0: z, z1: z + stepW, y0: y, y1: y });
    z += stepW;
  }

  // 6 水生植物带（−1.50 → −1.80）
  strips.push({
    kind: 'aquatic',
    layer: 'bank',
    z0: z,
    z1: z + SITE.ZONE_AQUATIC,
    y0: SITE.WATER_LEVEL,
    y1: SITE.WATER_LEVEL - SITE.AQUATIC_DROP,
  });
  z += SITE.ZONE_AQUATIC;

  const yAt = (zz, xx = 0) => {
    for (let i = 0; i < strips.length; i += 1) {
      const s = strips[i];
      if (zz >= s.z0 - 1e-6 && zz <= s.z1 + 1e-6) {
        const t = s.z1 === s.z0 ? 0 : clamp((zz - s.z0) / (s.z1 - s.z0), 0, 1);
        const base = s.y0 + (s.y1 - s.y0) * t;
        return base + (s.ripple ? ripple(xx, zz, s.z0, s.z1, s.ripple, SITE.HABITAT_RIPPLE_WAVE) : 0);
      }
    }
    const last = strips[strips.length - 1];
    return last ? last.y1 : 0;
  };

  const zoneOf = (zz) => {
    for (let i = 0; i < strips.length; i += 1) {
      if (zz >= strips[i].z0 && zz < strips[i].z1) return strips[i];
    }
    return null;
  };

  return { depth: z, strips, yAt, zoneOf, terraces };
}

const STRIP_COLOR = {
  commerce: PALETTE.C07_paving,
  terrace: PALETTE.C04_habitat,
  lawn: PALETTE.C03_lawn,
  habitat: PALETTE.C04_habitat,
  bank: PALETTE.C08_pavingLight,
  aquatic: PALETTE.C12_wetland,
};

const RISER_COLOR = {
  terrace: PALETTE.C15_planter,
  lawn: PALETTE.C15_planter,
  habitat: PALETTE.C15_planter,
  bank: PALETTE.C08_pavingLight,
  aquatic: PALETTE.C08_pavingLight,
};

// 简易累加器：手搓 BufferGeometry，避免上千个 Mesh 拖慢 frame
function makeBuilder() {
  const pos = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  return {
    quad(a, b, cc, d, hex) {
      const base = pos.length / 3;
      c.set(hex);
      [a, b, cc, d].forEach((v) => {
        pos.push(v[0], v[1], v[2]);
        col.push(c.r, c.g, c.b);
      });
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    },
  };
}

const NX_FLAT = 24; // 平地沿 X 的分片数（够用且便宜）
const NX_RIPPLE = 60; // 生境带有起伏，需要更密
const NZ_RIPPLE = 4;

export function buildTerrainMesh(profile) {
  const b = makeBuilder();
  const L = SITE.LENGTH;

  profile.strips.forEach((s) => {
    const hex = STRIP_COLOR[s.kind] || PALETTE.C07_paving;
    const nx = s.ripple ? NX_RIPPLE : NX_FLAT;
    const nz = s.ripple ? NZ_RIPPLE : 1;
    for (let ix = 0; ix < nx; ix += 1) {
      const x0 = (L * ix) / nx;
      const x1 = (L * (ix + 1)) / nx;
      for (let iz = 0; iz < nz; iz += 1) {
        const z0 = s.z0 + ((s.z1 - s.z0) * iz) / nz;
        const z1 = s.z0 + ((s.z1 - s.z0) * (iz + 1)) / nz;
        const y = (zz, xx) => {
          const t = s.z1 === s.z0 ? 0 : (zz - s.z0) / (s.z1 - s.z0);
          const base = s.y0 + (s.y1 - s.y0) * t;
          return base + (s.ripple ? ripple(xx, zz, s.z0, s.z1, s.ripple, SITE.HABITAT_RIPPLE_WAVE) : 0);
        };
        // 上表面（法向 +Y）
        b.quad([x0, y(z0, x0), z0], [x0, y(z1, x0), z1], [x1, y(z1, x1), z1], [x1, y(z0, x1), z0], hex);
      }
    }
  });

  // 台地/驳岸的竖直踏步面（挡墙）
  for (let i = 1; i < profile.strips.length; i += 1) {
    const prev = profile.strips[i - 1];
    const cur = profile.strips[i];
    if (Math.abs(cur.y0 - prev.y1) < 1e-4) continue;
    const zc = cur.z0;
    const yLow = Math.min(prev.y1, cur.y0);
    const yHigh = Math.max(prev.y1, cur.y0);
    const hex = RISER_COLOR[cur.kind] || PALETTE.C15_planter;
    b.quad([0, yLow, zc], [0, yHigh, zc], [L, yHigh, zc], [L, yLow, zc], hex);
  }

  // 两端封边（剖面视角看得到断面的「土体」）
  const yBottom = SITE.WATER_LEVEL - SITE.GROUND_THICKNESS;
  const capHex = PALETTE.C15_planter;
  profile.strips.forEach((s) => {
    b.quad([0, yBottom, s.z0], [0, s.y0, s.z0], [0, s.y1, s.z1], [0, yBottom, s.z1], capHex);
    b.quad([L, yBottom, s.z0], [L, s.y0, s.z0], [L, s.y1, s.z1], [L, yBottom, s.z1], capHex);
  });

  // 南边界（Z=0）挡土立面
  b.quad([0, yBottom, 0], [0, 0, 0], [L, 0, 0], [L, yBottom, 0], PALETTE.C15_planter);

  const geo = b.build();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide, // 剖面/人视都能看到踏步内侧，双面省事
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  return mesh;
}

export function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      // 共享材质由使用方负责，这里只丢掉本对象私有的几何
      mats.forEach((m) => {
        if (m && m.__shared !== true) m.dispose();
      });
    }
  });
}

// 供剖面标注用的断面上取点（y 取条带中点高度）
export function layerAnchor(profile, p, layerKey) {
  const L = SITE.LENGTH;
  const cutZ = (() => {
    if (layerKey === 'commerce') return SITE.ZONE_COMMERCE * 0.5;
    if (layerKey === 'shade') return SITE.ZONE_COMMERCE + SITE.ZONE_SHADE * 0.5;
    if (layerKey === 'habitat') return SITE.ZONE_COMMERCE + SITE.ZONE_SHADE + SITE.ZONE_LAWN + p.habitatWidth * 0.5;
    if (layerKey === 'bank') return SITE.ZONE_COMMERCE + SITE.ZONE_SHADE + SITE.ZONE_LAWN + p.habitatWidth + p.bankWidth * 0.5;
    return profile.depth + SITE.RIVER_WIDTH * 0.5;
  })();
  const y = layerKey === 'river' ? SITE.WATER_LEVEL : profile.yAt(cutZ, L * 0.5) + 0.35;
  return { z: cutZ, y };
}