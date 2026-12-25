/**
 * 资源组件库 · 服装
 * ------------------------------------------------------------
 * 每套服装 = 一个可独立挂载的 Group，内含：
 *   robe     外袍（放样 + 下摆褶皱）
 *   skirt    内摆（更短的一层，形成层次）
 *   collar   立领
 *   placket  交领斜襟（V 形布片）
 *   sash     腰带
 *   sashKnot 腰结
 *   shoulder 护肩（左右各一）
 *   hemTrim  下摆金边
 *
 * 只依赖 geometry.js 的放样工具与 materials.js 的共享材质，
 * 不读任何外部资源，可直接挂到任意人形骨架上做换装。
 */

import { loft, sheet, place, part } from './geometry.js';
import { cloth, silk, metal, COLORS } from './materials.js';

export const OUTFITS = {
  white: {
    label: '素白',
    desc: '粗布短衣：及膝短褐，窄袖无镶边，粗麻质感，最朴素的入门常服。',
    tier: 0,
    shape: { hem: 0.70, flare: 0.82, train: false, sleeve: 0.74, waistUp: 0.02, ribbon: false, cape: false, pauldron: false, band: 0.010 },
    fx: { glow: 0x000000, aura: 0, auraColor: 0xd8d2c2 },
    tone: {
      robe: COLORS.white, skirt: COLORS.whiteShade, inner: 0xeae5d8,
      sash: 0x3d4a56, trim: 0x8a7c62, pants: 0x2f3439, boots: COLORS.leather,
    },
    hemY: 0.70, pleat: 0.010, band: 0.010, shoulder: 'round',
  },
  jade: {
    label: '青玉',
    desc: '青玉长衫：下摆及小腿，素面镶边加垂带，布料开始有光泽。',
    tier: 1,
    shape: { hem: 0.48, flare: 0.92, train: false, sleeve: 0.86, waistUp: 0, ribbon: true, cape: false, pauldron: false, band: 0.016 },
    fx: { glow: 0x000000, aura: 0, auraColor: 0x9fe6cf },
    tone: {
      robe: COLORS.jade, skirt: COLORS.jadeShade, inner: 0xf2fbf6,
      sash: 0x4a7a68, trim: 0x2b4740, pants: 0x2b3833, boots: 0x223029,
    },
    hemY: 0.48, pleat: 0.018, band: 0.016, shoulder: 'round',
  },
  crimson: {
    label: '赤霞',
    desc: '赤霞长袍：下摆及踝并带后摆拖尾，宽袖配护肩，衣缘压暖色镶边。',
    tier: 2,
    shape: { hem: 0.30, flare: 1.02, train: true, sleeve: 1.00, waistUp: 0, ribbon: true, cape: false, pauldron: true, band: 0.024 },
    fx: { aura: 24, auraColor: 0xff9a68 },
    tone: {
      robe: COLORS.crimson, skirt: COLORS.crimsonShade, inner: 0xfff5f2,
      sash: 0x8e3830, trim: 0x4a201d, pants: 0x3a2725, boots: 0x2a1c1a,
    },
    hemY: 0.30, pleat: 0.017, band: 0.024, shoulder: 'blade',
  },
  ink: {
    label: '玄墨',
    desc: '玄墨大袍：及地拖尾加披风，宽袖护肩垂带齐全，寒色镶边与烟雾缭绕。',
    tier: 3,
    shape: { hem: 0.18, flare: 1.10, train: true, sleeve: 1.10, waistUp: 0, ribbon: true, cape: true, pauldron: true, band: 0.032 },
    fx: { aura: 40, auraColor: 0x9fc8ff },
    tone: {
      robe: COLORS.ink, skirt: COLORS.inkShade, inner: 0x59626f,
      sash: 0x1d222a, trim: 0x8c7442, pants: 0x1f242b, boots: 0x14171c,
    },
    hemY: 0.18, pleat: 0.014, band: 0.032, shoulder: 'blade',
  },
  gold: {
    label: '鎏金',
    desc: '鎏金礼服：及地大摆拖尾与双层披风，金边最宽，宝石与金色灵气环绕。',
    tier: 4,
    shape: { hem: 0.11, flare: 1.18, train: true, sleeve: 1.18, waistUp: 0, ribbon: true, cape: true, pauldron: true, band: 0.040 },
    fx: { aura: 58, auraColor: 0xffd98f },
    tone: {
      robe: 0xf4ecd9, skirt: 0xd8c9a6, inner: 0xfffaf0,
      sash: 0xb08843, trim: 0x574220, pants: 0x35301f, boots: 0x2d2617,
    },
    hemY: 0.11, pleat: 0.02, band: 0.040, shoulder: 'round',
  },
};

export const OUTFIT_IDS = Object.keys(OUTFITS);

/** 外袍截面：从下摆一路收放到肩，腰处收束，肩处外扩 */
function robeSections(m, cfg) {
  return [
    { y: cfg.hemY, rx: 0.255, rz: 0.205, e: 1.06, pleat: cfg.pleat, pf: 14 },
    { y: cfg.hemY + 0.16, rx: 0.238, rz: 0.192, e: 1.05, pleat: cfg.pleat * 0.8, pf: 14 },
    { y: m.knee, rx: 0.216, rz: 0.174, e: 1.04, pleat: cfg.pleat * 0.6, pf: 14 },
    { y: m.hip - 0.06, rx: 0.198, rz: 0.152, e: 1.02, pleat: cfg.pleat * 0.3, pf: 14 },
    { y: m.hip, rx: 0.196, rz: 0.150, e: 1.0 },
    { y: m.waist, rx: 0.172, rz: 0.130, e: 0.98 },
    { y: m.chest - 0.06, rx: 0.196, rz: 0.142, e: 0.94 },
    { y: m.chest + 0.06, rx: 0.206, rz: 0.146, e: 0.92 },
    { y: m.shoulder, rx: 0.198, rz: 0.134, e: 0.90 },
    { y: m.shoulder + 0.04, rx: 0.150, rz: 0.110, e: 0.95 },
  ];
}

/** 交领斜襟：两块布片在胸前叠成 V */
function buildPlacket(m, cfg, mat) {
  const g = part('placket');
  const top = m.shoulder + 0.02;
  const bottom = m.waist - 0.02;
  for (const side of [-1, 1]) {
    const geo = sheet(6, 10, (u, v) => {
      const y = top - (top - bottom) * v;
      const w = 0.03 + 0.075 * v;
      const x = side * (0.055 + 0.115 * v);
      const z = 0.118 + 0.05 * v - 0.02 * Math.pow(v, 3) + (1 - u) * 0.012;
      return [x + side * (u - 0.5) * w * 2, y, z + (u - 0.5) * 0.01];
    });
    place(g, geo, mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'lapel' + (side > 0 ? 'R' : 'L'));
  }
  return g;
}

/** 腰带：环形放样 + 结 */
function buildSash(m, cfg) {
  const g = part('sash');
  const t = cfg.tone;
  const ring = loft([
    { y: m.waist - 0.055, rx: 0.176, rz: 0.134, e: 0.98 },
    { y: m.waist - 0.030, rx: 0.184, rz: 0.140, e: 0.98 },
    { y: m.waist + 0.030, rx: 0.184, rz: 0.140, e: 0.98 },
    { y: m.waist + 0.055, rx: 0.174, rz: 0.132, e: 0.98 },
  ], 20);
  place(g, ring, silk(t.sash), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'sashRing');

  const knot = loft([
    { y: m.waist - 0.045, rx: 0.034, rz: 0.026, e: 1.0 },
    { y: m.waist, rx: 0.046, rz: 0.034, e: 1.0 },
    { y: m.waist + 0.045, rx: 0.034, rz: 0.026, e: 1.0 },
  ], 12, { capStart: true, capEnd: true });
  place(g, knot, silk(t.sash), [0, 0, 0.142], [0, 0, 0], [1, 1, 1], 'knot');

  const buckle = loft([
    { y: m.waist - 0.030, rx: 0.030, rz: 0.012, e: 0.9 },
    { y: m.waist + 0.030, rx: 0.030, rz: 0.012, e: 0.9 },
  ], 12, { capStart: true, capEnd: true });
  place(g, buckle, metal(t.trim), [0, 0, 0.166], [0, 0, 0], [1, 1, 1], 'buckle');

  const tail = sheet(4, 8, (u, v) => {
    const y = m.waist - 0.02 - 0.22 * v;
    const x = (u - 0.5) * 0.05 + Math.sin(v * 2.4) * 0.012;
    return [x, y, 0.146 - 0.012 * v + (u - 0.5) * 0.008];
  });
  place(g, tail, silk(t.sash), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'tail');
  return g;
}

/** 护肩：左右各一，round = 圆包肩，blade = 带棱的甲片肩 */
function buildShoulder(m, cfg) {
  const g = part('shoulder');
  const t = cfg.tone;
  for (const side of [-1, 1]) {
    const x = side * (m.shoulderX - 0.004);
    const sections = cfg.shoulder === 'blade'
      ? [
          { y: m.shoulder - 0.062, rx: 0.098, rz: 0.080, e: 0.86 },
          { y: m.shoulder - 0.015, rx: 0.112, rz: 0.092, e: 0.84 },
          { y: m.shoulder + 0.030, rx: 0.092, rz: 0.074, e: 0.88 },
          { y: m.shoulder + 0.050, rx: 0.062, rz: 0.052, e: 0.94 },
        ]
      : [
          { y: m.shoulder - 0.068, rx: 0.090, rz: 0.078, e: 0.96 },
          { y: m.shoulder - 0.020, rx: 0.104, rz: 0.090, e: 0.96 },
          { y: m.shoulder + 0.024, rx: 0.090, rz: 0.076, e: 0.98 },
          { y: m.shoulder + 0.046, rx: 0.060, rz: 0.052, e: 1.0 },
        ];
    place(g, loft(sections, 14), cfg.shoulder === 'blade' ? metal(t.trim, 0.36) : cloth(t.robe), [x, 0, 0], [0, 0, side * -0.2], [1, 1, 1], 'pad' + (side > 0 ? 'R' : 'L'));
  }
  return g;
}

/**
 * 构建一套服装
 * @param {string} id    服装 id（white/jade/crimson/ink/gold）
 * @param {object} m     人体尺寸（由 characters.js 传入）
 */
export function buildOutfit(id, m) {
  const cfg = OUTFITS[id] || OUTFITS.white;
  const t = cfg.tone;
  const root = part('outfit-' + id);

  const robe = part('robe', root);
  place(robe, loft(robeSections(m, cfg), 26, { capStart: false }), cloth(t.robe), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'robeBody');

  const skirt = part('skirt', root);
  place(skirt, loft([
    { y: cfg.hemY + 0.03, rx: 0.238, rz: 0.194, e: 1.06, pleat: cfg.pleat * 1.2, pf: 12 },
    { y: m.knee, rx: 0.198, rz: 0.162, e: 1.04, pleat: cfg.pleat * 0.7, pf: 12 },
    { y: m.waist - 0.02, rx: 0.160, rz: 0.124, e: 1.0 },
  ], 30), cloth(t.skirt), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'skirtBody');

  const collar = part('collar', root);
  place(collar, loft([
    { y: m.neck - 0.045, rx: 0.086, rz: 0.078, e: 1.0 },
    { y: m.neck + 0.020, rx: 0.078, rz: 0.070, e: 1.0 },
    { y: m.neck + 0.060, rx: 0.070, rz: 0.062, e: 1.0 },
  ], 16), cloth(t.inner), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'collarRing');

  root.add(buildPlacket(m, cfg, cloth(t.inner)));
  root.add(buildSash(m, cfg));
  root.add(buildShoulder(m, cfg));

  const trim = part('hemTrim', root);
  place(trim, loft([
    { y: cfg.hemY - 0.006, rx: 0.262, rz: 0.212, e: 1.06, pleat: cfg.pleat, pf: 14 },
    { y: cfg.hemY + cfg.band, rx: 0.258, rz: 0.208, e: 1.06, pleat: cfg.pleat * 0.9, pf: 14 },
  ], 26), metal(t.trim, 0.38), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hemBand');

  return root;
}

/** 服装条目的图鉴元数据 */
export function outfitMeta(id) {
  const cfg = OUTFITS[id] || OUTFITS.white;
  return { id, label: cfg.label, desc: cfg.desc, tier: cfg.tier };
}