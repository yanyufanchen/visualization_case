/**
 * 资源组件库 · 共享材质
 * ------------------------------------------------------------
 * 全库材质单例：同一「材质键」全局只创建一次，所有组件复用，
 * 保证零额外 Draw Call 开销，也不会产生材质泄漏。
 * 普通材质用 MeshStandardMaterial；锻纹金属改用 TSL 节点材质，
 * 这样图鉴的 WebGPU 渲染器与后处理管线（辉光）都能正确读取自发光。
 */

import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  uniform, positionLocal, mx_noise_float, mx_worley_noise_float,
  sin, pow, max, mix, clamp, vec3, float,
} from 'three/tsl';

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

/**
 * 布料：物理材质（MeshPhysicalMaterial），完全漫反射、零自发光。
 * 用 sheen 模拟织物掠射角的丝绒反光，粗布 / 棉麻都不会被光照打成一片死白。
 */
export function cloth(color, rough = 0.86) {
  return cached('cloth:' + color + ':' + rough, () => new THREE.MeshPhysicalMaterial({
    color, roughness: rough, metalness: 0,
    sheen: 0.3, sheenRoughness: 0.88,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35),
  }));
}

/** 丝绸：物理材质，低粗糙 + 更强的 sheen，做出缎面的斜向柔光 */
export function silk(color) {
  return cached('silk:' + color, () => new THREE.MeshPhysicalMaterial({
    color, roughness: 0.42, metalness: 0.04,
    sheen: 0.55, sheenRoughness: 0.6,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45),
  }));
}

/** 金属：金 / 银 / 钢 */
export function metal(color, rough = 0.3) {
  return cached('metal:' + color + ':' + rough, () => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.92,
  }));
}

/** 皮革：物理材质，低金属度、中粗糙，带一点皮面的柔和 sheen */
export function leather(color = COLORS.leather, rough = 0.62) {
  return cached('leather:' + color + ':' + rough, () => new THREE.MeshPhysicalMaterial({
    color, roughness: rough, metalness: 0.02,
    sheen: 0.2, sheenRoughness: 0.7,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25),
  }));
}

/* ------------------------------------------------------------
 * 锻纹金属：程序化「大马士革 / 折叠锻打」花纹 + 沿刀身流动的流光，
 * 另外支持常亮自发光（lit）与冰裂 / 火纹裂痕（crackle）。
 * 用 TSL 节点材质实现：同一份着色逻辑在 WebGPU 与 WebGL2 后端都能跑，
 * 且自发光写入 emissiveNode，图鉴的辉光后处理能直接吃到。
 * 所有锻纹材质共用同一个时间 uniform，由主循环 tickForge(elapsed) 推进。
 * ---------------------------------------------------------- */

const FORGE_CLOCK = uniform(0);

export function tickForge(seconds) {
  FORGE_CLOCK.value = seconds;
}

const rgbOf = (hex) => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
];

/**
 * 锻纹金属
 * @param {number} color 基础金属色
 * @param {number} rough 基础粗糙度
 * @param {object} opt {
 *   scale 花纹密度, glow 流光颜色, gain 流光强度, fold 折叠纹强度,
 *   lit 常亮自发光颜色, litGain 常亮强度, crackle 裂痕强度（用 worley 边界做冰裂 / 火纹）
 * }
 */
export function forgedMetal(color, rough = 0.28, opt = {}) {
  const scale = opt.scale ?? 30;
  const glow = opt.glow ?? 0;
  const gain = opt.gain ?? 0;
  const fold = opt.fold ?? 0.5;
  const lit = opt.lit ?? 0;
  const litGain = opt.litGain ?? 0;
  const crackle = opt.crackle ?? 0;
  const key = 'forge:' + color + ':' + rough + ':' + scale + ':' + glow + ':' + gain + ':' + fold
    + ':' + lit + ':' + litGain + ':' + crackle;
  return cached(key, () => {
    const base = rgbOf(color);
    const glowRgb = rgbOf(glow);
    const litRgb = rgbOf(lit);

    const mat = new MeshStandardNodeMaterial({ color, roughness: rough, metalness: 0.94 });
    const p = positionLocal;
    const n1 = mx_noise_float(p.mul(scale));
    const n2 = mx_noise_float(p.mul(scale * 3.6).add(11));
    const foldWave = sin(p.y.mul(210).add(n1.mul(5.5)).add(p.x.mul(6))).mul(0.5).add(0.5);

    const tint = vec3(base[0], base[1], base[2]);
    const shaded = tint.mul(n2.mul(0.26).add(0.86));
    mat.colorNode = mix(shaded, shaded.mul(vec3(1.12, 1.06, 0.97)), foldWave.mul(fold));

    mat.roughnessNode = clamp(
      float(rough).add(n2.sub(0.5).mul(0.18)).add(foldWave.sub(0.5).mul(0.14)),
      0.04, 0.92,
    );
    mat.metalnessNode = clamp(float(0.94).add(n1.sub(0.5).mul(0.06)), 0.55, 1.0);

    if (gain > 0 || litGain > 0 || crackle > 0) {
      const glowVec = vec3(glowRgb[0], glowRgb[1], glowRgb[2]);
      const litVec = vec3(litRgb[0], litRgb[1], litRgb[2]);
      const band = pow(max(sin(p.y.mul(13).add(FORGE_CLOCK.mul(-2.2)).add(n1.mul(2.4))), 0), 5);
      let emissive = glowVec.mul(band).mul(gain).mul(foldWave.mul(0.5).add(0.5));
      if (litGain > 0) emissive = emissive.add(litVec.mul(litGain));
      if (crackle > 0) {
        /* worley 边界：晶格交界处距离值偏大，提纯成细亮裂纹 */
        const cell = mx_worley_noise_float(p.mul(scale * 0.55));
        const edge = pow(clamp(cell.mul(1.9), 0, 1), 3);
        emissive = emissive.add(glowVec.mul(edge).mul(crackle));
      }
      mat.emissiveNode = emissive;
    }

    mat.customProgramCacheKey = () => key;
    return mat;
  });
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