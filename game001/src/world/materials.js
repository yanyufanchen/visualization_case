import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  uniform, texture, positionWorld, positionViewDirection, cameraViewMatrix,
  materialColor, vec2, vec3, vec4, float, mix, clamp, pow, abs, max, dot, length,
  normalWorld
} from 'three/tsl';

const TEXTURE_LOADER = new THREE.TextureLoader();

/* 贴图统计：平均亮度与平均色。
 * 亮度增益把细节层的整体明暗拉回 1，避免整体变亮变暗；
 * 平均色倒数则把颜色归一，让贴图只贡献「色差变化」而不改写材质本身的色相 */
function textureStats(texture) {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(texture.image, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const count = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i] / 255;
    g += data[i + 1] / 255;
    b += data[i + 2] / 255;
  }
  r /= count;
  g /= count;
  b /= count;
  const lum = 0.32 * r + 0.56 * g + 0.12 * b;
  return {
    gain: lum > 0.02 ? 1 / lum : 1,
    inv: [r > 0.02 ? 1 / r : 1, g > 0.02 ? 1 / g : 1, b > 0.02 ? 1 / b : 1]
  };
}

function loadTexture(url, srgb) {
  return new Promise((resolve) => {
    TEXTURE_LOADER.load(
      url,
      (texture) => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        const stats = srgb ? textureStats(texture) : { gain: 1, inv: [1, 1, 1] };
        texture.userData.gain = stats.gain;
        texture.userData.inv = stats.inv;
        resolve(texture);
      },
      undefined,
      () => resolve(null)
    );
  });
}

export async function loadDetailTextures() {
  const [plaster, wood, rock, ground, plasterN, woodN, rockN] = await Promise.all([
    loadTexture('tex/plaster_a.jpg', true),
    loadTexture('tex/wood_a.jpg', true),
    loadTexture('tex/rock_a.jpg', true),
    loadTexture('tex/ground_a.jpg', true),
    loadTexture('tex/plaster_n.jpg', false),
    loadTexture('tex/wood_n.jpg', false),
    loadTexture('tex/rock_n.jpg', false)
  ]);
  return { plaster, wood, rock, ground, plasterN, woodN, rockN };
}

const DETAIL_LAYER_SPECS = {
  '彩绘与石木': [
    { key: 'plaster', normal: 'plasterN', scale: 0.052, strength: 0.62, normalStrength: 0.5 },
    { key: 'wood', normal: 'woodN', scale: 0.32, strength: 0.34, normalStrength: 0.32 }
  ],
  '琉璃与瓦面': [
    { key: 'plaster', normal: 'plasterN', scale: 0.085, strength: 0.3, normalStrength: 0.26 }
  ],
  '草木': [
    { key: 'ground', scale: 0.14, strength: 0.78 },
    { key: 'plaster', normal: 'plasterN', scale: 0.42, strength: 0.16, normalStrength: 0.18 }
  ]
};

/* 节点材质与普通材质的共享属性：GLB 上的外观配置原样搬过去，
 * 之后由 colorNode / roughnessNode / normalNode 接管需要改写的通道 */
const SHARED_PROPS = [
  'name', 'userData', 'color', 'map', 'alphaMap', 'normalMap', 'normalScale',
  'roughness', 'roughnessMap', 'metalness', 'metalnessMap', 'aoMap', 'aoMapIntensity',
  'emissive', 'emissiveMap', 'emissiveIntensity', 'lightMap', 'lightMapIntensity',
  'bumpMap', 'bumpScale', 'alphaTest', 'transparent', 'opacity', 'side', 'vertexColors',
  'flatShading', 'depthWrite', 'depthTest', 'dithering', 'envMapIntensity', 'fog',
  'visible', 'toneMapped', 'blending'
];

function toNodeMaterial(material) {
  const nodeMaterial = new MeshStandardNodeMaterial();
  for (const key of SHARED_PROPS) {
    const value = material[key];
    if (value !== undefined) nodeMaterial[key] = value;
  }
  nodeMaterial.name = material.name;
  return nodeMaterial;
}

/**
 * 三平面投影
 * 用世界空间法线做轴向权重，同一张贴图按 zy / xz / xy 三个投影各采一次，
 * 权重取五次方后再归一，避免斜面上三张投影糊成一层灰。
 * 贴图按世界坐标取样，建筑、实例化树木都不需要 UV，接缝也不会被拉伸。
 */
function triplanarWeights() {
  const axis = clamp(abs(normalWorld), float(0), float(1));
  const weighted = pow(axis, vec3(5));
  const total = max(weighted.x.add(weighted.y).add(weighted.z), float(1e-4));
  return weighted.div(total);
}

function triplanar(tex, p, w) {
  return texture(tex, p.zy).rgb.mul(w.x)
    .add(texture(tex, p.xz).rgb.mul(w.y))
    .add(texture(tex, p.xy).rgb.mul(w.z));
}

/* 把三张投影的切空间法线按投影轴 swizzle 回世界空间再加权：
 * X 投影 u→z v→y n→x，Y 投影 u→x v→z n→y，Z 投影 u→x v→y n→z */
function triplanarNormal(tex, p, w) {
  const nx = texture(tex, p.zy).rgb.mul(2).sub(1);
  const ny = texture(tex, p.xz).rgb.mul(2).sub(1);
  const nz = texture(tex, p.xy).rgb.mul(2).sub(1);
  return vec3(nx.z, nx.y, nx.x).mul(w.x)
    .add(vec3(ny.x, ny.z, ny.y).mul(w.y))
    .add(vec3(nz.x, nz.y, nz.z).mul(w.z));
}

/* 细节色差层：颜色按平均色归一后只贡献变化，材质本身的色相保持不变 */
function detailAlbedo(layers, w) {
  let shade = vec3(1, 1, 1);
  for (const layer of layers) {
    const p = positionWorld.mul(layer.scale);
    const sampled = triplanar(layer.tex, p, w)
      .mul(vec3(layer.inv[0], layer.inv[1], layer.inv[2]));
    shade = shade.mul(mix(vec3(1, 1, 1), clamp(sampled, vec3(0.55), vec3(1.95)), float(layer.strength)));
  }
  return shade;
}

/* 法线细节层：几何法线上叠加扰动，最后转到视图空间交给 normalNode */
function detailNormal(layers, w) {
  let blended = vec3(0, 0, 0);
  let weight = 0;
  for (const layer of layers) {
    if (!layer.normalTex) continue;
    const p = positionWorld.mul(layer.scale);
    const strength = layer.normalStrength ?? 0.4;
    blended = blended.add(triplanarNormal(layer.normalTex, p, w).mul(float(strength)));
    weight = Math.max(weight, strength);
  }
  if (weight === 0) return null;
  const world = normalWorld.normalize().add(blended);
  return cameraViewMatrix.mul(vec4(world.normalize(), float(0))).xyz.normalize();
}

/* 地面：草地 / 岩坡 / 岸边土三层按坡度与海拔混合，大块噪声再压一层起伏，
 * 让陆地不再是「刷了漆的石头」，而是有草皮、碎石和湿土的物理表面 */
function injectGround(nodeMaterial, textures, opts = {}) {
  const w = triplanarWeights();
  const pw = positionWorld;
  const macro = texture(waterUniforms.ripple, pw.xz.mul(opts.macroScale ?? 0.0031))
    .r.mul(0.52).add(0.72);

  const grass = triplanar(textures.ground, pw.mul(0.058), w)
    .mul(triplanar(textures.ground, pw.mul(0.235), w).mul(0.8).add(0.2));
  const rock = triplanar(textures.rock, pw.mul(0.082), w)
    .mul(triplanar(textures.rock, pw.mul(0.33), w).mul(0.75).add(0.25));

  const up = clamp(normalWorld.y, float(-1), float(1));
  const steep = clamp(float(1).sub(up.mul(up).mul(1.45)), float(0), float(1));
  const high = clamp(pw.y.sub(6.4).mul(0.2), float(0), float(1));
  const rockMask = clamp(max(steep.mul(1.2), high.mul(0.85)), float(0), float(1));
  const shore = clamp(float(1).sub(abs(pw.y.sub(0.4)).mul(1.05)), float(0), float(1)).mul(0.6);

  const soil = grass.mul(vec3(0.92, 0.82, 0.62));
  const land = mix(grass, rock, rockMask).mul(macro);
  nodeMaterial.colorNode = mix(land, soil, shore);
  nodeMaterial.metalness = 0;
  nodeMaterial.roughness = 0.94;
  nodeMaterial.roughnessNode = clamp(
    mix(float(0.95), float(0.62), rockMask).sub(shore.mul(0.28)),
    float(0.08), float(1)
  );
  const relief = detailNormal([
    { normalTex: textures.rockN, scale: 0.082, normalStrength: 0.34 },
    { normalTex: textures.rockN, scale: 0.33, normalStrength: 0.22 }
  ], w);
  if (relief) nodeMaterial.normalNode = relief;
}

/* 园路：条石与铺地缝线，用岩石贴图压出块料质感，色相保留原材质 */
function injectPath(nodeMaterial, textures) {
  const w = triplanarWeights();
  const stone = triplanar(textures.rock, positionWorld.mul(0.16), w)
    .mul(triplanar(textures.plaster, positionWorld.mul(0.42), w).mul(0.7).add(0.3));
  nodeMaterial.colorNode = mix(materialColor.rgb.mul(1.15), stone.mul(vec3(0.94, 0.92, 0.88)), float(0.86));
  nodeMaterial.metalness = 0;
  nodeMaterial.roughness = 0.88;
  const relief = detailNormal([
    { normalTex: textures.rockN, scale: 0.16, normalStrength: 0.3 }
  ], w);
  if (relief) nodeMaterial.normalNode = relief;
}

/* 远景山峦：直接复用地面那套草/岩分层，海拔越高岩层占比越大 */
export function createLandscapeMaterial(textures, opts = {}) {
  const material = new MeshStandardNodeMaterial();
  material.name = '远山地形';
  material.envMapIntensity = opts.envIntensity ?? 0.9;
  if (!textures || !textures.ground || !textures.rock) {
    material.color.setHex(0x6b7157);
    material.roughness = 0.92;
    return material;
  }
  injectGround(material, textures, opts);
  return material;
}

function rippleTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const data = image.data;

  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const hash = (a, b) => {
      const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  const fbm = (x, y) => {
    let total = 0;
    let amp = 0.5;
    let freq = 1;
    for (let o = 0; o < 4; o++) {
      total += noise(x * freq, y * freq) * amp;
      amp *= 0.5;
      freq *= 2;
    }
    return total;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 6;
      const ny = (y / size) * 6;
      const value = fbm(nx, ny) * 0.7 + fbm(nx * 2.4 + 11.3, ny * 2.4 + 7.7) * 0.3;
      const c = Math.max(0, Math.min(255, Math.round(value * 255)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const waterUniforms = {
  ripple: rippleTexture(),
  time: uniform(0)
};

/**
 * 湖水
 * 三层滚动的噪声叠出高度场，用相邻采样差分当坡度：
 * 坡度既决定法线，也决定粗糙度（浪尖更光滑、水面更亮），
 * 再叠一层菲涅尔把正视角压深、掠射角提亮。
 */
function injectWater(nodeMaterial) {
  const ripple = waterUniforms.ripple;
  const clock = waterUniforms.time;

  const uv1 = positionWorld.xz.mul(0.011).add(vec2(clock.mul(0.012), clock.mul(0.0074)));
  const uv2 = positionWorld.xz.mul(0.029).sub(vec2(clock.mul(0.019), clock.mul(0.0142)));

  const h1 = texture(ripple, uv1).r;
  const h2 = texture(ripple, uv2).r;
  const h3 = texture(ripple, uv1.mul(2.3).add(vec2(0.37, 0.71))).r;

  const grad = vec2(h2.sub(h3), h1.sub(h2)).mul(6.4)
    .add(vec2(h1.sub(h2), h3.sub(h1)).mul(2.2));

  const waveNormal = vec3(grad.x.negate(), float(1), grad.y.negate()).normalize();
  /* 世界空间法线转到视图空间：viewMatrix 没有缩放，用 w = 0 的向量乘一次即可 */
  const viewNormal = cameraViewMatrix.mul(vec4(waveNormal, float(0))).xyz.normalize();
  const slope = clamp(length(grad), float(0), float(1));
  const fresnel = pow(
    clamp(float(1).sub(dot(viewNormal, positionViewDirection)), float(0), float(1)),
    float(3)
  );

  const base = materialColor.rgb;
  const deep = base.mul(0.42);
  const shallow = base.mul(0.86).add(vec3(0.035, 0.062, 0.06));
  const surface = mix(deep, shallow, float(0.55).add(fresnel.mul(0.45)))
    .add(vec3(0.24, 0.33, 0.36).mul(fresnel).mul(0.55));

  nodeMaterial.colorNode = surface;
  nodeMaterial.roughnessNode = mix(float(0.038), float(0.19), slope);
  nodeMaterial.normalNode = viewNormal;
}

export function dressPark(root, textures, opts = {}) {
  const converted = new Map();
  const envIntensity = opts.envIntensity ?? 1.15;

  const convert = (material, variant) => {
    const name = material.name || '';

    if (name.includes('湖水')) {
      const nodeMaterial = toNodeMaterial(material);
      nodeMaterial.metalness = 0.62;
      nodeMaterial.roughness = 0.055;
      nodeMaterial.color.setHex(0x8fd0cf);
      injectWater(nodeMaterial);
      return nodeMaterial;
    }

    if (name.includes('喷泉')) {
      const nodeMaterial = toNodeMaterial(material);
      nodeMaterial.roughness = 0.08;
      nodeMaterial.metalness = 0.1;
      nodeMaterial.opacity = 0.26;
      nodeMaterial.transparent = true;
      nodeMaterial.depthWrite = false;
      return nodeMaterial;
    }

    if (!textures) return material;

    /* 陆地与水岸：同一份材质也被石木建筑共用，所以按图层分成独立的节点材质，
     * 地面走草/岩/土的地形着色，建筑继续走贴图细节层 */
    if (variant === 'ground') {
      if (!textures.ground || !textures.rock) return material;
      const nodeMaterial = toNodeMaterial(material);
      injectGround(nodeMaterial, textures, opts);
      return nodeMaterial;
    }

    if (variant === 'path') {
      if (!textures.rock || !textures.plaster) return material;
      const nodeMaterial = toNodeMaterial(material);
      injectPath(nodeMaterial, textures);
      return nodeMaterial;
    }

    const spec = DETAIL_LAYER_SPECS[name];
    if (!spec) return material;

    const layers = spec
      .map((layer) => {
        const tex = textures[layer.key];
        if (!tex) return null;
        return {
          tex,
          inv: tex.userData.inv || [1, 1, 1],
          scale: layer.scale,
          strength: layer.strength,
          normalTex: layer.normal ? textures[layer.normal] : null,
          normalStrength: layer.normalStrength
        };
      })
      .filter(Boolean);
    if (!layers.length) return material;

    const nodeMaterial = toNodeMaterial(material);
    if (name.includes('琉璃')) {
      nodeMaterial.metalness = Math.max(nodeMaterial.metalness, 0.28);
      nodeMaterial.roughness = Math.min(nodeMaterial.roughness, 0.42);
    }
    const w = triplanarWeights();
    nodeMaterial.colorNode = materialColor.rgb.mul(detailAlbedo(layers, w));
    const relief = detailNormal(layers, w);
    if (relief) nodeMaterial.normalNode = relief;
    return nodeMaterial;
  };

  /* 同一份原材质只转换一次：多块网格共享材质时，转换后仍然共享，
   * 否则会被拆成 N 份节点材质，白白增加编译与 draw call。
   * 地面 / 园路与建筑共用同一份源材质，缓存键要带上图层变体 */
  const resolve = (material, variant) => {
    if (!material || Array.isArray(material)) return material;
    const key = material.uuid + '|' + variant;
    let next = converted.get(key);
    if (next === undefined) {
      next = convert(material, variant);
      next.envMapIntensity = envIntensity;
      if (next !== material) next.needsUpdate = true;
      converted.set(key, next);
    }
    return next;
  };

  root.traverse((object) => {
    if (!object.isMesh) return;
    const material = object.material;
    if (!material) return;
    const layer = object.userData.layer;
    const variant = layer === 'earth' ? 'ground' : layer === 'road' ? 'path' : 'default';
    const next = Array.isArray(material)
      ? material.map((item) => resolve(item, variant))
      : resolve(material, variant);
    if (next !== material) object.material = next;
    else material.needsUpdate = true;
  });

  const waterMaterials = [];
  for (const material of converted.values()) {
    if (material.name && material.name.includes('湖水')) waterMaterials.push(material);
  }

  return {
    waterMaterials,
    tick(elapsed) {
      waterUniforms.time.value = elapsed;
    }
  };
}