/**
 * 资源组件库 · 体积火焰
 * ------------------------------------------------------------
 * 参考官方 webgpu_volume_fire 案例：不画贴片，而是在一个盒体里逐像素
 * 光线步进，每个采样点求一次「温度 / 密度」，再按黑体色带出射。这样火焰
 * 是有厚度、会自遮挡、边缘会翻滚的「火体」，而不是一堆加法混合的圆片。
 *
 * 官方的四个关键步骤，这里全部保留：
 *   1. 黑体色带   低温纯红 → 中温橙 → 高温淡黄（三段 smoothstep 插值）
 *   2. 温度幂次   ramp * temp^firePower，焰心爆亮、外焰迅速熄灭
 *   3. 自遮挡     沿视线方向累积光学厚度，Beer 定律 + 多次散射
 *   4. 抖动去带   interleaved gradient noise 错开每像素的起始距离，消步进条纹
 *
 * 与官方案例的两点差异：
 *
 *   a) 场是解析式的，不是 GPU 流体解算。官方跑 100×100×200 的速度场平流 /
 *      压力雅可比迭代 / 染料注入，对一柄挂在图鉴里的兵器太重了。这里把
 *      「温度 / 密度场」换成程序化火焰——刃轴附近的柱状热核 + 两层向上翻滚
 *      的噪声 + 随高度加剧的摆动，视觉要素一个不少，却不需要 Storage3DTexture
 *      与 compute pass，启动成本为零。
 *
 *   b) 步进区间自己算，不用 VolumeNodeMaterial 的默认行为。官方材质把光线
 *      从相机一路步进到片元，步长 = 相机距离 / steps；官方场景里的火体有好
 *      几米大，和相机距离同一量级，所以采样点几乎都落在火体里。这里的火焰
 *      盒只有 0.3 米，相机却在 2.4 米外，按那个步长走只有三四个采样点落在
 *      火焰内部——火焰会碎成噪点、条纹明显。所以这里用射线与盒体的解析交点
 *      求出「入点 → 出点」这一段，只在这一段里步进，每一步都落在火体里。
 *      步数从 40 降到 26，质量反而更高，开销更低。
 *
 * 两种气质靠同一套参数切换，不需要两套着色器：
 *   焰（默认）  热核细而亮、吸收强、温度衰减快 —— 赤霄那种「一线赤光」
 *   气（gas）   热核粗而暗、径向膨胀、多次散射拉满、温度随高度冷却 —— 龙渊
 *               那种「烧起来的烟气」：没有锐利的焰心，只有一团会翻滚、会自
 *               遮挡、越往上越冷的绛红雾体
 *   关键开关：expand（径向随高度膨胀）、spread（密度外壳宽度）、
 *             tempGain / tempDecay（整体温度与沿高度的冷却）、
 *             noiseScale / riseSpeed（翻滚尺度与上升速度）、wisp（高频撕边）
 */

import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, uniform, mix, clamp, pow, exp, min, max, sin,
  smoothstep, length, normalize, mx_noise_float, time, cameraPosition, positionWorld,
  modelWorldMatrixInverse, interleavedGradientNoise, screenCoordinate, Loop,
} from 'three/tsl';

const tmpColor = new THREE.Color();

/** 十六进制色 → 线性空间的 Vector3（Color 自动做 sRGB → Linear 换算） */
function linearRGB(hex) {
  tmpColor.setHex(hex);
  return new THREE.Vector3(tmpColor.r, tmpColor.g, tmpColor.b);
}

/**
 * 生成一团体积火焰
 * @param {object} opt
 *   y0            火焰底部高度（米）
 *   height        盒体高度（米）
 *   width         盒体在 X/Z 上的边长（米）
 *   steps         盒体内光线步进的步数：26 已足够细腻，代价线性上升
 *   intensity     出射强度。步进累积了整条弦长的密度，量级在几十
 *   firePower     温度幂次，越大焰心越集中
 *   absorption    自遮挡吸收系数（Beer 定律的 sigma 倍率）
 *   multiScattering 多次散射混合比（0~1，越大火体内部越通透）
 *   powder        powder 效应强度：密度低处更亮，烟体蓬松感的关键
 *   ambient       无遮挡环境项，避免火体深处死黑
 *   colorStart / colorMid / colorEnd  黑体色带的三档颜色
 *   coreRadius    热核半径（归一化：1 = 盒体半宽）
 *   expand        径向随高度膨胀系数（0 = 向上收口，>0 = 气体向上摊开）
 *   spread        密度外壳相对热核的宽度倍率（越大外层「雾」越厚）
 *   turbulence    噪声撕裂强度
 *   sway          随高度加剧的横向摆动
 *   noiseScale    噪声频率（小 = 大团翻滚，大 = 细碎火舌）
 *   riseSpeed     噪声沿高度上卷的速度
 *   wisp          高频撕边权重（让轮廓碎成絮状）
 *   edgeFade      盒体边界柔化宽度（0~0.5，气体摊满盒子时要调大）
 *   tempGain      整体温度倍率（<1 = 更冷更红，烟气感的来源）
 *   tempDecay     温度随高度衰减（顶部冷却成红雾）
 *   flicker       整体明暗跳动幅度
 *   x / z         盒体中心在水平面上的偏移
 *   name / renderOrder
 */
export function createVolumeFlame(opt = {}) {
  const y0 = opt.y0 ?? 0;
  const height = opt.height ?? 0.78;
  const width = opt.width ?? 0.3;
  const steps = Math.max(6, (opt.steps ?? 26) | 0);

  /* 与官方同款的三档黑体色带 */
  const uFireStart = uniform(linearRGB(opt.colorStart ?? 0xfff2c0));
  const uFireMid = uniform(linearRGB(opt.colorMid ?? 0xff8a1a));
  const uFireEnd = uniform(linearRGB(opt.colorEnd ?? 0xff1a00));

  const uSize = uniform(new THREE.Vector3(width, height, width));
  const uHalf = uniform(new THREE.Vector3(width * 0.5, height * 0.5, width * 0.5));
  const uIntensity = uniform(opt.intensity ?? 80);
  const uFirePower = uniform(opt.firePower ?? 1.6);
  const uAbsorption = uniform(opt.absorption ?? 2.0);
  const uMultiScatter = uniform(opt.multiScattering ?? 1.0);
  const uPowder = uniform(opt.powder ?? 0.6);
  const uAmbient = uniform(opt.ambient ?? 0.12);
  const uCoreRadius = uniform(opt.coreRadius ?? 0.36);
  const uExpand = uniform(opt.expand ?? 0.0);
  const uSpread = uniform(opt.spread ?? 2.6);
  const uTurbulence = uniform(opt.turbulence ?? 1.0);
  const uSway = uniform(opt.sway ?? 0.55);
  const uNoiseScale = uniform(opt.noiseScale ?? 2.4);
  const uRiseSpeed = uniform(opt.riseSpeed ?? 1.6);
  const uWisp = uniform(opt.wisp ?? 0.12);
  const uEdgeFade = uniform(opt.edgeFade ?? 0.08);
  const uTempGain = uniform(opt.tempGain ?? 1.0);
  const uTempDecay = uniform(opt.tempDecay ?? 0.0);
  const uFlicker = uniform(1.0);

  /**
   * 柱状热核半径：默认底部最粗、向上收细，火舌才有收口；
   * expand 打开后反过来向上摊开，气体才会「散」而不是「收」
   */
  const coreAt = (h) => uCoreRadius
    .mul(smoothstep(0.0, 0.55, float(1.0).sub(h)).mul(0.4).add(0.6))
    .mul(float(1.0).add(uExpand.mul(h.mul(h))));

  /** 竖直包络：底部起焰、顶部收口 */
  const envAt = (h) => smoothstep(0.0, 0.12, h).mul(float(1.0).sub(smoothstep(0.8, 1.0, h)));

  /**
   * 盒体左右 / 前后边界的柔化。竖直方向交给 envAt 管，这里不能一起算：
   * uvw.y 的跨度是整整一米，共用一个 edgeFade 会把火焰底部整片吃掉
   */
  const fadeAt = (uvw) => {
    const ex = min(uvw.x, float(1.0).sub(uvw.x));
    const ez = min(uvw.z, float(1.0).sub(uvw.z));
    return smoothstep(0.0, uEdgeFade, min(ex, ez));
  };

  /**
   * 温度 / 密度场，uvw 为盒体局部坐标 [0..1]，刃轴落在 x=z=0.5 上。
   * 返回 vec2(density, temperature)：温度窄而热（焰心），密度宽而胖（外焰）。
   */
  const sampleFire = Fn(([uvw]) => {
    const h = uvw.y;
    const px = uvw.x.sub(0.5).mul(2.0);
    const pz = uvw.z.sub(0.5).mul(2.0);

    /* 上升的热气被侧风推开：越靠上摆幅越大，火舌自然歪头 */
    const sway = sin(time.mul(1.7).add(h.mul(2.6)))
      .add(sin(time.mul(0.9).add(4.1)).mul(0.6))
      .mul(h.mul(h)).mul(uSway).mul(0.22);

    /* 噪声沿高度上卷：riseSpeed 越小，气团翻滚得越慢越黏稠 */
    const rise = time.mul(uRiseSpeed);
    const ns = uNoiseScale;

    /* 两层噪声：低频塑形（火舌走向 / 气团大块），高频撕边（焰梢碎屑） */
    const n1 = mx_noise_float(vec3(
      px.mul(ns),
      h.mul(ns).mul(0.62).sub(rise),
      pz.mul(ns),
    ));
    const n2 = mx_noise_float(vec3(
      px.mul(ns).mul(2.3).add(9.1),
      h.mul(ns).mul(1.66).sub(rise.mul(1.9)),
      pz.mul(ns).mul(2.3).add(2.7),
    ));

    /* 噪声直接把径向距离揉皱，等值面因此不断翻滚 */
    const r = length(vec2(px.sub(sway), pz)).add(n1.mul(0.3).add(n2.mul(uWisp)).mul(uTurbulence));

    const coreR = coreAt(h);
    const env = envAt(h);
    const hot = float(1.0).sub(smoothstep(0.0, coreR, r));
    const outer = float(1.0).sub(smoothstep(coreR.mul(0.35), coreR.mul(uSpread), r));
    /* 噪声既揉皱等值面，也轻微调制温度 / 密度。
     * 系数之和控制在 1 附近：加过头会把外焰也推到白热，气态火焰会「烧穿」 */
    const turb = n1.mul(0.38).add(n2.mul(0.2)).add(0.72);
    const fade = fadeAt(uvw);

    /* 温度随高度冷却：气态火焰越往上越是「红雾」而不是「火」 */
    const cool = float(1.0).sub(h.mul(uTempDecay));
    const temp = clamp(hot.mul(env).mul(turb).mul(uFlicker).mul(uTempGain).mul(cool), 0.0, 1.0);
    const dens = clamp(outer.mul(env).mul(turb).mul(uFlicker), 0.0, 1.0);

    return vec2(dens.mul(fade), temp.mul(fade));
  });

  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.blending = THREE.AdditiveBlending;
  material.depthWrite = false;
  /* 不测深度：火焰包着刃身，加法混合直接叠在刃面上就是「火在剑外面烧」。
   * 开着深度测试会把被刃面挡住的那部分火焰整片剔掉，轮廓会出现硬切口 */
  material.depthTest = false;
  material.side = THREE.FrontSide;
  material.fog = false;

  material.colorNode = Fn(() => {
    /* ① 入点：正面片的片元就是火焰盒离相机最近的表面 */
    const inv = modelWorldMatrixInverse;
    const entry = inv.mul(vec4(positionWorld, 1.0)).xyz;
    const camLocal = inv.mul(vec4(cameraPosition, 1.0)).xyz;

    /* ② 局部空间里的视线方向（盒体无缩放，局部单位 = 世界单位） */
    const dir = normalize(entry.sub(camLocal));

    /* ③ 解析求出口：三个轴各求一对交点，取最近的那个出射面。
     *    入点在盒内，所以只需 tMax；分母加极小量避免 d≈0 时 0/0 出 NaN */
    const t1 = uHalf.negate().sub(entry).div(dir.add(vec3(1e-5)));
    const t2 = uHalf.sub(entry).div(dir.add(vec3(1e-5)));
    const tExit = min(min(max(t1.x, t2.x), max(t1.y, t2.y)), max(t1.z, t2.z)).max(0.0);
    const stepSize = tExit.div(float(steps));

    /* ④ 每像素错开起始相位（IGN），消除步进条纹 */
    const dither = interleavedGradientNoise(screenCoordinate.xy);

    /* 三条累积：主通道（Beer 自遮挡）、多次散射通道、无遮挡环境项 */
    const acc = vec3(0.0).toVar();
    const trans = float(1.0).toVar();
    const transMulti = float(1.0).toVar();

    Loop(steps, ({ i }) => {
      const t = stepSize.mul(float(i).add(dither));
      const uvw = entry.add(dir.mul(t)).div(uSize).add(0.5);

      /* toVar：一个采样点只求一次场。若直接读 field.x / field.y，
       * 节点图会把同一个函数调用复制成两份，噪声开销翻倍 */
      const field = sampleFire(uvw).toVar();
      const dens = field.x;
      const temp = field.y;

      /* 黑体色带：黑 → 纯红 → 橙 → 淡黄，与官方 fireRamp 完全同构 */
      const red = mix(vec3(0.0), uFireEnd, smoothstep(0.05, 0.35, temp));
      const orange = mix(red, uFireMid, smoothstep(0.35, 0.65, temp));
      const fireColor = mix(orange, uFireStart, smoothstep(0.65, 1.0, temp));

      /* 温度的幂次：焰心爆亮，外焰迅速熄灭。
       * pow 的底数夹一个极小值：temp 恰为 0 时部分驱动会给出 NaN */
      const emission = fireColor.mul(pow(temp.max(1e-4), uFirePower)).mul(uIntensity).mul(uFlicker);

      /* powder：密度低处（体积边缘 / 絮状梢部）更亮，火体因此不「平」 */
      const powder = mix(float(1.0), float(1.0).sub(dens.mul(0.9)), uPowder);

      /* 视线方向的透射率：Beer 定律，多次散射用一个衰减慢得多的近似通道 */
      const lightT = mix(trans, transMulti, uMultiScatter).add(uAmbient);

      acc.addAssign(emission.mul(dens).mul(powder).mul(lightT).mul(stepSize));

      const sigma = dens.mul(uAbsorption);
      trans.mulAssign(exp(sigma.mul(stepSize).negate()));
      transMulti.mulAssign(exp(sigma.mul(0.22).mul(stepSize).negate()));
    });

    return acc;
  })();

  const geometry = new THREE.BoxGeometry(width, height, width);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = opt.name ?? 'volumeFlame';
  mesh.position.set(opt.x ?? 0, y0 + height * 0.5, opt.z ?? 0);
  mesh.renderOrder = opt.renderOrder ?? 3;
  mesh.frustumCulled = false;

  let clock = 0;
  const flickerAmount = opt.flicker ?? 0.18;

  function update(dt) {
    clock += dt;
    /* 三频正弦叠加做「火焰呼吸」，避免像呼吸灯一样规律 */
    const wobble = Math.sin(clock * 7.1) * 0.5
      + Math.sin(clock * 13.3 + 1.2) * 0.3
      + Math.sin(clock * 2.3) * 0.2;
    uFlicker.value = 1 + wobble * flickerAmount;
  }

  update(0);

  return {
    object: mesh,
    material,
    update,
    setIntensity(value) { uIntensity.value = value; },
    setColors(start, mid, end) {
      if (start !== undefined) uFireStart.value.copy(linearRGB(start));
      if (mid !== undefined) uFireMid.value.copy(linearRGB(mid));
      if (end !== undefined) uFireEnd.value.copy(linearRGB(end));
    },
    setVisible(value) { mesh.visible = value; },
    get visible() { return mesh.visible; },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}