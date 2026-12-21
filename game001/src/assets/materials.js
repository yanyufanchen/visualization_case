/**
 * 资源组件库 · 共享材质
 * ------------------------------------------------------------
 * 全库材质单例：同一「材质键」全局只创建一次，所有组件复用，
 * 保证零额外 Draw Call 开销，也不会产生材质泄漏。
 * 全部使用 MeshStandardMaterial（与游戏主渲染器一致）。
 */

import * as THREE from 'three';

export const COLORS = {
  skin: 0xd9a882,
  skinShade: 0xc08f6b,
  hair: 0x15141a,
  hairSheen: 0x2b2836,
  eye: 0x14161c,
  lip: 0x9c5f52,
  white: 0xf3f0e7,
  whiteShade: 0xd9d3c4,
  jade: 0xdceee6,
  jadeShade: 0xb2cfc4,
  crimson: 0xf3e2de,
  crimsonShade: 0xd7b8b2,
  ink: 0x39414e,
  inkShade: 0x262d38,
  gold: 0xd8b064,
  goldDeep: 0xa67b33,
  silver: 0xc3ccd6,
  steel: 0xd6dde4,
  leather: 0x2a2521,
  leatherLight: 0x4a4038,
  purple: 0x5d4a78,
  purpleDeep: 0x372a4a,
  wood: 0x6a4a33,
  jadeStone: 0x6fbf9a,
  ember: 0xd9703c,
};

const store = new Map();

function cached(key, make) {
  let m = store.get(key);
  if (!m) {
    m = make();
    m.userData.assetKey = key;
    store.set(key, m);
  }
  return m;
}

/** 布料：粗糙、无金属度，可指定 roughness / 微光泽 */
export function cloth(color, rough = 0.86) {
  return cached('cloth:' + color + ':' + rough, () => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.02,
  }));
}

/** 丝绸：带一点各向异性光泽的低粗糙布 */
export function silk(color) {
  return cached('silk:' + color, () => new THREE.MeshStandardMaterial({
    color, roughness: 0.42, metalness: 0.06,
  }));
}

/** 金属：金 / 银 / 钢 */
export function metal(color, rough = 0.3) {
  return cached('metal:' + color + ':' + rough, () => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.92,
  }));
}

/** 皮革：低金属度、中粗糙 */
export function leather(color = COLORS.leather, rough = 0.62) {
  return cached('leather:' + color + ':' + rough, () => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.05,
  }));
}

/** 肌肤 */
export function skin(color = COLORS.skin) {
  return cached('skin:' + color, () => new THREE.MeshStandardMaterial({
    color, roughness: 0.72, metalness: 0,
  }));
}

/** 发丝：低粗糙、微弱金属度模拟高光 */
export function hair(color = COLORS.hair) {
  return cached('hair:' + color, () => new THREE.MeshStandardMaterial({
    color, roughness: 0.34, metalness: 0.12,
  }));
}

/** 自发光：灯笼、灵玉、剑气 */
export function glow(color, intensity = 1.4) {
  return cached('glow:' + color + ':' + intensity, () => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, roughness: 0.5,
  }));
}

/** 宝石：透明高光 */
export function gem(color) {
  return cached('gem:' + color, () => new THREE.MeshStandardMaterial({
    color, roughness: 0.16, metalness: 0.3, transparent: true, opacity: 0.86,
  }));
}

/** 图鉴调试用的线框材质（不影响上面的共享单例） */
export function wireMat(color = 0x8fd6c4) {
  return cached('wire:' + color, () => new THREE.MeshBasicMaterial({
    color, wireframe: true,
  }));
}

export function disposeAll() {
  for (const m of store.values()) m.dispose();
  store.clear();
}

export function materialCount() {
  return store.size;
}