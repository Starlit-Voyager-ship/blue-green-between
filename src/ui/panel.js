// 参数面板：5 组折叠 + 15 个滑块 + 两个开关 + 恢复默认。
// 依据：docs/specs/001-三维交互场景/design.md·§6.2 参数组折叠清单（组名/参数名/单位/默认折叠状态照抄）、§6.3 hover 与键盘

import { GROUPS, PARAMS, COPY, DAYNIGHT } from '../config/scene.js';

function decimalsOf(step) {
  if (step >= 1) return 0;
  if (step >= 0.5) return 1;
  return 2;
}

function formatValue(def, v) {
  const d = decimalsOf(def.step);
  const num = Number.isFinite(v) ? v : def.def;
  return `${num.toFixed(d)}${def.unit ? ` ${def.unit}` : ''}`;
}

// 24 小时色带（design §6.2：时刻滑块下方带一条色带）
function timelineGradient() {
  const stops = DAYNIGHT.KEYS.map((k) => `${k.sky} ${((k.h / 24) * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function createPanel({ host, onChange, onReset, onToggle }) {
  const rows = new Map();
  const toggles = { grid: true, labels: true };
  let sectionEnabled = false;

  GROUPS.forEach((group) => {
    const defs = PARAMS.filter((p) => p.group === group.id);

    const sec = document.createElement('section');
    sec.className = `pgroup${group.open ? '' : ' collapsed'}`;
    sec.dataset.group = group.id;

    const head = document.createElement('button');
    head.className = 'pgroup-head';
    head.type = 'button';
    head.innerHTML = `<span class="dot" style="background:${group.dot}"></span><span class="gname">${group.name}</span><span class="chev">▾</span>`;
    head.addEventListener('click', () => sec.classList.toggle('collapsed'));
    sec.appendChild(head);

    const body = document.createElement('div');
    body.className = 'pgroup-body';

    defs.forEach((def) => {
      const row = document.createElement('div');
      row.className = 'prow';
      row.dataset.key = def.key;

      const label = document.createElement('label');
      label.className = 'plabel';
      label.innerHTML = `<span class="pid">${def.id}</span><span class="pname">${def.name}</span><span class="pval"></span>`;

      const wrap = document.createElement('div');
      wrap.className = 'pctl';

      if (def.stepper) {
        const minus = document.createElement('button');
        minus.type = 'button';
        minus.className = 'stepbtn';
        minus.textContent = '−';
        const plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'stepbtn';
        plus.textContent = '＋';
        wrap.appendChild(minus);
        wrap.appendChild(plus);
        minus.addEventListener('click', () => nudge(def, -def.step));
        plus.addEventListener('click', () => nudge(def, def.step));
      }

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(def.def);
      input.dataset.key = def.key;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        paint(def, v);
        onChange(def.key, v);
      });

      if (def.timeline) {
        const band = document.createElement('div');
        band.className = 'timeline-band';
        band.style.background = timelineGradient();
        row.appendChild(band);
      }

      wrap.appendChild(input);
      row.appendChild(label);
      row.appendChild(wrap);

      if (def.sectionOnly) {
        const tip = document.createElement('div');
        tip.className = 'ptip';
        tip.textContent = COPY.tips.sectionOnly;
        row.appendChild(tip);
      }

      body.appendChild(row);
      rows.set(def.key, { def, row, input, valEl: label.querySelector('.pval'), tip: row.querySelector('.ptip') });
    });

    // 组末尾的开关（design §6.2「其它控件」）
    if (group.id === 'vertical' || group.id === 'camera') {
      const key = group.id === 'vertical' ? 'grid' : 'labels';
      const sw = document.createElement('label');
      sw.className = 'switch';
      sw.innerHTML = `<input type="checkbox" checked /><span>${COPY.toggles[key]}</span>`;
      const box = sw.querySelector('input');
      box.addEventListener('change', () => {
        toggles[key] = box.checked;
        onToggle(key, box.checked);
      });
      body.appendChild(sw);
    }

    sec.appendChild(body);
    host.appendChild(sec);
  });

  const foot = document.createElement('div');
  foot.className = 'panel-foot';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.id = 'btn-reset-panel';
  resetBtn.className = 'btn-reset';
  resetBtn.textContent = COPY.resetPanel;
  resetBtn.addEventListener('click', () => onReset());
  foot.appendChild(resetBtn);
  host.appendChild(foot);

  function paint(def, v) {
    const r = rows.get(def.key);
    if (!r) return;
    r.valEl.textContent = formatValue(def, v);
    r.input.value = String(v);
  }

  function nudge(def, delta) {
    const r = rows.get(def.key);
    const next = Math.min(def.max, Math.max(def.min, Number(r.input.value) + delta));
    paint(def, next);
    onChange(def.key, next);
  }

  // 同步外部状态（重置、URL 预设）到面板；返回「是否全默认」给顶栏按钮共用
  function sync(params) {
    PARAMS.forEach((def) => paint(def, params[def.key]));
    const isDefault = PARAMS.every((def) => Math.abs((params[def.key] ?? 0) - def.def) < 1e-9);
    resetBtn.disabled = isDefault;
    return isDefault;
  }

  // P14 只在剖面视角可用（design §6.2）
  function setSectionEnabled(enabled) {
    sectionEnabled = enabled;
    const r = rows.get('sectionCutX');
    if (!r) return;
    r.input.disabled = !enabled;
    r.row.classList.toggle('is-disabled', !enabled);
    if (r.tip) r.tip.style.display = enabled ? 'none' : 'block';
  }

  function applyFovDisabled(disabled) {
    const r = rows.get('cameraFov');
    if (!r) return;
    r.input.disabled = disabled;
    r.row.classList.toggle('is-disabled', disabled);
  }

  return { sync, setSectionEnabled, applyFovDisabled, rows, toggles, get sectionEnabled() { return sectionEnabled; } };
}