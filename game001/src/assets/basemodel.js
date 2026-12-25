/**
 * 外部基准骨架（X Bot / 标准 Mixamo 人形）
 * ------------------------------------------------------------
 * 只取这套 FBX 的骨骼，不用它自带的网格：
 * 侠客的裸身、五官、发型、打底服饰全部由 characters.js 程序化生成，
 * 再通过 rig.js 的自动蒙皮挂到这套真实骨架上，后续换装即可复用同一副骨架。
 *
 * 处理流程：
 *   1) FBX 解析（厘米单位）→ 只取第一套骨骼层级（文件里内嵌了第二套）
 *   2) 克隆一套独立骨架，局部坐标等比乘以 0.01 转成米制，
 *      再按角色比例在世界空间横向加宽肩距 / 腿距（四角色不再共用同一副体型）
 *   3) 由真实骨骼的静止世界坐标反推体型尺寸（measure），
 *      供 characters.js 生成与骨架严丝合缝的服装
 *   4) rig.js 用这些骨骼生成蒙皮线段，姿态播放器换成 createPoseBones 适配器
 */

import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { createExternalRig } from '../entities/rig.js';
import { CHARACTERS } from './characters.js';

const FBX_URL = 'model/X%20Bot.fbx';
const CM = 0.01;

/**
 * 关节名映射：rig.js 的关节名 → Mixamo 骨骼名
 * 注意 Mixamo 的 Left 骨骼在 +X，与 rig.js 的 R 侧（+X）同侧，
 * 因此姿态库的左右约定可以直接沿用。
 */
const JOINTS = {
  hips: 'Hips',
  spine01: 'Spine', spine02: 'Spine2', neck: 'Neck', head: 'Head', headTip: 'HeadTop_End',
  clavicleR: 'LeftShoulder', upperArmR: 'LeftArm', foreArmR: 'LeftForeArm',
  handR: 'LeftHand', handTipR: 'LeftHandMiddle1',
  clavicleL: 'RightShoulder', upperArmL: 'RightArm', foreArmL: 'RightForeArm',
  handL: 'RightHand', handTipL: 'RightHandMiddle1',
  thighR: 'LeftUpLeg', shinR: 'LeftLeg', footR: 'LeftFoot', toeR: 'LeftToeBase',
  thighL: 'RightUpLeg', shinL: 'RightLeg', footL: 'RightFoot', toeL: 'RightToeBase',
};

/**
 * 体型比例（按 CHARACTERS 的 variant 取）
 * scale 整体身高，armK / legK 是肩宽与腿距，girth 是躯干与头部的围度
 */
const PROPORTION = {
  male: { scale: 1.00, armK: 1.00, legK: 1.00, girth: 1.00 },
  female: { scale: 0.96, armK: 0.90, legK: 0.88, girth: 0.90 },
  heavy: { scale: 1.01, armK: 1.12, legK: 1.18, girth: 1.12 },
  slim: { scale: 1.03, armK: 0.95, legK: 0.93, girth: 0.94 },
};

/** Mixamo 骨骼名带 mixamorig 前缀（二进制 FBX 里还常带冒号），统一去掉 */
function cleanName(name) {
  return name.replace(/^mixamorig[:_.]?/i, '');
}

/** 遍历收集骨骼：干净名字 → 骨骼（同名只取第一个） */
function indexBones(root) {
  const map = {};
  root.traverse((o) => {
    if (!o.isBone) return;
    const key = cleanName(o.name);
    if (!map[key]) map[key] = o;
  });
  return map;
}

/** 手臂链 / 腿链骨骼：用于按角色加宽肩距与腿距 */
function chainOf(name) {
  const n = cleanName(name);
  if (/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(n)) return 'arm';
  if (/^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(n)) return 'leg';
  return 'body';
}

let proto = null;
let pending = null;

/** 基准骨架是否已就绪（未就绪时角色回落到程序化骨架） */
export function baseReady() {
  return loadBaseModel();
}

function loadBaseModel() {
  if (pending) return pending;
  /* 离屏校验脚本（Node）没有可解析的相对 URL，直接判定骨架不可用 */
  if (typeof window === 'undefined') {
    pending = Promise.resolve(null);
    return pending;
  }
  pending = new Promise((resolve) => {
    try {
      new FBXLoader().load(FBX_URL, (root) => {
        root.updateMatrixWorld(true);
        /* 骨骼不一定挂在根节点下（FBX 常见 root → Armature → Hips），
         * 且名字可能带 mixamorig: 前缀，按清洗后的名字查找更稳妥 */
        const hips = indexBones(root).Hips;
        if (hips) {
          /* 只留骨骼：FBX 自带的裸模网格与材质就地释放，不进显存 */
          root.traverse((o) => {
            if (!o.isMesh) return;
            if (o.geometry) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const mat of mats) if (mat && mat.dispose) mat.dispose();
          });
        }
        proto = hips ? { hips } : null;
        resolve(proto);
      }, undefined, () => resolve(null));
    } catch {
      resolve(null);
    }
  });
  return pending;
}

/** 克隆骨骼层级：局部坐标原样复制（厘米），单位换算交给克隆根的变换矩阵 */
function cloneBones(src) {
  const bone = new THREE.Bone();
  /* 去掉 mixamorig 前缀，克隆出来的骨架用干净的骨骼名，
   * 与 JOINTS 的映射表、rig.js 的关节名一一对应 */
  bone.name = cleanName(src.name);
  bone.position.copy(src.position);
  bone.quaternion.copy(src.quaternion);
  bone.scale.copy(src.scale);
  for (const child of src.children) {
    if (!child.isBone) continue;
    if (cleanName(child.name) === 'Hips') continue;
    bone.add(cloneBones(child));
  }
  return bone;
}

/**
 * 按链条在世界空间横向加宽（肩距 / 腿距）
 * 只在世界 X 上偏移，骨骼朝向与链长比例不受影响；
 * 若直接缩放骨骼局部坐标，会因 Mixamo 骨骼局部轴向与世界轴不一致而拧偏。
 */
function widenChain(root, chain, factor) {
  if (factor === 1) return;
  root.updateMatrixWorld(true);
  const list = [];
  root.traverse((o) => { if (o.isBone && chainOf(o.name) === chain) list.push(o); });
  /* 先把原始世界坐标全部拍下来，再逐个改写局部位置：
   * 若边算边改，父骨位移会被子骨重复放大，末端越拖越长 */
  const orig = new Map();
  for (const bone of list) orig.set(bone, bone.getWorldPosition(new THREE.Vector3()));
  const target = new THREE.Vector3();
  for (const bone of list) {
    if (!bone.parent) continue;
    target.copy(orig.get(bone));
    target.x *= factor;
    bone.parent.worldToLocal(target);
    bone.position.copy(target);
    bone.updateMatrixWorld(true);
  }
  root.updateMatrixWorld(true);
}

/**
 * 由真实骨骼反推体型尺寸
 * 关节位置直接取骨骼世界坐标，围度按 girth 缩放，
 * 保证服装、五官与骨架贴合（衣身厚度与领口都以骨骼为基准）
 */
function measureFromBase(bones, girth) {
  const at = (name) => bones[name].getWorldPosition(new THREE.Vector3());
  const hips = at('hips');
  const spine01 = at('spine01');
  const spine02 = at('spine02');
  const neck = at('neck');
  const head = at('head');
  const clav = at('clavicleR');
  const arm = at('upperArmR');
  const elbow = at('foreArmR');
  const hand = at('handR');
  const thigh = at('thighR');
  const knee = at('shinR');
  const ankle = at('footR');
  /* 手指 / 脚尖骨可能缺失，缺失时按链方向补一段作为骨骼线段末端 */
  const tip = bones.handTipR ? at('handTipR') : hand.clone().add(new THREE.Vector3(0.09, 0, 0));
  const toe = bones.toeR ? at('toeR') : ankle.clone().add(new THREE.Vector3(0, -ankle.y + 0.02, 0.12));

  const chin = head.y - 0.020;
  /* 以下围度系数取自 X Bot 裸模（Beta_Surface）实测剖面：
   * 髋半宽 0.148 / 胸半宽 0.150 / 上臂半径 0.064 / 头半宽 0.088，
   * 躯干前后半深 0.145（比程序化人台厚 0.02），因此 padZ 单独给出 */
  return {
    foot: 0,
    ankle: ankle.y,
    knee: knee.y,
    hip: hips.y,
    waist: spine01.y,
    chest: spine02.y,
    shoulder: arm.y,
    neck: neck.y,
    chin,
    headC: chin + 0.100,
    top: chin + 0.230,
    legX: Math.abs(thigh.x),
    shoulderX: Math.abs(arm.x),
    armLen: Math.abs(hand.x) - Math.abs(arm.x),
    clavicleX: Math.abs(clav.x),
    elbowX: Math.abs(elbow.x),
    handX: Math.abs(hand.x),
    handTipX: Math.abs(tip.x),
    armZ: arm.z,
    toeZ: toe.z,
    padZ: 0.020 * girth,
    armR: 0.062 * girth,
    headR: 0.096 * girth,
    hipRx: 0.160 * girth,
    chestRx: 0.168 * girth,
    brow: chin + 0.092,
    hairline: chin + 0.136,
    eyeY: chin + 0.088,
  };
}

/**
 * 为一个角色装配外部骨架
 * @param {string} id CHARACTERS 的键
 * @returns {{root, rig, bones, measure}|null} 骨架未就绪时返回 null
 */
export function createBaseRig(id) {
  return proto ? createBaseRigFrom(proto.hips, id) : null;
}

/**
 * 从一个已解析的骨骼层级装配角色骨架（不依赖网络，便于离屏校验）
 * @param {THREE.Bone} hipsSrc FBX 里的 mixamorigHips
 */
export function createBaseRigFrom(hipsSrc, id) {
  const cfg = CHARACTERS[id] || CHARACTERS.swordsman;
  const spec = PROPORTION[cfg.variant] || PROPORTION.male;

  const root = cloneBones(hipsSrc);
  /* FBX 常见 root → Armature → Hips，祖先节点可能带变换：
   * 把「厘米转米 + 角色身高比例」套到克隆根的矩阵上，
   * 这样整副骨架的世界位置与原模型完全一致 */
  hipsSrc.updateWorldMatrix(true, false);
  const k = CM * spec.scale;
  const m = new THREE.Matrix4().makeScale(k, k, k).multiply(hipsSrc.matrixWorld);
  m.decompose(root.position, root.quaternion, root.scale);

  widenChain(root, 'arm', spec.armK);
  widenChain(root, 'leg', spec.legK);
  root.updateMatrixWorld(true);

  const map = indexBones(root);
  const bones = {};
  for (const [name, source] of Object.entries(JOINTS)) {
    if (map[source]) bones[name] = map[source];
  }
  const need = [
    'hips', 'spine01', 'spine02', 'neck', 'head',
    'clavicleR', 'upperArmR', 'foreArmR', 'handR',
    'thighR', 'shinR', 'footR',
  ];
  if (need.some((name) => !bones[name])) return null;

  return { root, rig: createExternalRig(bones), bones, measure: measureFromBase(bones, spec.girth) };
}

try {
  loadBaseModel();
} catch {
  /* 非浏览器环境（离屏校验脚本）跳过预加载，改用 createBaseRigFrom */
}