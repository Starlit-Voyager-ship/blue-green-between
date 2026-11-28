// 三个视角 + 人视漫游控制。
// 依据：docs/specs/001-三维交互场景/design.md·§4.1 视角状态表（连点 200 ms 节流 + 请求序号 + 0.5 s 缓动）、§5 F3、§6.3 键盘

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SITE, CAMERA, COPY, SECTION } from '../config/scene.js';

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const v3 = (arr) => new THREE.Vector3(arr[0], arr[1], arr[2]);
const UP = new THREE.Vector3(0, 1, 0);
// 总平取景留边：六个角点各留 6% 不贴边（0.94 = 1 − 0.06）
const PLAN_EDGE = 0.94;

export function createViews({ camera, dom, getDepth, getParams, onViewRequest }) {
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = CAMERA.MIN_DISTANCE;
  controls.maxDistance = CAMERA.MAX_DISTANCE;
  controls.maxPolarAngle = Math.PI * 0.495;

  const st = {
    name: 'plan',
    anim: null,
    requestId: 0,
    lastRequest: 0,
    pending: null,
    timer: 0,
    cutX: 0,
    walk: { yaw: 0, pitch: 0, keys: new Set(), dragging: false, px: 0, py: 0 },
  };

  function sectionFraming(cutX) {
    // 取景按「内容包围盒」收紧（T-007b）：横向 = 陆地进深 + 整条河道铺满画宽，
    // 竖向 = 土体底 → 地表以上最高物体（乔木），中心压在两者的中点上。
    // 以前中心压在「土体厚度中点」上，土体一厚就成了「半屏米色土 + 半屏紫天空」。
    const params = getParams();
    const depth = getDepth();
    const spanZ = depth + SITE.RIVER_WIDTH;
    const vFov = (camera.fov * Math.PI) / 180;
    const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1; // 兜底
    const exag = SECTION.Z_EXAG; // 竖向放大只影响取景倍数（几何仍按真实米数建，D-008）
    const yLow = (SITE.WATER_LEVEL - SITE.GROUND_THICKNESS) * exag; // 土体底：−3.0 m → −9.0
    const topM = Number.isFinite(params.treeHeight) ? params.treeHeight : SITE.LAWN_LEVEL + params.moundRise; // 兜底
    const yHigh = Math.max(topM, SITE.LAWN_LEVEL + params.moundRise) * exag; // 内容顶：乔木高度 → 21
    const tanHalf = Math.max(0.2, Math.tan(vFov / 2)); // 兜底：fov 极小时不除零
    // 横向留 4% 边、竖向留 10% 边（相机相对切面略俯视，竖向投影会稍缩），取更远的那个
    const dist = Math.max(
      CAMERA.SECTION_OFFSET_X,
      (spanZ * 0.52) / (tanHalf * aspect),
      ((yHigh - yLow) * 0.55) / tanHalf
    );
    const cz = spanZ * 0.5;
    const centerY = (yLow + yHigh) / 2;
    return {
      pos: new THREE.Vector3(cutX + dist, centerY + CAMERA.SECTION_HEIGHT, cz),
      target: new THREE.Vector3(cutX, centerY, cz),
    };
  }

  // —— 总平取景：仰角/方位由 CAMERA.PLAN_POS − PLAN_TARGET 定（65°，D-010），距离按画幅反算 ——
  // 固定距离在宽画幅（1024×640 抽屉态 ≈ 2.1）会把两个上角甩到地面铺装之外露出天空，
  // 在窄画幅又会把岸带裁掉。所以按「岸带 + 河道六个角点全部入画」二分求距离（T-007b）。
  function planCorners() {
    const depth = getDepth();
    const pts = [];
    [0, depth, depth + SITE.RIVER_WIDTH].forEach((z) => {
      pts.push(new THREE.Vector3(0, 0, z), new THREE.Vector3(SITE.LENGTH, 0, z));
    });
    return pts;
  }

  function planFraming() {
    const target = v3(CAMERA.PLAN_TARGET);
    const dir = v3(CAMERA.PLAN_POS).sub(target).normalize();
    const fwd = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd);
    const tanHalf = Math.max(0.2, Math.tan((camera.fov * Math.PI) / 360)); // 兜底
    const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1; // 兜底
    const pts = planCorners();
    const fits = (dist) => {
      const camPos = target.clone().addScaledVector(dir, dist);
      return pts.every((p) => {
        const v = p.clone().sub(camPos);
        const zc = v.dot(fwd);
        if (!(zc > 1)) return false; // 角点跑到相机背后
        return Math.abs(v.dot(right) / (zc * tanHalf * aspect)) <= PLAN_EDGE
          && Math.abs(v.dot(up) / (zc * tanHalf)) <= PLAN_EDGE;
      });
    };
    let lo = CAMERA.MIN_DISTANCE;
    let hi = CAMERA.MAX_DISTANCE;
    for (let i = 0; i < 30; i += 1) {
      const mid = (lo + hi) * 0.5;
      if (fits(mid)) hi = mid; else lo = mid; // 兜底：到 MAX_DISTANCE 还装不下就用它
    }
    return { pos: target.clone().addScaledVector(dir, hi), target };
  }

  function walkStart() {
    st.walk.yaw = 0;
    st.walk.pitch = 0;
    return new THREE.Vector3(CAMERA.WALK_START[0], CAMERA.WALK_EYE, CAMERA.WALK_START[1]);
  }

  function frameFor(name, params) {
    if (name === 'section') {
      const cutX = (params.sectionCutX / 100) * SITE.LENGTH;
      st.cutX = cutX;
      const f = sectionFraming(cutX);
      return { pos: f.pos, target: f.target };
    }
    if (name === 'walk') {
      const pos = walkStart();
      return { pos, target: pos.clone().add(new THREE.Vector3(1, 0, 0)) };
    }
    return planFraming(); // 兜底 = 总平
  }

  function applyPending() {
    if (!st.pending) return;
    const { name, params } = st.pending;
    st.pending = null;
    st.lastRequest = performance.now();
    st.requestId += 1;
    const sameAsNow = name === st.name && !st.anim;
    const e = frameFor(name, params);
    st.name = name;
    if (st.name === 'walk') controls.enabled = false;
    if (sameAsNow) {
      camera.position.copy(e.pos);
      controls.target.copy(e.target);
      camera.lookAt(controls.target);
      return;
    }
    st.anim = {
      fromPos: camera.position.clone(),
      toPos: e.pos,
      fromTarget: controls.target.clone(),
      toTarget: e.target,
      t0: performance.now(),
      dur: CAMERA.TRANSITION_MS,
    };
  }

  // 节流：200 ms 窗口内只处理最后一次请求（design §4.1 连点保护）
  function setView(name, opts = {}) {
    const now = performance.now();
    const params = getParams();
    if (name === st.name && !st.anim && !opts.force) return;
    st.pending = { name, params };
    const wait = CAMERA.VIEW_THROTTLE_MS - (now - st.lastRequest);
    if (opts.immediate || wait <= 0) {
      if (st.timer) {
        clearTimeout(st.timer);
        st.timer = 0;
      }
      applyPending();
    } else if (!st.timer) {
      st.timer = setTimeout(() => {
        st.timer = 0;
        applyPending();
      }, wait);
    }
  }

  // P14 拖动：剖面视角下相机贴着切面走（不排队、不缓动）
  function setCut(cutX) {
    st.cutX = cutX;
    if (st.name !== 'section' || st.anim) return;
    const f = sectionFraming(cutX);
    camera.position.copy(f.pos);
    controls.target.copy(f.target);
    camera.lookAt(controls.target);
  }

  function applyFov(fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
    // 视野角度变了，总平/剖面的距离要跟着 fov 重算（固定距离在 fov 大时会裁四角、fov 小时会松成一张小图）
    reframe();
  }

  function refreshAspect() {
    // aspect 的唯一写入点是 main.js 的 resize()（camera.aspect = w/h）；
    // 这里以前硬置 1，会把刚算好的宽高比冲掉，下一步 applyFov/setCut 就按 1:1 重算 → 画面横向压扁。
    if (st.anim) return;
    if (st.name === 'section') {
      setCut(st.cutX);
      return;
    }
    // 总平：画幅变了要重算距离，否则宽画幅下地面铺装的角会露出来（T-007b）
    if (st.name === 'plan') {
      const f = planFraming();
      camera.position.copy(f.pos);
      controls.target.copy(f.target);
      camera.lookAt(controls.target);
    }
  }

  // P15 改视野角度后，总平/剖面都要按新 fov 重算距离（固定距离会跟着裁掉或松掉）
  function reframe() {
    if (st.anim) return;
    if (st.name === 'section') setCut(st.cutX);
    else if (st.name === 'plan') {
      const f = planFraming();
      camera.position.copy(f.pos);
      controls.target.copy(f.target);
      camera.lookAt(controls.target);
    }
  }

  function onArrive() {
    controls.enabled = st.name !== 'walk';
    if (st.name === 'walk') {
      const yaw = st.walk.yaw;
      const pitch = st.walk.pitch;
      camera.position.set(CAMERA.WALK_START[0], CAMERA.WALK_EYE, CAMERA.WALK_START[1]);
      const dir = new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
      camera.lookAt(camera.position.clone().add(dir));
    }
  }

  function updateWalk(dt) {
    const k = st.walk.keys;
    let fwd = 0;
    let side = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) side += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1;
    const yaw = st.walk.yaw;
    const fx = Math.cos(yaw);
    const fz = Math.sin(yaw);
    const rx = -Math.sin(yaw);
    const rz = Math.cos(yaw);
    const speed = CAMERA.WALK_SPEED * dt;
    const nx = camera.position.x + (fx * fwd + rx * side) * speed;
    const nz = camera.position.z + (fz * fwd + rz * side) * speed;
    camera.position.x = clamp(nx, CAMERA.WALK_BOUNDS.x[0], CAMERA.WALK_BOUNDS.x[1]);
    camera.position.z = clamp(nz, CAMERA.WALK_BOUNDS.z[0], CAMERA.WALK_BOUNDS.z[1]);
    camera.position.y = CAMERA.WALK_EYE;
    const pitch = st.walk.pitch;
    const dir = new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
    camera.lookAt(camera.position.clone().add(dir));
    controls.target.copy(camera.position.clone().add(dir));
  }

  function update(dt = 1 / 60) {
    if (st.anim) {
      const k = clamp((performance.now() - st.anim.t0) / st.anim.dur, 0, 1);
      const e = easeInOut(k);
      camera.position.lerpVectors(st.anim.fromPos, st.anim.toPos, e);
      controls.target.lerpVectors(st.anim.fromTarget, st.anim.toTarget, e);
      camera.lookAt(controls.target);
      if (k >= 1) {
        camera.position.copy(st.anim.toPos);
        controls.target.copy(st.anim.toTarget);
        st.anim = null;
        onArrive();
      }
    } else if (st.name === 'walk') {
      updateWalk(dt);
    } else {
      controls.update();
    }
  }

  // —— 输入：键盘 1/2/3 + Esc；人视漫游下 WASD + 拖动鼠标 ——
  const isTyping = () => {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  };

  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'Digit1') onViewRequest('plan');
    else if (ev.code === 'Digit2') onViewRequest('section');
    else if (ev.code === 'Digit3') onViewRequest('walk');
    else if (ev.code === 'Escape') onViewRequest('plan');
    else if (st.name === 'walk' && !isTyping()) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) {
        st.walk.keys.add(ev.code);
        ev.preventDefault();
      }
    }
  });
  window.addEventListener('keyup', (ev) => st.walk.keys.delete(ev.code));
  window.addEventListener('blur', () => st.walk.keys.clear());

  dom.addEventListener('pointerdown', (ev) => {
    if (st.name !== 'walk') return;
    st.walk.dragging = true;
    st.walk.px = ev.clientX;
    st.walk.py = ev.clientY;
    dom.setPointerCapture && dom.setPointerCapture(ev.pointerId);
  });
  dom.addEventListener('pointermove', (ev) => {
    if (!st.walk.dragging || st.name !== 'walk') return;
    const dx = ev.clientX - st.walk.px;
    const dy = ev.clientY - st.walk.py;
    st.walk.px = ev.clientX;
    st.walk.py = ev.clientY;
    st.walk.yaw += dx * CAMERA.WALK_TURN;
    st.walk.pitch = clamp(st.walk.pitch - dy * CAMERA.WALK_TURN, -1.2, 1.2);
  });
  const endDrag = () => {
    st.walk.dragging = false;
  };
  dom.addEventListener('pointerup', endDrag);
  dom.addEventListener('pointerleave', endDrag);

  // OrbitControls 在 walk 态会抢事件，这里直接关掉它的响应
  controls.enabled = true;

  return {
    setView,
    setCut,
    applyFov,
    refreshAspect,
    update,
    get name() {
      return st.name;
    },
    get cutX() {
      return st.cutX;
    },
    controls,
    tips: COPY.tips.clickToStart,
  };
}