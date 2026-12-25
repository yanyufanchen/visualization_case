/**
 * 资源组件库 · 粒子
 * ------------------------------------------------------------
 * 一套极轻量的程序化体积粒子（参考 particle 案例 06-smoke 的思路）：
 *   用「软圆贴图 + 加法混合的 Points」代替真实流体求解，
 *   粒子沿 +Y 上升、随高度收拢并做旋涡摆动，
 *   视觉上得到火焰、烟雾、灵气三类效果，代价只有一次 Draw Call。
 *
 * createAura() 返回一个可挂到任意 Group 的对象：
 *   object    THREE.Points（几何体与材质都是本实例私有，可安全 dispose）
 *   update(dt) 逐帧推进
 *   setColor / setOpacity / setSize / setCount 运行时调参
 *
 * 四种运动模式：
 *   rise   上升灵气（原有行为）
 *   swirl  绕轴螺旋：沿剑身缠绕的灵光丝带，用于「流云」的水流特效
 *   flame  火焰：贴刃上升 + 湍流摆动 + 顶端焦红，用于赤霄 / 龙渊
 *   snow   落雪：自上而下缓降 + 左右轻摆，用于「霜刃」的雪花粒子
 *   smoke  烟雾：缓慢上升 + 半径持续膨胀 + 侧向漂移
 *
 * createSpriteAura() 是与官方 webgpu_particles 案例同构的「GPU 精灵粒子」：
 * 每颗粒子是一个实例化 Sprite（billboard 四边形），位置 / 尺寸 / 旋转 /
 * 颜色 / 透明度全部由 TSL 节点在 GPU 上算出来，CPU 每帧只写回位置与寿命两个
 * instanced attribute。相比 Points，Sprite 在 WebGPU 下可以做出大尺寸、带软边
 * 与噪声扰动的火舌，而不是只能画 1 像素点。
 *
 * createFluidRibbon() 另出一层「加色流体曲面」，用扭曲的半透明飘带
 * 模拟淡蓝色环绕的流体，比纯粒子更接近参考图的流动感。
 */

import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import {
  time, uv, vec2, vec3, float, uniform, mix, clamp, pow, sin, smoothstep,
  length, mx_noise_float, instancedBufferAttribute,
} from 'three/tsl';

let spriteTex = null;

/** 把十六进制色写进 vec3 uniform（Color 自动做 sRGB → 线性换算） */
const tmpColor = new THREE.Color();
function setUniformColor(uniformNode, hex) {
  tmpColor.setHex(hex);
  uniformNode.value.set(tmpColor.r, tmpColor.g, tmpColor.b);
}

/** 软圆粒子贴图：中心亮、边缘透明的径向渐变，全库共用一张 */
export function softSprite() {
  if (spriteTex) return spriteTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  spriteTex = new THREE.CanvasTexture(canvas);
  spriteTex.colorSpace = THREE.SRGBColorSpace;
  spriteTex.needsUpdate = true;
  return spriteTex;
}

/**
 * 生成一团体积粒子
 * @param {object} opt
 *   count       粒子数
 *   y0          起始高度
 *   height      上升总高度
 *   radius      水平半径
 *   size        粒子尺寸（米）
 *   color       颜色（火焰的刃口色 / 灵气色）
 *   color2      顶端色：配合火焰做出「根黄梢红」的渐变
 *   opacity     不透明度
 *   rise        每秒上升比例（1 表示 1 秒走完全程）
 *   swirl       每秒绕轴旋转弧度
 *   mode        'rise' | 'swirl' | 'flame' | 'snow'
 *   turns       swirl 模式下沿高度缠绕的圈数
 *   turbulence  flame 模式下横向湍流强度
 *   additive    是否加法混合（火焰 / 灵气用 true，烟雾用 false）
 *   jitter      逐粒子相位抖动强度
 */
export function createAura(opt = {}) {
  const count = Math.max(1, opt.count || 24);
  const y0 = opt.y0 ?? 0;
  const height = opt.height ?? 0.8;
  const radius = opt.radius ?? 0.12;
  const rise = opt.rise ?? 0.35;
  const swirl = opt.swirl ?? 0.9;
  const jitter = opt.jitter ?? 1;
  const mode = opt.mode || 'rise';
  const turns = opt.turns ?? 2.2;
  const turbulence = opt.turbulence ?? 0.03;
  const TAU = Math.PI * 2;

  const positions = new Float32Array(count * 3);
  const state = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    state[i * 4] = Math.random() * Math.PI * 2;
    state[i * 4 + 1] = Math.random();
    state[i * 4 + 2] = 0.35 + Math.random() * 0.65;
    state[i * 4 + 3] = rise * (0.7 + Math.random() * 0.7);
    const rad = radius * state[i * 4 + 2];
    positions[i * 3] = Math.cos(state[i * 4]) * rad;
    positions[i * 3 + 1] = y0 + state[i * 4 + 1] * height;
    positions[i * 3 + 2] = Math.sin(state[i * 4]) * rad;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, y0 + height * 0.5, 0), Math.max(height, radius) * 1.6
  );

  const tipHex = opt.color2 ?? 0;
  const baseColor = new THREE.Color(opt.color ?? 0xffcf86);
  const tipColor = new THREE.Color(tipHex);
  const colorArr = new Float32Array(count * 3);
  let colorAttr = null;
  if (tipHex) {
    for (let i = 0; i < count; i++) {
      colorArr[i * 3] = baseColor.r;
      colorArr[i * 3 + 1] = baseColor.g;
      colorArr[i * 3 + 2] = baseColor.b;
    }
    colorAttr = new THREE.BufferAttribute(colorArr, 3);
    geometry.setAttribute('color', colorAttr);
  }

  const material = new THREE.PointsMaterial({
    map: softSprite(),
    color: tipHex ? 0xffffff : baseColor.getHex(),
    size: opt.size ?? 0.06,
    transparent: true,
    opacity: opt.opacity ?? 0.7,
    depthWrite: false,
    sizeAttenuation: true,
    vertexColors: !!tipHex,
    blending: opt.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  material.fog = false;

  const points = new THREE.Points(geometry, material);
  points.name = opt.name || 'aura';
  points.frustumCulled = false;
  points.renderOrder = opt.renderOrder ?? 2;

  const attr = geometry.attributes.position;
  const arr = attr.array;
  let clock = 0;

  function update(dt) {
    clock += dt;
    const step = Math.min(0.05, dt);
    const descending = mode === 'snow';
    for (let i = 0; i < count; i++) {
      const i4 = i * 4;
      state[i4 + 1] += step * state[i4 + 3] * (descending ? -1 : 1);
      if (state[i4 + 1] > 1) {
        state[i4 + 1] -= 1;
        state[i4] = Math.random() * Math.PI * 2;
        state[i4 + 2] = 0.35 + Math.random() * 0.65;
      } else if (state[i4 + 1] < 0) {
        state[i4 + 1] += 1;
        state[i4] = Math.random() * Math.PI * 2;
        state[i4 + 2] = 0.35 + Math.random() * 0.65;
      }
      const t = state[i4 + 1];

      let angle;
      let rad;
      let wob = 0;
      if (mode === 'swirl') {
        /* 角度由高度决定：不同高度的粒子落在同一螺旋线上，串成缠绕剑身的流体丝 */
        angle = state[i4] + t * turns * TAU + clock * swirl * 0.3;
        rad = radius * state[i4 + 2] * (0.55 + 0.45 * Math.sin(Math.PI * t))
          * (1 + 0.22 * Math.sin(clock * 1.7 + i * 1.3));
      } else if (mode === 'flame') {
        state[i4] += step * swirl * (0.5 + state[i4 + 2]);
        angle = state[i4];
        /* 底部贴刃、顶端收拢，横向湍流做出被风撩动的火舌 */
        rad = radius * state[i4 + 2] * (1 - 0.85 * t)
          * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.12)));
        wob = Math.sin(clock * 6.4 + i * 2.1 + t * 8.0) * turbulence * (0.15 + t);
      } else if (mode === 'snow') {
        /* 落雪：只做很慢的横向漂移，越接近底部散得越开，像在刃前飘落 */
        state[i4] += step * swirl * (0.2 + state[i4 + 2] * 0.35);
        angle = state[i4];
        rad = radius * (0.42 + 0.58 * state[i4 + 2]) * (1 + 0.30 * (1 - t));
        wob = Math.sin(clock * 1.3 + i * 2.1) * 0.010 * jitter;
      } else {
        state[i4] += step * swirl * (0.5 + state[i4 + 2]);
        angle = state[i4];
        rad = radius * state[i4 + 2] * (1 - 0.62 * t);
        wob = Math.sin(clock * 2.4 + i * 1.7) * 0.014 * jitter;
      }

      arr[i * 3] = Math.cos(angle) * rad + wob;
      arr[i * 3 + 1] = y0 + t * height;
      arr[i * 3 + 2] = Math.sin(angle) * rad * 0.8 + wob * 0.6;

      if (colorAttr) {
        const k = Math.min(1, t * (mode === 'flame' ? 1.15 : 1));
        colorArr[i * 3] = baseColor.r + (tipColor.r - baseColor.r) * k;
        colorArr[i * 3 + 1] = baseColor.g + (tipColor.g - baseColor.g) * k;
        colorArr[i * 3 + 2] = baseColor.b + (tipColor.b - baseColor.b) * k;
      }
    }
    attr.needsUpdate = true;
    if (colorAttr) colorAttr.needsUpdate = true;
  }

  return {
    object: points,
    update,
    setColor(color) { material.color.setHex(color); },
    setOpacity(value) { material.opacity = value; },
    setSize(value) { material.size = value; },
    setVisible(value) { points.visible = value; },
    get visible() { return points.visible; },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * GPU 精灵粒子（火焰 / 烟雾 / 灵气）
 * ------------------------------------------------------------
 * 与官方 webgpu_particles 案例同构：
 *   1. 一个 Sprite + count=N 做实例化，每颗粒子是一个面向相机的四边形；
 *   2. 位置用 instancedBufferAttribute 作为 positionNode（CPU 每帧写回）；
 *   3. 尺寸 / 旋转 / 颜色 / 透明度用 TSL 节点在 GPU 上按「寿命 + 随机种子」求值，
 *      片元里再叠一层软边径向衰减与噪声扰动，得到不规则的火舌与烟团边缘。
 * 这样一层特效只有一次 Draw Call，且尺寸可以开到任意大。
 *
 * @param {object} opt
 *   count      粒子数
 *   mode       'rise' | 'swirl' | 'flame' | 'snow' | 'smoke'
 *   y0/height  粒子带的起始高度与总高度
 *   radius     水平半径
 *   rise       每秒推进的寿命比例（1 表示 1 秒走完全程）
 *   swirl      每秒绕轴旋转弧度；flame 下同时控制火舌卷动速度
 *   turbulence flame 模式的横向湍流强度
 *   drift      smoke 模式的侧向漂移强度
 *   turns      swirl 模式下沿高度缠绕的圈数
 *   size       粒子基础尺寸（米）
 *   sizeFrom/sizeTo  寿命 0 → 1 时的尺寸倍率（烟雾调大、火星调小）
 *   sizeJitter 逐粒子尺寸抖动幅度
 *   color/color2     根部色 / 顶端色，沿寿命渐变
 *   colorCurve 颜色渐变速度（>1 更快烧到顶端色）
 *   opacity    不透明度
 *   intensity  颜色亮度倍率（加法混合下 >1 会溢出成高光核心）
 *   softness   软边径向衰减指数，越大越「虚」
 *   wisp       噪声扰动强度（火舌 / 烟团的碎边）
 *   noiseScale/noiseSpeed  噪声密度与流动速度
 *   flicker/flickerSpeed   尺寸闪烁幅度与频率
 *   spin       逐粒子自转角速度（火焰慢转、烟团更慢）
 *   fadeIn/fadeOut         寿命首尾的淡入淡出区间
 *   additive   加法混合（火焰 / 灵气 true，烟雾 false）
 */
export function createSpriteAura(opt = {}) {
  const count = Math.max(1, opt.count || 24);
  const mode = opt.mode || 'rise';
  const y0 = opt.y0 ?? 0;
  const height = opt.height ?? 0.8;
  const radius = opt.radius ?? 0.12;
  const rise = opt.rise ?? 0.35;
  const swirl = opt.swirl ?? 0.9;
  const turns = opt.turns ?? 2.2;
  const turbulence = opt.turbulence ?? 0.03;
  const drift = opt.drift ?? 0.02;
  const jitter = opt.jitter ?? 1;

  const size = opt.size ?? 0.06;
  const sizeFrom = opt.sizeFrom ?? 1;
  const sizeTo = opt.sizeTo ?? 1;
  const sizeJitter = opt.sizeJitter ?? 0.35;

  const baseColor = new THREE.Color(opt.color ?? 0xffcf86);
  const tipColor = new THREE.Color(opt.color2 ?? opt.color ?? 0xffcf86);
  const colorCurve = opt.colorCurve ?? 1.15;
  const opacity = opt.opacity ?? 0.7;
  const intensity = opt.intensity ?? 1;
  const softness = opt.softness ?? 1.6;
  const wisp = opt.wisp ?? 0.35;
  const noiseScale = opt.noiseScale ?? 4.5;
  const noiseSpeed = opt.noiseSpeed ?? 0.6;
  const flicker = opt.flicker ?? 0.16;
  const flickerSpeed = opt.flickerSpeed ?? 7;
  const spin = opt.spin ?? 0.8;
  const fadeIn = opt.fadeIn ?? 0.08;
  const fadeOut = opt.fadeOut ?? 0.35;
  const additive = opt.additive !== false;
  const TAU = Math.PI * 2;

  /* 位置 / 寿命：每帧从 CPU 写回；随机种子：创建时固定 */
  const posArr = new Float32Array(count * 3);
  const lifeArr = new Float32Array(count);
  const seedArr = new Float32Array(count * 4);
  const state = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const i4 = i * 4;
    state[i4] = Math.random() * TAU;
    state[i4 + 1] = Math.random();
    state[i4 + 2] = 0.35 + Math.random() * 0.65;
    state[i4 + 3] = rise * (0.7 + Math.random() * 0.7);
    lifeArr[i] = state[i4 + 1];

    seedArr[i4] = Math.random();
    seedArr[i4 + 1] = (Math.random() * 2 - 1) * spin;
    seedArr[i4 + 2] = 1 - sizeJitter * 0.5 + Math.random() * sizeJitter;
    seedArr[i4 + 3] = Math.random();
  }

  const posAttr = new THREE.InstancedBufferAttribute(posArr, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const lifeAttr = new THREE.InstancedBufferAttribute(lifeArr, 1);
  lifeAttr.setUsage(THREE.DynamicDrawUsage);
  const seedAttr = new THREE.InstancedBufferAttribute(seedArr, 4);

  const life = instancedBufferAttribute(lifeAttr);
  const seed = instancedBufferAttribute(seedAttr);
  const phase = seed.x;
  const spinRate = seed.y;
  const sizeMul = seed.z;
  const noiseSeed = seed.w;

  const sizeUniform = uniform(size);
  const opacityUniform = uniform(opacity);
  /* 颜色用 vec3 uniform（Color 会先转成线性空间），避免 color 类型在数学节点里
   * 被隐式转换；运行时 setColor 直接改 uniform 的 value 即可 */
  const baseUniform = uniform(new THREE.Vector3(baseColor.r, baseColor.g, baseColor.b));
  const tipUniform = uniform(new THREE.Vector3(tipColor.r, tipColor.g, tipColor.b));

  /* 顶点：尺寸随寿命收缩 / 膨胀，再叠一层逐粒子呼吸闪烁 */
  const grow = mix(float(sizeFrom), float(sizeTo), life);
  const pulse = sin(time.mul(flickerSpeed).add(phase.mul(TAU)).add(noiseSeed.mul(9.0)))
    .mul(flicker).add(1.0);
  const sizeNode = sizeUniform.mul(sizeMul).mul(grow).mul(pulse);

  /* 顶点：颜色沿寿命从根部色烧到顶端色 */
  const colorNode = mix(baseUniform, tipUniform, clamp(life.mul(colorCurve), 0, 1))
    .mul(intensity);

  /* 片元：软边径向衰减 + 噪声碎边，做出不规则的火舌与烟团轮廓 */
  const uvNode = uv();
  const edgeDist = length(uvNode.sub(vec2(0.5)));
  const softEdge = pow(float(1).sub(smoothstep(0.04, 0.5, edgeDist)), softness);
  const grain = mx_noise_float(vec3(
    uvNode.x.mul(noiseScale),
    uvNode.y.mul(noiseScale),
    time.mul(noiseSpeed).add(noiseSeed.mul(17.0)),
  ));
  const grainMask = grain.mul(wisp).add(1.0);

  const fadeInNode = smoothstep(0.0, Math.max(0.001, fadeIn), life);
  const fadeOutNode = float(1).sub(smoothstep(float(1 - fadeOut), 1.0, life));
  const alphaNode = clamp(
    fadeInNode.mul(fadeOutNode).mul(softEdge).mul(grainMask).mul(opacityUniform), 0, 1,
  );

  const material = new SpriteNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
  material.positionNode = instancedBufferAttribute(posAttr);
  material.scaleNode = vec2(sizeNode);
  material.rotationNode = phase.mul(TAU).add(time.mul(spinRate)).add(life.mul(0.5));
  material.colorNode = colorNode;
  material.opacityNode = alphaNode;

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.name = opt.name || 'spriteAura';
  sprite.frustumCulled = false;
  sprite.renderOrder = opt.renderOrder ?? 2;

  /* Sprite 的几何体是 1×1 的单位四边形，包围盒量出来会虚胖一圈；
   * 这里直接给出按粒子带算的真实包围盒，图鉴自动取景才不会被撑大 */
  const pad = radius * 1.8 + size * 1.2;
  sprite.boundingBox = new THREE.Box3(
    new THREE.Vector3(-pad, y0 - pad, -pad),
    new THREE.Vector3(pad, y0 + height + pad * 1.2, pad),
  );

  let clock = 0;

  function update(dt) {
    clock += dt;
    const step = Math.min(0.05, dt);
    const descending = mode === 'snow';

    for (let i = 0; i < count; i++) {
      const i4 = i * 4;
      state[i4 + 1] += step * state[i4 + 3] * (descending ? -1 : 1);
      if (state[i4 + 1] > 1) {
        state[i4 + 1] -= 1;
        state[i4] = Math.random() * TAU;
        state[i4 + 2] = 0.35 + Math.random() * 0.65;
      } else if (state[i4 + 1] < 0) {
        state[i4 + 1] += 1;
        state[i4] = Math.random() * TAU;
        state[i4 + 2] = 0.35 + Math.random() * 0.65;
      }
      const t = state[i4 + 1];

      let angle;
      let rad;
      let wob = 0;
      if (mode === 'swirl') {
        /* 角度由高度决定：不同高度的粒子落在同一螺旋线上，串成缠绕剑身的流体丝 */
        angle = state[i4] + t * turns * TAU + clock * swirl * 0.3;
        rad = radius * state[i4 + 2] * (0.55 + 0.45 * Math.sin(Math.PI * t))
          * (1 + 0.22 * Math.sin(clock * 1.7 + i * 1.3));
      } else if (mode === 'flame') {
        state[i4] += step * swirl * (0.5 + state[i4 + 2]);
        angle = state[i4];
        /* 刃根贴刃、中段鼓起、顶端收拢，横向湍流做出被风撩动的火舌 */
        const bulge = Math.sin(Math.PI * Math.min(1, t * 1.15));
        rad = radius * state[i4 + 2] * (1 - 0.8 * t) * (0.45 + 0.55 * bulge);
        wob = Math.sin(clock * 6.2 + i * 2.1 + t * 7.5) * turbulence * (0.2 + t * 1.3);
      } else if (mode === 'smoke') {
        /* 烟团：上升很慢，半径一路膨胀，被侧风推开并左右摇晃 */
        state[i4] += step * swirl * (0.12 + state[i4 + 2] * 0.2);
        angle = state[i4];
        rad = radius * state[i4 + 2] * (0.5 + 1.2 * t)
          * (1 + 0.18 * Math.sin(clock * 0.9 + i * 1.7));
        wob = Math.sin(clock * 0.8 + i * 2.3) * drift * (0.4 + t * 2.2);
      } else if (mode === 'snow') {
        /* 落雪：只做很慢的横向漂移，越接近底部散得越开，像在刃前飘落 */
        state[i4] += step * swirl * (0.2 + state[i4 + 2] * 0.35);
        angle = state[i4];
        rad = radius * (0.42 + 0.58 * state[i4 + 2]) * (1 + 0.30 * (1 - t));
        wob = Math.sin(clock * 1.3 + i * 2.1) * 0.010 * jitter;
      } else {
        state[i4] += step * swirl * (0.5 + state[i4 + 2]);
        angle = state[i4];
        rad = radius * state[i4 + 2] * (1 - 0.62 * t);
        wob = Math.sin(clock * 2.4 + i * 1.7) * 0.014 * jitter;
      }

      posArr[i * 3] = Math.cos(angle) * rad + wob;
      posArr[i * 3 + 1] = y0 + t * height;
      posArr[i * 3 + 2] = Math.sin(angle) * rad * 0.8 + wob * 0.6;
      lifeArr[i] = t;
    }

    posAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
  }

  update(0);

  return {
    object: sprite,
    count,
    update,
    setColor(color) { setUniformColor(baseUniform, color); },
    setTipColor(color) { setUniformColor(tipUniform, color); },
    setOpacity(value) { opacityUniform.value = value; },
    setSize(value) { sizeUniform.value = value; },
    setVisible(value) { sprite.visible = value; },
    get visible() { return sprite.visible; },
    dispose() {
      /* Sprite 的四边形几何体是全库共享的单例，不能在此释放 */
      material.dispose();
    },
  };
}

/**
 * 加色流体飘带：沿 Y 轴缠绕剑身的半透明曲面。
 * 用「绕轴扭曲的筒状网格 + 加法混合」模拟淡蓝色环绕的流体，
 * 每帧只重算顶点位置，代价极低；配合 swirl 粒子即得到参考图的流水感。
 * @param {object} opt { y0, height, radius, turns, speed, opacity, color, strands, wobble }
 */
export function createFluidRibbon(opt = {}) {
  const y0 = opt.y0 ?? 0;
  const height = opt.height ?? 1.0;
  const radius = opt.radius ?? 0.09;
  const turns = opt.turns ?? 2.6;
  const speed = opt.speed ?? 0.55;
  const opacity = opt.opacity ?? 0.18;
  const wobble = opt.wobble ?? 0.3;
  const strands = Math.max(1, opt.strands ?? 2);
  const nu = 26;
  const nv = 30;
  const TAU = Math.PI * 2;

  const vertCount = strands * nu * nv;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let s = 0; s < strands; s++) {
    const base = s * nu * nv;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const idx = base + j * nu + i;
        uvs[idx * 2] = i / (nu - 1);
        uvs[idx * 2 + 1] = j / (nv - 1);
      }
    }
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a = base + j * nu + i;
        const b = a + 1;
        const c = a + nu;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, y0 + height * 0.5, 0), Math.max(height, radius * 2) * 1.8
  );

  const material = new THREE.MeshBasicMaterial({
    color: opt.color ?? 0x8fd3ff,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  material.fog = false;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = opt.name || 'fluidRibbon';
  mesh.frustumCulled = false;
  mesh.renderOrder = opt.renderOrder ?? 3;

  const attr = geometry.attributes.position;
  const arr = attr.array;
  let clock = 0;

  function write(phase) {
    for (let s = 0; s < strands; s++) {
      const base = s * nu * nv;
      const strandPhase = phase + s * TAU / strands;
      for (let j = 0; j < nv; j++) {
        const v = j / (nv - 1);
        const twist = strandPhase + v * turns * TAU;
        /* 沿高度呼吸的半径 + 边缘收窄，让飘带像被水流卷动 */
        const rBase = radius * (0.72 + 0.5 * Math.sin(Math.PI * v))
          * (1 + wobble * Math.sin(clock * 1.6 + v * 5.5));
        for (let i = 0; i < nu; i++) {
          const u = i / (nu - 1);
          const ang = twist + u * TAU;
          /* 端部收成细丝，避免筒口露边 */
          const taper = Math.sin(Math.PI * Math.min(1, Math.max(0, v * 1.04)) ) ** 0.55;
          const r = rBase * taper * (0.85 + 0.15 * Math.sin(clock * 3.1 + v * 9.0 + u * TAU));
          const idx = base + j * nu + i;
          arr[idx * 3] = Math.cos(ang) * r;
          arr[idx * 3 + 1] = y0 + v * height;
          arr[idx * 3 + 2] = Math.sin(ang) * r;
        }
      }
    }
    attr.needsUpdate = true;
  }

  write(0);

  function update(dt) {
    clock += dt;
    write(clock * speed);
  }

  return {
    object: mesh,
    update,
    setColor(color) { material.color.setHex(color); },
    setOpacity(value) { material.opacity = value; },
    setVisible(value) { mesh.visible = value; },
    get visible() { return mesh.visible; },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}