// 启动与装配：能力探测 → 建渲染器 → 建场景 → 参数变更 → 视角/昼夜/剖面 → 渲染循环。
// 依据：docs/specs/001-三维交互场景/design.md·§4.3 加载与降级状态、§5 失败表、§6 交互线框
// 依据：AGENTS.md·§2 怎么跑 = 双击 index.html（file:// 下普通 script src，禁 module）

import * as THREE from 'three';
import { SITE, CAMERA, SECTION, PARAM_BY_KEY, DEFAULTS, COPY } from './config/scene.js';
import { computeMetrics, formatMetrics, timeStateKey, setCapOverride, treeCap } from './metrics.js';
import { buildProfile, buildTerrainMesh, disposeObject3D } from './scene/terrain.js';
import { buildRiver, buildLake } from './scene/water.js';
import { buildVegetation } from './scene/vegetation.js';
import { buildStructures, buildFurniture, disposeGroup } from './scene/structures.js';
import { createDayNight } from './render/daynight.js';
import { createSection } from './render/section.js';
import { createViews } from './camera/views.js';
import { createPanel } from './ui/panel.js';
import { createHud } from './ui/hud.js';

// NaN 兜底：非有限值回落到下界，绝不让 NaN 流进几何（指标那边走 safeNum，两边口径必须一致）
const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

// —— 能力探测（design §4.3 L_DEGRADED / §5 F5）——
function detectCapability() {
  const canvas = document.createElement('canvas');
  let gl = null;
  try {
    gl = canvas.getContext('webgl2');
  } catch (e) {
    gl = null;
  }
  const isWebgl2 = !!gl;
  if (!gl) {
    try {
      gl = canvas.getContext('webgl');
    } catch (e) {
      gl = null;
    }
  }
  if (!gl) return { ok: false };
  let rendererName = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
  } catch (e) {
    rendererName = '';
  }
  const software = /SwiftShader|llvmpipe|Software|Basic Render/i.test(rendererName);
  return { ok: true, webgl2: isWebgl2, software, rendererName };
}

function readQuery() {
  const q = new URLSearchParams(window.location.search || '');
  const out = { view: q.get('view') || 'plan', set: q.get('set'), preset: q.get('preset'), labels: q.get('labels') !== '0', grid: q.get('grid') !== '0', selftest: q.get('selftest') === '1' };
  return out;
}

function applyPreset(params, name) {
  if (name !== 'extreme') return;
  // design §5 F2：所有参数同时拉到极值，验证不崩/不穿模/不出 NaN
  Object.assign(params, {
    moundRise: PARAM_BY_KEY.moundRise.min,
    terraceCount: PARAM_BY_KEY.terraceCount.max,
    bankWidth: PARAM_BY_KEY.bankWidth.min,
    habitatWidth: PARAM_BY_KEY.habitatWidth.min,
    treeDensity: PARAM_BY_KEY.treeDensity.max,
    treeHeight: PARAM_BY_KEY.treeHeight.max,
    nativeRatio: PARAM_BY_KEY.nativeRatio.max,
    habitatNodeCount: PARAM_BY_KEY.habitatNodeCount.max,
    seatDensity: PARAM_BY_KEY.seatDensity.max,
    setbackDepth: PARAM_BY_KEY.setbackDepth.max,
    cameraFov: PARAM_BY_KEY.cameraFov.max,
  });
}

function applyQuerySet(params, str) {
  if (!str) return;
  str.split(',').forEach((pair) => {
    const [k, v] = pair.split(':');
    const def = PARAM_BY_KEY[k];
    if (!def) return;
    const num = Number(v);
    if (!Number.isFinite(num)) return;
    params[k] = clamp(num, def.min, def.max);
  });
}

function boot() {
  // 引擎已起来（后面即使失败也有中文卡片兜底），先给 index.html 的兜底脚本一个「已就绪」信号
  window.__SCENE_READY = true;
  const stageEl = document.getElementById('stage');
  const panelEl = document.getElementById('panel');
  const rootEl = document.getElementById('app');
  const viewButtons = Array.from(document.querySelectorAll('[data-view]'));
  const resetTop = document.getElementById('btn-reset');

  const cap = detectCapability();
  const hud = createHud({ stageEl, panelEl, rootEl });

  if (!cap.ok) {
    hud.showError('webgl');
    console.error('[app] WebGL 不可用，已进入 L_FAIL');
    return;
  }

  // 降级只在「软件渲染」时触发：three r180 起只支持 WebGL2，取不到 webgl2 时
  // detectCapability 已经 return { ok:false } 进 L_FAIL，所以这里不再判 !cap.webgl2（那条分支不可达）
  const degraded = cap.software;
  if (degraded) setCapOverride(SITE.DEGRADED_TREE_CAP);
  const params = { ...DEFAULTS };
  const q = readQuery();
  applyPreset(params, q.preset);
  applyQuerySet(params, q.set);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    hud.showError('webgl');
    console.error('[app] WebGLRenderer 创建失败', err && err.message);
    return;
  }
  const pixelRatio = clamp(window.devicePixelRatio || 1, 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(stageEl.clientWidth || 1, stageEl.clientHeight || 1);
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = !degraded;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.id = 'gl';
  stageEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(params.cameraFov, 1, 0.5, 9000);
  camera.position.set(CAMERA.PLAN_POS[0], CAMERA.PLAN_POS[1], CAMERA.PLAN_POS[2]);

  const world = new THREE.Group(); // 参与剖面裁剪的根
  world.name = 'world';
  scene.add(world);

  const daynight = createDayNight(scene);
  daynight.setShadows(!degraded);
  const section = createSection(scene, stageEl);

  let profile = buildProfile(params);
  let metrics = computeMetrics(params);
  let terrainMesh = buildTerrainMesh(profile);
  world.add(terrainMesh);
  let river = buildRiver(profile);
  world.add(river.mesh);
  const lake = buildLake();
  world.add(lake.group);
  let veg = buildVegetation(params, profile, metrics);
  world.add(veg);
  const structures = buildStructures(profile);
  world.add(structures.group);
  let furniture = buildFurniture(params);
  world.add(furniture);
  const refs = { waterMaterial: river.material, lampMaterials: structures.lampMaterials };

  // —— 剖面裁剪 ——
  const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  let clipping = false;
  function applyClipping() {
    // 只在「开/关」切换时改材质，拖动参数时不重编译着色器
    world.traverse((o) => {
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        const currently = Array.isArray(m.clippingPlanes) && m.clippingPlanes.length > 0;
        if (clipping && !currently) {
          m.clippingPlanes = [clipPlane];
          m.needsUpdate = true;
        } else if (!clipping && currently) {
          m.clippingPlanes = null;
          m.needsUpdate = true;
        }
      });
    });
  }

  // —— 视角 ——
  const views = createViews({
    camera,
    dom: renderer.domElement,
    getDepth: () => profile.depth,
    getParams: () => params,
    onViewRequest: (name) => requestView(name),
  });

  // —— 参数面板 ——
  const panel = createPanel({
    host: document.getElementById('panel-groups'),
    onChange: (key, value) => onParamChange(key, value),
    onReset: () => resetAll(),
    onToggle: (key, value) => onToggle(key, value),
  });
  // 面板与顶栏「恢复默认」共用一份默认态判定（全默认时两个按钮都置灰）
  function syncPanel() {
    const isDefault = panel.sync(params);
    if (resetTop) resetTop.disabled = isDefault;
  }
  syncPanel();

  const toggles = { grid: q.grid, labels: q.labels };

  function onToggle(key, value) {
    toggles[key] = value;
    if (key === 'grid') structures.grid.visible = value;
    if (key === 'labels') {
      section.setLabelsVisible(value);
      hud.setSegmentVisible(value);
    }
  }

  // —— 参数变更 → 只重建受影响的几何（design §6.3 反馈 < 100 ms）——
  let dirty = new Set();
  let flushScheduled = false;

  function onParamChange(key, value) {
    const def = PARAM_BY_KEY[key];
    if (!def) return;
    params[key] = clamp(Number(value), def.min, def.max);
    dirty.add(key);
    if (!flushScheduled) {
      flushScheduled = true;
      requestAnimationFrame(flush);
    }
  }

  const TERRAIN_KEYS = ['moundRise', 'terraceCount', 'bankWidth', 'habitatWidth'];
  const VEG_KEYS = ['treeDensity', 'treeHeight', 'nativeRatio', 'habitatWidth'];
  const FURN_KEYS = ['seatDensity', 'habitatNodeCount', 'setbackDepth'];

  function rebuildTerrain() {
    world.remove(terrainMesh);
    // terrainMesh 与 river.mesh 是 Mesh 自身带 geometry+material，必须用 traverse 含自身的释放器；
    // disposeGroup 只遍历 children，会把它们的顶点缓冲漏在显存里（每次拖滑块漏一份）
    disposeObject3D(terrainMesh);
    world.remove(river.mesh);
    disposeObject3D(river.mesh);
    profile = buildProfile(params);
    terrainMesh = buildTerrainMesh(profile);
    world.add(terrainMesh);
    river = buildRiver(profile);
    world.add(river.mesh);
    refs.waterMaterial = river.material;
    structures.syncDepth(profile.depth);
  }

  function rebuildVegetation() {
    world.remove(veg);
    disposeGroup(veg);
    veg = buildVegetation(params, profile, metrics);
    world.add(veg);
  }

  function rebuildFurniture() {
    world.remove(furniture);
    disposeGroup(furniture);
    furniture = buildFurniture(params);
    world.add(furniture);
  }

  function refreshMetrics(doLog) {
    const prev = metrics;
    metrics = computeMetrics(params);
    hud.updateMetrics(metrics, params);
    const stateKey = timeStateKey(params.clockHour, params.habitatLightOff);
    hud.setViewLabel(views.name, COPY.timeStates[stateKey], stateKey);
    // 降级说明与 LOD 说明要能同时看到：降级态下实例上限同样生效，只显示一条会把另一条盖掉
    const notes = [];
    if (degraded) notes.push(COPY.stateNotes.degraded);
    if (metrics.lod) notes.push(COPY.stateNotes.lod.replace('{n}', String(treeCap())));
    hud.setDegraded(notes.join(' · '));
    if (doLog) {
      const txt = formatMetrics(metrics);
      console.log(
        '[metrics] ' +
          JSON.stringify({
            treeCount: metrics.treeCount,
            nativeCount: metrics.nativeCount,
            ornamentalCount: metrics.ornamentalCount,
            greenArea: Math.round(metrics.areaGreen),
            areaTotal: Math.round(metrics.areaTotal),
            depth: Number(metrics.depth.toFixed(2)),
            habitatRatio: Number((metrics.habitatRatio * 100).toFixed(2)),
            shadeRate: Number((metrics.shadeRate * 100).toFixed(2)),
            softRatio: Number((metrics.softRatio * 100).toFixed(2)),
            nodeArea: metrics.nodeArea,
            commerceLit: metrics.commerceLit,
            habitatLit: metrics.habitatLit,
            timeKey: metrics.timeKey,
            display: { M1: txt.M1, M2: txt.M2, M3: txt.M3, M4: txt.M4, M5: txt.M5, M6: txt.M6, M7: txt.M7, M8: txt.M8 },
            prevTreeCount: prev.treeCount,
          })
      );
    }
  }

  function flush() {
    flushScheduled = false;
    let needsTerrain = false;
    let needsVeg = false;
    let needsFurn = false;
    let needsFov = false;
    dirty.forEach((k) => {
      if (TERRAIN_KEYS.includes(k)) needsTerrain = true;
      if (VEG_KEYS.includes(k)) needsVeg = true;
      if (FURN_KEYS.includes(k)) needsFurn = true;
      if (k === 'cameraFov') needsFov = true;
    });
    dirty = new Set();
    if (needsFov) views.applyFov(params.cameraFov);
    if (needsTerrain) rebuildTerrain();
    refreshMetrics(false); // 先算指标：植被株数依赖它（design §3 M2）
    if (needsVeg) rebuildVegetation();
    if (needsFurn) rebuildFurniture();
    if (needsTerrain || needsVeg || needsFurn) applyClipping();
    if (directFlag) {
      directFlag = false;
      refreshMetrics(true);
    }
    syncCut();
    syncPanel();
  }

  let directFlag = false;

  function syncCut() {
    const cutX = (params.sectionCutX / 100) * SITE.LENGTH;
    clipPlane.constant = cutX;
    if (views.name === 'section') {
      section.update(cutX, profile, params);
      views.setCut(cutX);
    }
  }

  // —— 视角切换后的 UI/裁剪同步 ——
  let lastView = '';
  function syncViewUi() {
    const name = views.name;
    if (name === lastView) return;
    lastView = name;
    const isSection = name === 'section';
    clipping = isSection;
    applyClipping();
    // 剖面竖向放大（D-008）：只放显示，几何/指标一律按真实米数算
    world.scale.y = isSection ? SECTION.Z_EXAG : 1;
    section.setExaggeration(isSection ? SECTION.Z_EXAG : 1);
    hud.setExag(isSection ? SECTION.Z_EXAG : 0);
    section.setVisible(isSection);
    section.setLabelsVisible(toggles.labels);
    panel.setSectionEnabled(isSection);
    structures.grid.visible = toggles.grid && name === 'plan';
    viewButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.view === name));
    if (isSection) {
      const cutX = (params.sectionCutX / 100) * SITE.LENGTH;
      clipPlane.constant = cutX;
      section.update(cutX, profile, params);
    }
    refreshMetrics(false);
    const stateKey = timeStateKey(params.clockHour, params.habitatLightOff);
    hud.setViewLabel(name, COPY.timeStates[stateKey], stateKey);
    hud.setSegmentVisible(toggles.labels && name !== 'walk');
  }

  function requestView(name) {
    views.setView(name);
    syncViewUi();
  }

  function resetAll() {
    Object.assign(params, structuredClone(DEFAULTS));
    directFlag = true;
    dirty = new Set([...TERRAIN_KEYS, ...VEG_KEYS, ...FURN_KEYS, 'cameraFov', 'sectionCutX']);
    syncPanel();
    views.applyFov(params.cameraFov);
    views.setView('plan', { immediate: true, force: true });
    flush();
    syncViewUi();
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => requestView(btn.dataset.view));
  });
  if (resetTop) resetTop.addEventListener('click', () => resetAll());
  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'KeyR' && !ev.ctrlKey && !ev.metaKey) resetAll();
  });

  // —— 尺寸自适应（design §5 F4/F8）——
  function resize() {
    const w = stageEl.clientWidth || 1;
    const h = stageEl.clientHeight || 1;
    renderer.setPixelRatio(clamp(window.devicePixelRatio || 1, 1, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    views.refreshAspect();
  }
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => resize());
    ro.observe(stageEl);
  }
  window.addEventListener('resize', resize);

  // —— 首帧 ——
  views.applyFov(params.cameraFov);
  refreshMetrics(true);
  views.setView(q.view, { immediate: true, force: true });
  syncViewUi();
  syncCut();
  resize();
  applyClipping();
  if (q.selftest) runSelfTest(); // 同步跑，量的是真实耗时（见下方注释）

  let last = performance.now();
  let frames = 0;
  let lastSegKey = '';

  // 自检（只在 ?selftest=1 时跑，且同步执行——headless 的 --virtual-time-budget 会把 performance.now() 冻住，
// 所以量耗时必须在同一次调用里跑完）：量「拖滑块 → 几何重建」耗时、连点 10 次视角、极值扫一遍
  function runSelfTest() {
    const out = { timing: [], viewClicks: 0, nan: [], extremeOk: false };
      const keys = ['terraceCount', 'bankWidth', 'habitatWidth', 'treeDensity', 'treeHeight', 'nativeRatio', 'seatDensity', 'habitatNodeCount', 'setbackDepth', 'clockHour', 'cameraFov'];
      keys.forEach((k) => {
        const def = PARAM_BY_KEY[k];
        const t0 = performance.now();
        onParamChange(k, def.max);
        flush(); // 同步跑一遍，量真实重建耗时（含地形/植被/家具）
        const ms = Number((performance.now() - t0).toFixed(1));
        out.timing.push({ key: k, ms });
        Object.entries(metrics).forEach(([mk, mv]) => {
          if (typeof mv === 'number' && !Number.isFinite(mv)) out.nan.push(`${mk}@${k}`);
        });
      });
      // 连点 10 次视角按钮（design §5 F3）
      ['plan', 'section', 'walk', 'section', 'plan', 'walk', 'plan', 'section', 'plan', 'walk'].forEach((v) => {
        views.setView(v, { immediate: true, force: true });
        out.viewClicks += 1;
      });
      requestView('section');
      // 所有参数拉极小值/极大值各扫一遍，确认不出 NaN / 不抛异常
      const minMax = [];
      keys.forEach((k) => minMax.push([k, PARAM_BY_KEY[k].min]));
      minMax.forEach(([k, v]) => {
        onParamChange(k, v);
        flush();
        Object.entries(metrics).forEach(([mk, mv]) => {
          if (typeof mv === 'number' && !Number.isFinite(mv)) out.nan.push(`${mk}@min-${k}`);
        });
      });
      out.extremeOk = out.nan.length === 0;
      out.maxMs = Math.max(...out.timing.map((t) => t.ms));
      // 泄漏自检：连续 50 次「拖 P01 → 重建地形+水面」，看 three 记的 GPU 几何数是否回到原值
      // （改前 disposeGroup 漏掉 Mesh 自身，这里的 geometries 会一路涨上去）
      // 必须先渲染一帧：renderer.info.memory.geometries 统计的是「已登记到 GPU 的几何」。
      renderer.render(scene, camera);
      const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      const geo0 = renderer.info.memory.geometries;
      for (let i = 0; i < 50; i += 1) {
        const def = PARAM_BY_KEY.moundRise;
        onParamChange('moundRise', def.def + (i % 2 === 0 ? def.step : -def.step));
        flush();
      }
      renderer.render(scene, camera);
      const geo1 = renderer.info.memory.geometries;
      const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      out.leak = {
        drags: 50,
        geometries: `${geo0} -> ${geo1}`,
        heapMB: `${(heap0 / 1048576).toFixed(2)} -> ${(heap1 / 1048576).toFixed(2)}`,
      };
      out.metrics = { treeCount: metrics.treeCount, treeInst: veg.userData.treeInst, depth: Number(metrics.depth.toFixed(2)), habitatRatio: Number((metrics.habitatRatio * 100).toFixed(2)) };
      console.log('[selftest] ' + JSON.stringify(out));
      resetAll();
      console.log('[selftest] reset-ok | treeCount=' + metrics.treeCount);
  }

  // 总平的「视野中心 X」：画面中心射线打到地面 y=0 的落点（固定取景时等于 PLAN_TARGET[0]，
  // 用户拖动/缩放后跟着走）。以前直接取 PLAN_TARGET[0]，浮层永远是 S3（审查 G8）。
  const _dir = new THREE.Vector3();
  function planCenterX() {
    camera.getWorldDirection(_dir);
    if (!Number.isFinite(_dir.y) || Math.abs(_dir.y) < 1e-4) return CAMERA.PLAN_TARGET[0]; // 兜底：视线与地面平行
    const t = -camera.position.y / _dir.y;
    if (!Number.isFinite(t) || t <= 0) return CAMERA.PLAN_TARGET[0]; // 兜底：落点在相机背后
    return camera.position.x + _dir.x * t;
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    views.update(dt);
    daynight.apply(params, metrics, dt, refs);
    if (views.name === 'section') {
      section.updateLabels(camera, views.cutX);
    }
    hud.updateScaleBar(camera, views.name === 'plan' && toggles.grid);
    // 段落浮层跟「当前视野中心」切：人视按相机 X、剖面按切面 X、总平按画面中心射线落到地面的 X
    const segX = views.name === 'walk' ? camera.position.x : views.name === 'section' ? views.cutX : planCenterX();
    const segKey = `${Math.round(segX)}|${views.name}|${toggles.labels}`;
    if (segKey !== lastSegKey) {
      lastSegKey = segKey;
      hud.setSegment(segX);
    }
    renderer.render(scene, camera);
    frames += 1;
    if (frames === 2) {
      hud.hideLoading();
      window.__SCENE_READY = true;
      window.__SCENE_RENDERED = true;
      document.title = `${COPY.title} · 三维交互场景`;
      console.log(
        `[app] ready | three@${THREE.REVISION} | webgl2=${cap.webgl2} | degraded=${degraded} | renderer=${cap.rendererName || 'n/a'} | view=${views.name} | trees=${metrics.treeCount} | treeInst=${veg.userData.treeInst ?? 'n/a'} | geo=${renderer.info.memory.geometries}`
      );
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // 调试/取证入口：只在 ?selftest=1 或 #debug 时挂到 window 上。
  // 无条件暴露会让生产页面（答辩现场）任何人都能在控制台改相机/参数/场景，属全局污染。
  const debugExposed = q.selftest || window.location.hash === '#debug';
  if (debugExposed) {
    window.__app = {
      version: '1.0.0',
      get params() {
        return { ...params };
      },
      get metrics() {
        return { ...metrics };
      },
      setParam(key, value) {
        onParamChange(key, value);
        directFlag = true;
      },
      setView: requestView,
      reset: resetAll,
      views,
      scene,
      camera,
      renderer,
    };
  }
}

// 启动：任何未捕获异常都必须变成可读的中文卡片，不许白屏（design §5 F5/F6）
try {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
} catch (err) {
  console.error('[app] 启动失败', err);
  const card = document.getElementById('error-card');
  if (card) {
    card.style.display = 'block';
    card.innerHTML = `<div class="err-title">场景启动失败</div><div class="err-list">${String(err && err.message)}</div>`;
  }
}