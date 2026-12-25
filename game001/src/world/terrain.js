import * as THREE from 'three';

const GROUND_LAYERS = new Set(['earth', 'road', 'basin']);
const WATER_LAYERS = new Set(['water']);
const SOLID_LAYERS = new Set(['stone', 'halls', 'roofs', 'bridges', 'water']);

const EMPTY = -1e9;

function makeGrid(minX, minZ, cols, rows, fill) {
  const data = new Float32Array(cols * rows);
  data.fill(fill);
  return data;
}

export function buildTerrain(root, opts = {}) {
  const cell = opts.cell ?? 1.4;
  const box = new THREE.Box3();
  let hasGround = false;

  root.traverse((object) => {
    if (!object.isMesh || !GROUND_LAYERS.has(object.userData.layer)) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    box.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
    hasGround = true;
  });

  if (!hasGround) return null;

  const spanX = box.max.x - box.min.x + 12;
  const spanZ = box.max.z - box.min.z + 12;
  let step = cell;
  while ((spanX / step) * (spanZ / step) > 4200000) step *= 1.4;

  const minX = box.min.x - 6;
  const minZ = box.min.z - 6;
  const cols = Math.ceil(spanX / step);
  const rows = Math.ceil(spanZ / step);

  const groundY = makeGrid(minX, minZ, cols, rows, EMPTY);
  const waterY = makeGrid(minX, minZ, cols, rows, EMPTY);
  /* 建筑与桥面也各自记一张高度图：角色要能踩上石阶、拱桥与屋顶，
   * 只有「阻挡位」是不够的，必须知道这些实心表面的顶面高度 */
  const solidY = makeGrid(minX, minZ, cols, rows, EMPTY);
  const solid = new Uint8Array(cols * rows);

  const view = { minX, minZ, cols, rows, step };

  const m = new THREE.Matrix4();
  const tmpMatrix = new THREE.Matrix4();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  function rasterTriangle(ax, ay, az, bx, by, bz, cx, cy, cz, target) {
    const loX = Math.min(ax, bx, cx);
    const hiX = Math.max(ax, bx, cx);
    const loZ = Math.min(az, bz, cz);
    const hiZ = Math.max(az, bz, cz);
    const i0 = Math.max(0, Math.floor((loX - minX) / step));
    const i1 = Math.min(cols - 1, Math.floor((hiX - minX) / step));
    const j0 = Math.max(0, Math.floor((loZ - minZ) / step));
    const j1 = Math.min(rows - 1, Math.floor((hiZ - minZ) / step));
    if (i1 < i0 || j1 < j0) return;

    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-7) return;
    const inv = 1 / det;

    for (let j = j0; j <= j1; j++) {
      const pz = minZ + (j + 0.5) * step;
      for (let i = i0; i <= i1; i++) {
        const px = minX + (i + 0.5) * step;
        const l0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv;
        if (l0 < -1e-4 || l0 > 1.0001) continue;
        const l1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv;
        if (l1 < -1e-4) continue;
        const l2 = 1 - l0 - l1;
        if (l2 < -1e-4) continue;
        const y = l0 * ay + l1 * by + l2 * cy;
        const k = j * cols + i;
        if (y > target[k]) target[k] = y;
      }
    }
  }

  function rasterMesh(object, mode) {
    const geometry = object.geometry;
    const position = geometry.attributes.position;
    const index = geometry.index;
    if (!position || !index) return;
    const count = index.count;
    const instanced = object.isInstancedMesh;

    const passes = instanced ? object.count : 1;
    for (let p = 0; p < passes; p++) {
      if (instanced) {
        object.getMatrixAt(p, m);
        tmpMatrix.multiplyMatrices(object.matrixWorld, m);
      } else {
        tmpMatrix.copy(object.matrixWorld);
      }
      for (let t = 0; t < count; t += 3) {
        a.fromBufferAttribute(position, index.getX(t)).applyMatrix4(tmpMatrix);
        b.fromBufferAttribute(position, index.getX(t + 1)).applyMatrix4(tmpMatrix);
        c.fromBufferAttribute(position, index.getX(t + 2)).applyMatrix4(tmpMatrix);
        if (mode === 'solid') {
          const loX = Math.min(a.x, b.x, c.x);
          const hiX = Math.max(a.x, b.x, c.x);
          const loZ = Math.min(a.z, b.z, c.z);
          const hiZ = Math.max(a.z, b.z, c.z);
          const i0 = Math.max(0, Math.floor((loX - minX) / step));
          const i1 = Math.min(cols - 1, Math.floor((hiX - minX) / step));
          const j0 = Math.max(0, Math.floor((loZ - minZ) / step));
          const j1 = Math.min(rows - 1, Math.floor((hiZ - minZ) / step));
          for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) solid[j * cols + i] = 1;
          }
          /* 同一批三角形再光栅化一次顶面高度：只有接近水平的朝上面
           * 才值得踩（竖直的墙面若也写高度，会把角色吸到墙上） */
          const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
          const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
          const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
          const nl = Math.hypot(nx, ny, nz) || 1;
          if (ny / nl > 0.55) {
            rasterTriangle(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, solidY);
          }
        } else {
          rasterTriangle(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
            mode === 'water' ? waterY : groundY);
        }
      }
    }
  }

  root.traverse((object) => {
    if (!object.isMesh) return;
    const layer = object.userData.layer;
    if (GROUND_LAYERS.has(layer)) rasterMesh(object, 'ground');
    else if (WATER_LAYERS.has(layer)) rasterMesh(object, 'water');
    else if (SOLID_LAYERS.has(layer)) rasterMesh(object, 'solid');
  });

  function cellIndex(x, z) {
    const cx = Math.floor((x - minX) / step);
    const cz = Math.floor((z - minZ) / step);
    if (cx < 0 || cz < 0 || cx >= cols || cz >= rows) return -1;
    return cz * cols + cx;
  }

  function groundAt(x, z) {
    const k = cellIndex(x, z);
    if (k >= 0 && groundY[k] > EMPTY) return groundY[k];
    for (let r = 1; r <= 4; r++) {
      let best = EMPTY;
      const cx = Math.floor((x - minX) / step);
      const cz = Math.floor((z - minZ) / step);
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const i = cx + dx;
          const j = cz + dz;
          if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
          const v = groundY[j * cols + i];
          if (v > best) best = v;
        }
      }
      if (best > EMPTY) return best;
    }
    return null;
  }

  function waterAt(x, z) {
    const k = cellIndex(x, z);
    if (k < 0) return EMPTY;
    return waterY[k];
  }

  /**
   * 给定脚底高度，返回该点可以踩上去的最高表面。
   * 地面层与建筑顶面都参与比较，但只接受不高于 fromY + step 的表面：
   *   step 大 → 可以迈上矮台阶、走上桥头与楼梯；
   *   step 小 → 只能吸附到脚下的表面（落地判定用）。
   * 返回 null 表示该点没有任何可站表面（前方是墙，或者地图外没有地面）。
   */
  function standAt(x, z, fromY, step) {
    const limit = fromY + step;
    const k = cellIndex(x, z);
    let best = null;
    if (k >= 0) {
      const g = groundY[k];
      if (g > EMPTY && g <= limit) best = g;
      const s = solidY[k];
      if (s > EMPTY && s <= limit && (best === null || s > best)) best = s;
    }
    if (best !== null) return best;
    if (k < 0) {
      const g = groundAt(x, z);
      if (g !== null && g <= limit) return g;
    }
    return null;
  }

  /** 该点最高的可站表面（含建筑顶面），用于落点预览等不需要高度限制的场合 */
  function surfaceAt(x, z) {
    const k = cellIndex(x, z);
    if (k < 0) return groundAt(x, z);
    let best = groundY[k] > EMPTY ? groundY[k] : null;
    if (solidY[k] > EMPTY && (best === null || solidY[k] > best)) best = solidY[k];
    return best === null ? groundAt(x, z) : best;
  }

  function isWater(x, z) {
    const w = waterAt(x, z);
    if (w <= EMPTY) return false;
    const g = groundAt(x, z);
    if (g === null) return true;
    return w - g > 0.28;
  }

  function isBlocked(x, z) {
    const k = cellIndex(x, z);
    if (k < 0) return false;
    return solid[k] === 1 || isWater(x, z);
  }

  function sample(x, z) {
    return { ground: groundAt(x, z), water: waterAt(x, z) };
  }

  return {
    view,
    groundAt,
    waterAt,
    isWater,
    isBlocked,
    standAt,
    surfaceAt,
    sample,
    get bounds() { return box; }
  };
}

function bladeGeometry(blades = 5) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const low = new THREE.Color(0x5a6f34);
  const high = new THREE.Color(0x93ad5c);

  for (let i = 0; i < blades; i++) {
    const angle = (i / blades) * Math.PI * 2 + 0.37 * i;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;
    const width = 0.055 + (i % 3) * 0.012;
    const height = 0.62 + (i % 4) * 0.13;
    const bend = 0.16 + (i % 2) * 0.1;
    const base = positions.length / 3;

    positions.push(perpX * width, 0, perpZ * width);
    positions.push(-perpX * width, 0, -perpZ * width);
    positions.push(dirX * bend, height, dirZ * bend);

    for (let v = 0; v < 3; v++) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 0.5, 1);

    const c0 = low.clone().lerp(high, 0.15);
    const c1 = low.clone().lerp(high, 0.15);
    const c2 = high.clone();
    colors.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);

    indices.push(base, base + 1, base + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function plantGrass(root, terrain, opts = {}) {
  if (!terrain) return null;
  const target = opts.count ?? 11000;
  const view = terrain.view;
  const total = view.cols * view.rows;
  const stride = Math.max(1, Math.round(Math.sqrt(total / target)));

  const rand = (() => {
    let t = 91733;
    return () => {
      t += 0x6d2b79f5;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  })();

  const placements = [];
  for (let j = 0; j < view.rows; j += stride) {
    for (let i = 0; i < view.cols; i += stride) {
      const x = view.minX + (i + 0.5) * view.step + (rand() - 0.5) * view.step;
      const z = view.minZ + (j + 0.5) * view.step + (rand() - 0.5) * view.step;
      if (terrain.isBlocked(x, z)) continue;
      const h = terrain.groundAt(x, z);
      if (h === null) continue;
      placements.push({ x, y: h, z });
    }
  }

  if (!placements.length) return null;

  const geometry = bladeGeometry(5);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  mesh.name = 'grass';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.layer = 'grass';

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();

  placements.forEach((item, i) => {
    const s = 0.85 + rand() * 0.85;
    position.set(item.x, item.y - 0.05, item.z);
    euler.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    quaternion.setFromEuler(euler);
    scale.set(s, s * (0.9 + rand() * 0.5), s);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(i, matrix);
    tint.setHSL(0.21 + rand() * 0.09, 0.24 + rand() * 0.16, 0.52 + rand() * 0.16);
    mesh.setColorAt(i, tint);
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  root.add(mesh);
  return mesh;
}