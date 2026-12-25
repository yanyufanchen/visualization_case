/**
 * 资源组件库 · 角色
 * ------------------------------------------------------------
 * 程序化生成的古风武侠人物，零外部资源、无外部贴图，
 * 由 rig.js 自动蒙皮后即可用骨架姿态驱动。
 *
 * 每个角色按部件拆成独立 Group，便于后续换装 / 绑骨：
 *   body      躯干
 *   head      颅骨 / face 五官（双眼、眉、耳、鼻、唇）
 *   hair      发罩 + 该角色专属发型（高马尾 / 短髻），长尾多层发缕便于摆动
 *   handL/handR
 *   legL/legR
 *   bootL/bootR        缠带尖头长靴
 *   outfit    多层服装：内袍 / 外袍（前开襟 + 尖角下摆）/ 后摆拖尾 /
 *             宽袖 + 窄内袖 / 腰封 + 垂带 / 立领 / 披风 / 护肩，
 *             华丽度由 OUTFITS 的 tier 决定（粗布短衣 → 鎏金大摆）
 *   aura      高阶服装的流光与灵气粒子（见 particles.js）
 *
 * 两种角色各有独立的 MODELS 规格（发型、裙摆外扩、袖宽、
 * 腰线、拖尾、披风、护肩）；服装剪裁以 OUTFITS 的 shape 为准。
 *
 * buildMannequin() 只出裸身人台（含五官），供调试与贴合校验。
 * buildOutfitPreview() 只出服装外形，图鉴里单独校验剪裁。
 * buildHeroDress()     五官 + 发型 + 长靴 + 外袍，可挂到任意人形骨架。
 * buildCharacter()     裸身 + 全套服装（角色不再佩剑，兵器单独在图鉴展出）。
 */

import * as THREE from 'three';
import { loft, openLoft, sculpt, place, part, TAU } from './geometry.js';
import {
  skin, hair as hairMat, cloth, silk, metal, leather, gem, COLORS,
} from './materials.js';
import { OUTFITS } from './outfits.js';
import { createAura } from './particles.js';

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

/**
 * 模型规格：两种角色各用一套独立外观
 * ------------------------------------------------------------
 * hair    发型：long 飘逸长发 / ponytail 高马尾 / topknot 束髻发冠
 * hat     头饰：kasa 斗笠 / null 无
 * robe    服装基准剪裁（下摆高度 hem、裙摆外扩 flare、后摆拖尾 train、
 *         袖宽 sleeve、腰线上移 waistUp、飘带 ribbon、披风 cape、护肩 pauldron），
 *         实际剪裁以 OUTFITS[id].shape 为准，这里只作为兜底默认值。
 */
const MODELS = {
  ranger: {
    hair: 'long',
    hat: 'kasa',
    robe: { hem: 0.70, flare: 0.82, train: false, sleeve: 0.74, waistUp: 0.02, ribbon: false, cape: false, pauldron: false },
  },
  guard: {
    hair: 'topknot',
    hat: null,
    robe: { hem: 0.31, flare: 0.92, train: false, sleeve: 0.92, waistUp: 0, ribbon: false, cape: false, pauldron: true },
  },
};

export const CHARACTERS = {
  swordsman: {
    label: '侠客 · 男', variant: 'male', model: 'ranger', outfit: 'white',
    hairColor: COLORS.hair, skinColor: COLORS.skin,
    desc: '斗笠长发的男侠客，粗布短衣起家，随服装等级逐级换成长袍、大摆与披风。',
  },
  soldier: {
    label: '敌兵 · 甲', variant: 'heavy', model: 'guard', outfit: 'ink',
    hairColor: 0x121016, skinColor: 0xc99a72,
    /* 沿用原造型：玄墨袍及小腿，不挂拖尾 / 披风 / 垂带，也不带灵气 */
    robe: { hem: 0.31, flare: 0.92, train: false, sleeve: 0.92, ribbon: false, cape: false, pauldron: true, tier: 0, aura: 0 },
    desc: '体格厚重的敌方甲兵，束髻发冠配玄墨袍，沿用原有造型。',
  },
};

/** 取某角色的模型规格（缺省回落到侠客） */
export function modelOf(id) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  return MODELS[cfg.model] || MODELS.ranger;
}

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
  return g;
}

/**
 * 五官：双眼 / 眉 / 耳 / 鼻 / 唇
 * 全部以 eyeY 定位，因此既能贴程序化颅骨，也能单独挂到外部基准头模
 */
export function buildFace(m, tone) {
  const g = part('face');
  const eyeZ = m.faceZ ?? m.headR * 0.90;
  const noseZ = m.noseZ ?? m.headR * 0.86;
  const earX = m.earX ?? m.headR * 0.94;
  const lipY = m.eyeY - (m.lipDrop ?? 0.052);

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
    if (m.faceEars === false) continue;
    place(g, loft([
      { y: m.eyeY - 0.010, rx: 0.014, rz: 0.012, e: 1.0 },
      { y: m.eyeY + 0.004, rx: 0.018, rz: 0.010, e: 1.0 },
    ], 8, { capStart: true, capEnd: true }), skin(tone.skin), [side * earX, 0, -0.004], [0, 0, 0], [1, 1, 1], 'ear');
  }

  place(g, loft([
    { y: m.eyeY, rx: 0.014, rz: 0.016, e: 1.0, cz: noseZ },
    { y: m.eyeY - 0.028, rx: 0.017, rz: 0.020, e: 1.0, cz: noseZ + 0.006 },
    { y: m.eyeY - 0.046, rx: 0.021, rz: 0.026, e: 1.0, cz: noseZ + 0.012 },
  ], 8, { capStart: true, capEnd: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'nose');

  place(g, loft([
    { y: lipY, rx: 0.024, rz: 0.008, e: 0.9, cz: noseZ + 0.004 },
    { y: lipY + 0.010, rx: 0.026, rz: 0.008, e: 0.9, cz: noseZ + 0.006 },
  ], 10), skin(COLORS.lip), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'lip');
  return g;
}

/** 发罩：贴颅骨，前额按发际线收进颅面（四种发型共用这层底发） */
function buildHairCap(m, tone) {
  const g = part('hair');
  const R = m.headR;
  const RX = m.hairRx ?? R * 1.00;
  const RZ = m.hairRz ?? R * 1.02;
  const CZ = m.hairCz ?? 0;
  const drop = m.hairDrop ?? 0.145;
  const span = m.hairSpan ?? 0.147;
  const at = (t) => m.chin + drop + span * t;
  const geo = loft([
    { y: at(0.000), rx: RX * 1.00, rz: RZ * 1.00, e: 1.0, cz: CZ },
    { y: at(0.272), rx: RX * 1.04, rz: RZ * 1.04, e: 1.0, cz: CZ },
    { y: at(0.544), rx: RX * 1.02, rz: RZ * 1.02, e: 1.0, cz: CZ },
    { y: at(0.796), rx: RX * 0.86, rz: RZ * 0.86, e: 1.0, cz: CZ },
    { y: at(1.000), rx: RX * 0.44, rz: RZ * 0.45, e: 1.0, cz: CZ },
  ], 20, { capEnd: true });

  const yCut = at(0.374);
  sculpt(geo, (v) => {
    if (v.z > CZ + 0.004 && v.y < m.hairline) {
      const t = Math.min(1, (m.hairline - v.y) / 0.045);
      const k = 1 - 0.30 * t;
      v.x *= k;
      v.z = CZ + (v.z - CZ) * k;
    }
    if (v.y > yCut) {
      const t = Math.min(1, (v.y - yCut) / 0.10);
      v.z -= t * 0.010;
    }
  });
  place(g, geo, hairMat(tone.hair), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairCap');
  return g;
}

/** 高马尾：束发环 + 后脑起垂到腰际的长马尾，多层发缕带 S 形，增加飘逸感 */
function buildPonytail(m, tone) {
  const g = part('ponytail');
  const R = m.headR;
  const CZ = m.hairCz ?? 0;
  const HB = m.hairRz ?? R * 1.02;
  place(g, loft([
    { y: m.chin + 0.222, rx: R * 0.30, rz: R * 0.28, e: 1.0, cz: CZ - HB * 0.70 },
    { y: m.chin + 0.242, rx: R * 0.35, rz: R * 0.33, e: 1.0, cz: CZ - HB * 0.76 },
  ], 12), hairMat(tone.hair), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairTie');

  /* 主发缕：先向后甩再回摆，末端收成细梢垂到腰际 */
  place(g, loft([
    { y: m.chin + 0.232, rx: R * 0.27, rz: R * 0.24, e: 1.0, cz: CZ - HB * 0.80 },
    { y: m.chin + 0.120, rx: R * 0.32, rz: R * 0.26, e: 1.0, cz: CZ - HB * 1.00 },
    { y: m.chin - 0.020, rx: R * 0.34, rz: R * 0.22, e: 1.0, cz: CZ - HB * 1.12 },
    { y: m.chin - 0.200, rx: R * 0.30, rz: R * 0.17, e: 1.0, cz: CZ - HB * 1.02 },
    { y: m.chin - 0.400, rx: R * 0.22, rz: R * 0.12, e: 1.0, cz: CZ - HB * 0.86 },
    { y: m.chin - 0.560, rx: R * 0.12, rz: R * 0.07, e: 1.0, cz: CZ - HB * 0.78 },
    { y: m.chin - 0.660, rx: R * 0.04, rz: R * 0.03, e: 1.0, cz: CZ - HB * 0.70 },
  ], 14, { capStart: true }), hairMat(tone.hair), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'ponytailTail');

  /* 两侧细发缕：与主发缕错开相位，走动时自然分离 */
  for (const side of [-1, 1]) {
    place(g, loft([
      { y: m.chin + 0.190, rx: R * 0.10, rz: R * 0.08, e: 1.0, cz: CZ - HB * 0.74 },
      { y: m.chin + 0.040, rx: R * 0.12, rz: R * 0.07, e: 1.0, cz: CZ - HB * 0.94 },
      { y: m.chin - 0.140, rx: R * 0.10, rz: R * 0.06, e: 1.0, cz: CZ - HB * 0.92 },
      { y: m.chin - 0.300, rx: R * 0.05, rz: R * 0.04, e: 1.0, cz: CZ - HB * 0.80 },
    ], 8, { capStart: true }), hairMat(tone.hair),
    [side * R * 0.26, 0, 0], [0, 0, 0], [1, 1, 1], 'ponytailWisp');
  }

  /* 额前鬓发：两缕垂到眉梢，风吹时先动 */
  for (const side of [-1, 1]) {
    place(g, loft([
      { y: m.brow + 0.048, rx: R * 0.075, rz: R * 0.035, e: 1.0, cz: R * 0.62 },
      { y: m.brow + 0.010, rx: R * 0.062, rz: R * 0.030, e: 1.0, cz: R * 0.72 },
      { y: m.brow - 0.052, rx: R * 0.038, rz: R * 0.022, e: 1.0, cz: R * 0.70 },
      { y: m.brow - 0.098, rx: R * 0.018, rz: R * 0.012, e: 1.0, cz: R * 0.62 },
    ], 8, { capStart: true }), hairMat(tone.hair),
    [side * R * 0.74, 0, 0], [0, 0, 0], [1, 1, 1], 'frontLock');
  }
  return g;
}

/** 束发髻 + 发冠：贴顶竖髻，髻底一圈金属冠环（敌兵原样式） */
function buildTopknot(m, tone) {
  const g = part('topknot');
  const R = m.headR;
  place(g, loft([
    { y: m.chin + 0.300, rx: R * 0.30, rz: R * 0.30, e: 1.0 },
    { y: m.chin + 0.340, rx: R * 0.26, rz: R * 0.26, e: 1.0 },
    { y: m.chin + 0.380, rx: R * 0.18, rz: R * 0.18, e: 1.0 },
  ], 12, { capStart: true }), hairMat(tone.hair), [0, 0, -R * 0.10], [0, 0, 0], [1, 1, 1], 'topKnot');

  place(g, loft([
    { y: m.chin + 0.318, rx: R * 0.32, rz: R * 0.32, e: 1.0 },
    { y: m.chin + 0.338, rx: R * 0.33, rz: R * 0.33, e: 1.0 },
  ], 12), metal(tone.crown || COLORS.gold, 0.32), [0, 0, -R * 0.10], [0, 0, 0], [1, 1, 1], 'crownBand');
  return g;
}

/**
 * 飘逸长发（侠客专属，参考图 1）
 * 后披发帘 + 胸前两缕长鬓 + 两侧细发梢，
 * 发帘沿背部 S 形垂到腰际，末端收细，配合 cloth.js 的 hair 风场逐顶点飘动。
 */
function buildLongHair(m, tone) {
  const g = part('longHair');
  const R = m.headR;
  const CZ = m.hairCz ?? 0;
  const HB = m.hairRz ?? R * 1.02;

  /* 后披发帘：由后脑盖起，向后甩出再回摆，末端收成细梢 */
  place(g, loft([
    { y: m.chin + 0.196, rx: R * 0.94, rz: R * 0.40, e: 1.0, cz: CZ - HB * 0.58 },
    { y: m.chin + 0.090, rx: R * 1.06, rz: R * 0.44, e: 1.0, cz: CZ - HB * 0.86 },
    { y: m.chin - 0.060, rx: R * 1.12, rz: R * 0.40, e: 1.0, cz: CZ - HB * 1.08 },
    { y: m.chin - 0.240, rx: R * 1.06, rz: R * 0.34, e: 1.0, cz: CZ - HB * 1.16 },
    { y: m.chin - 0.420, rx: R * 0.94, rz: R * 0.27, e: 1.0, cz: CZ - HB * 1.06 },
    { y: m.chin - 0.560, rx: R * 0.64, rz: R * 0.19, e: 1.0, cz: CZ - HB * 0.92 },
    { y: m.chin - 0.660, rx: R * 0.26, rz: R * 0.09, e: 1.0, cz: CZ - HB * 0.80 },
  ], 16, { capStart: true }), hairMat(tone.hair), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairBack');

  /* 两侧细发梢：错开相位，走动时与发帘自然分离 */
  for (const side of [-1, 1]) {
    place(g, loft([
      { y: m.chin + 0.140, rx: R * 0.13, rz: R * 0.09, e: 1.0, cz: CZ - HB * 0.80 },
      { y: m.chin - 0.020, rx: R * 0.15, rz: R * 0.09, e: 1.0, cz: CZ - HB * 1.02 },
      { y: m.chin - 0.200, rx: R * 0.12, rz: R * 0.07, e: 1.0, cz: CZ - HB * 0.98 },
      { y: m.chin - 0.380, rx: R * 0.06, rz: R * 0.04, e: 1.0, cz: CZ - HB * 0.86 },
    ], 8, { capStart: true }), hairMat(tone.hair),
    [side * R * 0.58, 0, 0], [0, 0, side * 0.12], [1, 1, 1], 'ponytailTail');
  }

  /* 胸前长鬓：自耳前垂过肩，末端微收，风吹时先动 */
  for (const side of [-1, 1]) {
    place(g, loft([
      { y: m.brow + 0.062, rx: R * 0.085, rz: R * 0.045, e: 1.0, cz: R * 0.52 },
      { y: m.brow - 0.010, rx: R * 0.072, rz: R * 0.036, e: 1.0, cz: R * 0.68 },
      { y: m.brow - 0.110, rx: R * 0.048, rz: R * 0.026, e: 1.0, cz: R * 0.74 },
      { y: m.brow - 0.210, rx: R * 0.024, rz: R * 0.014, e: 1.0, cz: R * 0.66 },
    ], 8, { capStart: true }), hairMat(tone.hair),
    [side * R * 0.82, 0, 0], [0, 0, 0], [1, 1, 1], 'sideLock');
  }
  return g;
}

/**
 * 斗笠（参考图 1）：浅锥笠面 + 竹圈笠沿 + 编纹环 + 系带
 * 锥面朝上，边缘微微下压遮住眉眼，绳带自笠沿两侧兜到下颌。
 */
function buildKasa(m, tone) {
  const g = part('kasa');
  const R = m.headR;
  const brimY = m.chin + 0.148;
  const straw = cloth(0xb08d55, 0.92);
  const strawDark = cloth(0x6f5433, 0.95);

  /* 笠面：从笠沿到顶心，边缘下压、上部收锥 */
  place(g, loft([
    { y: brimY - 0.006, rx: R * 3.10, rz: R * 3.10, e: 1.0 },
    { y: brimY + 0.020, rx: R * 2.92, rz: R * 2.92, e: 1.0 },
    { y: brimY + 0.076, rx: R * 1.98, rz: R * 1.98, e: 1.0 },
    { y: brimY + 0.132, rx: R * 1.06, rz: R * 1.06, e: 1.0 },
    { y: brimY + 0.172, rx: R * 0.34, rz: R * 0.34, e: 1.0 },
  ], 26, { capStart: true, capEnd: true }), straw, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hatCone');

  /* 笠沿竹圈：绕边缘一圈的深色包边 */
  place(g, loft([
    { y: brimY - 0.012, rx: R * 3.12, rz: R * 3.12, e: 1.0 },
    { y: brimY + 0.016, rx: R * 3.10, rz: R * 3.10, e: 1.0 },
  ], 26), strawDark, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hatRim');

  /* 编纹环：沿锥面一圈圈深色草绳，做出编织层次 */
  for (const [t, rMul] of [[0.26, 2.42], [0.50, 1.66], [0.72, 1.06]]) {
    place(g, loft([
      { y: brimY + 0.010 + 0.172 * t - 0.005, rx: R * rMul * 1.02, rz: R * rMul * 1.02, e: 1.0 },
      { y: brimY + 0.010 + 0.172 * t + 0.005, rx: R * rMul * 1.02, rz: R * rMul * 1.02, e: 1.0 },
    ], 24), strawDark, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hatBand');
  }

  /* 顶心小结 */
  place(g, loft([
    { y: brimY + 0.168, rx: R * 0.20, rz: R * 0.20, e: 1.0 },
    { y: brimY + 0.196, rx: R * 0.13, rz: R * 0.13, e: 1.0 },
  ], 10, { capStart: true, capEnd: true }), strawDark, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hatKnot');

  /* 系带：笠沿两侧各一根绳，斜拉到下颌 */
  for (const side of [-1, 1]) {
    const ax = side * R * 2.05;
    const ay = brimY + 0.006;
    const bx = side * R * 0.52;
    const by = m.chin - 0.036;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    place(g, loft([
      { y: -len * 0.5, rx: 0.0038, rz: 0.0038, e: 1.0 },
      { y: len * 0.5, rx: 0.0038, rz: 0.0038, e: 1.0 },
    ], 6, { capStart: true, capEnd: true }), silk(0x3a3026),
    [(ax + bx) * 0.5, (ay + by) * 0.5, R * 0.34],
    [0, 0, Math.atan2(-dx, dy)], [1, 1, 1], 'hatCord');
  }
  return g;
}

/** 按规格生成发型：底发 + 该角色专属发饰（斗笠可选） */
function buildHair(m, tone, style = 'ponytail', hat = null) {
  const hair = buildHairCap(m, tone);
  const extra = {
    ponytail: buildPonytail,
    topknot: buildTopknot,
    long: buildLongHair,
  }[style] || buildPonytail;
  hair.add(extra(m, tone));
  if (hat === 'kasa') hair.add(buildKasa(m, tone));
  return hair;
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
  g.position.set(side * m.shoulderX, m.shoulder, m.armZ ?? 0);
  return g;
}

function buildHand(m, tone, side) {
  const g = part(side > 0 ? 'handR' : 'handL');
  place(g, loft([
    { y: -0.010, rx: 0.030, rz: 0.022, e: 0.72 },
    { y: 0.030, rx: 0.034, rz: 0.024, e: 0.72 },
    { y: 0.075, rx: 0.026, rz: 0.020, e: 0.80 },
  ], 10, { capStart: true, capEnd: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'handBody');
  g.position.set(side * (m.shoulderX + m.armLen - 0.02), m.shoulder, m.armZ ?? 0);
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
  /* 脚掌长度按真实人台校准：X Bot 脚掌 z 从 -0.078 到 0.172（全长 0.25），
   * 因此靴底前后半径取 0.116、整体前移 0.046，脚尖不再露在靴外 */
  place(g, loft([
    { y: 0.00, rx: 0.060, rz: 0.116, e: 0.72, cz: 0.046 },
    { y: 0.030, rx: 0.064, rz: 0.118, e: 0.74, cz: 0.044 },
    { y: 0.110, rx: 0.060, rz: 0.082, e: 0.84, cz: 0.020 },
    { y: 0.230, rx: 0.056, rz: 0.060, e: 0.90, cz: 0.004 },
    { y: 0.300, rx: 0.064, rz: 0.066, e: 0.92 },
  ], 12, { capStart: true }), leather(tone.boots, 0.58), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bootBody');
  g.position.set(side * m.legX, 0, 0);
  return g;
}

/* ============================================================
 * 精细化服装（对照图 1 三视图线框）
 * ------------------------------------------------------------
 * 结构自内向外：
 *   内袍（深色里衬，下摆略短）→ 外袍（前开襟 + 尖角下摆）→ 后摆拖尾
 *   → 宽袖 + 窄内袖 → 立体护肩（甲片 + 金边 + 肩尖）→ 腰封 + 垂带
 *   → 胸饰流苏 → 缠带尖头长靴
 * 每层都是独立 BufferGeometry，环向边沿布料垂坠方向走，
 * 下摆尖角由「角度 → 下垂量」雕刻生成，不额外加面。
 * ============================================================ */

const HEM = 0.15;

/** 环向尖角：a 为绕身角度，n 为尖角个数，depth 为下垂深度 */
function petal(a, n, depth, sharp = 1.5) {
  const t = (a / TAU) * n;
  const u = t - Math.floor(t);
  const w = Math.abs(u - 0.5) * 2;
  return depth * (1 - Math.pow(w, sharp));
}

/** 前开襟开口角度：领口大 V，腰下收成窄开衩 */
function frontGap(m, y) {
  if (y >= m.chest) return 0.58 + (y - m.chest) * 0.30;
  if (y >= m.waist) return 0.26 + (m.chest - y) / (m.chest - m.waist) * 0.32;
  return Math.max(0.14, 0.26 - (m.waist - y) * 0.10);
}

/** 外袍在该高度的截面半径，供压边 / 垂带贴合衣身（hem 抬短袍身，flare 跟随裙摆外扩） */
function robeRadii(m, y, hem = HEM, flare = 1) {
  if (y >= m.waist) {
    const t = Math.min(1, (y - m.waist) / (m.chest - m.waist));
    return { rx: 0.176 + 0.022 * t, rz: 0.132 + 0.010 * t };
  }
  const t = Math.min(1, (m.waist - y) / Math.max(0.12, m.waist - hem));
  return {
    rx: 0.176 + 0.126 * t * flare,
    rz: 0.132 + 0.114 * t * flare,
  };
}

/** 衣身竖向褶皱 + 下摆尖角：径向位移做褶，纵向位移做尖角 */
function drapeRobe(geo, taper = true, hem = HEM) {
  sculpt(geo, (v) => {
    const a = Math.atan2(v.z, v.x);
    const lift = Math.max(0, 1 - (v.y - hem) / 0.85);
    const w = Math.sin(a * 9) * 0.022 * lift * lift;
    const r = Math.hypot(v.x, v.z) || 1;
    v.x += (v.x / r) * w;
    v.z += (v.z / r) * w;
    if (v.y < hem + 0.20) {
      const k = taper ? 1 - (v.y - hem) / 0.20 : 1;
      v.y -= petal(a, 6, 0.085, 1.45) * (taper ? k * k : 1);
    }
  });
  return geo;
}

/** 宽袖：肩根收、肘部收、袖口外扩并雕成尖角；内含窄内袖到腕 */
function buildSleeveDetail(m, tone, side, k = 1) {
  const g = part(side > 0 ? 'sleeveR' : 'sleeveL');
  const at = [side * m.shoulderX, m.shoulder, m.armZ ?? 0];
  const rot = [0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2];
  const ak = k * (m.armK ?? 1);

  const sleeve = loft([
    { y: 0.00, rx: 0.102, rz: 0.096, e: 0.92 },
    { y: 0.09, rx: 0.090, rz: 0.086, e: 0.95 },
    { y: 0.21, rx: 0.076, rz: 0.074, e: 1.0 },
    { y: 0.33, rx: 0.084, rz: 0.080, e: 1.0 },
    { y: 0.43, rx: 0.110, rz: 0.104, e: 1.0 },
    { y: 0.50, rx: 0.138, rz: 0.132, e: 1.0 },
  ], 30, { capStart: true });
  sculpt(sleeve, (v) => {
    if (v.y > 0.40) {
      const k = (v.y - 0.40) / 0.10;
      const a = Math.atan2(v.z, v.x) + Math.PI;
      v.y += petal(a, 5, 0.048, 1.5) * k;
    }
  });
  place(g, sleeve, cloth(tone.robe, 0.84), at, rot, [ak, 1, ak], 'sleeveBody');

  const cuff = loft([
    { y: 0.425, rx: 0.112, rz: 0.106, e: 1.0 },
    { y: 0.468, rx: 0.126, rz: 0.120, e: 1.0 },
  ], 30);
  sculpt(cuff, (v) => {
    const a = Math.atan2(v.z, v.x) + Math.PI;
    v.y += petal(a, 5, 0.040, 1.5);
  });
  place(g, cuff, metal(tone.trim, 0.36), at, rot, [ak, 1, ak], 'sleeveTrim');

  place(g, loft([
    { y: 0.30, rx: 0.048, rz: 0.046, e: 1.0 },
    { y: 0.42, rx: 0.042, rz: 0.040, e: 1.0 },
    { y: 0.54, rx: 0.036, rz: 0.034, e: 1.0 },
    { y: m.armLen - 0.02, rx: 0.032, rz: 0.030, e: 1.0 },
  ], 14), cloth(tone.inner, 0.82), at, rot, [ak, 1, ak], 'innerSleeve');
  return g;
}

/** 护肩：方阔甲片 + 金边（无尖刺与垂穗，避免动起来晃动） */
function buildPauldronDetail(m, tone, side) {
  const g = part(side > 0 ? 'pauldronR' : 'pauldronL');
  const x = side * (m.shoulderX - 0.008);
  const z = m.armZ ?? 0;

  place(g, loft([
    { y: m.shoulder - 0.092, rx: 0.100, rz: 0.086, e: 0.80 },
    { y: m.shoulder - 0.034, rx: 0.118, rz: 0.102, e: 0.76 },
    { y: m.shoulder + 0.018, rx: 0.106, rz: 0.092, e: 0.80 },
    { y: m.shoulder + 0.052, rx: 0.070, rz: 0.062, e: 0.90 },
  ], 18), cloth(tone.robe, 0.80), [x, 0, z], [0, 0, side * -0.20], [1, 1, 1], 'padBody');

  place(g, loft([
    { y: m.shoulder - 0.098, rx: 0.104, rz: 0.090, e: 0.80 },
    { y: m.shoulder - 0.074, rx: 0.112, rz: 0.098, e: 0.78 },
  ], 18), metal(tone.trim, 0.34), [x, 0, z], [0, 0, side * -0.20], [1, 1, 1], 'padRim');
  return g;
}

/** 腰封：宽束带 + 双层金边 + 带扣（垂带由模型规格 ribbon 决定） */
function buildSashDetail(m, tone, shape = {}) {
  const g = part('sash');

  place(g, loft([
    { y: m.waist - 0.072, rx: 0.188, rz: 0.143, e: 0.98 },
    { y: m.waist - 0.044, rx: 0.192, rz: 0.148, e: 0.98 },
    { y: m.waist + 0.044, rx: 0.192, rz: 0.148, e: 0.98 },
    { y: m.waist + 0.072, rx: 0.180, rz: 0.138, e: 0.98 },
  ], 24), silk(tone.sash), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'sashRing');

  for (const s of [-1, 1]) {
    place(g, loft([
      { y: m.waist + s * 0.050, rx: 0.192, rz: 0.148, e: 0.98 },
      { y: m.waist + s * 0.064, rx: 0.195, rz: 0.151, e: 0.98 },
    ], 24), metal(tone.trim, 0.34), [0, 0, 0], [0, 0, 0], [1, 1, 1],
    s > 0 ? 'sashRimTop' : 'sashRimBottom');
  }

  place(g, loft([
    { y: m.waist - 0.040, rx: 0.036, rz: 0.010, e: 0.70 },
    { y: m.waist + 0.040, rx: 0.036, rz: 0.010, e: 0.70 },
  ], 14, { capStart: true, capEnd: true }), metal(tone.trim, 0.30),
  [0, 0, 0.152], [0, 0, 0], [1, 1, 1], 'buckle');

  place(g, loft([
    { y: m.waist - 0.024, rx: 0.020, rz: 0.008, e: 0.8 },
    { y: m.waist + 0.024, rx: 0.020, rz: 0.008, e: 0.8 },
  ], 10, { capStart: true, capEnd: true }), gem(COLORS.jadeStone),
  [0, 0, 0.162], [0, 0, 0], [1, 1, 1], 'buckleJade');

  /* ---- 腰封宝石：高等级服装在束带正面镶三颗灵玉 ---- */
  if ((shape.tier || 0) >= 3) {
    const stoneColor = shape.auraColor || COLORS.jadeStone;
    for (const [sx, sy, r] of [[-0.078, 0.000, 0.011], [0.078, 0.000, 0.011], [0, -0.048, 0.008]]) {
      const z = 0.148 * Math.sqrt(Math.max(0, 1 - (sx / 0.192) ** 2));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.35, r * 0.34, 6, 14), metal(tone.trim, 0.24));
      ring.position.set(sx, m.waist + sy, z + 0.004);
      ring.name = 'sashGemRing';
      g.add(ring);
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), gem(stoneColor));
      stone.position.set(sx, m.waist + sy, z + 0.010);
      stone.name = 'sashGem';
      g.add(stone);
    }
  }

  /* ---- 垂带：沿袍身外轮廓下垂，贴着裙摆外侧（仅带 ribbon 的模型） ---- */
  if (shape.ribbon) {
    const ribbon = (th, color, len, w) => {
      const sec = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const y = m.waist - 0.030 - len * t;
        const R = robeRadii(m, y, shape.hem, shape.flare);
        sec.push({
          y, rx: w * (1 - 0.22 * t), rz: 0.006, e: 0.45,
          cz: Math.hypot(R.rx * Math.sin(th), R.rz * Math.cos(th)) + 0.014,
        });
      }
      const tipY = m.waist - 0.030 - len - 0.045;
      const R = robeRadii(m, tipY, shape.hem, shape.flare);
      sec.push({
        y: tipY, rx: 0.004, rz: 0.004, e: 1.0,
        cz: Math.hypot(R.rx * Math.sin(th), R.rz * Math.cos(th)) + 0.022,
      });
      place(g, loft(sec, 10, { capStart: true, capEnd: true }), cloth(color, 0.70),
        [0, 0, 0], [0, th, 0], [1, 1, 1], 'ribbon');
    };
    ribbon(0.42, COLORS.jadeStone, 0.40, 0.030);
    ribbon(-0.42, COLORS.purple, 0.44, 0.028);
    ribbon(1.05, COLORS.ember, 0.36, 0.026);
    ribbon(-1.05, COLORS.gold, 0.38, 0.026);
  }
  return g;
}

/** 缠带尖头长靴：靴筒分段鼓起模拟布条缠绕，脚尖外挑 */
function buildBootDetail(m, tone, side) {
  const g = part(side > 0 ? 'bootR' : 'bootL');
  const bk = m.bootK ?? 1;
  const bz = m.bootCz ?? 0;
  const bfz = m.bootZ ?? 0;
  const bl = m.bootLz ?? 1;

  const shaft = loft([
    { y: 0.02, rx: 0.062, rz: 0.070, e: 0.78, cz: 0.010 },
    { y: 0.08, rx: 0.057, rz: 0.063, e: 0.86, cz: 0.004 },
    { y: 0.12, rx: 0.065, rz: 0.070, e: 0.90 },
    { y: 0.17, rx: 0.057, rz: 0.062, e: 0.90 },
    { y: 0.21, rx: 0.065, rz: 0.070, e: 0.90 },
    { y: 0.26, rx: 0.057, rz: 0.062, e: 0.90 },
    { y: 0.30, rx: 0.067, rz: 0.071, e: 0.92 },
    { y: 0.36, rx: 0.061, rz: 0.063, e: 0.94 },
  ], 16, { capStart: true });
  place(g, shaft, cloth(tone.boots, 0.60), [0, 0, bz], [0, 0, 0], [bk, 1, bk], 'bootShaft');

  place(g, loft([
    { y: 0.348, rx: 0.064, rz: 0.066, e: 0.94 },
    { y: 0.372, rx: 0.067, rz: 0.069, e: 0.94 },
  ], 16), metal(tone.trim, 0.36), [0, 0, bz], [0, 0, 0], [bk, 1, bk], 'bootTop');

  const foot = loft([
    { y: 0.00, rx: 0.052, rz: 0.098, e: 0.60, cz: 0.034 },
    { y: 0.028, rx: 0.058, rz: 0.106, e: 0.64, cz: 0.038 },
    { y: 0.080, rx: 0.057, rz: 0.082, e: 0.76, cz: 0.022 },
    { y: 0.130, rx: 0.059, rz: 0.066, e: 0.86, cz: 0.008 },
  ], 16, { capStart: true });
  sculpt(foot, (v) => {
    if (v.z > 0.055) {
      const k = Math.min(1, (v.z - 0.055) / 0.055);
      v.z += k * 0.030;
      v.y -= k * 0.010;
    }
  });
  place(g, foot, cloth(tone.boots, 0.58), [0, 0, bfz], [0, 0, 0], [bk, 1, bl], 'bootFoot');

  g.position.set(side * m.legX, 0, 0);
  return g;
}

/**
 * 合并服装剪裁：OUTFITS 的 shape / tier / fx 覆盖 MODELS 的兜底值，
 * 让「粗布短衣 → 鎏金大摆」的梯度完全由服装等级驱动；
 * override 为角色专属剪裁（优先级最高，敌兵用它保留玄墨原样式）
 */
function robeShape(model, outfitId, override) {
  const cfg = OUTFITS[outfitId] || OUTFITS.white;
  const fx = cfg.fx || {};
  return Object.assign({}, model.robe || {}, {
    tier: cfg.tier || 0,
    aura: fx.aura || 0,
    auraColor: fx.auraColor || 0,
  }, cfg.shape || {}, override || {});
}

/** 角色最终剪裁：型号规格 + 服装等级 + 角色专属覆盖 */
export function outfitShape(id, outfitId) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  return robeShape(modelOf(id), outfitId, cfg.robe);
}

/**
 * 高阶服装灵气：一圈绕身上升的微光粒子
 * 自动蒙皮只会搬走 Mesh，因此灵气要在蒙皮完成之后单独挂到根节点
 * @param {object} shape outfitShape() 的返回值（aura 为 0 表示该角色不带灵气）
 */
export function attachOutfitAura(root, shape) {
  if (!shape || !shape.aura) return null;
  const tier = shape.tier || 0;
  const aura = createAura({
    count: shape.aura,
    color: shape.auraColor,
    size: 0.05 + tier * 0.012,
    opacity: 0.32 + tier * 0.07,
    radius: 0.34,
    height: 1.55,
    y0: 0.05,
    rise: 0.22,
    swirl: 0.55,
    name: 'outfitAura',
  });
  root.add(aura.object);
  root.userData.aura = aura;
  root.userData.fx = { update: (dt) => aura.update(dt) };
  return aura;
}

/**
 * 外袍套装：图 1 的多层结构逐片建模
 * @param {string} outfitId 服装 id（决定配色与华丽度）
 * @param {object} m        人体尺寸
 * @param {object} tone     合并后的配色表
 */
function buildDetailedRobe(outfitId, m, tone, shape = {}) {
  const root = part('outfit-' + outfitId);
  const hem = shape.hem ?? HEM;
  const flare = shape.flare ?? 1;
  const sleeveK = shape.sleeve ?? 1;
  const waistY = m.waist + (shape.waistUp || 0);
  const outfitCfg = OUTFITS[outfitId] || OUTFITS.white;
  /* 短褐的下摆高过膝盖，布面不需要被腿顶开，改用更弱的风场场次 */
  const shortRobe = hem > m.knee + 0.08;

  /* 腰下按 flare 外扩：腰围处不动，越往下摆扩得越多 */
  const lower = (s) => (s.y >= waistY ? s : Object.assign({}, s, {
    rx: 0.176 + (s.rx - 0.176) * flare,
    rz: 0.132 + (s.rz - 0.132) * flare,
  }));

  /** 在任意高度取一个截面（按相邻两截线性插值） */
  const sample = (rows, y) => {
    if (y <= rows[0].y) return Object.assign({}, rows[0], { y });
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1];
      const b = rows[i];
      if (y <= b.y) {
        const t = (y - a.y) / (b.y - a.y || 1);
        return {
          y,
          rx: a.rx + (b.rx - a.rx) * t,
          rz: a.rz + (b.rz - a.rz) * t,
          e: a.e + (b.e - a.e) * t,
        };
      }
    }
    return Object.assign({}, rows[rows.length - 1], { y });
  };

  /** 按下摆高度裁掉衣身：在 hem 处插值出新的底边 */
  const truncate = (rows, y) => [sample(rows, y)].concat(rows.filter((s) => s.y > y + 1e-4));

  /* ---- 内袍：深色里衬，下摆比外袍短一截，从前开衩露出 ---- */
  const innerRows = truncate([
    { y: 0.26, rx: 0.236, rz: 0.198, e: 1.02, pleat: 0.008, pf: 10 },
    { y: 0.56, rx: 0.212, rz: 0.176, e: 1.02, pleat: 0.006, pf: 10 },
    { y: m.hip, rx: 0.190, rz: 0.148, e: 1.0 },
    { y: waistY, rx: 0.166, rz: 0.126, e: 0.98 },
    { y: m.chest, rx: 0.184, rz: 0.136, e: 0.94 },
    { y: m.shoulder - 0.02, rx: 0.172, rz: 0.126, e: 0.92 },
  ].map(lower), hem + 0.10);
  const inner = part('innerRobe', root);
  place(inner, loft(innerRows, 40), cloth(tone.inner, 0.82), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'innerBody');

  /* ---- 外袍主体：前开襟 + 尖角下摆，环向边沿垂坠方向 ---- */
  const robe = part('robe', root);
  const outer = openLoft(truncate([
    { y: HEM, rx: 0.302, rz: 0.246, e: 1.06 },
    { y: 0.34, rx: 0.278, rz: 0.226, e: 1.05 },
    { y: m.knee + 0.16, rx: 0.248, rz: 0.198, e: 1.04 },
    { y: 0.84, rx: 0.218, rz: 0.170, e: 1.02 },
    { y: m.hip, rx: 0.206, rz: 0.158, e: 1.0 },
    { y: waistY, rx: 0.176, rz: 0.132, e: 0.98 },
    { y: m.chest - 0.06, rx: 0.190, rz: 0.138, e: 0.94 },
    { y: m.chest, rx: 0.198, rz: 0.142, e: 0.92 },
    { y: m.shoulder - 0.02, rx: 0.190, rz: 0.134, e: 0.92 },
    { y: m.shoulder + 0.030, rx: 0.150, rz: 0.112, e: 0.96 },
  ].map(lower), hem), 64, (y) => frontGap(m, y));
  place(robe, drapeRobe(outer, true, hem), cloth(tone.robe, 0.86), [0, 0, 0], [0, 0, 0], [1, 1, 1],
    shortRobe ? 'robeBodyShort' : 'robeBody');

  const hemRows = truncate([
    { y: HEM - 0.004, rx: 0.305, rz: 0.249, e: 1.06 },
    { y: HEM + 0.024, rx: 0.303, rz: 0.247, e: 1.06 },
  ].map(lower), hem);
  const hemBand = openLoft(hemRows.length > 1 ? hemRows : [
    { y: hem, rx: hemRows[0].rx, rz: hemRows[0].rz, e: hemRows[0].e },
    { y: hem + 0.026, rx: hemRows[0].rx - 0.002, rz: hemRows[0].rz - 0.002, e: hemRows[0].e },
  ], 64, (y) => frontGap(m, y));
  place(robe, drapeRobe(hemBand, false, hem), metal(tone.trim, 0.38), [0, 0, 0], [0, 0, 0], [1, 1, 1],
    shortRobe ? 'hemBandShort' : 'hemBand');

  /* ---- 衣襟金边：压边沿 V 领两侧的衣缘走 ---- */
  for (const side of [-1, 1]) {
    const rows = [];
    for (const y of [m.shoulder - 0.010, m.chest, waistY + 0.010, waistY - 0.030]) {
      const R = robeRadii(m, y, hem);
      const g = frontGap(m, y);
      rows.push({
        y, rx: 0.009, rz: 0.007, e: 0.7,
        cx: side * (R.rx * Math.sin(g) + 0.004),
        cz: R.rz * Math.cos(g) + 0.006,
      });
    }
    place(robe, loft(rows, 8), metal(tone.trim, 0.34), [0, 0, 0], [0, 0, 0], [1, 1, 1],
      side > 0 ? 'lapelTrimR' : 'lapelTrimL');
  }

  /* ---- 后摆拖尾：半环放样，比前摆更长，带竖向褶（短袍不生成） ---- */
  if (shape.train !== false) {
    const train = part('robeTrain', root);
    place(train, loft(truncate([
      { y: hem - 0.09, rx: 0.314, rz: 0.258, e: 1.02, pleat: 0.016, pf: 7 },
      { y: 0.30, rx: 0.290, rz: 0.238, e: 1.02, pleat: 0.014, pf: 7 },
      { y: 0.60, rx: 0.260, rz: 0.210, e: 1.02, pleat: 0.012, pf: 7 },
      { y: 0.84, rx: 0.230, rz: 0.182, e: 1.0 },
      { y: m.hip, rx: 0.216, rz: 0.168, e: 1.0 },
      { y: waistY + 0.02, rx: 0.192, rz: 0.148, e: 0.98 },
    ].map(lower), hem - 0.09), 30, { closed: false, a0: Math.PI + 0.16, a1: TAU - 0.16 }),
    cloth(tone.skirt, 0.88), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'trainBody');
  }

  /* ---- 披风：自肩背披下的开襟外披，只罩住后半身 ---- */
  if (shape.cape) {
    const cape = part('cape', root);
    place(cape, loft([
      { y: m.knee - 0.06, rx: 0.286, rz: 0.214, e: 1.02, pleat: 0.014, pf: 9 },
      { y: m.hip - 0.10, rx: 0.268, rz: 0.200, e: 1.02, pleat: 0.014, pf: 9 },
      { y: waistY - 0.05, rx: 0.244, rz: 0.182, e: 1.0, pleat: 0.012, pf: 9 },
      { y: m.chest, rx: 0.212, rz: 0.156, e: 1.0, pleat: 0.010, pf: 9 },
      { y: m.shoulder + 0.020, rx: 0.150, rz: 0.118, e: 1.0, pleat: 0.006, pf: 9 },
    ], 26, { closed: false, a0: Math.PI + 0.34, a1: TAU - 0.34 }),
    cloth(tone.skirt, 0.90), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'capeBody');
  }

  /* ---- 立领 ---- */
  const col = m.collar || {};
  const c0 = m.neck + (col.y ?? -0.040);
  const cRx = col.rx ?? 0.088;
  const cRz = col.rz ?? 0.080;
  const cCz = col.cz ?? 0;
  const cH = col.h ?? 0.102;
  const collar = part('collar', root);
  place(collar, loft([
    { y: c0, rx: cRx, rz: cRz, e: 1.0, cz: cCz },
    { y: c0 + cH * 0.627, rx: cRx * 0.886, rz: cRz * 0.875, e: 1.0, cz: cCz },
    { y: c0 + cH, rx: cRx * 0.818, rz: cRz * 0.800, e: 1.0, cz: cCz },
  ], 18), cloth(tone.inner, 0.80), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'collarRing');

  place(collar, loft([
    { y: c0 + cH * 0.863, rx: cRx * 0.864, rz: cRz * 0.850, e: 1.0, cz: cCz },
    { y: c0 + cH, rx: cRx * 0.841, rz: cRz * 0.825, e: 1.0, cz: cCz },
  ], 18), metal(tone.trim, 0.34), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'collarRim');

  root.add(buildSleeveDetail(m, tone, 1, sleeveK));
  root.add(buildSleeveDetail(m, tone, -1, sleeveK));
  if (shape.pauldron) {
    root.add(buildPauldronDetail(m, tone, 1));
    root.add(buildPauldronDetail(m, tone, -1));
  }
  root.add(buildSashDetail(m, tone, shape));
  if (m.padZ) fitTorso(root, m.padZ);
  return root;
}

/**
 * 衣身让位：外部基准人台的胸背比程序化人台更厚，
 * 把内袍 / 外袍顶点按前后半厚向外推 padZ，避免躯干穿出衣面。
 * 这两个网格都以单位变换挂在 outfit 组下，因此直接改局部坐标即可。
 * 仅 m.padZ 存在时生效，程序化人台与图鉴预览完全不受影响。
 */
function fitTorso(root, pad) {
  root.traverse((o) => {
    if (!o.isMesh || !/^(innerBody|robeBody)$/.test(o.name)) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      pos.setZ(i, z >= 0 ? z + pad : z - pad);
    }
    pos.needsUpdate = true;
    o.geometry.computeVertexNormals();
  });
}

/**
 * 人台：只出裸身 + 中性内衣，供图鉴单独预览服装
 */
export function buildMannequin(variant = 'male', hairStyle = 'ponytail') {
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
  root.add(buildFace(m, tone));
  root.add(buildHair(m, tone, hairStyle));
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
 * 服装预览：只出服装外形，不挂人台
 * 图鉴里单独校验领口 / 下摆 / 袖口 / 腰封的剪裁与配色
 * @param {string} outfitId OUTFITS 的键
 */
export function buildOutfitPreview(outfitId) {
  const m = MEASURE;
  const outfitCfg = OUTFITS[outfitId] || OUTFITS.white;
  const tone = Object.assign({
    skin: COLORS.skin, hair: COLORS.hair, crown: COLORS.gold,
  }, outfitCfg.tone);
  const root = part('outfitPreview-' + outfitId);
  const shape = robeShape(MODELS.ranger, outfitId);
  root.add(buildDetailedRobe(outfitId, m, tone, shape));
  attachOutfitAura(root, shape);
  root.userData.measure = m;
  return root;
}

/**
 * 着装配件层：五官 / 发型 / 长靴 / 全套外袍
 * 这一层不包含裸身与四肢，因此既能挂在程序化人台上，
 * 也能直接挂到外部基准骨架（X Bot）上完成换装
 * @param {object} m     人体尺寸
 * @param {object} tone  合并后的配色表
 * @param {object} model MODELS 规格
 * @param {string} outfitId 服装 id
 * @param {object} [shape] 服装剪裁（缺省按型号规格 + 服装等级合并）
 */
export function buildHeroDress(m, tone, model, outfitId, shape) {
  const root = part('dress');
  root.add(buildFace(m, tone));
  root.add(buildHair(m, tone, model.hair, model.hat));
  root.add(buildBootDetail(m, tone, 1));
  root.add(buildBootDetail(m, tone, -1));
  root.add(buildDetailedRobe(outfitId, m, tone, shape || robeShape(model, outfitId)));
  return root;
}

/**
 * 角色配置汇总：配色 / 规格 / 服装 id / 兵器等级
 * 程序化人台与外部基准骨架（X Bot）两条路径共用同一份配置，
 * 保证「换骨架不换设定」，角色之间的差异全部来自这里。
 * @param {string} id CHARACTERS 的键
 * @param {object} [opt] { outfit, weapon } 覆盖默认配置
 */
export function heroParts(id, opt = {}) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  const model = modelOf(id);
  const outfitId = opt.outfit || cfg.outfit;
  const weaponLv = opt.weapon === undefined ? cfg.weapon : opt.weapon;
  const outfitCfg = OUTFITS[outfitId] || OUTFITS.white;
  const m = Object.assign(measureFor(cfg.variant), opt.measure || {});
  const tone = Object.assign({
    skin: cfg.skinColor,
    hair: cfg.hairColor,
    crown: cfg.variant === 'slim' ? COLORS.gold : COLORS.goldDeep,
  }, outfitCfg.tone, cfg.tone || {});
  return { cfg, model, m, outfitId, weaponLv, tone };
}

/**
 * 生成一个完整角色（裸身 + 服装）
 * 兵器不再挂在角色身上，改由兵器陈列单独展出
 * @param {string} id CHARACTERS 的键
 * @param {object} [opt] { outfit, weapon } 覆盖默认配置
 */
export function buildCharacter(id, opt = {}) {
  const { cfg, m, model, outfitId, tone } = heroParts(id, opt);
  const shape = robeShape(model, outfitId, cfg.robe);

  const root = part('character-' + id);

  const body = part('body', root);
  place(body, loft(torsoSections(m), 18, { capStart: true }), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'torso');
  place(body, loft([
    { y: m.shoulder - 0.02, rx: 0.052, rz: 0.050, e: 1.0 },
    { y: m.neck, rx: 0.048, rz: 0.046, e: 1.0 },
    { y: m.chin + 0.010, rx: 0.044, rz: 0.042, e: 1.0 },
  ], 12), skin(tone.skin), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'neck');

  root.add(buildHead(m, tone));
  root.add(buildHand(m, tone, 1));
  root.add(buildHand(m, tone, -1));
  root.add(buildLeg(m, tone, 1));
  root.add(buildLeg(m, tone, -1));

  root.add(buildHeroDress(m, tone, model, outfitId, shape));
  attachOutfitAura(root, shape);

  root.userData.measure = m;
  root.userData.characterId = id;
  return root;
}

export function characterMeta(id) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  return { id, label: cfg.label, desc: cfg.desc, outfit: cfg.outfit, weapon: cfg.weapon, variant: cfg.variant };
}