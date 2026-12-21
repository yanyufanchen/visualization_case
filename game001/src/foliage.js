import * as THREE from 'three';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';

const windUniform = { value: 0 };

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const TREE_PRESETS = [
  { preset: 'Oak Medium', seed: 137, barkTint: 0xf1e9db, leafTint: 0xdbe8c4 },
  { preset: 'Oak Large', seed: 733, barkTint: 0xe9dfcd, leafTint: 0xd2e2b8 },
  { preset: 'Ash Large', seed: 991, barkTint: 0xece4d4, leafTint: 0xd9e6c2 },
  { preset: 'Ash Medium', seed: 2617, barkTint: 0xe5dcc9, leafTint: 0xcfe0b2 },
  { preset: 'Pine Medium', seed: 4001, barkTint: 0xe8dfcd, leafTint: 0xbfd3ac },
  { preset: 'Aspen Medium', seed: 5521, barkTint: 0xf4ecdd, leafTint: 0xe2ecd0 }
];

function leafMaterial(base, tint) {
  const material = new THREE.MeshStandardMaterial({
    name: 'ez-leaves',
    map: base.map,
    color: new THREE.Color(tint),
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
    alphaTest: base.alphaTest ?? 0.5,
    dithering: true
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 iOrigin = instanceMatrix[ 3 ].xyz;
        float phase = iOrigin.x * 0.11 + iOrigin.z * 0.09;
        float sway = sin( uWindTime * 1.15 + phase ) * 0.05 * uv.y;
        transformed.x += sway;
        transformed.z += sway * 0.55;
      #endif`
    );
  };
  material.customProgramCacheKey = () => 'ez-leaves-wind';
  return material;
}

function barkMaterial(base, tint) {
  const material = new THREE.MeshStandardMaterial({
    name: 'ez-bark',
    map: base.map,
    normalMap: base.normalMap,
    roughnessMap: base.roughnessMap,
    color: new THREE.Color(tint),
    roughness: 0.94,
    metalness: 0
  });
  if (material.normalMap) material.normalScale.set(0.7, 0.7);
  return material;
}

function simplify(json) {
  if (json.leaves) {
    json.leaves.count = Math.max(6, Math.round(json.leaves.count * 0.5));
    json.leaves.size = (json.leaves.size ?? 2.5) * 1.12;
  }
  const branch = json.branch;
  if (!branch) return json;
  for (const key of Object.keys(branch.sections || {})) {
    branch.sections[key] = Math.max(1, Math.round(branch.sections[key] * 0.7));
  }
  for (const key of Object.keys(branch.segments || {})) {
    branch.segments[key] = Math.max(3, Math.round(branch.segments[key] * 0.62));
  }
  for (const key of Object.keys(branch.children || {})) {
    branch.children[key] = Math.max(2, branch.children[key] - 1);
  }
  return json;
}

function buildPrototype(spec) {
  const source = TreePreset[spec.preset] || TreePreset['Oak Medium'];
  const json = simplify(structuredClone(source));
  json.seed = spec.seed;

  const tree = new Tree();
  tree.loadFromJson(json);

  const branch = tree.branchesMesh.geometry;
  const leaf = tree.leavesMesh.geometry;
  branch.computeBoundingBox();
  leaf.computeBoundingBox();

  const box = new THREE.Box3().copy(branch.boundingBox).union(leaf.boundingBox);
  const height = Math.max(0.5, box.max.y - box.min.y);
  const offsetY = box.min.y;

  return {
    branch,
    leaf,
    height,
    offsetY,
    branchMaterial: barkMaterial(tree.branchesMesh.material, spec.barkTint),
    leafMaterial: leafMaterial(tree.leavesMesh.material, spec.leafTint)
  };
}

function collectPlacements(root, limit) {
  const sources = [];
  root.traverse((object) => {
    if (!object.isInstancedMesh) return;
    const layer = object.userData.layer;
    if (layer !== 'trees' && layer !== 'canopy') return;
    sources.push(object);
  });

  const placements = [];
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const box = new THREE.Box3();
  let sourceHeight = 0;

  for (const source of sources) {
    if (source.geometry && !source.geometry.boundingBox) source.geometry.computeBoundingBox();
    if (source.geometry?.boundingBox) {
      sourceHeight = Math.max(sourceHeight, source.geometry.boundingBox.max.y - source.geometry.boundingBox.min.y);
    }
    const count = source.count;
    const stride = Math.max(1, Math.floor(count / limit));
    for (let i = 0; i < count; i += stride) {
      source.getMatrixAt(i, matrix);
      matrix.decompose(position, quaternion, scale);
      if (!Number.isFinite(scale.x) || scale.x <= 0) continue;
      placements.push({
        position: position.clone(),
        quaternion: quaternion.clone(),
        height: Math.max(scale.y, Math.max(scale.x, scale.z)) * (sourceHeight || 1)
      });
      box.expandByPoint(position);
    }
  }

  return { placements, box, sources };
}

export function plantTrees(root, opts = {}) {
  const limit = opts.maxInstances ?? 900;
  const { placements, box, sources } = collectPlacements(root, limit);
  if (!placements.length) return null;

  let prototypes;
  try {
    prototypes = TREE_PRESETS.map((spec) => buildPrototype(spec));
  } catch (error) {
    console.error('[foliage] ez-tree 生成失败，保留原始树木', error);
    return null;
  }

  const span = box.isEmpty() ? 0 : box.max.y;
  const fallback = Math.min(16, Math.max(6, (span || 8) * 0.9));
  const baseHeight = opts.height ?? fallback;

  const group = new THREE.Group();
  group.name = 'foliage';

  const assigner = rng(4241);
  const buckets = prototypes.map(() => []);
  for (const item of placements) {
    buckets[Math.floor(assigner() * prototypes.length) % prototypes.length].push(item);
  }

  prototypes.forEach((proto, index) => {
    const subset = buckets[index];
    if (!subset.length) return;

    const rand = rng(TREE_PRESETS[index].seed * 13 + 7);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();

    const build = (geometry, material, castShadow) => {
      const mesh = new THREE.InstancedMesh(geometry, material, subset.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.userData.layer = 'trees';
      subset.forEach((item, i) => {
        const base = item.height > 0.5 ? item.height * 1.15 : baseHeight;
        const targetHeight = base * (0.58 + rand() * 0.92);
        const k = targetHeight / proto.height;
        const spread = 0.9 + rand() * 1.6;
        position.set(
          item.position.x + (rand() - 0.5) * spread,
          item.position.y - proto.offsetY * k,
          item.position.z + (rand() - 0.5) * spread
        );
        euler.set((rand() - 0.5) * 0.1, rand() * Math.PI * 2, (rand() - 0.5) * 0.1);
        quaternion.setFromEuler(euler);
        scale.set(k * (0.9 + rand() * 0.3), k, k * (0.9 + rand() * 0.3));
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(i, matrix);
        tint.setHSL(0.2 + rand() * 0.12, 0.1 + rand() * 0.2, 0.78 + rand() * 0.22);
        mesh.setColorAt(i, tint);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      return mesh;
    };

    build(proto.branch, proto.branchMaterial, true);
    build(proto.leaf, proto.leafMaterial, false);
  });

  group.userData.tick = (time) => {
    windUniform.value = time;
  };

  for (const source of sources) source.visible = false;

  root.add(group);
  return group;
}