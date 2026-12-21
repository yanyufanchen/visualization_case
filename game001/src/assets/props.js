/**
 * 资源组件库 · 道具
 * ------------------------------------------------------------
 * 场景与战斗用的小道具，全部顶点生成，摆放在 y=0 地面上：
 *   chest   宝箱（可开盖）
 *   lantern 灯笼（自发光）
 *   gourd   酒葫芦
 *   token   门派令牌
 *   fan     折扇
 *   gem     灵石
 */

import { loft, sheet, place, part } from './geometry.js';
import { cloth, metal, leather, silk, glow, gem as gemMat, COLORS } from './materials.js';

export const PROPS = {
  chest: { label: '宝箱', desc: '木胎包铜，箱盖可开，用于放置掉落奖励。' },
  lantern: { label: '灯笼', desc: '纸罩竹骨，内芯自发光，夜间照明用。' },
  gourd: { label: '酒葫芦', desc: '葫芦形酒器，绳结挂腰，江湖标配。' },
  token: { label: '令牌', desc: '门派信物，铜面刻圈，可用于任务触发。' },
  fan: { label: '折扇', desc: '竹骨纸面，展开成扇形，文人侠客常见配件。' },
  gem: { label: '灵石', desc: '八角灵玉，半透明发光，战斗掉落物。' },
};

function buildChest() {
  const root = part('prop-chest');
  const body = part('body', root);
  place(body, loft([
    { y: 0.02, rx: 0.20, rz: 0.14, e: 0.30 },
    { y: 0.10, rx: 0.21, rz: 0.145, e: 0.30 },
    { y: 0.26, rx: 0.21, rz: 0.145, e: 0.30 },
  ], 16, { capStart: true }), cloth(COLORS.wood, 0.82), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'chestBody');

  for (const x of [-0.13, 0.13]) {
    place(body, loft([
      { y: 0.03, rx: 0.020, rz: 0.152, e: 0.30 },
      { y: 0.25, rx: 0.020, rz: 0.152, e: 0.30 },
    ], 10), metal(COLORS.goldDeep, 0.42), [x, 0, 0], [0, 0, 0], [1, 1, 1], 'band');
  }

  const lid = part('lid', root);
  lid.position.set(0, 0.26, 0);
  place(lid, loft([
    { y: 0.00, rx: 0.212, rz: 0.148, e: 0.30 },
    { y: 0.06, rx: 0.206, rz: 0.142, e: 0.42 },
    { y: 0.11, rx: 0.170, rz: 0.116, e: 0.60 },
    { y: 0.14, rx: 0.110, rz: 0.076, e: 0.80 },
  ], 16, { capEnd: true }), cloth(COLORS.wood, 0.82), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'lidBody');
  place(lid, loft([
    { y: 0.00, rx: 0.214, rz: 0.150, e: 0.30 },
    { y: 0.03, rx: 0.212, rz: 0.148, e: 0.34 },
  ], 16), metal(COLORS.goldDeep, 0.42), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'lidBand');

  place(root, loft([
    { y: 0.20, rx: 0.036, rz: 0.014, e: 0.35 },
    { y: 0.32, rx: 0.040, rz: 0.016, e: 0.35 },
  ], 10, { capStart: true, capEnd: true }), metal(COLORS.gold, 0.28), [0, 0, 0.152], [0, 0, 0], [1, 1, 1], 'lock');
  return root;
}

function buildLantern() {
  const root = part('prop-lantern');
  const frame = part('frame', root);
  place(frame, loft([
    { y: 0.42, rx: 0.070, rz: 0.070, e: 1.0 },
    { y: 0.45, rx: 0.095, rz: 0.095, e: 1.0 },
  ], 12, { capStart: true, capEnd: true }), metal(COLORS.goldDeep, 0.4), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'topCap');
  place(frame, loft([
    { y: 0.30, rx: 0.060, rz: 0.060, e: 1.0 },
    { y: 0.36, rx: 0.100, rz: 0.100, e: 1.0 },
    { y: 0.42, rx: 0.096, rz: 0.096, e: 1.0 },
  ], 12), glow(0xf2c471, 1.5), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'paper');
  place(frame, loft([
    { y: 0.22, rx: 0.072, rz: 0.072, e: 1.0 },
    { y: 0.24, rx: 0.092, rz: 0.092, e: 1.0 },
    { y: 0.30, rx: 0.078, rz: 0.078, e: 1.0 },
  ], 12, { capStart: true }), metal(COLORS.goldDeep, 0.4), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bottomCap');
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    place(frame, loft([
      { y: 0.235, rx: 0.006, rz: 0.006, e: 1.0 },
      { y: 0.425, rx: 0.006, rz: 0.006, e: 1.0 },
    ], 6), silk(0x6a3b2a), [Math.cos(a) * 0.088, 0, Math.sin(a) * 0.088], [0, 0, 0], [1, 1, 1], 'rib');
  }
  place(frame, loft([
    { y: 0.45, rx: 0.012, rz: 0.012, e: 1.0 },
    { y: 0.52, rx: 0.010, rz: 0.010, e: 1.0 },
  ], 8), metal(COLORS.goldDeep, 0.4), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hanger');
  place(frame, loft([
    { y: 0.15, rx: 0.012, rz: 0.012, e: 1.0 },
    { y: 0.22, rx: 0.010, rz: 0.010, e: 1.0 },
  ], 8), silk(0xa8452f), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'tailCord');
  return root;
}

function buildGourd() {
  const root = part('prop-gourd');
  place(root, loft([
    { y: 0.00, rx: 0.075, rz: 0.075, e: 1.0 },
    { y: 0.06, rx: 0.092, rz: 0.092, e: 1.0 },
    { y: 0.13, rx: 0.090, rz: 0.090, e: 1.0 },
    { y: 0.18, rx: 0.062, rz: 0.062, e: 1.0 },
    { y: 0.21, rx: 0.052, rz: 0.052, e: 1.0 },
    { y: 0.26, rx: 0.064, rz: 0.064, e: 1.0 },
    { y: 0.31, rx: 0.050, rz: 0.050, e: 1.0 },
    { y: 0.34, rx: 0.028, rz: 0.028, e: 1.0 },
  ], 14, { capStart: true }), cloth(0xc9a86a, 0.7), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gourdBody');
  place(root, loft([
    { y: 0.195, rx: 0.060, rz: 0.060, e: 1.0 },
    { y: 0.215, rx: 0.060, rz: 0.060, e: 1.0 },
  ], 12), silk(0x8c2f24), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gourdRope');
  place(root, loft([
    { y: 0.335, rx: 0.020, rz: 0.020, e: 1.0 },
    { y: 0.365, rx: 0.026, rz: 0.026, e: 1.0 },
    { y: 0.385, rx: 0.018, rz: 0.018, e: 1.0 },
  ], 10, { capStart: true, capEnd: true }), leather(COLORS.wood, 0.6), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'cork');
  return root;
}

function buildToken() {
  const root = part('prop-token');
  place(root, loft([
    { y: 0.02, rx: 0.062, rz: 0.010, e: 0.32 },
    { y: 0.14, rx: 0.062, rz: 0.010, e: 0.32 },
  ], 12, { capStart: true, capEnd: true }), metal(0x9d7a42, 0.44), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'tokenPlate');
  place(root, loft([
    { y: 0.05, rx: 0.040, rz: 0.012, e: 0.9 },
    { y: 0.11, rx: 0.040, rz: 0.012, e: 0.9 },
  ], 14), metal(COLORS.gold, 0.3), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'tokenRing');
  place(root, loft([
    { y: 0.13, rx: 0.010, rz: 0.010, e: 1.0 },
    { y: 0.17, rx: 0.008, rz: 0.008, e: 1.0 },
  ], 8), metal(COLORS.gold, 0.3), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'tokenEye');
  return root;
}

function buildFan() {
  const root = part('prop-fan');
  const r0 = 0.045, r1 = 0.235;
  const a0 = -0.9, a1 = 0.9;
  const face = sheet(8, 12, (u, v) => {
    const a = a0 + (a1 - a0) * u;
    const r = r0 + (r1 - r0) * v;
    const z = Math.sin(v * Math.PI) * 0.02;
    return [Math.sin(a) * r, r * Math.cos(a) * 0.98 + 0.02, z];
  });
  place(root, face, silk(0xece4cf), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'fanFace');
  for (let i = 0; i <= 8; i++) {
    const a = a0 + (a1 - a0) * (i / 8);
    place(root, loft([
      { y: 0.0, rx: 0.006, rz: 0.004, e: 0.6 },
      { y: 0.24, rx: 0.004, rz: 0.003, e: 0.6 },
    ], 6), leather(0x7a5a38, 0.6), [Math.sin(a) * 0.0, 0.02, 0], [0, 0, -a], [1, 1, 1], 'rib' + i);
  }
  place(root, loft([
    { y: 0.0, rx: 0.014, rz: 0.014, e: 1.0 },
    { y: 0.03, rx: 0.012, rz: 0.012, e: 1.0 },
  ], 10, { capStart: true }), metal(COLORS.goldDeep, 0.4), [0, 0.02, 0], [0, 0, 0], [1, 1, 1], 'fanPin');
  return root;
}

function buildGem() {
  const root = part('prop-gem');
  place(root, loft([
    { y: 0.02, rx: 0.004, rz: 0.004, e: 1.0 },
    { y: 0.09, rx: 0.062, rz: 0.062, e: 0.62 },
    { y: 0.16, rx: 0.070, rz: 0.070, e: 0.62 },
    { y: 0.23, rx: 0.004, rz: 0.004, e: 1.0 },
  ], 8), gemMat(COLORS.jadeStone), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gemBody');
  place(root, loft([
    { y: 0.10, rx: 0.076, rz: 0.076, e: 0.62 },
    { y: 0.15, rx: 0.076, rz: 0.076, e: 0.62 },
  ], 8), glow(COLORS.jadeStone, 0.9), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gemHalo');
  return root;
}

const BUILDERS = {
  chest: buildChest,
  lantern: buildLantern,
  gourd: buildGourd,
  token: buildToken,
  fan: buildFan,
  gem: buildGem,
};

export const PROP_IDS = Object.keys(PROPS);

export function buildProp(id) {
  const fn = BUILDERS[id] || BUILDERS.chest;
  const g = fn();
  g.userData.propId = id;
  return g;
}

export function propMeta(id) {
  const p = PROPS[id] || PROPS.chest;
  return { id, label: p.label, desc: p.desc };
}