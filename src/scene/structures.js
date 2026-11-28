// 构筑物与地标：商业体量 / 北岸圆形体块 / 蓝梦桥 / 蓝港码头 / 廊架阵 / 灯具 / 出入口 / 网格比例尺
// 以及随参数变化的家具：座椅 / 外摆 / 可栖节点。
// 依据：docs/specs/001-三维交互场景/design.md·§1.6 桥与出入口、§1.7 现状信息、§2.2 P11/P12/P13、§7 C14–C21

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITE, DETAIL } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';
import {
  SEGMENTS,
  ENTRANCES,
  BRIDGE,
  QUAY,
  PERGOLA,
  MALL,
  NORTH_BANK,
  SOUTH_LAKE,
  LAMPS,
  SEAT,
  FURNITURE,
  NODES,
  seatSlots,
  lampSlots,
  northBlocks,
  southLakeBlocks,
} from '../config/layout.js';

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

function disposeGroup(g) {
  while (g.children.length) {
    const c = g.children.pop();
    disposeGroup(c);
    if (c.geometry) c.geometry.dispose();
    if (c.material) {
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      mats.forEach((m) => m && m.dispose());
    }
  }
}

function boxGeom(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function mergedMesh(geos, material, name) {
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// —— 商业体量（南侧 Z<0，只做体块 + 檐口，图纸感）——
function buildMall() {
  const geos = [];
  const cornices = [];
  const lows = [];
  const lowRoofs = [];
  const L = SITE.LENGTH;
  for (let x = 0; x < L; x += MALL.pitch) {
    const cx = x + MALL.blockW * 0.5;
    geos.push(boxGeom(MALL.blockW, MALL.blockH, MALL.blockD, cx, MALL.blockH * 0.5, -MALL.blockD * 0.5));
    cornices.push(boxGeom(MALL.blockW, MALL.corniceW * DETAIL.MALL_CORNICE_TIMES, MALL.corniceW, cx, MALL.blockH, MALL.corniceW * 0.5));
    // 靠河一侧的低层坡屋顶小体量（展板图1）
    const lx = x + MALL.blockW * 0.5 + (MALL.pitch - MALL.blockW) * 0.5 + MALL.gapLow;
    lows.push(boxGeom(MALL.lowW, MALL.lowH, MALL.lowD, lx, MALL.lowH * 0.5, -MALL.lowD * 0.5 - DETAIL.MALL_LOW_OFFSET));
    const roof = new THREE.ConeGeometry(MALL.lowW * DETAIL.MALL_ROOF_SCALE, MALL.lowRoofH, DETAIL.MALL_ROOF_SEG, 1);
    roof.rotateY(Math.PI / 4);
    roof.scale(1, 1, MALL.lowD / MALL.lowW);
    roof.translate(lx, MALL.lowH + MALL.lowRoofH * 0.5, -MALL.lowD * 0.5 - DETAIL.MALL_LOW_OFFSET);
    lowRoofs.push(roof);
  }
  const group = new THREE.Group();
  group.name = 'mall';
  const mallMat = new THREE.MeshStandardMaterial({ color: PALETTE.C16_mall, roughness: 0.9, metalness: 0 });
  const lowMat = new THREE.MeshStandardMaterial({ color: PALETTE.C16_glass, roughness: 0.9, metalness: 0 });
  const m1 = mergedMesh(geos, mallMat, 'mall-blocks');
  const m2 = mergedMesh(cornices, lowMat, 'mall-cornice');
  const m3 = mergedMesh(lows, lowMat, 'mall-low');
  const m4 = mergedMesh(lowRoofs, mallMat, 'mall-roofs');
  [m1, m2, m3, m4].forEach((m) => m && group.add(m));
  return group;
}

// —— 南向远景：朝阳公园湖岸低层体块剪影 ——
function buildSouthLakeBlocks() {
  const group = new THREE.Group();
  group.name = 'south-lake-blocks';
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C16_mall, roughness: 0.9, metalness: 0 });
  const g = southLakeBlocks().map((b) => {
    const geo = new THREE.CylinderGeometry(b.r, b.r, b.h, 8, 1);
    geo.translate(b.x, SITE.WATER_LEVEL - 0.2 + b.h * 0.5, b.z);
    return geo;
  });
  const mesh = mergedMesh(g, mat, 'south-lake-row');
  if (mesh) {
    mesh.castShadow = false;
    group.add(mesh);
  }
  return group;
}

// —— 南侧城市地面：商业体量脚下的基底，铺得够大，避免俯视角看到「天空穿帮」——
function buildCityGround() {
  const w = DETAIL.GROUND_W;
  const d = DETAIL.GROUND_D; // 铺到远裁剪之外，总平俯视任何角度都不会看到「天空穿帮」
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C16_mall, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(SITE.LENGTH * 0.5, -0.05, -d * 0.5);
  mesh.receiveShadow = true;
  mesh.name = 'city-ground';

  // 南边界挡墙：堵住「场地土体底面」与「城市地面」之间那道 9 m 的高差缝（总平俯视会看到天空）
  const wallMat = new THREE.MeshStandardMaterial({ color: PALETTE.C15_planter, roughness: 1, metalness: 0 });
  const wall = new THREE.Mesh(
    boxGeom(w, SITE.GROUND_THICKNESS, DETAIL.WALL_T, SITE.LENGTH * 0.5, -SITE.GROUND_THICKNESS * 0.5, 0),
    wallMat
  );
  const holder = new THREE.Group();
  holder.name = 'city-ground-group';
  holder.add(mesh, wall);
  return holder;
}

// —— 北岸地面 + 对岸挡墙：让河道看起来是「嵌在地面里的」——
function buildNorthGround(depth) {
  const group = new THREE.Group();
  group.name = 'north-ground';
  const w = DETAIL.GROUND_W;
  const d = DETAIL.GROUND_D;
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C17_northBank, roughness: 1, metalness: 0 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 1, 1), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(SITE.LENGTH * 0.5, 0, depth + SITE.RIVER_WIDTH + d * 0.5);
  group.add(plane);
  const wallMat = new THREE.MeshStandardMaterial({ color: PALETTE.C19_sectionEdge, roughness: 0.9, metalness: 0 });
  const wall = new THREE.Mesh(
    boxGeom(w, Math.abs(SITE.WATER_LEVEL), DETAIL.WALL_T, SITE.LENGTH * 0.5, SITE.WATER_LEVEL * 0.5, depth + SITE.RIVER_WIDTH),
    wallMat
  );
  group.add(wall);
  return group;
}

// —— 廊架阵（遮荫过渡带标志物）——
function buildPergolas() {
  const geos = [];
  SEGMENTS.filter((s) => s.x1 - s.x0 > 0).forEach((s) => {
    PERGOLA.rows.forEach((z) => {
      for (let x = s.x0 + s.pergolaSpacing * 0.5; x < s.x1; x += s.pergolaSpacing) {
        const halfW = PERGOLA.width * 0.5;
        const halfD = PERGOLA.depth * 0.5;
        const h = PERGOLA.height;
        // 4 根柱
        [
          [-halfW, -halfD],
          [halfW, -halfD],
          [-halfW, halfD],
          [halfW, halfD],
        ].forEach(([dx, dz]) => {
          geos.push(boxGeom(PERGOLA.post, h, PERGOLA.post, x + dx, h * 0.5, z + dz));
        });
        // 两根主梁
        geos.push(boxGeom(PERGOLA.width, PERGOLA.beam, PERGOLA.beam, x, h + PERGOLA.beam * 0.5, z - halfD));
        geos.push(boxGeom(PERGOLA.width, PERGOLA.beam, PERGOLA.beam, x, h + PERGOLA.beam * 0.5, z + halfD));
        // 格栅
        for (let dz = -halfD; dz <= halfD; dz += PERGOLA.slatGap) {
          geos.push(boxGeom(PERGOLA.width, PERGOLA.slat, PERGOLA.slat, x, h + PERGOLA.beam, z + dz));
        }
      }
    });
  });
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C14_pergola, roughness: 0.88, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'pergolas';
  const mesh = mergedMesh(geos, mat, 'pergola-grid');
  if (mesh) group.add(mesh);
  return group;
}

// —— 木铺装（商业活动面靠河侧 4 m 带）——
function buildDeck() {
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C05_woodDeck, roughness: 0.85, metalness: 0 });
  const geo = boxGeom(SITE.LENGTH, DETAIL.DECK_T, SITE.ZONE_COMMERCE * 0.5, SITE.LENGTH * 0.5, DETAIL.DECK_LIFT, SITE.ZONE_COMMERCE * 0.75);
  return new THREE.Mesh(geo, mat);
}

// —— 出入口铺装 ——
function buildEntrances() {
  const geos = [];
  ENTRANCES.main.forEach((x) => {
    geos.push(boxGeom(DETAIL.ENT_MAIN_W, DETAIL.ENT_MAIN_T, SITE.ZONE_COMMERCE, x, DETAIL.ENT_MAIN_Y, SITE.ZONE_COMMERCE * 0.5));
  });
  ENTRANCES.secondary.forEach((x) => {
    geos.push(boxGeom(DETAIL.ENT_SEC_W, DETAIL.ENT_SEC_T, SITE.ZONE_COMMERCE + SITE.ZONE_SHADE, x, DETAIL.ENT_SEC_Y, (SITE.ZONE_COMMERCE + SITE.ZONE_SHADE) * 0.5));
  });
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.C08_pavingLight, roughness: 0.9, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'entrances';
  const mesh = mergedMesh(geos, mat, 'entrance-paving');
  if (mesh) {
    mesh.castShadow = false;
    group.add(mesh);
  }
  return group;
}

// —— 灯具：杆合并 + 灯罩单独（要能改自发光）——
function buildLamps() {
  const group = new THREE.Group();
  group.name = 'lamps';
  const slots = lampSlots();
  const poleGeos = [];
  slots.commerce.forEach((s) => {
    poleGeos.push(boxGeom(LAMPS.commerceR * 2, LAMPS.commerceH, LAMPS.commerceR * 2, s.x, LAMPS.commerceH * 0.5, s.z));
  });
  slots.habitat.forEach((s) => {
    poleGeos.push(boxGeom(LAMPS.habitatR * 2, LAMPS.habitatH, LAMPS.habitatR * 2, s.x, LAMPS.habitatH * 0.5, s.z));
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: PALETTE.C13_lampPole, roughness: 0.6, metalness: 0 });
  const poles = mergedMesh(poleGeos, poleMat, 'lamp-poles');
  if (poles) group.add(poles);

  const headGeo = new THREE.SphereGeometry(1, 8, 6);
  const makeHeads = (list, y, r, name) => {
    const mat = new THREE.MeshStandardMaterial({
      color: PALETTE.C13_lampShade,
      emissive: new THREE.Color(PALETTE.C13_lampEmissive),
      emissiveIntensity: 0.15,
      roughness: 0.35,
      metalness: 0,
    });
    const mesh = new THREE.InstancedMesh(headGeo, mat, Math.max(1, list.length));
    mesh.name = name;
    const dummy = new THREE.Object3D();
    list.forEach((s, i) => {
      dummy.position.set(s.x, y, s.z);
      dummy.scale.set(r, r, r);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = Math.max(1, list.length);
    return { mesh, mat };
  };
  const commerceHeads = makeHeads(slots.commerce, LAMPS.commerceH, LAMPS.headR, 'lamp-heads-commerce');
  const habitatHeads = makeHeads(slots.habitat, LAMPS.habitatH, LAMPS.habitatHeadR, 'lamp-heads-habitat');
  group.add(commerceHeads.mesh, habitatHeads.mesh);
  return { group, materials: { commerce: commerceHeads.mat, habitat: habitatHeads.mat } };
}

// —— 随进深变化的部分：蓝梦桥 / 蓝港码头 / 北岸体块 ——
function buildRiverDependent(depth) {
  const group = new THREE.Group();
  group.name = 'river-dependent';

  // 蓝梦桥：桥面 +1.20，跨 40 m
  const bridgeGeos = [];
  const railGeos = [];
  const yDeck = BRIDGE.deckRise;
  const zStart = depth;
  bridgeGeos.push(boxGeom(BRIDGE.width, BRIDGE.thickness, BRIDGE.span, BRIDGE.x, yDeck - BRIDGE.thickness * 0.5, zStart + BRIDGE.span * 0.5));
  for (let i = 1; i <= BRIDGE.pierCount; i += 1) {
    const z = zStart + (BRIDGE.span * i) / (BRIDGE.pierCount + 1);
    bridgeGeos.push(boxGeom(BRIDGE.pierW, yDeck + Math.abs(SITE.WATER_LEVEL), BRIDGE.pierW, BRIDGE.x, (yDeck + SITE.WATER_LEVEL) * 0.5, z));
  }
  [-1, 1].forEach((side) => {
    railGeos.push(boxGeom(DETAIL.RAIL_W, DETAIL.RAIL_TOP_H, BRIDGE.span, BRIDGE.x + (side * BRIDGE.width) / 2, yDeck + BRIDGE.railH, zStart + BRIDGE.span * 0.5));
    for (let z = zStart; z <= zStart + BRIDGE.span; z += DETAIL.RAIL_POST_STEP) {
      railGeos.push(boxGeom(DETAIL.RAIL_W, BRIDGE.railH, DETAIL.RAIL_W, BRIDGE.x + (side * BRIDGE.width) / 2, yDeck + BRIDGE.railH * 0.5, z));
    }
  });
  const bridgeMat = new THREE.MeshStandardMaterial({ color: PALETTE.C21_bridge, roughness: 0.5, metalness: 0 });
  const railMat = new THREE.MeshStandardMaterial({ color: PALETTE.C21_bridgeRail, roughness: 0.5, metalness: 0 });
  const deck = mergedMesh(bridgeGeos, bridgeMat, 'bridge-deck');
  const rail = mergedMesh(railGeos, railMat, 'bridge-rail');
  [deck, rail].forEach((m) => m && group.add(m));

  // 蓝港码头（浮动平台 8×4）
  const quayMat = new THREE.MeshStandardMaterial({ color: PALETTE.C06_woodDark, roughness: 0.9, metalness: 0 });
  const quay = new THREE.Mesh(
    boxGeom(QUAY.w, QUAY.thickness, QUAY.d, QUAY.x, SITE.WATER_LEVEL + QUAY.thickness * 0.5, depth + QUAY.offset + QUAY.d * 0.5),
    quayMat
  );
  quay.name = 'quay';
  group.add(quay);

  // 北岸文体公建集群（圆形低层体量）
  const northMat = new THREE.MeshStandardMaterial({ color: PALETTE.C23_northBlock, roughness: 0.9, metalness: 0 });
  const northGeos = northBlocks(depth).map((b) => {
    const g = new THREE.CylinderGeometry(b.r, b.r, b.h, DETAIL.BLOCK_SEG, 1);
    g.translate(b.x, b.h * 0.5, b.z);
    return g;
  });
  const north = mergedMesh(northGeos, northMat, 'north-bank');
  if (north) {
    north.castShadow = false;
    group.add(north);
  }
  // 河谷底面：水面只有 320 m 长、场地只有 300 m 长，两端再往外就是「天空」——
  // 铺一张低于水面的谷底，避免总平俯视在带子两端看到穿帮的天空
  const floorMat = new THREE.MeshStandardMaterial({ color: PALETTE.C19_sectionEdge, roughness: 1, metalness: 0 });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(DETAIL.GROUND_W, depth + SITE.RIVER_WIDTH, 1, 1),
    floorMat
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(SITE.LENGTH * 0.5, SITE.WATER_LEVEL - SITE.GROUND_THICKNESS, (depth + SITE.RIVER_WIDTH) * 0.5);
  floor.name = 'valley-floor';
  group.add(floor);

  group.add(buildNorthGround(depth));

  return group;
}

// —— 总平网格（10 m）+ 场地轮廓：范围跟着派生进深 D 走，不写死 50 ——
function buildGrid(depth) {
  const group = new THREE.Group();
  group.name = 'blueprint-grid';
  const y = SITE.BLUEPRINT_GRID_Y;
  const L = SITE.LENGTH;
  const lines = [];
  for (let x = 0; x <= L + 0.001; x += SITE.GRID_STEP) {
    lines.push(new THREE.Vector3(x, y, 0), new THREE.Vector3(x, y, depth));
  }
  for (let z = 0; z <= depth + 0.001; z += SITE.GRID_STEP) {
    lines.push(new THREE.Vector3(0, y, z), new THREE.Vector3(L, y, z));
  }
  const gridGeo = new THREE.BufferGeometry().setFromPoints(lines);
  const grid = new THREE.LineSegments(
    gridGeo,
    new THREE.LineBasicMaterial({ color: PALETTE.C20_line, transparent: true, opacity: 0.32, depthWrite: false })
  );
  grid.renderOrder = 5;
  group.add(grid);

  const pts = [
    new THREE.Vector3(0, y * 2, 0),
    new THREE.Vector3(L, y * 2, 0),
    new THREE.Vector3(L, y * 2, depth),
    new THREE.Vector3(0, y * 2, depth),
    new THREE.Vector3(0, y * 2, 0),
  ];
  const outline = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: PALETTE.C19_sectionEdge, transparent: true, opacity: 0.8, depthWrite: false })
  );
  outline.renderOrder = 6;
  group.add(outline);
  return group;
}

export function buildStructures(profile) {
  const root = new THREE.Group();
  root.name = 'structures';
  root.add(buildMall(), buildSouthLakeBlocks(), buildPergolas(), buildDeck(), buildEntrances(), buildCityGround());
  const lamps = buildLamps();
  root.add(lamps.group);

  // 网格与随进深变化的桥/码头/北岸一起重建（D 变了之后轮廓线要跟上）
  const gridHolder = new THREE.Group();
  gridHolder.name = 'grid-holder';
  root.add(gridHolder);

  const riverGroup = new THREE.Group();
  riverGroup.name = 'river-group';
  root.add(riverGroup);
  const syncDepth = (depth) => {
    disposeGroup(riverGroup);
    riverGroup.add(buildRiverDependent(depth));
    disposeGroup(gridHolder);
    gridHolder.add(buildGrid(depth));
  };
  syncDepth(profile.depth);

  return { group: root, grid: gridHolder, lampMaterials: lamps.materials, syncDepth };
}

// —— 随参数变化：座椅 / 外摆 / 可栖节点 ——
export function buildFurniture(p) {
  const group = new THREE.Group();
  group.name = 'furniture';
  const dummy = new THREE.Object3D();

  // 座椅：从 40 个候选点里按密度取
  const slots = seatSlots();
  const want = clamp(Math.round((SITE.SEAT_SLOTS * p.seatDensity) / 100), 0, slots.length);
  const stride = want > 0 ? slots.length / want : 0;
  const picked = [];
  for (let i = 0; i < want; i += 1) picked.push(slots[Math.min(slots.length - 1, Math.floor(i * stride))]);

  const seatMat = new THREE.MeshStandardMaterial({ color: PALETTE.C15_seat, roughness: 0.85, metalness: 0 });
  const seatGeo = new THREE.BoxGeometry(SEAT.w, SEAT.h, SEAT.d);
  const seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, Math.max(1, picked.length));
  seatMesh.name = 'seats';
  seatMesh.castShadow = true;
  picked.forEach((s, i) => {
    dummy.position.set(s.x, SEAT.h * 0.5, s.z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    seatMesh.setMatrixAt(i, dummy.matrix);
  });
  seatMesh.count = Math.max(1, picked.length);
  seatMesh.instanceMatrix.needsUpdate = true;
  group.add(seatMesh);

  // 外摆：每 6 m 一组，组内按 P13 排 1–3 排
  const tables = [];
  if (p.setbackDepth > 0) {
    const rowsN = clamp(Math.ceil(p.setbackDepth / DETAIL.TABLE_ROW_STEP), 1, 3);
    const rowStep = p.setbackDepth / rowsN;
    SEGMENTS.filter((s) => s.x1 - s.x0 > 0).forEach((s) => {
      for (let x = s.x0 + FURNITURE.pitch * 0.5; x < s.x1; x += FURNITURE.pitch) {
        for (let r = 0; r < rowsN; r += 1) {
          const z = FURNITURE.startZ + rowStep * (r + 0.5);
          if (z > p.setbackDepth) continue;
          tables.push({ x, z });
        }
      }
    });
  }
  const tableMat = new THREE.MeshStandardMaterial({ color: PALETTE.C15_seat, roughness: 0.85, metalness: 0 });
  const tableGeo = new THREE.CylinderGeometry(FURNITURE.tableR, FURNITURE.tableR, FURNITURE.tableH, 8, 1);
  const tableMesh = new THREE.InstancedMesh(tableGeo, tableMat, Math.max(1, tables.length));
  tableMesh.name = 'tables';
  tables.forEach((t, i) => {
    dummy.position.set(t.x, FURNITURE.tableH * 0.5, t.z);
    dummy.updateMatrix();
    tableMesh.setMatrixAt(i, dummy.matrix);
  });
  tableMesh.count = Math.max(1, tables.length);
  tableMesh.instanceMatrix.needsUpdate = true;
  group.add(tableMesh);

  const umbMat = new THREE.MeshStandardMaterial({
    color: PALETTE.C13_lampShade,
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    opacity: 0.9,
  });
  const umbGeo = new THREE.ConeGeometry(FURNITURE.umbrellaR, FURNITURE.umbrellaH * 0.4, 8, 1);
  const umbMesh = new THREE.InstancedMesh(umbGeo, umbMat, Math.max(1, tables.length));
  umbMesh.name = 'umbrellas';
  tables.forEach((t, i) => {
    dummy.position.set(t.x, FURNITURE.umbrellaH, t.z);
    dummy.updateMatrix();
    umbMesh.setMatrixAt(i, dummy.matrix);
  });
  umbMesh.count = Math.max(1, tables.length);
  umbMesh.instanceMatrix.needsUpdate = true;
  group.add(umbMesh);

  // 可栖节点：座椅 + 种植池 + 说明牌（每处 25 ㎡）
  const count = clamp(Math.round(p.habitatNodeCount), 0, NODES.xs.length);
  const planterGeos = [];
  const signGeos = [];
  for (let i = 0; i < count; i += 1) {
    const x = NODES.xs[i];
    const z = NODES.side;
    planterGeos.push(boxGeom(NODES.planterW, NODES.planterH, NODES.planterD, x, NODES.planterH * 0.5, z));
    signGeos.push(boxGeom(NODES.signW, NODES.signH, DETAIL.SIGN_T, x + NODES.planterW * 0.5, NODES.planterH + NODES.signH * 0.5, z));
    planterGeos.push(boxGeom(NODES.planterW - DETAIL.PLANTER_INSET, DETAIL.PLANTER_CAP_T, NODES.planterD - DETAIL.PLANTER_INSET, x, NODES.planterH + DETAIL.PLANTER_CAP_T * 0.5, z));
  }
  const planterMat = new THREE.MeshStandardMaterial({ color: PALETTE.C15_planter, roughness: 0.9, metalness: 0 });
  const planter = mergedMesh(planterGeos, planterMat, 'habitat-nodes');
  if (planter) group.add(planter);
  const signMat = new THREE.MeshStandardMaterial({ color: PALETTE.C15_sign, roughness: 0.7, metalness: 0 });
  const signs = mergedMesh(signGeos, signMat, 'node-signs');
  if (signs) group.add(signs);

  return group;
}

export { disposeGroup };