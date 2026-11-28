// 剖面剖切：clippingPlanes 切开 + 分层剖切填充 + 三层中文标注（含英文小字，按实测高度错位避免重叠）。
// 依据：docs/specs/001-三维交互场景/design.md·§2.2 P14、§4.1 V_SECTION、§7 C19/C20、§1.3 层名
// 偏离（已追认 D-009）：C19 单色填充做成两截 —— 地面层以上按层着色，土体统一 C19。
//   1:1 时整条断面只有几米高，单色读不出三层；分层后「土 / 石 / 植被」才分得开。
// D-008：竖向放大倍数由 main.js 经 setExaggeration() 传入，几何坐标本身仍按真实米数建（口径不变）。
// 注意：剖切填充与标注必须「不被裁剪」，所以挂在 scene 上而不是被裁剪的 world 组里。

import * as THREE from 'three';
import { SITE, COPY, SECTION } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';
import { layerAnchor } from '../scene/terrain.js';

const LAYER_FILL = {
  commerce: PALETTE.C07_paving,
  shade: PALETTE.C03_lawn,
  habitat: PALETTE.C04_habitat,
  bank: PALETTE.C12_wetland,
  river: PALETTE.C01_water,
};

export function createSection(scene, stageEl) {
  const group = new THREE.Group();
  group.name = 'section-visual';
  group.visible = false;
  scene.add(group);

  const materials = {};
  Object.keys(LAYER_FILL).forEach((k) => {
    materials[k] = new THREE.MeshBasicMaterial({ color: LAYER_FILL[k], side: THREE.DoubleSide });
  });
  // 土体统一用 design §7 的剖切填充色 C19_sectionFill（描边才用 C19_sectionEdge），
  // 不然整块断面会是一坨灰蓝，跟「土」没关系
  const soilMat = new THREE.MeshBasicMaterial({ color: PALETTE.C19_sectionFill, side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: PALETTE.C19_sectionEdge });

  let fills = [];
  let anchors = [];
  let labelsVisible = true;
  let exag = 1;

  const labelHost = document.createElement('div');
  labelHost.className = 'sec-labels';
  stageEl.appendChild(labelHost);

  const labels = COPY.layers.map((layer, i) => {
    const el = document.createElement('div');
    el.className = 'sec-label';
    el.dataset.layer = layer.key;
    const lead = document.createElement('span');
    lead.className = 'lead';
    const txt = document.createElement('span');
    txt.className = 'txt';
    txt.innerHTML = `${layer.name}<em>${layer.en}</em>`;
    const dot = document.createElement('span');
    dot.className = 'dot';
    el.appendChild(dot);
    el.appendChild(lead);
    el.appendChild(txt);
    labelHost.appendChild(el);
    return { key: layer.key, index: i, el, lead, txt };
  });

  // 标注盒子尺寸：以前用固定 24 px 错位，但一条标注是「中文 13 px + 英文 10 px」两行 ≈ 30 px，必然叠。
  // 现在按实测 offsetHeight/offsetWidth 做防叠（字号改了也不会再挤），量不到时用配置下限兜底。
  function measureLabels() {
    labels.forEach((l) => {
      l.box = {
        w: l.txt.offsetWidth || SECTION.LABEL_MIN_W,
        h: l.txt.offsetHeight || SECTION.LABEL_MIN_H,
      };
    });
  }

  // 地表折线（Z 从小到大）：条带拼接，保留台地/驳岸的竖直踏面
  function surfaceLine(strips) {
    const pts = [{ z: strips[0].z0, y: strips[0].y0 }];
    strips.forEach((s) => {
      const last = pts[pts.length - 1];
      if (Math.abs(last.y - s.y0) > 1e-4) pts.push({ z: s.z0, y: s.y0 });
      pts.push({ z: s.z1, y: s.y1 });
    });
    return pts;
  }

  // 一条「上边界折线 + 下边界折线」围成的闭合面（局部 (z,y) → 世界 (x,y,z)）
  function polygonMesh(top, bottom, cutX, material) {
    const shape = new THREE.Shape();
    shape.moveTo(top[0].z, top[0].y);
    for (let i = 1; i < top.length; i += 1) shape.lineTo(top[i].z, top[i].y);
    for (let i = bottom.length - 1; i >= 0; i -= 1) shape.lineTo(bottom[i].z, bottom[i].y);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateY(-Math.PI / 2); // 局部 (x,y) = (z,y) → 世界 (x=0,y,z)
    geo.translate(cutX, 0, 0);
    return new THREE.Mesh(geo, material);
  }

  function addFill(mesh, order) {
    mesh.renderOrder = order;
    group.add(mesh);
    fills.push(mesh);
    return mesh;
  }

  function update(cutX, profile, params) {
    fills.forEach((m) => {
      group.remove(m);
      m.geometry.dispose();
    });
    fills = [];
    const eps = SECTION.EPS; // 填充面贴在切面前侧，避免与实体断面 z-fighting
    const yBottom = SITE.WATER_LEVEL - SITE.GROUND_THICKNESS;
    const band = SECTION.SURFACE_BAND;
    const groundLine = surfaceLine(profile.strips);

    // ① 土体：整条断面（陆地 + 河道下方）从地表线一直填到土体底，统一 C19
    const soilTop = groundLine
      .concat([
        { z: profile.depth, y: SITE.WATER_LEVEL }, // 河道水面起点（水生带 −1.80 → 水面 −1.50 的竖直落差）
        { z: profile.depth + SITE.RIVER_WIDTH, y: SITE.WATER_LEVEL },
      ]);
    const soilBottom = soilTop.map((p) => ({ z: p.z, y: yBottom }));
    addFill(polygonMesh(soilTop, soilBottom, cutX + eps * 0.5, soilMat), 1);

    // ② 地面层以上：每层只上色「地表以下一个带厚」，层色才看得出来
    Object.keys(LAYER_FILL).forEach((layerKey) => {
      if (layerKey === 'river') return;
      const strips = profile.strips.filter((s) => s.layer === layerKey);
      if (!strips.length) return;
      const top = surfaceLine(strips);
      const bottom = top.map((p) => ({ z: p.z, y: Math.max(yBottom, p.y - band) }));
      addFill(polygonMesh(top, bottom, cutX + eps, materials[layerKey]), 2);
    });

    // ③ 河道水面：水面线以下一个带厚（河床属土体，不整块涂水色）
    const riverTop = [
      { z: profile.depth, y: SITE.WATER_LEVEL },
      { z: profile.depth + SITE.RIVER_WIDTH, y: SITE.WATER_LEVEL },
    ];
    const riverBottom = riverTop.map((p) => ({ z: p.z, y: Math.max(yBottom, p.y - band) }));
    addFill(polygonMesh(riverTop, riverBottom, cutX + eps, materials.river), 2);

    // ④ 描边（design §7 C19：1 px）：断面轮廓 + 「地表着色带 / 土体」分界线
    const outline = soilTop
      .map((p) => new THREE.Vector3(cutX, p.y, p.z))
      .concat([
        new THREE.Vector3(cutX, yBottom, profile.depth + SITE.RIVER_WIDTH),
        new THREE.Vector3(cutX, yBottom, 0),
        new THREE.Vector3(cutX, soilTop[0].y, 0),
      ]);
    addFill(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline), lineMat), 3);

    const bandLine = groundLine
      .map((p) => ({ z: p.z, y: Math.max(yBottom, p.y - band) }))
      .concat(riverBottom)
      .map((p) => new THREE.Vector3(cutX, p.y, p.z));
    addFill(new THREE.Line(new THREE.BufferGeometry().setFromPoints(bandLine), lineMat), 3);

    anchors = COPY.layers.map((layer) => {
      const a = layerAnchor(profile, params, layer.key);
      return { key: layer.key, z: a.z, y: a.y };
    });
  }

  // 每帧把 3D 锚点投到屏幕，标注跟着切面走；同屏互相压住时依次往上顶（引线跟着拉长，锚点不动）
  const v = new THREE.Vector3();
  function updateLabels(camera, cutX) {
    if (!group.visible) return;
    if (!labelsVisible) {
      labels.forEach((l) => {
        l.el.style.display = 'none';
      });
      return;
    }
    measureLabels();
    const rect = stageEl.getBoundingClientRect();
    const items = [];
    labels.forEach((label, i) => {
      const a = anchors[i];
      if (!a) {
        label.el.style.display = 'none';
        return;
      }
      v.set(cutX, a.y * exag, a.z).project(camera); // 锚点跟着竖向放大一起抬
      const px = (v.x * 0.5 + 0.5) * rect.width;
      const py = (-v.y * 0.5 + 0.5) * rect.height;
      const onScreen = v.z < 1 && v.z > -1 && px > -40 && px < rect.width + 40;
      label.el.style.display = onScreen ? 'block' : 'none';
      if (!onScreen) return;
      label.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      // 贴到画面右边缘的标注翻到锚点左侧，否则文字被裁掉
      const flip = px + label.box.w > rect.width - SECTION.LABEL_EDGE;
      label.el.dataset.flip = flip ? '1' : '0';
      const left = flip ? px - SECTION.LABEL_EDGE_HALF - label.box.w : px + SECTION.LABEL_EDGE_HALF;
      items.push({ label, left, right: left + label.box.w, anchorBottom: py, bottom: py });
    });
    items.sort((a, b) => b.anchorBottom - a.anchorBottom); // 从画面下方往上排
    const placed = [];
    items.forEach((it) => {
      for (let pass = 0; pass < 3; pass += 1) {
        placed.forEach((p) => {
          const xHit = it.left < p.right && it.right > p.left;
          const yHit = it.bottom > p.bottom - p.label.box.h && it.bottom - it.label.box.h < p.bottom;
          if (xHit && yHit) it.bottom = p.bottom - p.label.box.h - SECTION.LABEL_GAP;
        });
      }
      placed.push(it);
      const rise = Math.max(0, it.anchorBottom - it.bottom);
      it.label.txt.style.bottom = `${rise.toFixed(0)}px`;
      it.label.lead.style.height = `${rise.toFixed(0)}px`;
    });
  }

  // 竖向放大（D-008）：只缩放这一组显示，update() 建的几何仍是真实米数
  function setExaggeration(times) {
    exag = Number.isFinite(times) && times > 0 ? times : 1;
    group.scale.y = exag;
  }

  return {
    group,
    update,
    updateLabels,
    setExaggeration,
    setVisible(isVisible) {
      group.visible = isVisible;
      labelHost.style.display = isVisible && labelsVisible ? 'block' : 'none';
    },
    setLabelsVisible(isVisible) {
      labelsVisible = isVisible;
      labelHost.style.display = isVisible && group.visible ? 'block' : 'none';
    },
  };
}