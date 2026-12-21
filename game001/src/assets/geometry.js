/**
 * 资源组件库 · 顶点建模工具集
 * ------------------------------------------------------------
 * 全库几何体都由这里的函数直接生成 BufferGeometry 顶点，
 * 不依赖任何外部模型 / 贴图 / 骨骼权重。
 *
 *   loft()      放样：一串「截面环」沿高度串成曲面
 *   openLoft()  带 V 形开口的放样（交领、开襟）
 *   sheet()     参数曲面：按 (u,v) 采样函数生成布片
 *   sculpt()    顶点雕刻：逐顶点位移，做出眉骨 / 颧骨 / 下颌
 *   place()     建网格并挂到父节点
 *   part()      可独立换装的部件容器
 *
 * 截面环统一格式：{ y, rx, rz?, cx?, cz?, e?, mod?(a), pleat?, pf? }
 *   e      超椭圆指数：1 = 椭圆，越小越接近圆角方（男性方肩阔胸用 0.9）
 *   cx/cz  截面中心偏移（做垂坠、弯曲）
 *   mod    半径修正函数，按角度返回增量
 *   pleat  褶皱振幅（裙摆用，沿角度正弦起伏形成竖向褶）
 */

import * as THREE from 'three';

export const TAU = Math.PI * 2;

export function loft(sections, radial = 16, opt = {}) {
  const { closed = true, a0 = 0, a1 = TAU, capStart = false, capEnd = false } = opt;
  const rows = sections.length;
  const cols = closed ? radial : radial + 1;
  const pos = [], uvs = [], idx = [];

  for (let i = 0; i < rows; i++) {
    const s = sections[i];
    const e = s.e === undefined ? 1 : s.e;
    for (let j = 0; j < cols; j++) {
      const t = j / radial;
      const a = a0 + (a1 - a0) * t;
      const c = Math.cos(a), sn = Math.sin(a);
      const px = Math.sign(c) * Math.pow(Math.abs(c), e);
      const pz = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      let rx = s.rx;
      let rz = s.rz === undefined ? s.rx : s.rz;
      if (s.mod) { const d = s.mod(a); rx += d; rz += d; }
      if (s.pleat) {
        const w = Math.sin(a * (s.pf || 12)) * s.pleat;
        rx += w;
        rz += w;
      }
      pos.push((s.cx || 0) + rx * px, s.y, (s.cz || 0) + rz * pz);
      uvs.push(t, i / (rows - 1));
    }
  }

  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j2 = closed ? (j + 1) % radial : j + 1;
      const A = i * cols + j, B = i * cols + j2;
      const C = (i + 1) * cols + j, D = (i + 1) * cols + j2;
      idx.push(A, D, B, A, C, D);
    }
  }

  if (capStart) {
    const base = pos.length / 3;
    const s0 = sections[0];
    pos.push(s0.cx || 0, s0.y, s0.cz || 0);
    uvs.push(0.5, 0);
    for (let j = 0; j < radial; j++) idx.push(base, j, closed ? (j + 1) % radial : j + 1);
  }
  if (capEnd) {
    const base = pos.length / 3;
    const sN = sections[rows - 1];
    pos.push(sN.cx || 0, sN.y, sN.cz || 0);
    uvs.push(0.5, 1);
    const off = (rows - 1) * cols;
    for (let j = 0; j < radial; j++) {
      idx.push(base, off + (closed ? (j + 1) % radial : j + 1), off + j);
    }
  }

  return buildGeo(pos, uvs, idx);
}

export function openLoft(sections, radial, gapFn) {
  const rows = sections.length, cols = radial + 1;
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < rows; i++) {
    const s = sections[i];
    const g = gapFn(s.y);
    for (let j = 0; j < cols; j++) {
      const t = j / radial;
      const a = Math.PI / 2 + g + (TAU - 2 * g) * t;
      pos.push((s.cx || 0) + s.rx * Math.cos(a), s.y, (s.cz || 0) + (s.rz === undefined ? s.rx : s.rz) * Math.sin(a));
      uvs.push(t, i / (rows - 1));
    }
  }
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const A = i * cols + j, B = A + 1, C = A + cols, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  return buildGeo(pos, uvs, idx);
}

export function sheet(nu, nv, fn) {
  const pos = [], uvs = [], idx = [];
  const cols = nu + 1;
  for (let i = 0; i <= nv; i++) {
    for (let j = 0; j <= nu; j++) {
      const u = j / nu, v = i / nv;
      const p = fn(u, v);
      pos.push(p[0], p[1], p[2]);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < nv; i++) {
    for (let j = 0; j < nu; j++) {
      const A = i * cols + j, B = A + 1, C = A + cols, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  return buildGeo(pos, uvs, idx);
}

export function buildGeo(pos, uvs, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function sculpt(geo, fn) {
  const attr = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < attr.count; i++) {
    v.fromBufferAttribute(attr, i);
    fn(v, i);
    attr.setXYZ(i, v.x, v.y, v.z);
  }
  attr.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export const band = (y, a, b, ramp = 0.012) => {
  const d = Math.min(y - a, b - y);
  return d <= 0 ? Math.max(0, 1 + d / ramp) : 1;
};

export function place(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], name = '') {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

export function part(name, parent) {
  const g = new THREE.Group();
  g.name = name;
  if (parent) parent.add(g);
  return g;
}

export function countTris(root) {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.index) n += o.geometry.index.count / 3;
    else if (o.isMesh && o.geometry) n += o.geometry.attributes.position.count / 3;
  });
  return Math.round(n);
}