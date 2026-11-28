// 水面：亮马河（随进深 D 重建，远岸线微弯）+ 朝阳公园湖面（南向远景，静态）。
// 依据：docs/specs/001-三维交互场景/design.md·§1.3 河道水面（接水生带 → +40）、§1.1 南北远景、§7 C01/C02/C22
// 微弯（design §1.7-2）：SITE.RIVER_CURVE 给了三点中心线的起伏量，本实现只让「远岸线」跟着起伏、
// 近岸线贴住场地边界（profile.depth）不动 —— 这样水面不会压到陆地上，剖面里 0→D→D+40 的尺寸口径也完全不变。

import * as THREE from 'three';
import { SITE } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';
import { SOUTH_LAKE } from '../config/layout.js';

// 三点中心线插值（拉格朗日）：以后加控制点不用改公式
function curveAt(x) {
  const { XS, ZS } = SITE.RIVER_CURVE;
  let z = 0;
  XS.forEach((xi, i) => {
    let t = 1;
    XS.forEach((xj, j) => {
      if (j !== i) t *= (x - xj) / (xi - xj);
    });
    z += ZS[i] * t;
  });
  return z;
}

// 起伏量 = 中心线相对均值偏移，保证「均值处 = 原直线河岸」
function bendAt(x) {
  const { XS, ZS } = SITE.RIVER_CURVE;
  const mean = ZS.reduce((a, b) => a + b, 0) / ZS.length;
  return curveAt(x) - mean;
}

// 手搓带状几何：X 向 N 段，每段两端点 Z = 近岸 / 远岸（远岸带微弯）
function buildRibbon(nearZ) {
  const { SEGMENTS } = SITE.RIVER_CURVE;
  const x0 = -SITE.WATER_EXTEND;
  const x1 = SITE.LENGTH + SITE.WATER_EXTEND;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= SEGMENTS; i += 1) {
    const x = x0 + ((x1 - x0) * i) / SEGMENTS;
    pos.push(x, 0, nearZ, x, 0, nearZ + SITE.RIVER_WIDTH + bendAt(x));
  }
  for (let i = 0; i < SEGMENTS; i += 1) {
    const a = i * 2;
    const b = a + 2;
    const c = a + 1;
    const d = a + 3;
    idx.push(a, c, b, b, c, d); // 顶点序保证法向 +Y
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildRiver(profile) {
  const geo = buildRibbon(profile.depth);
  const mat = new THREE.MeshStandardMaterial({
    color: PALETTE.C01_water,
    roughness: 0.15,
    metalness: 0,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, SITE.WATER_LEVEL, 0);
  mesh.name = 'river';
  mesh.receiveShadow = false;
  return { mesh, material: mat };
}

export function buildLake() {
  const group = new THREE.Group();
  group.name = 'lake';
  const w = SOUTH_LAKE.x1 - SOUTH_LAKE.x0;
  const d = SOUTH_LAKE.z1 - SOUTH_LAKE.z0;
  const geo = new THREE.PlaneGeometry(w, d, 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: PALETTE.C22_lake,
    roughness: 0.18,
    metalness: 0,
    transparent: true,
    opacity: 0.9,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((SOUTH_LAKE.x0 + SOUTH_LAKE.x1) * 0.5, SITE.WATER_LEVEL - 0.2, (SOUTH_LAKE.z0 + SOUTH_LAKE.z1) * 0.5);
  group.add(mesh);
  return { group, material: mat };
}