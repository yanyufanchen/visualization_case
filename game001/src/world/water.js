import * as THREE from 'three';
import { WaterMesh } from 'three/addons/objects/WaterMesh.js';

/* 水体法线贴图
 * 官方案例用的是 waternormals.jpg，这里按同一格式现场生成：
 * 四个八度的周期性格点噪声（格点按周期取模，四边天然连续，可无缝平铺），
 * 再用中心差分求梯度转成切线空间法线，编码成 (x,y,z)*0.5+0.5 的 RGB */
function waterNormalTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const data = image.data;

  const hash = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const wrap = (k, period) => ((k % period) + period) % period;
  const valueNoise = (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(wrap(xi, period), wrap(yi, period));
    const b = hash(wrap(xi + 1, period), wrap(yi, period));
    const c = hash(wrap(xi, period), wrap(yi + 1, period));
    const d = hash(wrap(xi + 1, period), wrap(yi + 1, period));
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      let h = 0;
      let amp = 0.5;
      let freq = 1;
      let period = 4;
      for (let o = 0; o < 4; o++) {
        h += valueNoise(u * freq, v * freq, period) * amp;
        amp *= 0.5;
        freq *= 2;
        period *= 2;
      }
      heights[y * size + x] = h;
    }
  }

  const at = (x, y) => heights[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 湖水重建
 * 福海这一整片水面换成官方的 WaterMesh：法线扰动叠菲涅尔，
 * 再靠平面反射把岸上的建筑、树影映进水里。
 * 池水这类抬高的独立水面尺寸很小，反射收益不值，保留原来的节点材质。
 */
export function buildWater(root, opts = {}) {
  const targets = [];
  root.traverse((object) => {
    if (object.isMesh && object.userData.layer === 'water') targets.push(object);
  });
  if (!targets.length) return null;

  const normals = waterNormalTexture();
  const meshes = [];

  for (const source of targets) {
    const water = new WaterMesh(source.geometry, {
      waterNormals: normals,
      alpha: opts.alpha ?? 0.92,
      size: opts.size ?? 1.4,
      sunColor: opts.sunColor ?? 0xfff3e4,
      sunDirection: opts.sunDirection ? opts.sunDirection.clone() : new THREE.Vector3(0.6, 0.7, 0.35),
      waterColor: opts.waterColor ?? 0x1d3f47,
      distortionScale: opts.distortionScale ?? 8,
      resolutionScale: opts.resolutionScale ?? 0.32
    });
    water.name = (source.name || '湖水') + ' · WaterMesh';
    water.position.copy(source.position);
    water.quaternion.copy(source.quaternion);
    water.scale.copy(source.scale);
    water.receiveShadow = false;
    water.castShadow = false;
    /* 只有相机看得到水面时才提交：WaterMesh 的平面反射是在绘制它的材质时
     * 触发的（ReflectorNode.updateBeforeType = RENDER），关掉剔除等于每帧无条件
     * 多渲染一遍整场景；保留视锥剔除后，望山不望水时反射开销归零 */
    water.frustumCulled = true;
    source.visible = false;
    const parent = source.parent || root;
    parent.add(water);
    meshes.push(water);
  }

  return {
    meshes,
    /* 时间变化时把太阳方向 / 颜色同步过去，水面高光才跟着昼夜走 */
    tick(sunDirection, sunColor) {
      for (const water of meshes) {
        if (sunDirection) water.sunDirection.value.copy(sunDirection);
        if (sunColor) water.sunColor.value.copy(sunColor);
      }
    }
  };
}