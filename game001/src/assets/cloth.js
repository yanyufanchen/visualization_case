/**
 * 服装风场求解（轻量布料跟随）
 * ------------------------------------------------------------
 * 蒙皮只能保证「骨架动 → 布料跟着骨架转」，无法表现布料的滞后与飘动：
 * 裙摆刚性绑在髋骨上，行走时只会左右扭转，看起来像块硬板；
 * 而一旦把下摆直接蒙皮到大腿，前开衩与后中缝两侧的权重又会互相抵消，
 * 腿一后摆就从裙后穿出。
 *
 * 这里在蒙皮之上再叠一层逐顶点位移，把布料当成受风场驱动的柔性面：
 *   1) 腿部顶开  腿扫过时沿径向外推衣料，永远罩在腿外侧（不穿模的主手段）
 *   2) 惯性拖尾  与腿摆反相，下摆越靠边摆幅越大（布料落后于身体）
 *   3) 侧向滞后  与骨盆扭转反相，模拟转身时裙摆被甩在后面
 *   4) 周期风场  常驻微风，待机时也有轻微起伏
 *   5) 鼓风外扩  运动时下摆向外张开，静止时收回
 *
 * 权重沿高度做 k² 衰减：腰部锚定不动，越接近下摆位移越大，
 * 与蒙皮的骨肉形变叠加，不会把衣身拉长（纵向位移恒为 0）。
 * 所有位移都从原始顶点重算，长时间运行不会累积漂移。
 */

import * as THREE from 'three';

const FIELDS = [
  { re: /^(robeBody|hemBand|robeSkirt|skirtHemGold)$/, kind: 'skirt', anchor: 0.62, wind: 0.010, puff: 0.020 },
  /* 短褐（下摆高过膝盖）：腿从下摆下方摆过，只需让开大腿本身，外扩量减半 */
  { re: /^(robeBodyShort|hemBandShort)$/, kind: 'skirt', anchor: 0.58, wind: 0.008, puff: 0.012, pushScale: 0.7 },
  { re: /^(trainBody)$/, kind: 'skirt', anchor: 0.62, wind: 0.013, puff: 0.024 },
  /* 里衬只跟一小部分顶腿量，永远留在外袍里面，免得被腿带出来顶穿衣面 */
  { re: /^(innerRobe|innerBody)$/, kind: 'skirt', anchor: 0.62, wind: 0.010, puff: 0.020, pushScale: 0.45 },
  { re: /^(capeBody)$/, anchor: 0.28, sway: 0.030, wind: 0.012, puff: 0.012, lateral: 0.22 },
  { re: /^(ribbon)$/, anchor: 0.92, sway: 0.018, wind: 0.010, puff: 0.004, lateral: 0.14 },
  { re: /^(hairBack|ponytailTail|sideLock)$/, kind: 'hair', anchor: 0.38, sway: 0.034, wind: 0.015, puff: 0.006, lateral: 0.18 },
  { re: /^(beardBody)$/, kind: 'hair', anchor: 0.52, sway: 0.020, wind: 0.009, puff: 0.004, lateral: 0.08 },
];

/** 腿部在该高度的等效半径：脚踝细、大腿粗，踝后靴跟再鼓出一圈。
 *  外圈安全间隙随摆腿强度增长：腿不动时不外扩，腿扫过时才让开 */
function legRadius(y, sweep) {
  const heel = 0.088 * clamp((0.30 - y) / 0.20, 0, 1);
  return 0.058 + heel + 0.062 * clamp((y - 0.10) / 0.70, 0, 1) + 0.085 * (0.18 + 0.82 * sweep);
}

/** 靴跟在踝后方鼓出的量，越靠下越明显；腿不动时不外扩 */
function heelExtent(y, dz) {
  if (dz >= 0) return 0;
  return 0.095 * clamp((0.30 - y) / 0.20, 0, 1) * clamp(-dz / 0.12, 0, 1);
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

/**
 * 为一棵已蒙皮的角色挂上布料风场
 * @param {object} root buildSkinnedRig 产出的 Group（带 userData.rig）
 * @returns {{update: Function}|null}
 */
export function createClothMotion(root) {
  const rig = root.userData.rig || null;
  const seg = rig && rig.segments ? rig.segments : [];
  const segOf = (n) => seg.find((s) => s.name === n);
  const thigh = segOf('thighR');
  const shin = segOf('shinR');
  const hipY = thigh ? thigh.a.y : 0.95;
  const kneeY = shin ? shin.a.y : 0.50;
  const shinLen = shin ? Math.max(0.05, shin.a.y - shin.b.y) : 0.42;
  const legX = thigh ? Math.abs(thigh.a.x) : 0.09;

  const fields = [];
  let hemY = Infinity;
  root.traverse((child) => {
    if (!child.isMesh) return;
    const spec = FIELDS.find((f) => f.re.test(child.name));
    if (!spec) return;
    const attr = child.geometry.attributes.position;
    if (!attr) return;
    child.geometry.computeBoundingBox();
    const minY = child.geometry.boundingBox.min.y;
    const maxY = child.geometry.boundingBox.max.y;
    const anchorY = minY + spec.anchor * (maxY - minY);
    const base = new Float32Array(attr.array);
    const count = attr.count;
    /* 裙摆的径向方向只跟静止姿势有关，建场时算一次，运行时直接用 */
    let nx = null;
    let nz = null;
    if (spec.kind === 'skirt') {
      nx = new Float32Array(count);
      nz = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        const r = Math.hypot(x, z) || 1;
        nx[i] = x / r;
        nz[i] = z / r;
      }
      if (minY < hemY) hemY = minY;
    }
    fields.push({
      attr,
      base,
      count,
      anchorY,
      span: Math.max(0.06, anchorY - minY),
      nx,
      nz,
      spec,
      /* 同一件衣服的各个网格（衣身 / 下摆镶边）共用相位，避免接缝错位 */
      phase: FIELDS.indexOf(spec) * 1.7,
    });
  });
  if (!fields.length) return null;
  /* 顶腿强度按绝对高度衰减：腰线为零、整条下摆为一，
   * 这样细细的镶边网格不会因为自身高度区间太窄而算不出权重 */
  const pushTop = hipY;
  const pushBottom = Number.isFinite(hemY) ? hemY : 0.05;

  const bones = rig ? rig.bones : null;
  let time = 0;

  function update(dt) {
    time += dt;
    const leg = bones && bones.thighR
      ? clamp(-bones.thighR.rotation.x / 0.52, -1.2, 1.2) : 0;
    const hip = bones && bones.hips
      ? clamp(-bones.hips.rotation.y / 0.08, -1.2, 1.2) : 0;
    const headP = bones && bones.head
      ? clamp(-bones.head.rotation.x / 0.10, -1.2, 1.2) : 0;
    const headY = bones && bones.head
      ? clamp(-bones.head.rotation.y / 0.12, -1.2, 1.2) : 0;
    const energy = Math.min(1, Math.abs(leg));

    /* 两条腿当前在世界前向（+Z）上的偏摆角：大腿角 + 小腿角 */
    const tR = bones && bones.thighR ? bones.thighR.rotation.x : 0;
    const sR = bones && bones.shinR ? bones.shinR.rotation.x : 0;
    const tL = bones && bones.thighL ? bones.thighL.rotation.x : 0;
    const sL = bones && bones.shinL ? bones.shinL.rotation.x : 0;
    const sinTR = Math.sin(tR);
    const sinSR = Math.sin(tR + sR);
    const sinTL = Math.sin(tL);
    const sinSL = Math.sin(tL + sL);
    /* 摆腿强度取两条腿中更活跃的一条，决定裙摆让开多少 */
    const sweep = Math.min(1, Math.max(Math.abs(tR), Math.abs(tL)) / 0.52);

    for (const f of fields) {
      const s = f.spec;
      const arr = f.attr.array;
      const skirt = s.kind === 'skirt';
      const hair = s.kind === 'hair';
      const driveZ = hair ? headP : leg;
      const driveX = hair ? headY : hip;
      const ph = f.phase;

      for (let i = 0; i < f.count; i++) {
        const j = i * 3;
        const x0 = f.base[j];
        const y0 = f.base[j + 1];
        const z0 = f.base[j + 2];
        const k = clamp((f.anchorY - y0) / f.span, 0, 1);
        if (k <= 0) {
          arr[j] = x0;
          arr[j + 1] = y0;
          arr[j + 2] = z0;
          continue;
        }
        const w = k * k;
        const gustZ = w * s.wind * Math.sin(time * 1.45 + ph + k * 1.6);
        const gustX = w * s.wind * 0.55 * Math.sin(time * 1.05 + ph * 1.7 + k * 1.15);
        const r = Math.sqrt(x0 * x0 + z0 * z0) || 1;
        const nxv = skirt ? f.nx[i] : x0 / r;
        const nzv = skirt ? f.nz[i] : z0 / r;

        if (skirt) {
          /* 腿在该高度上的前后位移：髋到膝由大腿角决定，膝以下再叠小腿角，
           * 向后摆到低处时再算上靴跟在踝后鼓出的一段 */
          const hThigh = clamp(hipY - y0, 0, Math.max(0.02, hipY - kneeY));
          const hShin = clamp(kneeY - y0, 0, shinLen);
          const rr = legRadius(y0, sweep);
          /* 只有落在顶点朝向那一侧的腿才会把这块衣料顶出去；
           * 两条腿取较大者，避免中缝处两边位移互相抵消 */
          let need = 0;
          const dzR = -sinTR * hThigh - sinSR * hShin;
          const projR = legX * nxv + (dzR - heelExtent(y0, dzR)) * nzv;
          if (projR > 0 && projR + rr - r > need) need = projR + rr - r;
          const dzL = -sinTL * hThigh - sinSL * hShin;
          const projL = -legX * nxv + (dzL - heelExtent(y0, dzL)) * nzv;
          if (projL > 0 && projL + rr - r > need) need = projL + rr - r;
          const kh = clamp((pushTop - y0) / Math.max(0.10, pushTop - pushBottom), 0, 1);
          /* 上限放宽到 0.30：下摆抬到小腿中段后，迈步时腿的横向位移更大 */
          const push = Math.min(0.30, need) * (0.20 + 0.80 * Math.sqrt(kh)) * (s.pushScale || 1);
          arr[j] = x0 + nxv * push + gustX;
          arr[j + 1] = y0;
          arr[j + 2] = z0 + nzv * push + gustZ;
          continue;
        }

        const swayZ = w * s.sway * driveZ;
        const swayX = w * s.lateral * s.sway * driveX;
        const gust = Math.max(0, Math.sin(time * 1.25 + ph * 0.6 + k * 2.2));
        const puff = w * s.puff * (0.3 + 0.7 * gust) * (0.45 + 0.55 * energy);
        arr[j] = x0 + swayX + gustX + nxv * puff;
        arr[j + 1] = y0;
        arr[j + 2] = z0 + swayZ + gustZ + nzv * puff;
      }
      f.attr.needsUpdate = true;
    }
  }

  return { update };
}