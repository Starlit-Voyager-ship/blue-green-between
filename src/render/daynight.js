// 昼夜与灯光：0–24 走一圈天空色/光照连续插值，灯具按四个时段态分区控光。
// 依据：docs/specs/001-三维交互场景/design.md·§4.2 时段状态表 + §5 F7（关键帧插值、O(1)、不重建几何）

import * as THREE from 'three';
import { SITE, DAYNIGHT } from '../config/scene.js';
import { PALETTE } from '../config/palette.js';

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const lerp = (a, b, t) => a + (b - a) * t;

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
// 预分配的常量色：以前每帧 new Color ×5，60 fps 就是每秒 300 个垃圾对象
const _sky = new THREE.Color();
const _ground = new THREE.Color();
const _water = new THREE.Color();
const _hemiWhite = new THREE.Color(DAYNIGHT.TINT_HEMI);
const _sunWarm = new THREE.Color(DAYNIGHT.TINT_SUN_WARM);
const _sunCool = new THREE.Color(DAYNIGHT.TINT_SUN_COOL);

// 关键帧线性插值：保证 0→24 连续、不跳变（spec §6 验收 5）
// 返回复用对象，调用方必须在下一帧之前用完（本模块只在 apply() 里同步用）
function sampleKeys(hour) {
  const keys = DAYNIGHT.KEYS;
  const h = clamp(hour, 0, 24);
  let i = 0;
  while (i < keys.length - 2 && h > keys[i + 1].h) i += 1;
  const a = keys[i];
  const b = keys[i + 1];
  const t = b.h === a.h ? 0 : clamp((h - a.h) / (b.h - a.h), 0, 1);
  _c1.set(a.sky);
  _c2.set(b.sky);
  const sky = _sky.copy(_c1).lerp(_c2, t);
  _c1.set(a.ground);
  _c2.set(b.ground);
  const ground = _ground.copy(_c1).lerp(_c2, t);
  _c1.set(a.water);
  _c2.set(b.water);
  const water = _water.copy(_c1).lerp(_c2, t);
  return {
    sky,
    ground,
    water,
    ambient: lerp(a.ambient, b.ambient, t),
    hemi: lerp(a.hemi, b.hemi, t),
    sun: lerp(a.sun, b.sun, t),
  };
}

export function createDayNight(scene) {
  const ambient = new THREE.AmbientLight(0xffffff, 0.9);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9c4c9, 0.5);
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(DAYNIGHT.SUN_POS[0], DAYNIGHT.SUN_POS[1], DAYNIGHT.SUN_POS[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  const cam = sun.shadow.camera;
  cam.left = -SITE.LENGTH * 0.7;
  cam.right = SITE.LENGTH * 0.7;
  cam.top = SITE.LENGTH * 0.7;
  cam.bottom = -SITE.LENGTH * 0.7;
  cam.near = 1;
  cam.far = SITE.LENGTH * 3;
  cam.updateProjectionMatrix();

  const pools = DAYNIGHT.LIGHT_POOLS.map((def) => {
    const light = new THREE.PointLight(
      PALETTE.C13_lampEmissive,
      0,
      DAYNIGHT.POOL_DISTANCE[def.group] || DAYNIGHT.POOL_DISTANCE.commerce,
      2
    );
    light.position.set(def.x, def.group === 'commerce' ? 4 : 0.8, def.z);
    light.userData.group = def.group;
    return light;
  });

  scene.add(ambient, hemi, sun, ...pools);
  scene.background = new THREE.Color(PALETTE.C18_skyDay);

  const state = {
    ambient,
    hemi,
    sun,
    pools,
    lampLevel: { commerce: 0, habitat: 0 },
    lastSky: new THREE.Color(PALETTE.C18_skyDay),
  };

  function setShadows(enabled) {
    sun.castShadow = enabled;
  }

  /**
   * 每帧调用：只改标量/颜色，不碰几何（design §5 F7）
   * @param {number} dt 秒
   */
  function apply(params, metrics, dt, refs) {
    const s = sampleKeys(params.clockHour);
    state.lastSky.copy(s.sky);
    scene.background.copy(s.sky);
    ambient.intensity = s.ambient;
    hemi.intensity = s.hemi;
    hemi.color.copy(s.sky).lerp(_hemiWhite, 0.6);
    hemi.groundColor.copy(s.ground);
    sun.intensity = s.sun;
    // 黄昏偏暖、正午偏冷（图纸感，不做物理日照）
    const brightness = clamp(s.ambient / 0.9, 0, 1);
    sun.color.copy(_sunWarm).lerp(_sunCool, brightness);
    if (refs && refs.waterMaterial) refs.waterMaterial.color.copy(s.water);

    const lampDef = DAYNIGHT.LAMP[metrics.timeKey] || DAYNIGHT.LAMP.day;
    const gain = clamp(params.commerceLight / 100, 0, 1);
    const target = {
      commerce: lampDef.commerce * gain,
      habitat: lampDef.habitat * gain,
    };
    // 灯具强度平滑过渡（生境带 0.6 s 淡出，design §4.2）
    const kCommerce = clamp(dt / 0.2, 0, 1);
    const kHabitat = clamp(dt / DAYNIGHT.FADE_SECONDS, 0, 1);
    state.lampLevel.commerce = lerp(state.lampLevel.commerce, target.commerce, kCommerce);
    state.lampLevel.habitat = lerp(state.lampLevel.habitat, target.habitat, kHabitat);

    if (refs && refs.lampMaterials) {
      refs.lampMaterials.commerce.emissiveIntensity = DAYNIGHT.IDLE_EMISSIVE + state.lampLevel.commerce;
      refs.lampMaterials.habitat.emissiveIntensity = DAYNIGHT.IDLE_EMISSIVE + state.lampLevel.habitat;
    }
    pools.forEach((light) => {
      const g = light.userData.group;
      const level = g === 'commerce' ? state.lampLevel.commerce : state.lampLevel.habitat;
      light.intensity = level * (DAYNIGHT.POOL_INTENSITY[g] || DAYNIGHT.POOL_INTENSITY.commerce);
    });
  }

  return { apply, setShadows, state };
}