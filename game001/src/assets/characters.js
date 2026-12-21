/**
 * 资源组件库 · 角色
 * ------------------------------------------------------------
 * 程序化生成的古风武侠人物，零外部资源、无骨骼权重（静态 T-pose 造型）。
 *
 * 每个角色按部件拆成独立 Group，便于后续换装 / 绑骨：
 *   body      躯干
 *   head      头颅（含五官）
 *   hair      发罩 + 束发
 *   crown     发冠
 *   armL/armR  上臂（T-pose 水平展开）
 *   handL/handR
 *   legL/legR
 *   bootL/bootR
 *   outfit    由 outfits.js 注入
 *   weapon    由 weapons.js 注入
 *
 * buildMannequin() 只出裸身人台，供图鉴单独预览服装。
 */

import { loft, sculpt, place, part } from './geometry.js';
import { skin, hair as hairMat, cloth, metal, leather, COLORS } from './materials.js';
import { buildOutfit } from './outfits.js';
import { buildWeapon } from './weapons.js';

/** 男性标准体型（米），身高约 1.80 */
export const MEASURE = {
  foot: 0.0, ankle: 0.09, knee: 0.46, hip: 0.92, waist: 1.08,
  chest: 1.32, shoulder: 1.46, neck: 1.52, chin: 1.58, headC: 1.68, top: 1.86,
  legX: 0.082, shoulderX: 0.195, armLen: 0.60, armR: 0.052,
  headR: 0.104, hipRx: 0.150, chestRx: 0.180,
  brow: 1.672, hairline: 1.716, eyeY: 1.668,
};

const VARIANTS = {
  male: {},
  female: {
    hip: 0.88, waist: 1.03, chest: 1.26, shoulder: 1.38, neck: 1.45, chin: 1.51,
    headC: 1.60, top: 1.78, legX: 0.070, shoulderX: 0.168, armLen: 0.53, armR: 0.044,
    headR: 0.092, hipRx: 0.136, chestRx: 0.150, brow: 1.588, hairline: 1.640, eyeY: 1.584,
  },
  heavy: {
    hip: 0.94, waist: 1.10, chest: 1.34, shoulder: 1.48, neck: 1.545, chin: 1.60,
    headC: 1.70, top: 1.88, legX: 0.098, shoulderX: 0.222, armLen: 0.63, armR: 0.060,
    headR: 0.110, hipRx: 0.168, chestRx: 0.198, brow: 1.692, hairline: 1.738, eyeY: 1.688,
  },
  slim: {
    hip: 0.94, waist: 1.12, chest: 1.36, shoulder: 1.50, neck: 1.56, chin: 1.62,
    headC: 1.72, top: 1.92, legX: 0.074, shoulderX: 0.180, armLen: 0.65, armR: 0.048,
    headR: 0.100, hipRx: 0.138, chestRx: 0.166, brow: 1.712, hairline: 1.756, eyeY: 1.708,
  },
};

export const CHARACTERS = {
  swordsman: {
    label: '侠客 · 男', variant: 'male', outfit: 'white', weapon: 0,
    hairColor: COLORS.hair, skinColor: COLORS.skin,
    desc: '标准男性侠客，T-pose 造型，白袍金边，用于主角与图鉴基准对比。',
  },
  swordlady: {
    label: '侠女 · 女', variant: 'female', outfit: 'crimson', weapon: 1,
    hairColor: 0x1a1620, skinColor: 0xe2b795,
    desc: '女性侠客，肩窄腰细，赤霞长袍，用于校验同一套服装在女体上的贴合。',
  },
  soldier: {
    label: '敌兵 · 甲', variant: 'heavy', outfit: 'ink', weapon: 2,
    hairColor: 0x121016, skinColor: 0xc99a72,
    desc: '体格厚重的敌方甲兵，玄墨袍，用于战场杂兵与碰撞体参考。',
  },
  elder: {
    label: '宗师 · 老', variant: 'slim', outfit: 'gold', weapon: 4,
    hairColor: 0xdad6cf, skinColor: 0xd7b294,
    desc: '身形清瘦的宗师，白发金袍，用于校验高体型与白发材质。',
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS);

function measureFor(variant) {
  return Object.assign({}, MEASURE, VARIANTS[variant] || {});
}

/** 躯干截面：腰收、胸阔、肩外扩 */
function torsoSections(m) {
  return [
    { y: m.hip - 0.04, rx: m.hipRx * 0.98, rz: 0.112, e: 0.98 },
    { y: m.hip + 0.06, rx: m.hipRx * 0.96, rz: 0.108, e: 0.96 },
    { y: m.waist - 0.06, rx: m.hipRx * 0.92, rz: 0.104, e: 0.94 },
    { y: m.waist, rx: m.hipRx * 0.94, rz: 0.106, e: 0.92 },
    { y: m.chest - 0.08, rx: m.chestRx * 0.94, rz: 0.120, e: 0.90 },
    { y: m.chest, rx: m.chestRx, rz: 0.124, e: 0.90 },
    { y: m.shoulder - 0.05, rx: m.chestRx * 1.02, rz: 0.122, e: 0.92 },
    { y: m.shoulder, rx: m.chestRx * 0.84, rz: 0.108, e: 0.95 },
  ];
}

function headSections(m) {
  const c = m.chin;
  return [
    { y: c, rx: m.headR * 0.46, rz: m.headR * 0.52, e: 1.0 },
    { y: c + 0.030, rx: m.headR * 0.68, rz: m.headR * 0.78, e: 1.02 },
    { y: c + 0.070, rx: m.headR * 0.88, rz: m.headR * 0.96, e: 1.0 },
    { y: c + 0.110, rx: m.headR * 0.98, rz: m.headR * 1.02, e: 0.98 },
    { y: c + 0.150, rx: m.headR * 0.96, rz: m.headR * 0.98, e: 1.0 },
    { y: c + 0.190, rx: m.headR * 0.84, rz: m.headR * 0.86, e: 1.02 },
    { y: c + 0.230, rx: m.headR * 0.46, rz: m.headR * 0.48, e: 1.05 },
  ];
}

/** 头部：削平脸颊、压出眉骨与下颌角 */
function buildHead(m, tone) {
  const g = part('head');
  const geo = loft(headSections(m), 20, { capStart: true, capEnd: true });
  sculpt(geo, (v) => {
    const yr = v.y - m.chin;
    if (v.z > 0) {
      const front = v.z / (m.headR * 1.05);
      if (yr > 0.09 && yr < 0.17) {
        const k = Math.max(0, 1 - Math.abs(yr - 0.135) / 0.045);
        v.z += k * 0.008 * front;
      }
      if (yr > 0.02 && yr < 0.07) {
        const k = Math.max(0, 1 - Math.abs(yr - 0.045) / 0.03);
        v.x *= 1 - k * 0.10 * front;
      }
    }
    if (yr > 0.03 && yr < 0.09) {
      const k = Math.max(0, 1 - Math.abs(yr - 0.06) / 0.035);
      v.x += Math.sign(v.x) * k * 0.006;
    }
  });
  place(g, geo, skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'skull');

  const eyeZ = m.headR * 0.90;
  for (const side of [-1, 1]) {
    place(g, loft([
      { y: m.eyeY - 0.010, rx: 0.021, rz: 0.007, e: 1.1 },
      { y: m.eyeY, rx: 0.024, rz: 0.008, e: 1.1 },
      { y: m.eyeY + 0.010, rx: 0.018, rz: 0.006, e: 1.1 },
    ], 10), skin(COLORS.eye), [side * 0.040, 0, eyeZ * 0.96], [0, 0, 0], [1, 1, 1], 'eye');
    place(g, loft([
      { y: m.brow + 0.008, rx: 0.026, rz: 0.006, e: 0.9 },
      { y: m.brow + 0.020, rx: 0.028, rz: 0.006, e: 0.9 },
    ], 8), hairMat(tone.hair), [side * 0.042, 0, eyeZ * 0.97], [0, 0, side * 0.12], [1, 1, 1], 'brow');
    place(g, loft([
      { y: m.chin + 0.078, rx: 0.014, rz: 0.012, e: 1.0 },
      { y: m.chin + 0.092, rx: 0.018, rz: 0.010, e: 1.0 },
    ], 8, { capStart: true, capEnd: true }), skin(tone.skin), [side * m.headR * 0.94, 0, -0.004], [0, 0, 0], [1, 1, 1], 'ear');
  }

  const noseZ = m.headR * 0.86;
  place(g, loft([
    { y: m.chin + 0.088, rx: 0.014, rz: 0.016, e: 1.0, cz: noseZ },
    { y: m.chin + 0.060, rx: 0.017, rz: 0.020, e: 1.0, cz: noseZ + 0.006 },
    { y: m.chin + 0.042, rx: 0.021, rz: 0.026, e: 1.0, cz: noseZ + 0.012 },
  ], 8, { capStart: true, capEnd: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'nose');

  place(g, loft([
    { y: m.chin + 0.036, rx: 0.024, rz: 0.008, e: 0.9, cz: noseZ + 0.004 },
    { y: m.chin + 0.046, rx: 0.026, rz: 0.008, e: 0.9, cz: noseZ + 0.006 },
  ], 10), skin(COLORS.lip), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'lip');
  return g;
}

/** 发罩：贴颅骨，前额按发际线收进颅面 */
function buildHair(m, tone) {
  const g = part('hair');
  const R = m.headR;
  const geo = loft([
    { y: m.chin + 0.145, rx: R * 1.00, rz: R * 1.02, e: 1.0 },
    { y: m.chin + 0.185, rx: R * 1.04, rz: R * 1.06, e: 1.0 },
    { y: m.chin + 0.225, rx: R * 1.02, rz: R * 1.04, e: 1.0 },
    { y: m.chin + 0.262, rx: R * 0.86, rz: R * 0.88, e: 1.0 },
    { y: m.chin + 0.292, rx: R * 0.44, rz: R * 0.46, e: 1.0 },
  ], 20, { capEnd: true });

  sculpt(geo, (v) => {
    if (v.z > 0.004 && v.y < m.hairline) {
      const t = Math.min(1, (m.hairline - v.y) / 0.045);
      const k = 1 - 0.30 * t;
      v.x *= k;
      v.z *= k;
    }
    if (v.y > m.chin + 0.20) {
      const t = Math.min(1, (v.y - (m.chin + 0.20)) / 0.10);
      v.z -= t * 0.010;
    }
  });
  place(g, geo, hairMat(tone.hair), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairCap');

  place(g, loft([
    { y: m.chin + 0.300, rx: R * 0.30, rz: R * 0.30, e: 1.0 },
    { y: m.chin + 0.340, rx: R * 0.26, rz: R * 0.26, e: 1.0 },
    { y: m.chin + 0.380, rx: R * 0.18, rz: R * 0.18, e: 1.0 },
  ], 12, { capStart: true }), hairMat(tone.hair), [0, 0, -R * 0.10], [0, 0, 0], [1, 1, 1], 'topKnot');

  const crown = part('crown');
  place(crown, loft([
    { y: m.chin + 0.318, rx: R * 0.32, rz: R * 0.32, e: 1.0 },
    { y: m.chin + 0.338, rx: R * 0.33, rz: R * 0.33, e: 1.0 },
  ], 12), metal(tone.crown || COLORS.gold, 0.32), [0, 0, -R * 0.10], [0, 0, 0], [1, 1, 1], 'crownBand');
  return { hair: g, crown };
}

/** T-pose 手臂：竖直放样后绕 Z 旋转 90° 摆平 */
function buildArm(m, tone, side) {
  const g = part(side > 0 ? 'armR' : 'armL');
  const r = m.armR;
  const geo = loft([
    { y: 0.00, rx: r * 1.06, rz: r * 1.02, e: 1.0 },
    { y: 0.10, rx: r * 1.02, rz: r * 0.98, e: 1.0 },
    { y: 0.26, rx: r * 0.90, rz: r * 0.86, e: 1.0 },
    { y: 0.32, rx: r * 0.84, rz: r * 0.80, e: 1.0 },
    { y: 0.46, rx: r * 0.78, rz: r * 0.74, e: 1.0 },
    { y: m.armLen, rx: r * 0.62, rz: r * 0.60, e: 1.0 },
  ], 12, { capStart: true });
  place(g, geo, cloth(tone.sleeve, 0.84), [0, 0, 0], [0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2], [1, 1, 1], 'armBody');
  g.position.set(side * m.shoulderX, m.shoulder, 0);
  return g;
}

function buildHand(m, tone, side) {
  const g = part(side > 0 ? 'handR' : 'handL');
  place(g, loft([
    { y: -0.010, rx: 0.030, rz: 0.022, e: 0.72 },
    { y: 0.030, rx: 0.034, rz: 0.024, e: 0.72 },
    { y: 0.075, rx: 0.026, rz: 0.020, e: 0.80 },
  ], 10, { capStart: true, capEnd: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'handBody');
  g.position.set(side * (m.shoulderX + m.armLen - 0.02), m.shoulder, 0);
  g.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  return g;
}

function buildLeg(m, tone, side) {
  const g = part(side > 0 ? 'legR' : 'legL');
  place(g, loft([
    { y: m.ankle, rx: 0.048, rz: 0.050, e: 1.0 },
    { y: 0.24, rx: 0.060, rz: 0.062, e: 1.0 },
    { y: m.knee, rx: 0.068, rz: 0.072, e: 1.0 },
    { y: 0.70, rx: 0.080, rz: 0.086, e: 1.0 },
    { y: m.hip - 0.02, rx: 0.088, rz: 0.094, e: 1.0 },
  ], 12, { capStart: true }), cloth(tone.pants, 0.82), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'legBody');
  g.position.set(side * m.legX, 0, 0);
  return g;
}

function buildBoot(m, tone, side) {
  const g = part(side > 0 ? 'bootR' : 'bootL');
  place(g, loft([
    { y: 0.00, rx: 0.058, rz: 0.078, e: 0.72, cz: 0.016 },
    { y: 0.030, rx: 0.062, rz: 0.080, e: 0.74, cz: 0.014 },
    { y: 0.150, rx: 0.058, rz: 0.062, e: 0.86, cz: 0.004 },
    { y: 0.270, rx: 0.056, rz: 0.058, e: 0.90 },
    { y: 0.300, rx: 0.064, rz: 0.066, e: 0.92 },
  ], 12, { capStart: true }), leather(tone.boots, 0.58), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bootBody');
  g.position.set(side * m.legX, 0, 0);
  return g;
}

/**
 * 人台：只出裸身 + 中性内衣，供图鉴单独预览服装
 */
export function buildMannequin(variant = 'male') {
  const m = measureFor(variant);
  const tone = { skin: COLORS.skin, hair: COLORS.hair, sleeve: 0xd9d3c4, pants: 0x33383d, boots: 0x2a2521 };
  const root = part('mannequin');

  const body = part('body', root);
  place(body, loft(torsoSections(m), 18, { capStart: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'torso');
  place(body, loft([
    { y: m.shoulder - 0.02, rx: 0.052, rz: 0.050, e: 1.0 },
    { y: m.neck, rx: 0.048, rz: 0.046, e: 1.0 },
    { y: m.chin + 0.010, rx: 0.044, rz: 0.042, e: 1.0 },
  ], 12), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'neck');

  root.add(buildHead(m, tone));
  const h = buildHair(m, tone);
  root.add(h.hair);
  root.add(h.crown);
  root.add(buildArm(m, tone, 1));
  root.add(buildArm(m, tone, -1));
  root.add(buildHand(m, tone, 1));
  root.add(buildHand(m, tone, -1));
  root.add(buildLeg(m, tone, 1));
  root.add(buildLeg(m, tone, -1));
  root.add(buildBoot(m, tone, 1));
  root.add(buildBoot(m, tone, -1));

  root.userData.measure = m;
  return root;
}

/**
 * 生成一个完整角色（裸身 + 服装 + 兵器）
 * @param {string} id CHARACTERS 的键
 * @param {object} [opt] { outfit, weapon } 覆盖默认配置
 */
export function buildCharacter(id, opt = {}) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  const m = measureFor(cfg.variant);
  const outfitId = opt.outfit || cfg.outfit;
  const weaponLv = opt.weapon === undefined ? cfg.weapon : opt.weapon;

  const tone = {
    skin: cfg.skinColor,
    hair: cfg.hairColor,
    crown: cfg.variant === 'slim' ? COLORS.gold : COLORS.goldDeep,
    sleeve: 0xe6e1d4,
    pants: 0x2f3439,
    boots: COLORS.leather,
  };

  const root = part('character-' + id);

  const body = part('body', root);
  place(body, loft(torsoSections(m), 18, { capStart: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'torso');
  place(body, loft([
    { y: m.shoulder - 0.02, rx: 0.052, rz: 0.050, e: 1.0 },
    { y: m.neck, rx: 0.048, rz: 0.046, e: 1.0 },
    { y: m.chin + 0.010, rx: 0.044, rz: 0.042, e: 1.0 },
  ], 12), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'neck');

  root.add(buildHead(m, tone));
  const h = buildHair(m, tone);
  root.add(h.hair);
  root.add(h.crown);
  root.add(buildArm(m, tone, 1));
  root.add(buildArm(m, tone, -1));
  root.add(buildHand(m, tone, 1));
  root.add(buildHand(m, tone, -1));
  root.add(buildLeg(m, tone, 1));
  root.add(buildLeg(m, tone, -1));
  root.add(buildBoot(m, tone, 1));
  root.add(buildBoot(m, tone, -1));

  root.add(buildOutfit(outfitId, m));

  const weapon = part('weaponMount', root);
  weapon.position.set(m.shoulderX + 0.02, m.hip + 0.05, -0.16);
  weapon.rotation.set(0, 0, -0.35);
  weapon.add(buildWeapon(weaponLv));

  root.userData.measure = m;
  root.userData.characterId = id;
  return root;
}

export function characterMeta(id) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  return { id, label: cfg.label, desc: cfg.desc, outfit: cfg.outfit, weapon: cfg.weapon, variant: cfg.variant };
}