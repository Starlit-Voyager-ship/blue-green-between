// HUD：底部指标条（M1–M8）、左上段落名、右上视角/时段、角标「示意，非实测」、降级条、错误卡片、比例尺、响应式抽屉。
// 依据：docs/specs/001-三维交互场景/design.md·§6.1 页面分区、§4.3 加载与降级状态表、§5 F4 响应式
// 依据：AGENTS.md·§4 硬性禁令 = 页面必须标「示意，非实测」

import * as THREE from 'three';
import { COPY, SITE, CAMERA } from '../config/scene.js';
import { SEGMENTS } from '../config/layout.js';
import { formatMetrics } from '../metrics.js';

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

const METRIC_ITEMS = [
  { id: 'M1', unit: '' },
  { id: 'M2', unit: '棵', sub: 'M7' },
  { id: 'M3', unit: '' },
  { id: 'M4', unit: '' },
  { id: 'M5', unit: '' },
  { id: 'M6', unit: '', sub: 'M8' },
];

export function createHud({ stageEl, panelEl, rootEl }) {
  const bar = document.getElementById('metrics-bar');
  const cells = new Map();

  METRIC_ITEMS.forEach((item) => {
    const cell = document.createElement('div');
    cell.className = 'mcell';
    cell.dataset.id = item.id;
    cell.innerHTML = `
      <div class="mval"><span class="num">—</span><span class="unit">${item.unit}</span></div>
      <div class="mname">${COPY.metricNames[item.id]}</div>
      ${item.sub ? `<div class="msub"></div>` : ''}
    `;
    bar.appendChild(cell);
    cells.set(item.id, { cell, num: cell.querySelector('.num'), unit: cell.querySelector('.unit'), sub: cell.querySelector('.msub'), subId: item.sub });
  });

  // 面积 / 进深：design §1.4 要求指标条显示实时场地面积（不能永远 1.5 ha）
  const areaCell = document.createElement('div');
  areaCell.className = 'mcell mcell-area';
  areaCell.innerHTML = `<div class="mval"><span class="num">—</span><span class="unit"></span></div><div class="mname">场地面积 / 进深</div>`;
  bar.appendChild(areaCell);
  const areaNum = areaCell.querySelector('.num');
  const areaUnit = areaCell.querySelector('.unit');

  const segLabel = document.getElementById('seg-label');
  const viewBadge = document.getElementById('view-badge');
  const degraded = document.getElementById('degraded');
  const loading = document.getElementById('loading');
  const errorCard = document.getElementById('error-card');
  const scaleBar = document.getElementById('scale-bar');
  const noteLine = document.getElementById('state-note');
  const exagBadge = document.getElementById('exag-badge');

  function updateMetrics(m, params) {
    const txt = formatMetrics(m);
    cells.forEach((c, id) => {
      c.num.textContent = txt[id] || '—';
      if (id === 'M2') c.unit.textContent = '棵';
      if (id === 'M5') c.unit.textContent = '';
      if (c.sub) {
        const subVal = txt[c.subId] || '—';
        c.sub.textContent = c.subId === 'M7' ? `乡土 / 观赏：${subVal}` : `亮灯：${subVal}`;
      }
    });
    areaNum.textContent = `${m.areaTotal.toLocaleString('zh-CN')} ㎡`;
    areaUnit.textContent = `／进深 ${m.depth.toFixed(1)} m`;
    void params;
    return txt;
  }

  function setViewLabel(viewName, timeLabel, timeKey) {
    viewBadge.textContent = `视角：${COPY.views[viewName] || viewName} · 时段：${timeLabel}`;
    if (noteLine) {
      const note = COPY.stateNotes[timeKey] || '';
      noteLine.textContent = note;
      noteLine.style.display = note ? 'block' : 'none';
    }
  }

  function setSegment(x) {
    // 由 X 反查所在段（数据来自 SEGMENTS，不写死段数）
    const seg = SEGMENTS.find((s) => x >= s.x0 && x < s.x1) || SEGMENTS[0];
    if (!seg) return;
    const meta = COPY.segments[seg.id] || { name: seg.id, note: '' };
    segLabel.innerHTML = `<b>${meta.name}</b><span>${meta.note}</span>`;
  }

  function setSegmentVisible(v) {
    segLabel.style.display = v ? 'block' : 'none';
  }

  function setDegraded(text) {
    degraded.textContent = text;
    degraded.style.display = text ? 'block' : 'none';
  }

  // 剖面竖向放大角标：倍数由调用方给（不写死 3），传 0 表示不是剖面视角、隐藏
  function setExag(times) {
    if (!exagBadge) return;
    const on = Number.isFinite(times) && times > 0;
    exagBadge.textContent = on ? COPY.exag.replace('{n}', String(times)) : '';
    exagBadge.style.display = on ? 'block' : 'none';
  }

  function hideLoading() {
    loading.classList.add('hidden');
  }

  function showError(kind) {
    const isEngine = kind === 'engine';
    errorCard.innerHTML = `
      <div class="err-title">${isEngine ? COPY.error.engineTitle : COPY.error.title}</div>
      <ol class="err-list">${(isEngine ? COPY.error.engine : COPY.error.webgl)
        .map((line) => `<li>${line}</li>`)
        .join('')}</ol>
      <div class="err-actions"><button type="button" id="btn-retry">${COPY.error.retry}</button></div>
      <div class="err-frozen">${COPY.error.panelFrozen}</div>
    `;
    errorCard.style.display = 'block';
    loading.classList.add('hidden');
    rootEl.classList.add('scene-failed');
    const retry = errorCard.querySelector('#btn-retry');
    if (retry) retry.addEventListener('click', () => window.location.reload());
  }

  // 比例尺：把世界坐标投影成像素宽度（design §6.2 显示比例尺与网格）
  const _v = new THREE.Vector3();
  const _rect = { width: 1, height: 1 };
  // 刻度结构是常量，只建一次；每帧重写 innerHTML 会让浏览器每帧重排整条比例尺
  const TICKS_HTML = `<div class="tickrow">${SITE.SCALE_TICKS.map((t) => `<span class="tick"><i></i><em>${t}</em></span>`).join('')}</div><div class="tickkey">m</div>`;
  let scaleWidth = -1;
  function projectX(camera, x, y, z) {
    _v.set(x, y, z).project(camera);
    return ((_v.x * 0.5 + 0.5) * _rect.width);
  }
  function updateScaleBar(camera, visible) {
    if (!visible) {
      if (scaleBar.style.display !== 'none') scaleBar.style.display = 'none';
      return;
    }
    _rect.width = stageEl.clientWidth || 1;
    _rect.height = stageEl.clientHeight || 1;
    const span = SITE.SCALE_TICKS[SITE.SCALE_TICKS.length - 1] - SITE.SCALE_TICKS[0];
    const cx = SITE.LENGTH * 0.5;
    const cz = CAMERA.SCALE_BAR_Z;
    const px0 = projectX(camera, cx - span / 2, 0, cz);
    const px1 = projectX(camera, cx + span / 2, 0, cz);
    const px = Math.abs(px1 - px0);
    const width = Math.round(clamp(px, SITE.SCALE_BAR_PX[0], SITE.SCALE_BAR_PX[1]));
    if (scaleBar.style.display !== 'block') scaleBar.style.display = 'block';
    if (width === scaleWidth) return; // 只在宽度变化时写 DOM
    scaleWidth = width;
    scaleBar.style.width = `${width}px`;
    if (!scaleBar.firstChild) scaleBar.innerHTML = TICKS_HTML;
  }

  // 响应式（design §5 F4）：< 1100 px 参数面板变抽屉
  const mq = window.matchMedia('(max-width: 1100px)');
  function applyCompact() {
    rootEl.classList.toggle('compact', mq.matches);
    if (mq.matches) panelEl.classList.remove('open');
  }
  if (mq.addEventListener) mq.addEventListener('change', applyCompact);
  applyCompact();

  const drawerBtn = document.getElementById('btn-panel');
  if (drawerBtn) {
    drawerBtn.addEventListener('click', () => {
      panelEl.classList.toggle('open');
    });
  }

  return {
    updateMetrics,
    setViewLabel,
    setSegment,
    setSegmentVisible,
    setDegraded,
    setExag,
    hideLoading,
    showError,
    updateScaleBar,
  };
}