/**
 * 资源组件库 · 注册表
 * ------------------------------------------------------------
 * 把 characters / outfits / weapons / props 四个模块统一成一张表：
 *   CATEGORIES   分类（角色 / 服装 / 兵器 / 道具）
 *   listAssets   列出某分类下所有条目的元数据（label / desc）
 *   buildAsset   按「分类 + id」生成可直接挂到场景的 Group
 *   assetStats   统计三角面 / 网格数 / 材质数（≈ Draw Call）
 *   libraryTotals 全库汇总，供图鉴面板调试用
 *
 * 所有条目都是纯顶点程序生成，零外部资源；
 * 材质由 materials.js 全局单例复用，几何体每次新建（因此可安全 dispose）。
 */

import { countTris } from './geometry.js';
import { materialCount } from './materials.js';
import {
  MEASURE, CHARACTER_IDS, buildCharacter, characterMeta, buildOutfitPreview,
  attachOutfitAura, outfitShape,
} from './characters.js';
import { createHumanoidRig, buildSkinnedRig, createPoseBones } from '../entities/rig.js';
import { baseReady, createBaseRig } from './basemodel.js';
import { OUTFIT_IDS, outfitMeta } from './outfits.js';
import { WEAPONS, buildWeapon, weaponMeta } from './weapons.js';
import { PROP_IDS, buildProp, propMeta } from './props.js';

const WEAPON_IDS = WEAPONS.map((spec) => spec.id);

function weaponLevel(id) {
  const index = WEAPON_IDS.indexOf(id);
  return index < 0 ? 0 : index;
}

/** 把体型尺寸翻译成骨架参数（髋 / 腰 / 胸 / 颈 / 头与四肢关节位置） */
export function rigDim(m) {
  return {
    hipY: m.hip, waistY: m.waist, chestY: m.chest, neckY: m.neck, chinY: m.chin,
    headTop: m.top, shoulderX: m.shoulderX, shoulderY: m.shoulder,
    wristX: m.shoulderX + m.armLen, legX: m.legX,
    crotchY: m.hip - 0.10, kneeY: m.knee, ankleY: m.ankle,
  };
}

/**
 * 带骨骼的角色：顶点建模 → 自动蒙皮 → SkinnedMesh
 * 优先使用外部基准骨架（X Bot / Mixamo），骨架就绪前回落到程序化骨架，
 * 两条路径产出的 Group 结构一致，图鉴的换装 / 姿态 / 布料逻辑通用。
 */
function buildRiggedCharacter(id) {
  const base = createBaseRig(id);
  const source = buildCharacter(id, base ? { measure: base.measure } : {});
  const m = base ? base.measure : (source.userData.measure || MEASURE);

  let object;
  if (base) {
    const poseBones = createPoseBones(base.bones);
    object = buildSkinnedRig(source, base.rig, { poseBones });
  } else {
    object = buildSkinnedRig(source, createHumanoidRig(rigDim(m)));
  }

  object.userData.measure = m;
  object.userData.characterId = id;
  object.userData.baseSkeleton = !!base;
  /* 灵气是 Points，自动蒙皮不会搬走它，因此在蒙皮结果上重新挂一次 */
  attachOutfitAura(object, outfitShape(id, characterMeta(id).outfit));
  disposeObject(source);
  return object;
}

export const CATEGORIES = [
  {
    id: 'character',
    label: '角色',
    desc: '完整角色：裸身 + 服装，按部件拆分',
    ids: CHARACTER_IDS,
    meta: characterMeta,
    build: (id) => buildRiggedCharacter(id),
    statsBuild: (id) => buildCharacter(id),
  },
  {
    id: 'outfit',
    label: '服装',
    desc: '仅服装本体，不含人台，用于校验领口与下摆的独立外形',
    ids: OUTFIT_IDS,
    meta: outfitMeta,
    build: buildOutfitPreview,
  },
  {
    id: 'weapon',
    label: '兵器',
    desc: '五级佩剑，剑尖朝 +Y，握把在原点',
    ids: WEAPON_IDS,
    meta: (id) => weaponMeta(weaponLevel(id)),
    build: (id) => buildWeapon(weaponLevel(id)),
    statsBuild: (id) => buildWeapon(weaponLevel(id), { fx: false }),
  },
  {
    id: 'prop',
    label: '道具',
    desc: '场景与战斗道具，底面贴地 y=0',
    ids: PROP_IDS,
    meta: propMeta,
    build: buildProp,
  },
];

export const CATEGORY_IDS = CATEGORIES.map((category) => category.id);

/** 外部基准骨架的加载状态，图鉴在生成角色前先 await 一次 */
export { baseReady };

export function getCategory(id) {
  return CATEGORIES.find((category) => category.id === id) || CATEGORIES[0];
}

/** 某分类下全部条目的元数据 */
export function listAssets(categoryId) {
  const category = getCategory(categoryId);
  return category.ids.map((id) => Object.assign({ category: category.id }, category.meta(id)));
}

/** 生成单个资源，返回可直接 add 到场景的 Group */
export function buildAsset(categoryId, id) {
  const category = getCategory(categoryId);
  const object = category.build(id);
  object.userData.asset = { category: category.id, id };
  return object;
}

/** 三角面 / 网格 / 材质统计（网格数即该资源的 Draw Call 下限） */
export function assetStats(object) {
  const materials = new Set();
  let meshes = 0;
  object.traverse((child) => {
    if (!child.isMesh) return;
    meshes += 1;
    const list = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of list) if (material) materials.add(material);
  });
  return { tris: countTris(object), meshes, materials: materials.size };
}

/** 释放一棵资源树的几何体（材质是全局单例，不能释放；粒子材质是本实例私有，需要释放） */
export function disposeObject(object) {
  object.traverse((child) => {
    if ((child.isMesh || child.isPoints) && child.geometry) child.geometry.dispose();
    if (child.isPoints && child.material) child.material.dispose();
  });
}

/** 全库汇总：条目数 / 总面数 / 总网格数 / 共享材质数
 *  角色分类用 statsBuild 走未蒙皮版本，统计结果相同但省掉自动蒙皮的耗时 */
export function libraryTotals() {
  let items = 0;
  let tris = 0;
  let meshes = 0;
  for (const category of CATEGORIES) {
    const builder = category.statsBuild || category.build;
    for (const id of category.ids) {
      const object = builder(id);
      const stats = assetStats(object);
      tris += stats.tris;
      meshes += stats.meshes;
      items += 1;
      disposeObject(object);
    }
  }
  return { items, tris, meshes, materials: materialCount() };
}