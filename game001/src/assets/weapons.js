/**
 * 资源组件库 · 兵器
 * ------------------------------------------------------------
 * 五级佩剑，与游戏中 applyWeapon(level) 的等级一一对应：
 *   0 青锋 · 1 流云 · 2 霜刃 · 3 赤霄 · 4 龙渊
 *
 * 结构约定：剑尖朝 +Y，护手压在原点，因此只保留
 *   blade   剑身（刃面 / 剑脊 / 血槽 / 肩部折角）
 *   guard   护手（五款各有独立造型）
 *   gems    宝石镶嵌
 *   grip    剑柄（柄身 / 柄箍 / 缠绳 / 平底尾端）
 * 剑穗与剑鞘已按需求移除，柄下不再有瓶状垂饰。
 *
 * 造型差异化（对应参考图）：
 *   青锋  窄直剑，素面十字护手
 *   流云  细长微弯，云头护手，刃口泛淡蓝流光
 *   霜刃  阔刃折肩，鎏金卷草护手，刃面冰裂纹自发光
 *   赤霄  暗铁棱刃，双翼护手嵌蓝晶，刃脊一线赤光
 *   龙渊  火焰阔刃，龙首金护手，刃身火纹自发光
 */

import * as THREE from 'three';
import { loft, place, part } from './geometry.js';
import { metal, forgedMetal, silk, leather, gem, glow, COLORS } from './materials.js';
import { attachWeaponFx } from './weapon-fx.js';

export const WEAPONS = [
  {
    id: 'qingfeng', level: 0, label: '青锋',
    desc: '入门佩剑。窄直双锋，素面十字护手，无镶嵌，锻纹为最朴素的层叠钢纹。',
    blade: 0.72, baseY: 0.052, width: 0.024, tipW: 0.28, thick: 0.010,
    curve: 0.003, taper: 1.5, curvePow: 2.0, shoulder: 0, edgeE: 1.25,
    tint: 0xd2d8de, edgeTint: 0xeef4f8, rough: 0.22,
    glow: 0x000000, glowGain: 0, fold: 0.4, forgeScale: 26,
    lit: 0x000000, litGain: 0, crackle: 0,
    guard: 0xb9c0c8, guardStyle: 'cross', fuller: null,
    gem: null, cord: 0x33291f, wrap: 0x7d8f9e,
  },
  {
    id: 'liuyun', level: 1, label: '流云',
    desc: '细长剑身带流云弧，云头护手卷起，刃身泛淡蓝流光，外绕一层流动的水气。',
    blade: 0.80, baseY: 0.052, width: 0.028, tipW: 0.20, thick: 0.010,
    curve: 0.022, taper: 1.2, curvePow: 1.8, shoulder: 0, edgeE: 1.3,
    tint: 0xdcebf8, edgeTint: 0xf6fcff, rough: 0.17,
    glow: 0x8fd3ff, glowGain: 0.5, fold: 0.5, forgeScale: 30,
    lit: 0x5fb4ff, litGain: 0.9, crackle: 0,
    guard: 0xc8d6e2, guardStyle: 'cloud',
    fuller: { color: 0x8fd3ff, gain: 1.5 },
    gem: { color: 0x4fb9a8, count: 1, glowIntensity: 2.0 }, cord: 0x2a3f52, wrap: 0xa9d4ea,
  },
  {
    id: 'shuangren', level: 2, label: '霜刃',
    desc: '阔刃折肩，鎏金卷草护手嵌霜玉，刃面冰裂纹自发光，寒气沿刃游走。',
    blade: 0.78, baseY: 0.052, width: 0.046, tipW: 0.09, thick: 0.013,
    curve: 0.004, taper: 2.0, curvePow: 2.4, shoulder: 1, edgeE: 1.35,
    tint: 0xe8f4ff, edgeTint: 0xffffff, rough: 0.12,
    glow: 0xbfe9ff, glowGain: 0.65, fold: 0.6, forgeScale: 34,
    lit: 0x9fe0ff, litGain: 2.1, crackle: 1.5,
    guard: 0xd8b46a, guardStyle: 'gold',
    fuller: { color: 0x9fe0ff, gain: 1.9 },
    gem: { color: 0xbfe9ff, count: 2, glowIntensity: 2.4 }, cord: 0x2f3339, wrap: 0xe0c07a,
  },
  {
    id: 'chixiao', level: 3, label: '赤霄',
    desc: '暗铁棱刃折肩，双翼护手嵌一枚蓝晶，刃脊一线赤光，外裹橙焰与赤烟。',
    blade: 0.84, baseY: 0.052, width: 0.040, tipW: 0.15, thick: 0.012,
    curve: 0.008, taper: 1.3, curvePow: 2.0, shoulder: 1, edgeE: 1.15,
    tint: 0x3d4250, edgeTint: 0x9aa3b4, rough: 0.16,
    glow: 0xff5a2e, glowGain: 0.85, fold: 0.7, forgeScale: 36,
    lit: 0xff3a1e, litGain: 1.6, crackle: 0.85,
    guard: 0x33373f, guardStyle: 'wing',
    fuller: { color: 0xff3a1e, gain: 3.0 },
    gem: { color: 0x49b6ff, count: 1, glowIntensity: 2.8 }, cord: 0x2b1f1c, wrap: 0xb0472f,
  },
  {
    id: 'longyuan', level: 4, label: '龙渊',
    desc: '最高阶。火焰阔刃，龙首金护手錾龙纹，三枚龙睛点亮刃身，赤金火焰环绕。',
    blade: 0.82, baseY: 0.052, width: 0.056, tipW: 0.11, thick: 0.014,
    curve: 0.014, taper: 1.7, curvePow: 2.2, shoulder: 1, edgeE: 1.4,
    tint: 0x5a2320, edgeTint: 0xffd0a0, rough: 0.10,
    glow: 0xff7a2e, glowGain: 1.2, fold: 0.8, forgeScale: 40,
    lit: 0xff5a1e, litGain: 2.1, crackle: 1.25,
    guard: 0xe0b76a, guardStyle: 'dragon',
    fuller: { color: 0xffa63c, gain: 3.6 },
    gem: { color: 0xff4a2a, count: 3, glowIntensity: 3.2 }, cord: 0x2a2119, wrap: 0xd9a86a,
  },
];

/** 护手中心高度：护手底缘正好压在原点，握点即护手 */
const guardY = (spec) => spec.baseY - 0.030;

/**
 * 剑身截面：肩部折角（shoulder）让霜刃 / 赤霄 / 龙渊出现参考图的
 * 「先收再放」折肩轮廓，青锋 / 流云则是平顺的直刃与弧刃。
 */
function bladeSections(spec) {
  const n = 10;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = spec.baseY + spec.blade * t;
    let w = spec.width * (1 - (1 - spec.tipW) * Math.pow(t, spec.taper));
    if (spec.shoulder && t < 0.2) {
      w *= 1 + 0.26 * Math.sin(Math.PI * (t / 0.2));
    }
    const th = spec.thick * (1 - 0.55 * Math.pow(t, 1.1));
    out.push({
      y,
      rx: w,
      rz: th,
      e: spec.edgeE,
      cx: spec.curve * Math.pow(t, spec.curvePow),
    });
  }
  out.push({
    y: spec.baseY + spec.blade + 0.03,
    rx: spec.width * 0.03,
    rz: spec.thick * 0.16,
    e: 1.7,
    cx: spec.curve,
  });
  return out;
}

/** 剑身：刃面 + 剑脊 + 血槽 + 折肩棱 */
function buildBlade(spec) {
  const g = part('blade');
  const forge = {
    scale: spec.forgeScale, glow: spec.glow, gain: spec.glowGain, fold: spec.fold,
    lit: spec.lit, litGain: spec.litGain, crackle: spec.crackle,
  };

  place(g, loft(bladeSections(spec), 10),
    forgedMetal(spec.tint, spec.rough, forge), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bladeBody');

  /* 剑脊：沿刃心的一条窄高光棱，提亮中轴 */
  place(g, loft([
    { y: spec.baseY + 0.004, rx: spec.width * 0.30, rz: spec.thick * 1.06, e: 1.4, cx: 0.001 },
    { y: spec.baseY + spec.blade * 0.62, rx: spec.width * 0.17, rz: spec.thick * 0.92, e: 1.4, cx: spec.curve * 0.4 },
  ], 6), forgedMetal(spec.edgeTint, 0.10, {
    scale: spec.forgeScale * 1.8, glow: spec.glow, gain: spec.glowGain * 0.6, fold: spec.fold,
    lit: spec.lit, litGain: spec.litGain * 1.4,
  }), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bladeRidge');

  /* 血槽：刃心一道发光凹槽，赤霄 / 龙渊靠它做出「一线赤光」 */
  if (spec.fuller) {
    place(g, loft([
      { y: spec.baseY + 0.012, rx: spec.width * 0.13, rz: spec.thick * 0.5, e: 1.3, cx: 0.002 },
      { y: spec.baseY + spec.blade * 0.30, rx: spec.width * 0.12, rz: spec.thick * 0.42, e: 1.3, cx: spec.curve * 0.12 },
      { y: spec.baseY + spec.blade * 0.66, rx: spec.width * 0.07, rz: spec.thick * 0.3, e: 1.3, cx: spec.curve * 0.4 },
    ], 8), forgedMetal(spec.fuller.color, 0.08, {
      scale: spec.forgeScale * 1.2, glow: spec.fuller.color, gain: spec.fuller.gain,
      fold: spec.fold, lit: spec.fuller.color, litGain: spec.fuller.gain,
    }), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bladeFuller');
  }

  /* 折肩：刃根两侧的尖角台阶，强化「棱刃」轮廓 */
  if (spec.shoulder) {
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: spec.baseY + 0.006, rx: spec.width * 0.16, rz: spec.thick * 0.5, e: 0.7 },
        { y: spec.baseY + 0.030, rx: spec.width * 0.10, rz: spec.thick * 0.36, e: 0.7 },
        { y: spec.baseY + 0.052, rx: spec.width * 0.03, rz: spec.thick * 0.16, e: 0.7 },
      ], 6, { capStart: true, capEnd: true }), forgedMetal(spec.edgeTint, 0.14, {
        scale: spec.forgeScale * 1.4, glow: spec.glow, gain: spec.glowGain * 0.5, fold: spec.fold,
        lit: spec.lit, litGain: spec.litGain,
      }), [side * spec.width * 1.02, 0, 0], [0, 0, side * 0.5], [1, 1, 1], 'bladeShoulder');
    }
  }
  return g;
}

/**
 * 护手：五种造型
 *   cross  素面十字（青锋）
 *   cloud  云头卷起（流云）
 *   gold   鎏金卷草 + 四尖芒（霜刃）
 *   wing   双翼后掠 + 中央宝晶（赤霄）
 *   dragon 龙首 + 龙角 + 卷须（龙渊）
 */
function buildGuard(spec) {
  const g = part('guard');
  const gy = guardY(spec);
  const forge = {
    scale: spec.forgeScale * 0.9, glow: spec.glow, gain: spec.glowGain * 0.8,
    fold: spec.fold, lit: spec.lit, litGain: spec.litGain * 0.25,
  };
  const mat = forgedMetal(spec.guard, 0.3, forge);
  const gold = metal(COLORS.gold, 0.26);
  const dark = metal(0x22262c, 0.34);

  /* 中央剑格：承刃的方台，压住剑身根部 */
  place(g, loft([
    { y: gy - 0.028, rx: 0.026, rz: 0.024, e: 0.86 },
    { y: gy + 0.002, rx: 0.036, rz: 0.031, e: 0.86 },
    { y: gy + 0.028, rx: 0.029, rz: 0.026, e: 0.9 },
  ], 12, { capStart: true, capEnd: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'guardCore');

  if (spec.guardStyle === 'cross') {
    /* 素面十字：一根横贯的扁担形护手 + 两端小圆头 */
    place(g, loft([
      { y: gy - 0.009, rx: 0.076, rz: 0.010, e: 0.9 },
      { y: gy + 0.011, rx: 0.076, rz: 0.010, e: 0.9 },
    ], 12, { capStart: true, capEnd: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'guardBar');
    for (const side of [-1, 1]) {
      place(g, new THREE.IcosahedronGeometry(0.011, 0),
        mat, [side * 0.074, gy + 0.001, 0], [0, 0, 0], [1, 1, 1], 'guardBarTip');
    }
  } else if (spec.guardStyle === 'cloud') {
    /* 云头：两片向外上卷的云朵，底下一道细横档 */
    place(g, loft([
      { y: gy - 0.006, rx: 0.060, rz: 0.009, e: 0.95 },
      { y: gy + 0.010, rx: 0.058, rz: 0.009, e: 0.95 },
    ], 10, { capStart: true, capEnd: true }), mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'guardBar');
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: gy - 0.006, rx: 0.015, rz: 0.011, e: 0.95 },
        { y: gy + 0.018, rx: 0.032, rz: 0.017, e: 0.95 },
        { y: gy + 0.044, rx: 0.021, rz: 0.012, e: 0.95 },
      ], 10, { capStart: true, capEnd: true }), mat,
      [side * 0.048, 0, 0], [0, 0, side * 0.6], [1, 1, 1], 'guardLobe');
      /* 云尾：小卷勾，让云头有个收势 */
      place(g, new THREE.TorusGeometry(0.017, 0.005, 6, 12, Math.PI * 1.45),
        mat, [side * 0.062, gy + 0.030, 0], [Math.PI / 2, 0, side * -0.5], [1, 1, 1], 'guardCurl');
    }
  } else if (spec.guardStyle === 'gold') {
    /* 鎏金卷草：外放的金色翼台 + 四支尖芒 + 两处卷草 */
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: gy - 0.020, rx: 0.020, rz: 0.014, e: 0.8 },
        { y: gy + 0.004, rx: 0.040, rz: 0.020, e: 0.8 },
        { y: gy + 0.030, rx: 0.016, rz: 0.012, e: 0.8 },
      ], 10, { capStart: true, capEnd: true }), gold,
      [side * 0.056, 0, 0], [0, 0, side * 0.42], [1, 1, 1], 'guardWing');
      place(g, new THREE.TorusGeometry(0.020, 0.0055, 6, 14, Math.PI * 1.6),
        gold, [side * 0.050, gy + 0.026, 0], [Math.PI / 2, 0, side * -0.35], [1, 1, 1], 'guardCurl');
      for (const [rot, len] of [[0.95, 0.052], [0.42, 0.040]]) {
        place(g, loft([
          { y: 0, rx: 0.007, rz: 0.006, e: 0.9 },
          { y: len, rx: 0.0016, rz: 0.0016, e: 0.9 },
        ], 6, { capStart: true, capEnd: true }), gold,
        [side * 0.078, gy + 0.006, 0], [0, 0, side * -rot], [1, 1, 1], 'guardProng');
      }
    }
  } else if (spec.guardStyle === 'wing') {
    /* 双翼：暗铁后掠翼 + 上挑尖芒 + 银色翼棱 */
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: gy - 0.016, rx: 0.014, rz: 0.011, e: 0.75 },
        { y: gy + 0.004, rx: 0.036, rz: 0.014, e: 0.75 },
        { y: gy + 0.026, rx: 0.010, rz: 0.008, e: 0.75 },
      ], 8, { capStart: true, capEnd: true }), mat,
      [side * 0.052, 0, 0], [0, 0, side * 0.34], [1, 1, 1], 'guardWing');
      place(g, loft([
        { y: 0, rx: 0.0055, rz: 0.0055, e: 0.9 },
        { y: 0.062, rx: 0.0012, rz: 0.0012, e: 0.9 },
      ], 6, { capStart: true, capEnd: true }), dark,
      [side * 0.060, gy + 0.014, 0], [0, 0, side * -1.05], [1, 1, 1], 'guardSpike');
      place(g, loft([
        { y: gy - 0.004, rx: 0.010, rz: 0.008, e: 0.9 },
        { y: gy + 0.012, rx: 0.0035, rz: 0.003, e: 0.9 },
      ], 6, { capStart: true, capEnd: true }), mat,
      [side * 0.030, gy + 0.030, 0], [0, 0, side * -0.55], [1, 1, 1], 'guardHorn');
    }
  } else {
    /* 龙首：金质兽首压刃根，两侧龙角外翻，卷须勾住剑身 */
    place(g, loft([
      { y: gy - 0.026, rx: 0.030, rz: 0.026, e: 0.9 },
      { y: gy + 0.002, rx: 0.048, rz: 0.034, e: 0.86 },
      { y: gy + 0.030, rx: 0.034, rz: 0.026, e: 0.9 },
      { y: gy + 0.050, rx: 0.016, rz: 0.014, e: 0.95 },
    ], 14, { capStart: true }), gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'guardHead');
    for (const side of [-1, 1]) {
      place(g, loft([
        { y: 0, rx: 0.009, rz: 0.008, e: 0.95 },
        { y: 0.036, rx: 0.006, rz: 0.005, e: 0.95 },
        { y: 0.070, rx: 0.0018, rz: 0.0018, e: 0.95 },
      ], 8, { capStart: true, capEnd: true }), gold,
      [side * 0.042, gy + 0.020, -0.004], [0, 0, side * -0.78], [1, 1, 1], 'guardHorn');
      place(g, new THREE.TorusGeometry(0.019, 0.005, 6, 14, Math.PI * 1.5),
        gold, [side * 0.046, gy + 0.004, 0.004], [Math.PI / 2, 0, side * -0.4], [1, 1, 1], 'guardCurl');
      place(g, loft([
        { y: 0, rx: 0.006, rz: 0.006, e: 0.9 },
        { y: 0.046, rx: 0.0015, rz: 0.0015, e: 0.9 },
      ], 6, { capStart: true, capEnd: true }), gold,
      [side * 0.072, gy - 0.006, 0], [0, 0, side * -0.9], [1, 1, 1], 'guardProng');
    }
  }
  return g;
}

/** 宝石：护手中央 1 枚 → 护手两侧 2 枚 → 剑脊 3 枚，按等级递进 */
function buildGems(spec) {
  const g = part('swordGems');
  if (!spec.gem) return g;
  const mat = glow(spec.gem.color, spec.gem.glowIntensity ?? 2.2);
  const shell = gem(spec.gem.color);
  const setting = forgedMetal(COLORS.goldDeep, 0.3, { scale: 34, lit: spec.gem.color, litGain: 0.35 });
  const gy = guardY(spec);
  const stone = (r) => new THREE.IcosahedronGeometry(r, 0);
  const facet = (r) => new THREE.IcosahedronGeometry(r * 1.32, 0);

  /* 宝石本体用自发光材质（图鉴的 Bloom 能吃到），外面再罩一层透明晶壳 */
  const jewel = (r, pos, name) => {
    place(g, stone(r), mat, pos, [0, 0, 0], [1, 1, 1], name);
    place(g, facet(r), shell, pos, [0, 0, 0], [1, 1, 1], name + 'Shell');
  };

  jewel(0.015, [0, gy + 0.002, 0.032], 'swordGemGuard');
  place(g, loft([
    { y: -0.005, rx: 0.019, rz: 0.019, e: 1.0 },
    { y: 0.005, rx: 0.019, rz: 0.019, e: 1.0 },
  ], 10), setting, [0, gy + 0.002, 0.028], [Math.PI / 2, 0, 0], [1, 1, 1], 'swordGemSetting');

  if (spec.gem.count >= 2) {
    for (const side of [-1, 1]) {
      jewel(0.009, [side * 0.044, gy + 0.020, 0.018], 'swordGemSide');
    }
  }
  if (spec.gem.count >= 3) {
    jewel(0.008, [spec.curve * 0.1, spec.baseY + spec.blade * 0.30, spec.thick * 0.9], 'swordGemRidge');
  }
  return g;
}

/** 剑柄：护手之下的一截握把 —— 柄身 + 柄箍 + 缠绳 + 平底尾端，不带任何瓶状配重 */
function buildGrip(spec) {
  const g = part('grip');
  const gy = guardY(spec);
  const top = gy - 0.018;
  const bottom = top - 0.128;

  /* 柄身：上粗下细的直筒，末端平收 */
  place(g, loft([
    { y: bottom, rx: 0.0124, rz: 0.0122, e: 0.94 },
    { y: bottom + 0.008, rx: 0.0146, rz: 0.0144, e: 0.94 },
    { y: top - 0.016, rx: 0.0154, rz: 0.0152, e: 0.94 },
    { y: top, rx: 0.0170, rz: 0.0166, e: 0.94 },
  ], 14, { capStart: true, capEnd: true }), leather(spec.cord, 0.74),
  [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gripBody');

  /* 柄箍：压在护手正下方，交代「格」与「柄」的分界 */
  place(g, loft([
    { y: top - 0.022, rx: 0.0184, rz: 0.0180, e: 0.94 },
    { y: top + 0.002, rx: 0.0188, rz: 0.0184, e: 0.94 },
  ], 14, { capStart: true, capEnd: true }), metal(spec.guard, 0.28),
  [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gripCollar');

  /* 缠绳：柄身中段四道细绳，做出握把的绕绳起伏 */
  for (let i = 0; i < 4; i++) {
    place(g, new THREE.TorusGeometry(0.0150 - i * 0.0002, 0.0022, 6, 14),
      silk(spec.wrap), [0, bottom + 0.024 + i * 0.024, 0], [Math.PI / 2, 0, 0], [1, 1, 1], 'gripWrap');
  }

  /* 尾端：一枚扁平小盖收住柄底，保持笔直，不鼓成球 */
  place(g, loft([
    { y: bottom - 0.010, rx: 0.0104, rz: 0.0102, e: 0.94 },
    { y: bottom + 0.002, rx: 0.0134, rz: 0.0132, e: 0.94 },
  ], 12, { capStart: true, capEnd: true }), metal(spec.guard, 0.32),
  [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gripEnd');

  return g;
}

/**
 * 构建一柄佩剑
 * @param {number} level 0..4
 */
export function buildWeapon(level, opt = {}) {
  const spec = WEAPONS[Math.max(0, Math.min(4, level))];
  const root = part('weapon-' + spec.id);

  root.add(buildBlade(spec));
  root.add(buildGuard(spec));
  root.add(buildGems(spec));
  root.add(buildGrip(spec));

  root.userData.spec = spec;
  if (opt.fx !== false) attachWeaponFx(root, spec.level);
  return root;
}

export function weaponMeta(level) {
  const spec = WEAPONS[Math.max(0, Math.min(4, level))];
  return {
    id: spec.id, level: spec.level, label: spec.label, desc: spec.desc,
    gems: spec.gem ? spec.gem.count : 0, gemColor: spec.gem ? spec.gem.color : 0,
    glow: spec.glow,
  };
}