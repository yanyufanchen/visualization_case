import * as THREE from 'three';

/* 静态合批：把园区里还剩下的零散网格按「材质 + 空间区块 + 是否投影」合并。
 * 每个独立网格在主通道、水面反射通道、阴影通道里各要提交一次，
 * 合并后同一区块同一材质只剩一个网格，draw call 直接降一个数量级。
 *
 * 为什么按区块而不是整园合并：整园合成一两个巨型网格会彻底失去视锥剔除，
 * 相机只看一角也得提交全部三角形；区块既保留剔除粒度，还能按距离整块裁掉。 */

const SKIP_LAYERS = new Set(['water', 'spray']);
/* 只处理这三类属性：多出来的 uv1 / tangent / skinIndex 一合并就会丢，
 * 材质侧（aoMap、法线贴图切空间）会跟着出错，遇到就整块跳过 */
const ALLOWED_ATTRIBUTES = new Set(['position', 'normal', 'color', 'uv']);


function mergeEntries(entries, name) {
  let vertexTotal = 0;
  let indexTotal = 0;
  /* 属性集合按组统一：多出来的 color 通道会让同一份材质多出一种管线变体，
   * 源几何没有顶点色就不建，别凭空多一条管线 */
  const hasUV = Boolean(entries[0].geometry.attributes.uv);
  const hasColor = Boolean(entries[0].geometry.attributes.color);
  for (const entry of entries) {
    vertexTotal += entry.geometry.attributes.position.count;
    indexTotal += entry.geometry.index.count;
  }

  const position = new Float32Array(vertexTotal * 3);
  const hasNormal = Boolean(entries[0].geometry.attributes.normal);
  const normal = hasNormal ? new Float32Array(vertexTotal * 3) : null;
  const color = hasColor ? new Float32Array(vertexTotal * 3) : null;
  const uv = hasUV ? new Float32Array(vertexTotal * 2) : null;
  const index = vertexTotal > 65535 ? new Uint32Array(indexTotal) : new Uint16Array(indexTotal);

  const vertex = new THREE.Vector3();
  const face = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let vertexBase = 0;
  let indexBase = 0;

  for (const entry of entries) {
    const geometry = entry.geometry;
    const source = geometry.attributes.position;
    const sourceNormal = geometry.attributes.normal;
    const sourceColor = geometry.attributes.color;
    const sourceUV = geometry.attributes.uv;

    normalMatrix.getNormalMatrix(entry.matrix);

    for (let i = 0; i < source.count; i++) {
      vertex.fromBufferAttribute(source, i).applyMatrix4(entry.matrix);
      const offset = (vertexBase + i) * 3;
      position[offset] = vertex.x;
      position[offset + 1] = vertex.y;
      position[offset + 2] = vertex.z;

      if (normal) {
        if (sourceNormal) {
          face.fromBufferAttribute(sourceNormal, i).applyMatrix3(normalMatrix);
          if (face.lengthSq() > 0) face.normalize();
        } else {
          face.set(0, 1, 0);
        }
        normal[offset] = face.x;
        normal[offset + 1] = face.y;
        normal[offset + 2] = face.z;
      }

      if (color) {
        color[offset] = sourceColor.getX(i);
        color[offset + 1] = sourceColor.getY(i);
        color[offset + 2] = sourceColor.getZ(i);
      }

      if (uv) {
        uv[(vertexBase + i) * 2] = sourceUV.getX(i);
        uv[(vertexBase + i) * 2 + 1] = sourceUV.getY(i);
      }
    }

    const indices = geometry.index;
    for (let i = 0; i < indices.count; i++) index[indexBase + i] = indices.getX(i) + vertexBase;
    vertexBase += source.count;
    indexBase += indices.count;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  if (normal) geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (color) geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  if (uv) geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, entries[0].object.material);
  mesh.name = name;
  mesh.castShadow = entries[0].castsShadow === true;
  mesh.userData.castsShadow = mesh.castShadow;
  mesh.receiveShadow = entries.some((entry) => entry.object.receiveShadow === true);
  return mesh;
}

/**
 * 静态合批
 * @param {THREE.Object3D} root 园区根节点
 * @param {{chunkSize?: number}} [options] chunkSize 是区块边长，默认 320 米
 */
export function batchStatic(root, options = {}) {
  const chunkSize = Math.max(60, options.chunkSize ?? 320);
  const isCaster = options.isCaster ?? ((object) => object.castShadow === true);
  root.updateMatrixWorld(true);
  /* 合并后的顶点写成「世界坐标」，网格本身挂在根节点下，所以每个源网格的
   * 变换要再左乘根节点变换的逆；园区根节点通常是单位矩阵，这里仍按通用情况处理 */
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  let sourceCount = 0;

  root.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
    /* 被换掉 / 隐藏的原网格（原湖水、被实例化取代的树）不参与合并 */
    if (!object.visible) return;
    const material = object.material;
    if (!material || Array.isArray(material) || material.transparent) return;
    const geometry = object.geometry;
    if (!geometry || !geometry.index || !geometry.attributes.position) return;
    if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length) return;
    let supported = true;
    for (const key in geometry.attributes) {
      if (!ALLOWED_ATTRIBUTES.has(key)) supported = false;
    }
    if (!supported) return;
    /* 材质吃贴图就必须有 uv，缺 uv 的几何合并后会被贴图采样成一团 */
    if (material.map && !geometry.attributes.uv) return;
    const layer = object.userData.layer;
    if (layer && SKIP_LAYERS.has(layer)) return;

    if (!geometry.boundingBox) geometry.computeBoundingBox();
    box.copy(geometry.boundingBox).applyMatrix4(object.matrixWorld);
    box.getCenter(center);
    const cellX = Math.floor(center.x / chunkSize);
    const cellZ = Math.floor(center.z / chunkSize);
    /* uv / 顶点色的有无必须一起进键：否则合并时会拿某一组的属性去凑另一组 */
    const castsShadow = isCaster(object) === true;
    const key = material.uuid + '|' + (castsShadow ? 1 : 0)
      + '|' + cellX + '|' + cellZ
      + '|' + (geometry.attributes.uv ? 1 : 0)
      + '|' + (geometry.attributes.color ? 1 : 0)
      + '|' + (geometry.attributes.normal ? 1 : 0);

    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    matrix.multiplyMatrices(rootInverse, object.matrixWorld);
    group.push({ object, geometry, castsShadow, matrix: matrix.clone() });
    sourceCount += 1;
  });

  const meshes = [];
  const spheres = [];
  for (const entries of groups.values()) {
    /* 单块网格本来就只有一次 draw call，合并只是白拷一份顶点 */
    if (entries.length < 2) continue;
    const first = entries[0];
    const mesh = mergeEntries(entries, 'batch:' + (first.object.material.name || first.object.userData.layer || 'mesh'));
    for (const entry of entries) entry.object.removeFromParent();
    root.add(mesh);
    meshes.push(mesh);
    const sphere = mesh.geometry.boundingSphere.clone();
    sphere.applyMatrix4(root.matrixWorld);
    spheres.push(sphere);
  }

  return {
    meshes,
    sourceCount,
    mergedCount: meshes.length,
    /* 距离裁剪：相机远离时整块隐藏。雾已经把这些区块完全吞掉，
     * 隐藏只省 GPU 不露馅；近处的区块照常交给视锥剔除 */
    cull(position, distance) {
      for (let i = 0; i < meshes.length; i++) {
        const sphere = spheres[i];
        const reach = sphere.radius + distance;
        const dx = sphere.center.x - position.x;
        const dy = sphere.center.y - position.y;
        const dz = sphere.center.z - position.z;
        meshes[i].visible = dx * dx + dy * dy + dz * dz < reach * reach;
      }
    }
  };
}