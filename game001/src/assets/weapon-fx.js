/**
 * 资源组件库 · 兵器特效
 * ------------------------------------------------------------
 * 用「GPU 精灵粒子」按兵器描述逐级叠加，让五件兵器一眼可辨：
 *
 *   青锋  零星寒芒（无灵气，只偶尔闪一下冷白火星）
 *   流云  刃身淡蓝流光 + 外绕一层流动水气（swirl 螺旋缠绕）
 *   霜刃  刃面冰裂纹自发光 + 绕刃缓降的雪花
 *   赤霄  刃脊一线赤光 + 紧贴刃身的锐利橙焰 + 赤烟 + 溅射火星
 *   龙渊  烟气状体积火焰（会翻滚、越往上越冷的绛红雾体）+ 紫烟 + 大量飞散火星
 *         赤霄 / 龙渊 另外挂一层「剑体辉光」：刃轴上的十字加法光带
 *
 * 火焰与烟雾参考官方 webgpu_particles 案例的做法：每颗粒子都是一个
 * 面向相机的实例化 Sprite，位置由 instancedBufferAttribute 每帧写回，
 * 尺寸 / 自转 / 颜色 / 透明度全部交给 TSL 节点按「寿命 + 随机种子」求值，
 * 片元里再叠一层软边衰减与噪声碎边，得到不规则的火舌与烟团轮廓。
 * 每个特效层只是一次 Draw Call。
 *
 * 龙渊另挂一团「体积火焰」（volume-fire.js，参考官方 webgpu_volume_fire）：
 * 光线步进的黑体火体做主干，参数按「气态」调（膨胀、低温度、强多次散射），
 * 所以它是一团会翻滚的绛红烟焰，与赤霄那种贴着刃身的锐利橙焰一眼可分。
 */

import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, uniform, vec3, uv, pow, float, smoothstep } from 'three/tsl';
import { createSpriteAura } from './particles.js';
import { createVolumeFlame } from './volume-fire.js';

/**
 * 层级配置：layers 里每一项对应一层粒子
 *   kind  仅作命名（fire / core / smoke / ember / mist / snow）
 *   其余字段直接透传给 createSpriteAura，见 particles.js 的参数表
 */
export const WEAPON_FX = [
  {
    id: 'qingfeng',
    layers: [
      {
        kind: 'ember', count: 8, color: 0xdff2ff, color2: 0x9fd8ff,
        size: 0.011, sizeFrom: 1.0, sizeTo: 0.35, intensity: 1.3,
        rise: 0.55, opacity: 0.5, spin: 0.7, flicker: 0.35, fadeOut: 0.5,
      },
    ],
  },
  {
    id: 'liuyun',
    layers: [
      {
        kind: 'mist', count: 64, mode: 'swirl', turns: 3.2, swirl: 1.6,
        color: 0xcfeaff, color2: 0x6fc0ff, size: 0.030,
        sizeFrom: 0.7, sizeTo: 1.2, intensity: 1.4,
        rise: 0.42, opacity: 0.55, softness: 2.4, wisp: 0.45,
        noiseScale: 5.0, noiseSpeed: 0.8, spin: 0.5, fadeOut: 0.3,
      },
      {
        kind: 'ember', count: 14, color: 0xeaf7ff, color2: 0x8fd3ff,
        size: 0.012, sizeFrom: 1.0, sizeTo: 0.4, intensity: 1.6,
        rise: 0.5, opacity: 0.55, spin: 1.0, flicker: 0.3,
      },
    ],
  },
  {
    id: 'shuangren',
    layers: [
      {
        kind: 'snow', count: 72, mode: 'snow', swirl: 0.7, radius: 0.17,
        color: 0xffffff, color2: 0xdff2ff, size: 0.020,
        sizeFrom: 1.25, sizeTo: 0.55, intensity: 1.5,
        rise: 0.09, opacity: 0.85, softness: 1.2, wisp: 0.25,
        spin: 1.4, flicker: 0.2, fadeIn: 0.15,
      },
      {
        kind: 'ember', count: 20, color: 0xf2fbff, color2: 0x9fe0ff,
        size: 0.012, sizeFrom: 1.0, sizeTo: 0.3, intensity: 1.7,
        rise: 0.6, opacity: 0.6, spin: 1.1, flicker: 0.35,
      },
    ],
  },
  {
    id: 'chixiao',
    light: { color: 0xff7a30, intensity: 0.035, distance: 0.9, flicker: 0.22 },
    /* 剑体辉光：刃轴十字光带，让「刃脊一线赤光」真正溢出来。
     * 强度不宜过高——加法混合会把刃面纹理压平，只留一层柔光即可 */
    bladeGlow: { color: 0xff5a2e, intensity: 0.5, widthScale: 1.5, softness: 2.5, taper: 0.8, flicker: 0.22 },
    layers: [
      {
        kind: 'smoke', count: 40, mode: 'smoke', swirl: 0.35, drift: 0.05,
        color: 0x7a2418, color2: 0x2b0d0a, size: 0.18,
        sizeFrom: 0.6, sizeTo: 2.4, sizeJitter: 0.6, intensity: 1.0,
        rise: 0.16, opacity: 0.30, additive: false, softness: 1.3,
        wisp: 0.55, noiseScale: 3.0, noiseSpeed: 0.5, spin: 0.25,
        fadeIn: 0.18, fadeOut: 0.45,
      },
      {
        /* 锐利橙焰：火舌紧贴刃身，卷动慢、体积小 —— 与龙渊的烟气团正相反 */
        kind: 'fire', count: 96, mode: 'flame', swirl: 0.75,
        turbulence: 0.04, color: 0xffe08a, color2: 0xff2a08,
        colorCurve: 1.4, size: 0.072, sizeFrom: 0.45, sizeTo: 1.35,
        sizeJitter: 0.45, intensity: 1.9, rise: 0.34, opacity: 0.9,
        softness: 1.5, wisp: 0.5, noiseScale: 3.6, noiseSpeed: 1.1,
        flicker: 0.22, flickerSpeed: 8, spin: 0.9, fadeOut: 0.35,
      },
      {
        kind: 'core', count: 44, mode: 'flame', swirl: 1.0,
        turbulence: 0.022, color: 0xfff4d0, color2: 0xff8a2a,
        colorCurve: 1.0, size: 0.038, sizeFrom: 0.5, sizeTo: 0.85,
        intensity: 2.7, rise: 0.40, opacity: 0.92, softness: 1.9,
        wisp: 0.35, noiseScale: 5.0, noiseSpeed: 1.4,
        flicker: 0.28, flickerSpeed: 11, spin: 1.2, fadeOut: 0.3,
      },
      {
        kind: 'ember', count: 26, color: 0xffd27a, color2: 0xff5a1e,
        size: 0.013, sizeFrom: 1.0, sizeTo: 0.3, intensity: 2.4,
        rise: 0.85, opacity: 0.9, spin: 1.3, flicker: 0.4,
        jitter: 1.6, fadeOut: 0.4,
      },
    ],
  },
  {
    id: 'longyuan',
    light: { color: 0xff8a3a, intensity: 0.06, distance: 1.0, flicker: 0.26 },
    /* 剑体辉光：比赤霄更宽更亮，衬出「深渊吐息」的厚度 */
    bladeGlow: { color: 0xff8a3a, intensity: 0.7, widthScale: 1.75, softness: 2.0, taper: 0.95, flicker: 0.26 },
    /* 体积火焰主干（对齐官方 webgpu_volume_fire），这里按「气态」调：
     *   expand / spread 大   → 热核随高度摊开，密度外壳很厚，像一团膨胀的雾
     *   tempGain 低 / tempDecay 高 → 没有白热焰心，整体偏绛红，越往上越冷
     *   absorption 低 + powder 高  → 通透、边缘发亮，是「烟」而不是「火」
     *   noiseScale 小 / riseSpeed 慢 → 大块气团慢慢上卷，撕边细碎
     * heightScale / widthScale 以刃长与绕刃半径为基准，跟着兵器尺寸缩放
     *
     * 强度量级说明：这里的 intensity 是「每米弦长的出射亮度」，光线步进会把
     * 整条弦长上的密度累积起来，所以量级在几十到一两百，而不是几千 */
    flame: {
      heightScale: 1.2,
      widthScale: 1.5,
      steps: 26,
      intensity: 120,
      firePower: 1.0,
      absorption: 4.0,
      multiScattering: 0.85,
      powder: 0.85,
      ambient: 0.35,
      coreRadius: 0.34,
      expand: 1.2,
      spread: 2.0,
      turbulence: 1.35,
      sway: 1.15,
      noiseScale: 1.7,
      riseSpeed: 1.0,
      wisp: 0.26,
      edgeFade: 0.14,
      tempGain: 0.74,
      tempDecay: 0.62,
      flicker: 0.24,
      colorStart: 0xffb352,
      colorMid: 0xe24a12,
      colorEnd: 0x8c1408,
    },
    layers: [
      {
        /* 烟气：龙渊的主体是「烧起来的雾」，烟要压得住场面 */
        kind: 'smoke', count: 64, mode: 'smoke', swirl: 0.55, drift: 0.08,
        color: 0x6a2a10, color2: 0x1c0f1a, size: 0.24,
        sizeFrom: 0.6, sizeTo: 3.2, sizeJitter: 0.7, intensity: 1.0,
        rise: 0.15, opacity: 0.4, additive: false, softness: 1.3,
        wisp: 0.68, noiseScale: 2.4, noiseSpeed: 0.42, spin: 0.18,
        fadeIn: 0.16, fadeOut: 0.5,
      },
      {
        /* 边缘撕裂层：只沿气团外缘补几缕不规则火舌，
         * 打破体积火体过于光滑的等值面；数量和亮度都压得很低，
         * 不能抢走「气体」的主体气质 */
        kind: 'fire', count: 36, mode: 'flame', swirl: 2.2,
        turbulence: 0.11, color: 0xffb060, color2: 0xc81a04,
        colorCurve: 1.8, size: 0.11, sizeFrom: 0.5, sizeTo: 1.9,
        sizeJitter: 0.7, intensity: 1.1, rise: 0.42, opacity: 0.34,
        softness: 1.2, wisp: 0.9, noiseScale: 2.6, noiseSpeed: 0.85,
        flicker: 0.36, flickerSpeed: 6, spin: 0.7, fadeOut: 0.55,
      },
      {
        kind: 'ember', count: 42, color: 0xffe6a8, color2: 0xff3a10,
        size: 0.014, sizeFrom: 1.0, sizeTo: 0.3, intensity: 2.8,
        rise: 0.9, opacity: 0.92, spin: 1.4, flicker: 0.45,
        jitter: 1.7, fadeOut: 0.4,
      },
    ],
  },
];

/* 绘制顺序：烟在最里层（被火焰覆盖），火焰在外，火星最靠前 */
const RENDER_ORDER = { smoke: 1, fire: 2, core: 3, mist: 2, snow: 2, glow: 2, ember: 4, volume: 3 };

const clampLevel = (lv) => Math.max(0, Math.min(WEAPON_FX.length - 1, lv | 0));

/**
 * 剑体辉光：沿刃轴十字交叉的两片加法混合光带
 * ------------------------------------------------------------
 * 「剑在发光」这件事本来应该交给后处理 bloom，但项目有两个渲染上下文：
 *   · 图鉴（codex.js）走 WebGPU RenderPipeline + BloomNode，吃 emissive 通道
 *   · 主场景走普通 WebGL 渲染，没有后处理管线
 * 所以这里不依赖后处理：直接用几何体把柔光画出来，两个上下文表现一致，
 * 而且宽度 / 亮度 / 闪烁全部可调，不必为了发光去改整条管线。
 *
 * 两片平面绕 Y 轴交叉 90°：一片正对 +Z、一片正对 +X，图鉴里兵器会绕 Y 轴
 * 旋转，任意角度都至少有一片接近正面，不会出现光带突然消失。
 */
function createBladeGlow(opt = {}) {
  const c = new THREE.Color(opt.color ?? 0xff7a2e);
  const uColor = uniform(new THREE.Vector3(c.r, c.g, c.b));
  const uIntensity = uniform(opt.intensity ?? 1.0);
  const uFlicker = uniform(1.0);

  const height = opt.height ?? 0.78;
  const width = opt.width ?? 0.18;
  const taper = opt.taper ?? 0.85;
  const softness = opt.softness ?? 2.2;

  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.blending = THREE.AdditiveBlending;
  material.depthWrite = false;
  /* 关掉深度测试：光带是穿在刃身内部的，开着深度测试会被刃面整片挡掉。
   * 加法混合 + 不测深度 = 光从刃身里「渗」出来，正是要的辉光 */
  material.depthTest = false;
  material.side = THREE.DoubleSide;
  material.fog = false;

  material.colorNode = Fn(() => {
    const p = uv();
    /* 横向：中心最亮、向两侧按幂次衰减；越靠刃尖越窄，贴合收锋的刃形 */
    const dx = p.x.sub(0.5).abs().mul(2.0).mul(float(1.0).add(p.y.mul(taper)));
    const across = pow(float(1.0).sub(dx).max(0.0), softness);
    /* 纵向：护手处亮起，刃尖前收掉，避免光带飘出剑身之外 */
    const along = smoothstep(0.0, 0.10, p.y).mul(float(1.0).sub(smoothstep(0.86, 1.0, p.y)));
    return uColor.mul(across).mul(along).mul(uIntensity).mul(uFlicker);
  })();

  const geometry = new THREE.PlaneGeometry(width, height);
  const group = new THREE.Group();
  group.name = opt.name ?? 'bladeGlow';
  for (let i = 0; i < 2; i++) {
    const plane = new THREE.Mesh(geometry, material);
    plane.rotation.y = (i * Math.PI) / 2;
    plane.renderOrder = opt.renderOrder ?? RENDER_ORDER.glow;
    group.add(plane);
  }
  group.position.set(opt.x ?? 0, (opt.y0 ?? 0.052) + height * 0.5, opt.z ?? 0);

  let clock = 0;
  const flickerAmount = opt.flicker ?? 0.2;
  function update(dt) {
    clock += dt;
    /* 与火焰同频不同相：光带跟着火舌轻微起伏，但不会同步闪成灯 */
    const wobble = Math.sin(clock * 5.7) * 0.55 + Math.sin(clock * 12.1 + 2.3) * 0.45;
    uFlicker.value = 1 + wobble * flickerAmount;
  }
  update(0);

  return {
    object: group,
    material,
    update,
    setIntensity(value) { uIntensity.value = value; },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * 给一柄剑挂上等级特效
 * @param {THREE.Group} root buildWeapon 返回的根节点
 * @param {number} level 0..4
 */
export function attachWeaponFx(root, level) {
  const spec = WEAPON_FX[clampLevel(level)];
  const weaponSpec = root.userData.spec || { blade: 0.78, width: 0.032, baseY: 0.052 };
  const group = new THREE.Group();
  group.name = 'weaponFx';

  const layers = [];
  const span = weaponSpec.blade;
  const baseY = weaponSpec.baseY ?? 0.052;
  const radius = weaponSpec.width * 2.2 + 0.02;

  /* 火焰光源：让「外裹橙焰」真正照亮暗铁刃身与护手，亮度随火舌跳动。
   * 无论有没有火都挂上这盏灯（无火时强度为 0），这样切换兵器时场景的
   * 灯光数量保持不变，WebGPU 不必重建管线 */
  const lightCfg = spec.light || { color: 0xff7a30, intensity: 0, distance: 1, flicker: 0 };
  const fireLight = new THREE.PointLight(lightCfg.color, lightCfg.intensity, lightCfg.distance, 2);
  fireLight.name = 'weaponFireLight';
  fireLight.position.set(0, baseY + span * 0.42, radius * 0.8);
  fireLight.castShadow = false;
  group.add(fireLight);

  /* 体积火焰：光线步进的黑体火体，作为龙渊的主干火焰 */
  let flame = null;
  if (spec.flame) {
    const f = spec.flame;
    flame = createVolumeFlame({
      ...f,
      name: 'weaponFx-' + spec.id + '-volume',
      y0: baseY,
      height: span * (f.heightScale ?? 0.95),
      width: radius * (f.widthScale ?? 1.4),
      renderOrder: RENDER_ORDER.volume,
    });
    group.add(flame.object);
  }

  /* 剑体辉光：赤霄 / 龙渊各一层，颜色跟着火焰走，宽度按刃宽缩放 */
  let glow = null;
  if (spec.bladeGlow) {
    const g = spec.bladeGlow;
    glow = createBladeGlow({
      ...g,
      name: 'weaponFx-' + spec.id + '-glow',
      y0: baseY,
      height: span * (g.heightScale ?? 0.94),
      width: radius * (g.widthScale ?? 1.6),
      renderOrder: RENDER_ORDER.glow,
    });
    group.add(glow.object);
  }

  for (const layer of spec.layers) {
    const aura = createSpriteAura({
      ...layer,
      name: 'weaponFx-' + spec.id + '-' + layer.kind,
      y0: baseY,
      height: span * 0.95,
      radius: layer.radius ?? radius,
      renderOrder: RENDER_ORDER[layer.kind] ?? 2,
    });
    group.add(aura.object);
    layers.push(aura);
  }

  root.add(group);

  let clock = 0;
  const lightBase = lightCfg.intensity;
  const lightFlicker = lightCfg.flicker;

  const api = {
    group,
    layers,
    flame,
    glow,
    level: clampLevel(level),
    update(dt) {
      clock += dt;
      if (flame) flame.update(dt);
      if (glow) glow.update(dt);
      for (const l of layers) l.update(dt);
      if (lightBase > 0) {
        /* 两个不同频率的正弦叠加，避免亮度像呼吸一样规律 */
        const wobble = Math.sin(clock * 9.3) * 0.6 + Math.sin(clock * 21.7 + 1.7) * 0.4;
        fireLight.intensity = lightBase * (1 + wobble * lightFlicker);
      }
    },
    setVisible(v) { group.visible = v; },
    dispose() {
      if (flame) flame.dispose();
      if (glow) glow.dispose();
      for (const l of layers) l.dispose();
      group.clear();
      if (group.parent) group.parent.remove(group);
    },
  };
  root.userData.fx = api;
  return api;
}