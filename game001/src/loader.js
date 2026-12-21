import {
  Box3, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Quaternion, Sphere, Vector3
} from 'three';

const GLB_MAGIC = 0x46546c67;

const COMPONENT = {
  5121: Uint8Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array
};

const LANES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function decodeGltf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2
    || view.getUint32(8, true) !== bytes.byteLength) {
    throw new Error('GLB 头部不匹配');
  }
  const jsonLength = view.getUint32(12, true);
  const binStart = 28 + jsonLength;
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const seen = new Set();
  let scratch = new Uint8Array(0);

  for (const accessor of gltf.accessors) {
    const viewDef = gltf.bufferViews[accessor.bufferView];
    const lanes = LANES[accessor.type];
    const bytesPer = { 5123: 2, 5125: 4, 5126: 4 }[accessor.componentType];
    if (!bytesPer) continue;
    if (!lanes || seen.has(accessor.bufferView) || viewDef.byteStride || accessor.byteOffset
      || accessor.count * lanes * bytesPer !== viewDef.byteLength) {
      throw new Error('GLB 布局异常 ' + accessor.bufferView);
    }
    seen.add(accessor.bufferView);

    const count = accessor.count;
    const stride = count * lanes;
    const offset = binStart + (viewDef.byteOffset || 0);
    if (scratch.length < viewDef.byteLength) scratch = new Uint8Array(viewDef.byteLength);
    scratch.set(bytes.subarray(offset, offset + viewDef.byteLength));

    const target = new (bytesPer === 2 ? Uint16Array : Uint32Array)(
      bytes.buffer, bytes.byteOffset + offset, stride
    );

    for (let lane = 0; lane < lanes; lane++) {
      let previous = 0;
      for (let i = 0, slot = lane; i < count; i++, slot += lanes) {
        const packed = lane * count + i;
        let delta = scratch[packed] | (scratch[packed + stride] << 8);
        if (bytesPer === 4) {
          delta |= (scratch[packed + 2 * stride] << 16) | (scratch[packed + 3 * stride] << 24);
        }
        const value = (previous ^ delta) >>> 0;
        target[slot] = value;
        previous = value;
      }
    }
  }
  return { gltf, binStart };
}

async function fetchStream(urls, onProgress) {
  const queue = urls.slice();
  const pending = [];
  let total = 0;
  let received = 0;
  let lastPercent = -1;
  const pump = () => {
    if (!queue.length) return;
    pending.push(fetch(queue.shift()).then((response) => {
      const length = Number(response.headers.get('content-length'));
      if (Number.isFinite(length) && length > 0) total += length;
      return response;
    }).catch((err) => ({ ok: false, status: err.message })));
  };
  for (let i = 0; i < 3; i++) pump();

  let reader = null;

  const source = new ReadableStream({
    async pull(controller) {
      for (;;) {
        if (!reader) {
          if (!pending.length) {
            controller.close();
            return;
          }
          const response = await pending.shift();
          if (response.ok === false) throw new Error('园林资源载入失败 ' + response.status);
          if (!response.ok || !response.body) throw new Error('园林资源载入失败 HTTP ' + response.status);
          reader = response.body.getReader();
        }
        const chunk = await reader.read();
        if (chunk.done) {
          reader.releaseLock();
          reader = null;
          pump();
          continue;
        }
        if (onProgress) {
          received += chunk.value.byteLength;
          const percent = total ? Math.min(99, Math.floor((received / total) * 100)) : 0;
          if (percent !== lastPercent) {
            lastPercent = percent;
            onProgress(percent);
          }
        }
        controller.enqueue(chunk.value);
        return;
      }
    }
  });

  const probe = source.getReader();
  const first = await probe.read();
  const head = first.done ? null : first.value;
  const gzipped = !!head && head.length > 1 && head[0] === 0x1f && head[1] === 0x8b;

  const body = new ReadableStream({
    start(controller) {
      if (head) controller.enqueue(head);
    },
    async pull(controller) {
      const chunk = await probe.read();
      if (chunk.done) {
        controller.close();
        return;
      }
      controller.enqueue(chunk.value);
    },
    cancel(reason) {
      return probe.cancel(reason);
    }
  });

  const payload = gzipped ? body.pipeThrough(new DecompressionStream('gzip')) : body;
  const buffer = await new Response(payload).arrayBuffer();
  if (onProgress) onProgress(100);
  return new Uint8Array(buffer);
}

function buildGeometry(accessorIndex, ctx) {
  const accessor = ctx.gltf.accessors[accessorIndex];
  const viewDef = ctx.gltf.bufferViews[accessor.bufferView];
  const lanes = LANES[accessor.type];
  const ArrayType = COMPONENT[accessor.componentType];
  if (!ArrayType || !lanes || viewDef.byteStride || accessor.byteOffset) {
    throw new Error('不支持的模型属性 ' + accessorIndex);
  }
  return new BufferAttribute(
    new ArrayType(ctx.bytes.buffer, ctx.bytes.byteOffset + ctx.binStart + (viewDef.byteOffset || 0), accessor.count * lanes),
    lanes,
    !!accessor.normalized
  );
}

function parseGarden(ctx) {
  const gltf = ctx.gltf;

  const materials = gltf.materials.map((def) => {
    const pbr = def.pbrMetallicRoughness || {};
    const base = pbr.baseColorFactor || [1, 1, 1, 1];
    const material = new MeshStandardMaterial({
      name: def.name,
      side: DoubleSide,
      vertexColors: true,
      flatShading: true,
      metalness: pbr.metallicFactor ?? 0,
      roughness: pbr.roughnessFactor ?? 1,
      opacity: base[3],
      transparent: def.alphaMode === 'BLEND',
      depthWrite: def.alphaMode !== 'BLEND'
    });
    material.color.setRGB(base[0], base[1], base[2]);
    return material;
  });

  const root = new Group();
  root.name = '圆明园';
  const translation = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const matrix = new Matrix4();

  for (const node of gltf.nodes) {
    const meshDef = gltf.meshes[node.mesh];
    const primitive = meshDef.primitives[0];
    const attributes = primitive.attributes;

    const geometry = new BufferGeometry();
    const positionAccessor = gltf.accessors[attributes.POSITION];
    geometry.setAttribute('position', buildGeometry(attributes.POSITION, ctx));
    if (attributes.COLOR_0 !== undefined) {
      geometry.setAttribute('color', buildGeometry(attributes.COLOR_0, ctx));
    } else {
      const count = positionAccessor.count;
      const white = new Float32Array(count * 3).fill(1);
      geometry.setAttribute('color', new BufferAttribute(white, 3));
    }
    geometry.setIndex(buildGeometry(primitive.indices, ctx));

    geometry.boundingBox = new Box3(
      new Vector3().fromArray(positionAccessor.min),
      new Vector3().fromArray(positionAccessor.max)
    );
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());

    const material = materials[primitive.material];
    const instancing = node.extensions && node.extensions.EXT_mesh_gpu_instancing;
    let object;

    if (instancing) {
      const offsets = buildGeometry(instancing.attributes.TRANSLATION, ctx);
      const rotations = buildGeometry(instancing.attributes.ROTATION, ctx);
      const scales = buildGeometry(instancing.attributes.SCALE, ctx);
      object = new InstancedMesh(geometry, material, offsets.count);
      for (let i = 0; i < offsets.count; i++) {
        object.setMatrixAt(i, matrix.compose(
          translation.fromBufferAttribute(offsets, i),
          rotation.fromBufferAttribute(rotations, i),
          scale.fromBufferAttribute(scales, i)
        ));
      }
      object.computeBoundingBox();
    } else {
      object = new Mesh(geometry, material);
    }

    object.name = node.name;
    object.userData = { ...node.extras, meshIndex: node.mesh };
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    object.updateMatrix();
    object.matrixAutoUpdate = false;
    root.add(object);
  }

  root.updateMatrixWorld(true);
  return { root, gltf, materials };
}

export function parseGardenBytes(bytes) {
  const ctx = decodeGltf(bytes);
  ctx.bytes = bytes;
  return parseGarden(ctx);
}

export async function loadGarden(urls, onProgress) {
  const list = Array.isArray(urls) ? urls : [urls];
  const bytes = await fetchStream(list, onProgress);
  return parseGardenBytes(bytes);
}