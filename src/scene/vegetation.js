// 植物：乔木（乡土/观赏两组）+ 台地灌木 + 湿生 + 水生。
// 依据：docs/specs/001-三维交互场景/design.md·§2.2 P05/P06/P07 影响、§3 M2/M7（株数先算成整数再撒点）
// 性能：全部用 InstancedMesh；株数超 TREE_INSTANCE_CAP 自动降 LOD（design §5 F2）。

import * as THREE from 'three';
import { SITE } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';
import { PERGOLA, SEGMENTS, lampSlots } from '../config/layout.js';
import { treeCap } from '../metrics.js';

// 固定种子伪随机（mulberry32）：同参数每次位置一致（design §3 M2 一致性要求）
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rnd() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

// —— 撒点禁区：廊架柱 + 灯杆（Y4：以前树穿廊架柱、树穿灯杆）——
const AVOID_MARGIN = 1.5; // 树干中心到杆件的净距（m），够一根树干+一点余量
const AVOID_RETRY = 12; // 落进禁区的点最多重摇这么多次

function avoidZones() {
  const zones = [];
  SEGMENTS.filter((s) => s.x1 - s.x0 > 0).forEach((s) => {
    PERGOLA.rows.forEach((z) => {
      for (let x = s.x0 + s.pergolaSpacing * 0.5; x < s.x1; x += s.pergolaSpacing) {
        const halfW = PERGOLA.width * 0.5;
        const halfD = PERGOLA.depth * 0.5;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
          zones.push({ x: x + sx * halfW, z: z + sz * halfD, r: AVOID_MARGIN });
        });
      }
    });
  });
  const slots = lampSlots();
  slots.commerce.concat(slots.habitat).forEach((p) => zones.push({ x: p.x, z: p.z, r: AVOID_MARGIN }));
  return zones;
}

function inZone(pt, zones) {
  for (let i = 0; i < zones.length; i += 1) {
    const dx = pt.x - zones[i].x;
    const dz = pt.z - zones[i].z;
    const r = zones[i].r;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

// 先铺满再从禁区里挪出来；实在挤不下就留在原位 —— 宁可树贴一根杆，也不许株数与 M2 分叉
function scatterAvoiding(rect, count, rnd, zones) {
  const pts = scatter(rect, count, rnd);
  if (!zones.length) return pts;
  const l = Math.max(0.001, rect.x1 - rect.x0);
  const w = Math.max(0.001, rect.z1 - rect.z0);
  return pts.map((pt) => {
    if (!inZone(pt, zones)) return pt;
    let cand = pt;
    for (let t = 0; t < AVOID_RETRY; t += 1) {
      cand = { x: rect.x0 + l * (0.05 + 0.9 * rnd()), z: rect.z0 + w * (0.05 + 0.9 * rnd()) };
      if (!inZone(cand, zones)) return cand;
    }
    return cand;
  });
}

// 抖动网格撒点：返回 count 个 {x,z}，铺满给定矩形，位置由种子决定
function scatter(rect, count, rnd) {
  const out = [];
  if (count <= 0) return out;
  const w = Math.max(0.001, rect.z1 - rect.z0);
  const l = Math.max(0.001, rect.x1 - rect.x0);
  const cols = Math.max(1, Math.round(Math.sqrt((count * l) / w)));
  const rows = Math.max(1, Math.ceil(count / cols));
  let placed = 0;
  for (let r = 0; r < rows && placed < count; r += 1) {
    for (let c = 0; c < cols && placed < count; c += 1) {
      const x = rect.x0 + (l * (c + 0.15 + 0.7 * rnd())) / cols;
      const z = rect.z0 + (w * (r + 0.15 + 0.7 * rnd())) / rows;
      out.push({ x, z });
      placed += 1;
    }
  }
  return out;
}

function instanceFrom(dummy, mesh, i, x, y, z, sx, sy, sz, colorHex) {
  dummy.position.set(x, y, z);
  dummy.scale.set(sx, sy, sz);
  dummy.rotation.set(0, 0, 0);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  if (colorHex) mesh.setColorAt(i, new THREE.Color(colorHex));
}

export function buildVegetation(p, profile, metrics) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  const rnd = mulberry32(SITE.SEED);
  const dummy = new THREE.Object3D();
  const lod = metrics.lod;

  // —— 撒点分区：遮荫带 / 草坪（只取 40%）/ 生境带，按面积比例分配株数 ——
  const zShade0 = SITE.ZONE_COMMERCE;
  const zShade1 = SITE.ZONE_COMMERCE + SITE.ZONE_SHADE;
  const zLawn0 = zShade1;
  const zLawn1 = zLawn0 + SITE.ZONE_LAWN * SITE.LAWN_GREEN_FACTOR;
  const zHab0 = SITE.ZONE_COMMERCE + SITE.ZONE_SHADE + SITE.ZONE_LAWN;
  const zHab1 = zHab0 + p.habitatWidth;

  const areaShade = SITE.ZONE_SHADE * SITE.LENGTH;
  const areaLawn = SITE.ZONE_LAWN * SITE.LAWN_GREEN_FACTOR * SITE.LENGTH;
  const areaHab = Math.max(0.001, p.habitatWidth * SITE.LENGTH);
  const areaSum = areaShade + areaLawn + areaHab;

  // 降级态真的减量：treeCap() 在软件渲染下是 300，只降精度不降数量等于没降（Y2）
  const N = Math.min(Math.max(0, metrics.treeCount), treeCap());
  const nShade = Math.round((N * areaShade) / areaSum);
  const nLawn = Math.round((N * areaLawn) / areaSum);
  const nHab = Math.max(0, N - nShade - nLawn);

  const zones = avoidZones();
  const pts = [
    ...scatterAvoiding({ x0: 0, x1: SITE.LENGTH, z0: zShade0 + 1, z1: zShade1 - 0.5 }, nShade, rnd, zones),
    ...scatterAvoiding({ x0: 0, x1: SITE.LENGTH, z0: zLawn0 + 0.5, z1: zLawn1 }, nLawn, rnd, zones),
    ...scatterAvoiding({ x0: 0, x1: SITE.LENGTH, z0: zHab0 + 0.5, z1: zHab1 - 0.5 }, nHab, rnd, zones),
  ];

  // 乡土/观赏分组：按指标里的比例折算到「实际撒出来的株数」（截断后仍与 M7 同比例）
  const nativeTotal =
    metrics.treeCount > 0 ? Math.min(pts.length, Math.round((pts.length * metrics.nativeCount) / metrics.treeCount)) : 0;
  const isNative = pts.map((_, i) => i < nativeTotal); // 先按顺序，再按种子洗牌打散
  for (let i = isNative.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    const t = isNative[i];
    isNative[i] = isNative[j];
    isNative[j] = t;
  }

  const H = p.treeHeight;
  const clearH = H * SITE.CLEAR_RATIO;
  const canopyH = H * SITE.CANOPY_RATIO;
  const crownR = (H * SITE.CROWN_RATIO) / 2;

  const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, lod ? 4 : 6, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: PALETTE.trunk, roughness: 0.95, metalness: 0 });
  const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, pts.length));
  trunk.name = 'tree-trunks';
  trunk.castShadow = !lod;

  const nativeGeo = new THREE.IcosahedronGeometry(1, lod ? 0 : 1);
  const nativeMat = new THREE.MeshStandardMaterial({ color: PALETTE.C09_treeNative, roughness: 0.95, metalness: 0 });
  const nativeMesh = new THREE.InstancedMesh(nativeGeo, nativeMat, Math.max(1, nativeTotal));
  nativeMesh.name = 'trees-native';
  nativeMesh.castShadow = !lod;

  const ornGeo = new THREE.ConeGeometry(1, 1, lod ? 4 : 8, 1);
  const ornMat = new THREE.MeshStandardMaterial({ color: PALETTE.C10_treeOrnamental, roughness: 0.95, metalness: 0 });
  const ornMesh = new THREE.InstancedMesh(ornGeo, ornMat, Math.max(1, pts.length - nativeTotal));
  ornMesh.name = 'trees-ornamental';
  ornMesh.castShadow = !lod;

  let ni = 0;
  let oi = 0;
  pts.forEach((pt, i) => {
    const baseY = profile.yAt(pt.z, pt.x);
    instanceFrom(dummy, trunk, i, pt.x, baseY + clearH * 0.5, pt.z, SITE.TRUNK_R, clearH, SITE.TRUNK_R, null);
    if (isNative[i]) {
      instanceFrom(
        dummy,
        nativeMesh,
        ni,
        pt.x,
        baseY + clearH + canopyH * 0.5,
        pt.z,
        crownR * SITE.NATIVE_CROWN_SCALE,
        canopyH * 0.5,
        crownR * SITE.NATIVE_CROWN_SCALE,
        PALETTE.C09_treeNative
      );
      ni += 1;
    } else {
      instanceFrom(
        dummy,
        ornMesh,
        oi,
        pt.x,
        baseY + clearH + canopyH * 0.5,
        pt.z,
        crownR * SITE.ORNAMENTAL_CROWN_SCALE,
        canopyH * 0.5,
        crownR * SITE.ORNAMENTAL_CROWN_SCALE,
        PALETTE.C10_treeOrnamental
      );
      oi += 1;
    }
  });
  trunk.count = Math.max(1, pts.length);
  nativeMesh.count = Math.max(1, ni);
  ornMesh.count = Math.max(1, oi);
  trunk.instanceMatrix.needsUpdate = true;
  nativeMesh.instanceMatrix.needsUpdate = true;
  ornMesh.instanceMatrix.needsUpdate = true;
  group.add(trunk, nativeMesh, ornMesh);

  // —— 台地种植池灌木层（高度 0.6–1.2 m）——
  const shrubCount = clamp(Math.round(SITE.SHRUB_COUNT), 0, SITE.VEG_CAP);
  const shrubGeo = new THREE.IcosahedronGeometry(1, 0);
  const shrubMat = new THREE.MeshStandardMaterial({ color: PALETTE.C11_shrub, roughness: 0.95, metalness: 0 });
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, Math.max(1, shrubCount));
  shrubs.name = 'shrubs';
  const shrubPts = scatter({ x0: 0, x1: SITE.LENGTH, z0: zShade0 + 0.5, z1: zShade1 - 0.5 }, shrubCount, rnd);
  shrubPts.forEach((pt, i) => {
    const h = SITE.SHRUB_H_RANGE[0] + (SITE.SHRUB_H_RANGE[1] - SITE.SHRUB_H_RANGE[0]) * rnd();
    const r = 0.35 + 0.35 * rnd();
    instanceFrom(dummy, shrubs, i, pt.x, profile.yAt(pt.z, pt.x) + h * 0.5, pt.z, r, h * 0.5, r, PALETTE.C11_shrub);
  });
  shrubs.count = Math.max(1, shrubPts.length);
  shrubs.instanceMatrix.needsUpdate = true;
  group.add(shrubs);

  // —— 退台驳岸湿生植物（随 P03 宽度加密）——
  const zBank0 = zHab1;
  const zBank1 = zBank0 + p.bankWidth;
  const wetCount = clamp(Math.round((p.bankWidth * SITE.LENGTH * SITE.WETLAND_PER_M) / 10), 0, SITE.VEG_CAP);
  const wetGeo = new THREE.ConeGeometry(1, 1, 5, 1);
  const wetMat = new THREE.MeshStandardMaterial({ color: PALETTE.C12_wetland, roughness: 0.95, metalness: 0 });
  const wet = new THREE.InstancedMesh(wetGeo, wetMat, Math.max(1, wetCount));
  wet.name = 'wetland';
  const wetPts = scatter({ x0: 0, x1: SITE.LENGTH, z0: zBank0, z1: zBank1 }, wetCount, rnd);
  wetPts.forEach((pt, i) => {
    const h = SITE.WETLAND_H_RANGE[0] + (SITE.WETLAND_H_RANGE[1] - SITE.WETLAND_H_RANGE[0]) * rnd();
    instanceFrom(dummy, wet, i, pt.x, profile.yAt(pt.z, pt.x) + h * 0.5, pt.z, h * 0.25, h * 0.5, h * 0.25, PALETTE.C12_wetland);
  });
  wet.count = Math.max(1, wetPts.length);
  wet.instanceMatrix.needsUpdate = true;
  group.add(wet);

  // —— 水生植物带（−1.50 → −1.80）——
  const zAq0 = zBank1;
  const aqCount = clamp(Math.round(SITE.ZONE_AQUATIC * SITE.LENGTH * SITE.AQUATIC_PER_M), 0, SITE.VEG_CAP);
  const aqGeo = new THREE.ConeGeometry(1, 1, 4, 1);
  const aqMat = new THREE.MeshStandardMaterial({ color: PALETTE.C04_habitat, roughness: 0.95, metalness: 0 });
  const aq = new THREE.InstancedMesh(aqGeo, aqMat, Math.max(1, aqCount));
  aq.name = 'aquatic';
  const aqPts = scatter({ x0: 0, x1: SITE.LENGTH, z0: zAq0, z1: profile.depth }, aqCount, rnd);
  aqPts.forEach((pt, i) => {
    const h = SITE.WETLAND_H_RANGE[0] * (0.8 + 0.6 * rnd());
    instanceFrom(dummy, aq, i, pt.x, profile.yAt(pt.z, pt.x) + h * 0.5, pt.z, h * 0.2, h * 0.5, h * 0.2, PALETTE.C04_habitat);
  });
  aq.count = Math.max(1, aqPts.length);
  aq.instanceMatrix.needsUpdate = true;
  group.add(aq);

  // 留证据：实际撒出来的乔木株数（降级截断后可能小于 M2 报的株数）
  group.userData.treeInst = pts.length;
  group.userData.treeCap = treeCap();
  return group;
}