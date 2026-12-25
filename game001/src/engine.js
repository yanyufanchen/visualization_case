/**
 * 渲染后端收口 · engine.js
 * ------------------------------------------------------------
 * 主场景与图鉴共用同一套渲染后端规则：
 *   1. 渲染器创建（WebGPU 优先，后端自动回退 WebGL 2）
 *   2. 尺寸缓存（setDrawingBufferSize 只在尺寸真变了才调用，避免重建交换链）
 *   3. 阴影刷新（关掉逐帧自动更新，改由 refreshShadows() 显式触发）
 *   4. maxTextureSize 探测（WebGPU 的 capabilities 没有这个值，必须分后端取）
 *   5. 材质升级钩子（把传统材质换成节点材质，为 TSL 着色做准备）
 */

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';

const FALLBACK_MAX_TEXTURE = 2048;
const DEFAULT_PIXEL_RATIO_CAP = 2;

export function createEngine(options = {}) {
  const {
    canvas,
    antialias = true,
    alpha = false,
    powerPreference = 'high-performance',
    forceWebGL = false,
    clearColor = null,
    clearAlpha = 1,
    pixelRatioCap = DEFAULT_PIXEL_RATIO_CAP
  } = options;

  /* forceWebGL 用来在驱动异常的环境里强制走 WebGL 2，
   * 平时留空即可，WebGPURenderer 自己会在 WebGPU 不可用时回退 */
  const renderer = new WebGPURenderer({ canvas, antialias, alpha, powerPreference, forceWebGL });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (clearColor !== null) renderer.setClearColor(clearColor, clearAlpha);

  const shadowLights = new Set();
  const upgradeHooks = [];
  const upgrades = new Map();

  let booting = null;
  let maxTextureSize = FALLBACK_MAX_TEXTURE;
  let width = 0;
  let height = 0;
  let ratio = 0;

  /* WebGPU 后端只暴露各向异性与 uniform 上限，纹理边长要读设备 limits；
   * 回退到 WebGL 2 时改读 gl.MAX_TEXTURE_SIZE，两者都拿不到才用保守值 */
  function probeMaxTextureSize() {
    const capabilities = renderer.capabilities;
    if (capabilities && typeof capabilities.maxTextureSize === 'number') return capabilities.maxTextureSize;
    const backend = renderer.backend;
    const limit = backend?.device?.limits?.maxTextureDimension2D;
    if (typeof limit === 'number') return limit;
    const gl = backend?.gl;
    if (gl) return gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return FALLBACK_MAX_TEXTURE;
  }

  function init() {
    if (!booting) {
      booting = renderer.init().then(() => {
        maxTextureSize = probeMaxTextureSize();
        return engine;
      });
    }
    return booting;
  }

  function resize(logicalWidth, logicalHeight, pixelRatio = 1) {
    const nextWidth = Math.max(1, Math.round(logicalWidth));
    const nextHeight = Math.max(1, Math.round(logicalHeight));
    const nextRatio = Math.max(0.25, Math.min(pixelRatio, pixelRatioCap));
    if (nextWidth === width && nextHeight === height && nextRatio === ratio) return false;
    width = nextWidth;
    height = nextHeight;
    ratio = nextRatio;
    /* 逻辑尺寸 + 像素比一次写进画布：像素比变化时不会像
     * setPixelRatio + setSize 那样内部连做两遍缓冲重建 */
    renderer.setDrawingBufferSize(nextWidth, nextHeight, nextRatio);
    return true;
  }

  /* 阴影改成事件驱动：节点管线按 light.shadow.autoUpdate 决定是否重绘，
   * 逐帧重绘一张 2048 的阴影图代价太高，只在光源/范围真变了才标脏 */
  function registerShadowLight(light) {
    if (!light || !light.shadow) return light;
    light.shadow.autoUpdate = false;
    shadowLights.add(light);
    return light;
  }

  function refreshShadows() {
    for (const light of shadowLights) light.shadow.needsUpdate = true;
  }

  function upgradeMaterial(material) {
    if (!material || material.isNodeMaterial) return material;
    const cached = upgrades.get(material);
    if (cached) return cached;
    let next = null;
    for (const hook of upgradeHooks) {
      next = hook(material);
      if (next) break;
    }
    /* 没有钩子接手就交给渲染器的材质库自动转换；
     * 缓存保证同一份传统材质只升级一次，材质共享关系不被打散 */
    if (!next) next = renderer.library.fromMaterial(material);
    if (!next) next = material;
    upgrades.set(material, next);
    return next;
  }

  function upgradeMaterials(root) {
    if (!root) return root;
    root.traverse((object) => {
      const material = object.material;
      if (!material) return;
      object.material = Array.isArray(material)
        ? material.map((item) => upgradeMaterial(item))
        : upgradeMaterial(material);
    });
    return root;
  }

  const engine = {
    renderer,
    init,
    resize,
    registerShadowLight,
    refreshShadows,
    upgradeMaterials,
    onUpgradeMaterial(hook) {
      upgradeHooks.push(hook);
      return engine;
    },
    get domElement() {
      return renderer.domElement;
    },
    get maxTextureSize() {
      return maxTextureSize;
    },
    get isWebGPU() {
      return renderer.backend?.isWebGPUBackend === true;
    },
    get size() {
      return { width, height, ratio };
    }
  };

  return engine;
}