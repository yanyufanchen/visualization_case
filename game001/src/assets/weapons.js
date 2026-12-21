/**
 * 资源组件库 · 兵器
 * ------------------------------------------------------------
 * 五级佩剑，与游戏中 applyWeapon(level) 的等级一一对应：
 *   0 青锋 · 1 流云 · 2 霜刃 · 3 赤霄 · 4 龙渊
 * 每件兵器拆为 blade / edge / guard / grip / pommel / tassel 六个部件，
 * 剑尖朝 +Y，握把底部位于原点，方便直接挂到手的骨骼节点。
 */

import { loft, place, part } from './geometry.js';
import { metal, leather, silk, COLORS } from './materials.js';

export const WEAPONS = [
  {
    id: 'qingfeng', level: 0, label: '青锋',
    desc: '入门佩剑。直脊单锋，钢色偏青，护手为素面十字。',
    blade: 0.74, width: 0.030, thick: 0.011, curve: 0.006,
    tint: 0xd2d8de, edgeTint: 0xeef4f8, guard: 0xb9c0c8, guardStyle: 'cross',
    gripTint: 0x2b2723, tassel: 0x7d8f9e, rough: 0.2,
  },
  {
    id: 'liuyun', level: 1, label: '流云',
    desc: '剑身略长，脊线带流云弧，护手为云头造型。',
    blade: 0.78, width: 0.032, thick: 0.011, curve: 0.012,
    tint: 0xd8e6f2, edgeTint: 0xf4fbff, guard: 0xc6d2dd, guardStyle: 'cloud',
    gripTint: 0x24303a, tassel: 0x9fc2d8, rough: 0.17,
  },
  {
    id: 'shuangren', level: 2, label: '霜刃',
    desc: '霜色剑刃，双锋对称，护手收窄如冰棱。',
    blade: 0.82, width: 0.034, thick: 0.010, curve: 0.004,
    tint: 0xe6dcc0, edgeTint: 0xfffaf0, guard: 0xd9c79a, guardStyle: 'prism',
    gripTint: 0x2f2a22, tassel: 0xe8dcb4, rough: 0.14,
  },
  {
    id: 'chixiao', level: 3, label: '赤霄',
    desc: '赤霞色剑脊，护手为兽首，剑穗偏赤。',
    blade: 0.84, width: 0.036, thick: 0.011, curve: 0.010,
    tint: 0xdff0e8, edgeTint: 0xf2fff8, guard: 0xc9e2d6, guardStyle: 'beast',
    gripTint: 0x33251f, tassel: 0xc97a5c, rough: 0.12,
  },
  {
    id: 'longyuan', level: 4, label: '龙渊',
    desc: '最高阶。剑脊錾龙纹，护手龙首，剑身泛冷白辉光。',
    blade: 0.88, width: 0.040, thick: 0.012, curve: 0.008,
    tint: 0xf0dcd8, edgeTint: 0xfff6f2, guard: 0xe6cfcb, guardStyle: 'dragon',
    gripTint: 0x2a1f1c, tassel: 0xe0b0a0, rough: 0.09,
  },
];

/** 剑身：扁平放样，靠 cx 偏移做出微微上翘的弧 */
function bladeSections(spec) {
  const y0 = 0.115;
  const n = 7;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = y0 + spec.blade * t;
    const w = spec.width * (1 - 0.42 * Math.pow(t, 1.6));
    const th = spec.thick * (1 - 0.5 * Math.pow(t, 1.2));
    out.push({ y, rx: w, rz: th, e: 1.22, cx: spec.curve * Math.pow(t, 2) });
  }
  out.push({ y: y0 + spec.blade + 0.03, rx: spec.width * 0.05, rz: spec.thick * 0.2, e: 1.6, cx: spec.curve });
  return out;
}

/** 护手：四种造型 */
function buildGuard(spec) {
  const g = part('guard');
  const mat = metal(spec.guard, 0.34);
  const base = [
    { y: 0.100, rx: 0.040, rz: 0.030, e: 0.94 },
    { y: 0.118, rx: 0.046, rz: 0.034, e: 0.94 },
  ];
  place(g, loft(base, 12, { capStart: true, capEnd: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'guardCore');

  if (spec.guardStyle === 'cross') {
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: 0.108, rx: 0.012, rz: 0.011, e: 0.9 },
        { y: 0.114, rx: 0.016, rz: 0.014, e: 0.9 },
        { y: 0.120, rx: 0.010, rz: 0.009, e: 0.9 },
      ], 10, { capStart: true, capEnd: true }), mat, [side * 0.058, 0, 0], [0, 0, 0], [1, 1, 1], 'wing');
    }
  } else if (spec.guardStyle === 'cloud') {
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: 0.100, rx: 0.020, rz: 0.016, e: 0.9 },
        { y: 0.112, rx: 0.030, rz: 0.022, e: 0.9 },
        { y: 0.126, rx: 0.022, rz: 0.016, e: 0.9 },
      ], 12, { capStart: true, capEnd: true }), mat, [side * 0.052, 0, 0], [0, 0, side * 0.5], [1, 1, 1], 'cloudLobe');
    }
  } else if (spec.guardStyle === 'prism') {
    place(g, loft([
      { y: 0.096, rx: 0.030, rz: 0.024, e: 0.78 },
      { y: 0.112, rx: 0.046, rz: 0.028, e: 0.72 },
      { y: 0.130, rx: 0.026, rz: 0.020, e: 0.80 },
    ], 8, { capStart: true, capEnd: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'prismGuard');
  } else {
    const n = spec.guardStyle === 'dragon' ? 16 : 12;
    place(g, loft([
      { y: 0.098, rx: 0.038, rz: 0.030, e: 0.9 },
      { y: 0.116, rx: 0.058, rz: 0.038, e: 0.86 },
      { y: 0.134, rx: 0.042, rz: 0.028, e: 0.9 },
      { y: 0.146, rx: 0.020, rz: 0.016, e: 0.96 },
    ], n, { capStart: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'beastHead');
    if (spec.guardStyle === 'dragon') {
      for (const side of [-1, 1]) {
        place(g, loft([
          { y: 0.118, rx: 0.010, rz: 0.009, e: 1.0 },
          { y: 0.146, rx: 0.006, rz: 0.006, e: 1.0 },
        ], 8, { capStart: true, capEnd: true }), metal(COLORS.goldDeep, 0.28), [side * 0.048, 0, -0.006], [0, 0, side * -0.7], [1, 1, 1], 'horn');
      }
    }
  }
  return g;
}

/** 剑穗 */
function buildTassel(spec) {
  const g = part('tassel');
  place(g, loft([
    { y: 0.010, rx: 0.008, rz: 0.008, e: 1.0 },
    { y: 0.030, rx: 0.006, rz: 0.006, e: 1.0 },
  ], 6), metal(COLORS.gold, 0.3), [0, 0, 0.026], [0, 0, 0], [1, 1, 1], 'tasselRing');
  place(g, loft([
    { y: -0.075, rx: 0.014, rz: 0.014, e: 1.0 },
    { y: -0.030, rx: 0.020, rz: 0.020, e: 1.0 },
    { y: 0.010, rx: 0.010, rz: 0.010, e: 1.0 },
  ], 8, { capStart: true }), silk(spec.tassel), [0, 0, 0.028], [0, 0, 0], [1, 1, 1], 'tasselBody');
  return g;
}

/**
 * 构建一柄佩剑
 * @param {number} level 0..4
 */
export function buildWeapon(level) {
  const spec = WEAPONS[Math.max(0, Math.min(4, level))];
  const root = part('weapon-' + spec.id);

  const blade = part('blade', root);
  place(blade, loft(bladeSections(spec), 10), metal(spec.tint, spec.rough), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bladeBody');
  place(blade, loft([
    { y: 0.135, rx: spec.width * 0.30, rz: spec.thick * 1.05, e: 1.4, cx: 0.001 },
    { y: 0.135 + spec.blade * 0.62, rx: spec.width * 0.18, rz: spec.thick * 0.9, e: 1.4, cx: spec.curve * 0.4 },
  ], 6), metal(spec.edgeTint, 0.1), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bladeRidge');

  const grip = part('grip', root);
  place(grip, loft([
    { y: 0.012, rx: 0.018, rz: 0.016, e: 1.0 },
    { y: 0.040, rx: 0.020, rz: 0.018, e: 1.0 },
    { y: 0.080, rx: 0.019, rz: 0.017, e: 1.0 },
    { y: 0.100, rx: 0.021, rz: 0.019, e: 1.0 },
  ], 10, { capStart: true, capEnd: true }), leather(spec.gripTint, 0.66), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gripBody');
  for (const y of [0.048, 0.068]) {
    place(grip, loft([
      { y: y - 0.004, rx: 0.0215, rz: 0.0195, e: 1.0 },
      { y: y + 0.004, rx: 0.0215, rz: 0.0195, e: 1.0 },
    ], 10), silk(spec.tassel), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gripWrap');
  }

  const pommel = part('pommel', root);
  place(pommel, loft([
    { y: -0.028, rx: 0.010, rz: 0.010, e: 1.0 },
    { y: -0.014, rx: 0.024, rz: 0.021, e: 0.94 },
    { y: 0.014, rx: 0.020, rz: 0.018, e: 0.94 },
  ], 10, { capStart: true }), metal(spec.guard, 0.3), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'pommelBody');

  root.add(buildGuard(spec));
  root.add(buildTassel(spec));

  const scabbard = part('scabbard', root);
  place(scabbard, loft([
    { y: -0.10, rx: 0.026, rz: 0.017, e: 1.1 },
    { y: 0.10, rx: 0.028, rz: 0.018, e: 1.1 },
    { y: 0.30, rx: 0.028, rz: 0.018, e: 1.1 },
    { y: 0.34, rx: 0.030, rz: 0.020, e: 1.1 },
  ], 8), leather(0x1b1a1e, 0.5), [0, 0.14, -0.075], [0, 0, 0], [1, 1, 1], 'scabbardBody');
  place(scabbard, loft([
    { y: 0.10, rx: 0.030, rz: 0.021, e: 1.1 },
    { y: 0.13, rx: 0.030, rz: 0.021, e: 1.1 },
  ], 8), metal(spec.guard, 0.34), [0, 0.14, -0.075], [0, 0, 0], [1, 1, 1], 'scabbardBand');

  root.userData.spec = spec;
  return root;
}

export function weaponMeta(level) {
  const spec = WEAPONS[Math.max(0, Math.min(4, level))];
  return { id: spec.id, level: spec.level, label: spec.label, desc: spec.desc };
}