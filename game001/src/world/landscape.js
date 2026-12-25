import * as THREE from 'three';
import { TerrainGenerator } from 'three/addons/generators/TerrainGenerator.js';
import { createLandscapeMaterial } from './materials.js';

/**
 * 远景山峦
 * 园区本身是手工建模的皇家园林，地面不能推倒重来；
 * 园外这一圈用 TerrainGenerator 生成：域扭曲噪声 + 热侵蚀的岩层山脊，
 * 一直铺到雾的尽头，飞起来或者站在园边时才看得到真正的天际线。
 * 园内的地形会被压到水面以下，不与园区地面打架。
 */
export function buildLandscape(textures, opts = {}) {
  const bounds = opts.bounds;
  const center = opts.center || (bounds ? bounds.getCenter(new THREE.Vector3()) : new THREE.Vector3());
  const halfWidth = opts.halfWidth ?? (bounds ? (bounds.max.x - bounds.min.x) / 2 : 1300);
  const halfDepth = opts.halfDepth ?? (bounds ? (bounds.max.z - bounds.min.z) / 2 : 900);
  const basin = opts.basin ?? -1.2;
  const blend = opts.blend ?? 520;

  const generator = new TerrainGenerator({
    seed: opts.seed ?? 7,
    size: opts.size ?? 5400,
    segments: opts.segments ?? 180,
    heightScale: opts.heightScale ?? 150,
    frequency: opts.frequency ?? 0.0015,
    octaves: 5,
    erosion: 0.78,
    warp: 0.45,
    valleyBias: 1.35,
    seaLevel: 0.02,
    talus: 1.05,
    talusPasses: 10
  });

  const group = generator.build();
  group.name = '远景·山峦';
  group.position.set(center.x, 0, center.z);

  const mesh = group.children[0];
  mesh.name = '远山地形';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (textures && textures.ground && textures.rock) {
    mesh.material = createLandscapeMaterial(textures, opts);
  }

  /* 园区范围内把山体压到水下：矩形外的距离做平滑过渡，
   * 过渡带够宽，园边就不会出现一道断崖 */
  const position = mesh.geometry.attributes.position;
  const array = position.array;
  for (let i = 0; i < array.length; i += 3) {
    const dx = Math.abs(array[i]) - halfWidth;
    const dz = Math.abs(array[i + 2]) - halfDepth;
    const outside = Math.max(dx, dz, 0);
    const t = Math.min(1, outside / blend);
    const m = 1 - t * t * (3 - 2 * t);
    array[i + 1] = array[i + 1] * (1 - m) + basin * m;
  }
  position.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere();

  return { group, mesh, generator };
}