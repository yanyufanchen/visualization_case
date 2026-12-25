/**
 * 角色骨架与自动蒙皮
 * ------------------------------------------------------------
 * 骨架：hips → spine01 → spine02 → neck → head，
 *       肩/臂/手、腿/胫/脚各自成链，T-pose 静止姿态。
 * 蒙皮：对每个顶点按「到骨骼线段的距离」自动分配权重，
 *       关节处由两侧骨骼自然过渡，肩、肘、膝、髋都保留多圈循环边，
 *       弯曲时不会出现单环折叠。
 * 拆分规则：按网格名限定候选骨骼（裙摆只受髋/大腿，袖子只受臂链），
 *       避免裙摆被手臂拉扯、头发被身体拉扯。
 */

import * as THREE from 'three';

const RADIUS = {
  hips: 0.30, spine01: 0.24, spine02: 0.30, neck: 0.15, head: 0.24,
  clavicle: 0.17, upperArm: 0.12, foreArm: 0.10, hand: 0.10,
  thigh: 0.19, shin: 0.15, foot: 0.17,
};

const RULES = [
  /* 头部：颅面、五官、发罩、发髻、冠饰、鬓发、胡须统一随头颈 */
  { re: /^(skull|nose|eye|brow|mouth|lip|ear|hairCap|hairBack|hairBun|strand|sideLock|frontLock|headband|topKnot|crownRing|crownCrest|crownPearl|crownBand|hairPin|beardBody|hat)/, bones: ['head', 'neck'] },
  { re: /^(ponytail|hairTie)/, bones: ['head', 'neck'] },
  { re: /^neck$/, bones: ['neck', 'head', 'spine02'] },
  /* 躯干与衣身上半：沿脊柱分段过渡 */
  { re: /^(torso|torsoInner|innerBody|innerRobe|robeChest|collarRing|collarRim|collarTrim|standCollar|lapelTrim)/, bones: ['spine02', 'spine01', 'neck', 'hips'] },
  /* 佩剑与剑穗：挂在左胯，随髋部 */
  { re: /^(blade|guardCore|guard|wing|cloudLobe|prismGuard|beastHead|horn|gripBody|gripWrap|grip|pommelBody|pommel|tasselRing|tasselBody|scabbard|sword)/, bones: ['hips', 'thighL'] },
  /* 护肩：随肩臂，随抬臂一起翻起 */
  { re: /^(padBody|padRim)/, base: ['clavicle', 'upperArm', 'spine02'], sided: true },
  /* 腰封、带扣、垂带：随髋 */
  { re: /^(beltBand|buckle|buckleJade|sash|tassel|ribbon|skirtPanel|panelTrim)/, bones: ['hips', 'spine01'] },
  /* 裙摆与拖尾：整体随髋腰摆动，不掺入大腿，避免下摆被腿劈开；
   * 腿扫过时把衣料向外顶开的工作交给 cloth.js 的逐顶点碰撞外推 */
  { re: /^(robeBody|hemBand|trainBody|robeSkirt|skirtHemGold)/, bones: ['spine02', 'spine01', 'hips'] },
  { re: /^cape/, bones: ['spine02', 'spine01', 'hips'] },
  { re: /^(sleeve|innerSleeve|sleeveCuff|arm|bracer|hand|thumb|plate)/, base: ['clavicle', 'upperArm', 'foreArm', 'hand', 'spine02'], sided: true },
  { re: /^(thigh|boot|leg)/, base: ['thigh', 'shin', 'foot', 'hips'], sided: true },
];

const DEFAULT_RULE = { bones: null };

const ORDER = [
  'hips', 'spine01', 'spine02', 'neck', 'head',
  'clavicleR', 'upperArmR', 'foreArmR', 'handR',
  'clavicleL', 'upperArmL', 'foreArmL', 'handL',
  'thighR', 'shinR', 'footR',
  'thighL', 'shinL', 'footL',
];

const TAIL = {
  hips: 'spine01', spine01: 'spine02', spine02: 'neck', neck: 'head', head: 'headTip',
  clavicleR: 'upperArmR', upperArmR: 'foreArmR', foreArmR: 'handR', handR: 'handTipR',
  clavicleL: 'upperArmL', upperArmL: 'foreArmL', foreArmL: 'handL', handL: 'handTipL',
  thighR: 'shinR', shinR: 'footR', footR: 'toeR',
  thighL: 'shinL', shinL: 'footL', footL: 'toeL',
};

function baseName(name) {
  return name.replace(/[RL]$/, '');
}

export function createHumanoidRig(dim) {
  const sx = dim.shoulderX;
  const sy = dim.shoulderY;
  const wx = dim.wristX;
  /* 外部基准骨架的关节比程序化人台更宽、更靠后，这些可选字段
   * 让同一套骨骼生成逻辑也能贴合 X Bot 这类外部裸模 */
  const az = dim.armZ || 0;
  const ex = dim.elbowX === undefined ? sx + 0.20 : dim.elbowX;
  const hx = dim.handX === undefined ? wx - 0.075 : dim.handX;
  const htx = dim.handTipX === undefined ? wx + 0.02 : dim.handTipX;
  const cxx = dim.clavicleX === undefined ? 0.085 : dim.clavicleX;
  const tz = dim.toeZ === undefined ? 0.12 : dim.toeZ;
  const W = {
    hips: [0, dim.hipY, 0],
    spine01: [0, dim.waistY, 0],
    spine02: [0, dim.chestY, 0],
    neck: [0, dim.neckY, 0],
    head: [0, dim.chinY, 0],
    headTip: [0, dim.headTop + 0.02, 0],
  };
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    W['clavicle' + side] = [s * cxx, sy, az * 0.3];
    W['upperArm' + side] = [s * sx, sy, az];
    W['foreArm' + side] = [s * ex, sy, az];
    W['hand' + side] = [s * hx, sy, az];
    W['handTip' + side] = [s * htx, sy, az];
    W['thigh' + side] = [s * dim.legX, dim.crotchY + 0.05, 0];
    W['shin' + side] = [s * dim.legX, dim.kneeY, 0];
    W['foot' + side] = [s * dim.legX, dim.ankleY, 0];
    W['toe' + side] = [s * dim.legX, 0.02, tz];
  }

  const PARENT = {
    hips: null, spine01: 'hips', spine02: 'spine01', neck: 'spine02', head: 'neck',
    clavicleR: 'spine02', upperArmR: 'clavicleR', foreArmR: 'upperArmR', handR: 'foreArmR',
    clavicleL: 'spine02', upperArmL: 'clavicleL', foreArmL: 'upperArmL', handL: 'foreArmL',
    thighR: 'hips', shinR: 'thighR', footR: 'shinR',
    thighL: 'hips', shinL: 'thighL', footL: 'shinL',
  };

  const bones = {};
  let rootBone = null;
  for (const name of ORDER) {
    const b = new THREE.Bone();
    b.name = name;
    const parent = PARENT[name];
    const pw = parent ? W[parent] : [0, 0, 0];
    b.position.set(W[name][0] - pw[0], W[name][1] - pw[1], W[name][2] - pw[2]);
    if (parent) bones[parent].add(b);
    else rootBone = b;
    bones[name] = b;
  }

  const segments = ORDER.map((name) => {
    const a = new THREE.Vector3(...W[name]);
    const b = new THREE.Vector3(...W[TAIL[name]]);
    const base = baseName(name);
    return { name, a, b, r: RADIUS[base] || 0.12, index: 0, bone: bones[name] };
  });

  return {
    rootBone,
    bones,
    boneList: ORDER.map((name) => bones[name]),
    segments,
    skeleton: null,
  };
}

/**
 * 外部基准骨架装配：直接读取真实骨骼的静止世界坐标生成蒙皮线段
 * ------------------------------------------------------------
 * 与 createHumanoidRig 的产物同构（rootBone / bones / boneList / segments），
 * 因此 buildSkinnedRig 的权重分配、姿态播放、布料风场全部照旧可用。
 * @param {object} boneMap 关节名 → 真实骨骼（已按米制摆好 T-pose）
 */
export function createExternalRig(boneMap) {
  const tailPos = (name, a) => {
    const tail = boneMap[TAIL[name]];
    if (tail) return tail.getWorldPosition(new THREE.Vector3());
    /* 末端骨缺失时（部分简化骨架没有手指 / 脚尖）按链方向补一段 */
    const dir = name.startsWith('hand') ? [name.endsWith('R') ? 0.09 : -0.09, 0, 0]
      : name.startsWith('foot') ? [0, 0, 0.12] : [0, 0.08, 0];
    return a.clone().add(new THREE.Vector3(...dir));
  };
  const segments = ORDER.map((name) => {
    const bone = boneMap[name];
    const a = bone.getWorldPosition(new THREE.Vector3());
    return { name, a, b: tailPos(name, a), r: RADIUS[baseName(name)] || 0.12, index: 0, bone };
  });
  return {
    rootBone: boneMap.hips,
    bones: boneMap,
    boneList: ORDER.map((name) => boneMap[name]),
    segments,
    skeleton: null,
  };
}

function ruleFor(name) {
  return RULES.find((rule) => rule.re.test(name)) || DEFAULT_RULE;
}

function candidatesFor(rig, rule, centerX) {
  if (!rule.bones && !rule.base) return rig.segments;
  const side = centerX >= 0 ? 'R' : 'L';
  const names = rule.base ? rule.base.map((n) => n + side) : rule.bones;
  const out = [];
  for (const name of names) {
    const seg = rig.segments.find((s) => s.name === name);
    if (seg) out.push(seg);
  }
  return out.length ? out : rig.segments;
}

const segA = new THREE.Vector3();
const segB = new THREE.Vector3();

function distanceToSegment(p, a, b) {
  segA.subVectors(b, a);
  segB.subVectors(p, a);
  const t = THREE.MathUtils.clamp(segB.dot(segA) / Math.max(1e-8, segA.lengthSq()), 0, 1);
  segB.copy(a).addScaledVector(segA, t);
  return p.distanceTo(segB);
}

function weightVertex(p, cands) {
  let nearest = cands[0];
  let nearestD = Infinity;
  const list = [];
  for (const seg of cands) {
    const d = distanceToSegment(p, seg.a, seg.b);
    if (d < nearestD) { nearestD = d; nearest = seg; }
    if (d <= seg.r * 1.8) list.push([seg.index, 1 / (d * d + 0.0004)]);
  }
  const pool = list.length ? list : [[nearest.index, 1]];
  pool.sort((a, b) => b[1] - a[1]);
  const top = pool.slice(0, 4);
  const sum = top.reduce((n, e) => n + e[1], 0) || 1;
  const out = top.map((e) => [e[0], e[1] / sum]);
  while (out.length < 4) out.push([0, 0]);
  return out;
}

function centerX(geo) {
  geo.computeBoundingBox();
  return (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
}

export function buildSkinnedRig(sourceRoot, rig, opt = {}) {
  sourceRoot.updateMatrixWorld(true);

  const meshes = [];
  sourceRoot.traverse((o) => { if (o.isMesh) meshes.push(o); });

  const out = new THREE.Group();
  out.name = sourceRoot.name || 'skinned_character';
  if (opt.skeleton) {
    out.add(opt.skeletonRoot || opt.skeleton.bones[0].parent || opt.skeleton.bones[0]);
  } else {
    out.add(rig.rootBone);
  }
  out.updateMatrixWorld(true);

  const skeleton = opt.skeleton || new THREE.Skeleton(rig.boneList);
  rig.skeleton = skeleton;
  const indexOf = new Map(rig.boneList.map((bone, i) => [bone.name, i]));
  for (const seg of rig.segments) seg.index = indexOf.get(seg.bone.name);

  const skinned = [];
  const p = new THREE.Vector3();
  for (const mesh of meshes) {
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);

    const attr = geo.attributes.position;
    const skinIndex = new Uint16Array(attr.count * 4);
    const skinWeight = new Float32Array(attr.count * 4);
    const cands = candidatesFor(rig, ruleFor(mesh.name), centerX(geo));

    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i);
      const w = weightVertex(p, cands);
      for (let k = 0; k < 4; k++) {
        skinIndex[i * 4 + k] = w[k][0];
        skinWeight[i * 4 + k] = w[k][1];
      }
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

    const sm = new THREE.SkinnedMesh(geo, mesh.material);
    sm.name = mesh.name;
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    out.add(sm);
    skinned.push(sm);
  }

  out.updateMatrixWorld(true);

  /* 绑定必须在静止姿态下完成。SkinnedMesh.bind() 会把当时的骨骼世界矩阵
   * 记成逆绑定矩阵：若此刻骨骼已被姿态播放器摆成待机姿态，绑定姿势就等于
   * 待机姿态，网格会被冻在 T-pose，只有骨骼本身（以及挂在手上的佩剑）在动。
   * 因此先清零姿态、按 T-pose 绑定，绑完再把姿态恢复回去。
   * 图鉴路径传入的适配器本来就是零姿态，这段等同于空操作。 */
  const poseBones = opt.poseBones || null;
  const savedPose = [];
  if (poseBones) {
    for (const name of Object.keys(poseBones)) {
      const rot = poseBones[name].rotation;
      savedPose.push([rot, rot.x, rot.y, rot.z]);
      rot.set(0, 0, 0);
    }
    out.updateMatrixWorld(true);
  }

  for (const sm of skinned) sm.bind(skeleton);

  if (savedPose.length) {
    for (const entry of savedPose) entry[0].set(entry[1], entry[2], entry[3]);
    out.updateMatrixWorld(true);
  }

  out.userData.rig = {
    skeleton, bones: opt.poseBones || rig.bones, segments: rig.segments,
    meshes: skinned, parts: sourceRoot.parts || null,
  };
  return out;
}

const _pe = new THREE.Euler();
const _pq = new THREE.Quaternion();
const _pw = new THREE.Quaternion();

/**
 * 外部骨架姿态适配器
 * ------------------------------------------------------------
 * 程序化骨架的骨骼局部轴向与世界轴向一致，poses.js 直接写欧拉角即可；
 * 外部骨架（Mixamo）每根骨骼的静止朝向都不同，照搬欧拉角会拧成乱麻。
 * 这里把「世界轴向的欧拉增量」换算成骨骼局部四元数：
 *   L' = P⁻¹ · R · P · L        P 父骨静止世界朝向，L 骨骼静止局部朝向
 * 于是 R 永远是绕世界轴（X 前俯 / Y 扭转 / Z 侧抬）的旋转，
 * 左右两侧骨骼共用同一套角度约定，无需镜像翻转。
 * 返回对象与程序化骨架的 bones 同构（{ bone, rotation.set(x,y,z) }），
 * 因此 poses.js / cloth.js 的姿态逻辑无需任何改动。
 */
export function createPoseBones(boneMap) {
  const out = {};
  for (const name of Object.keys(boneMap)) {
    const bone = boneMap[name];
    if (!bone) continue;
    const rest = bone.quaternion.clone();
    const parentWorld = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(parentWorld);
    const parentInv = parentWorld.clone().invert();
    const rotation = {
      x: 0, y: 0, z: 0,
      set(x, y, z) {
        rotation.x = x; rotation.y = y; rotation.z = z;
        _pq.setFromEuler(_pe.set(x, y, z));
        _pw.copy(parentInv).multiply(_pq).multiply(parentWorld).multiply(rest);
        bone.quaternion.copy(_pw);
      },
    };
    out[name] = { bone, rotation };
  }
  return out;
}