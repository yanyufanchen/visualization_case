/**
 * 天涯明月刀 · 唐门「俪影飞星」—— 程序化男性侠客（顶点级建模）
 * ------------------------------------------------------------
 * 与「基础图元拼装」的差别：直接生成 BufferGeometry 顶点数据
 *   loft()   放样：若干「截面环」（椭圆 / 超椭圆）沿高度串成曲面
 *   openLoft() 带 V 形开口的放样（交领处露出内衬）
 *   sheet()  参数曲面：按 (u,v) 采样函数生成布片
 *   sculpt() 顶点雕刻：逐个顶点位移，做出眉骨 / 颧骨 / 下颌角
 * 由此得到真正的男性体型：方肩、阔胸、窄腰、长腿，带褶皱的裙摆、
 * 垂坠宽袖与立体五官。零外部资源，材质为 NodeMaterial + TSL。
 *
 * 对外接口不变：
 *   createTangmenWarrior()         -> THREE.Group（.parts 暴露各部件）
 *   mountTangmenPreview(container) -> 展示场景（WebGPURenderer）
 */

import * as THREE from 'three/webgpu';
import {
  color, uv, mix, float, sin, abs, fract, smoothstep, max,
  positionLocal, length, vec2
} from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TAU = Math.PI * 2;

/* ============================================================
 * 一、TSL 程序化材质（PBR：布料 / 金属 / 皮革雕花 / 发丝 / 皮肤）
 * ============================================================ */

/** 布料：经纬交织纹 → 颜色微起伏 + 粗糙度微扰 */
function clothMaterial(hex, roughness = 0.84) {
  const m = new THREE.MeshStandardNodeMaterial();
  m.side = THREE.DoubleSide;
  const p = uv();
  const weave = sin(p.x.mul(120)).mul(sin(p.y.mul(120))).mul(0.5).add(0.5);
  m.colorNode = color(hex).mul(weave.mul(0.07).add(0.965));
  m.roughnessNode = float(roughness).sub(weave.mul(0.06));
  return m;
}

/** 鎏金：斜向錾刻沟槽，沟槽内偏暗，峰面高反光 */
function goldMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.68, roughness: 0.26 });
  m.side = THREE.DoubleSide;
  const p = uv();
  const line = fract(p.x.mul(9).add(p.y.mul(4)));
  const groove = smoothstep(0.0, 0.16, abs(line.sub(0.5)));
  m.colorNode = mix(color(0x6f4f16), color(0xf7dd97), groove);
  m.roughnessNode = mix(float(0.42), float(0.16), groove);
  m.emissiveNode = color(0x2a1b05);
  return m;
}

/** 黑漆雕花：黑底 + 金线网格（护肩 / 护臂 / 长靴） */
function carvedMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.35, roughness: 0.45 });
  m.side = THREE.DoubleSide;
  const p = uv();
  const gx = fract(p.x.mul(5));
  const gy = fract(p.y.mul(5));
  const edge = max(gx, gy);
  const line = smoothstep(0.86, 0.99, edge);
  m.colorNode = mix(color(0x14121a), color(0xd8b566), line.mul(0.9));
  m.roughnessNode = mix(float(0.5), float(0.22), line);
  m.metalnessNode = mix(float(0.12), float(0.8), line);
  return m;
}

/** 发丝：沿 uv.x 的高频明暗条带 */
function hairMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.15, roughness: 0.42 });
  m.side = THREE.DoubleSide;
  const p = uv();
  const strand = sin(p.x.mul(160)).mul(0.5).add(0.5);
  m.colorNode = mix(color(0x0a0910), color(0x302a3d), strand.mul(0.85));
  m.roughnessNode = float(0.5).sub(strand.mul(0.16));
  return m;
}

/** 皮肤：暖白，微弱次表面感（用少量自发光托住暗部） */
function skinMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0.0 });
  m.side = THREE.DoubleSide;
  const p = uv();
  const blotch = sin(p.x.mul(30)).mul(sin(p.y.mul(24))).mul(0.5).add(0.5);
  m.colorNode = mix(color(0xd9b096), color(0xe9c6ae), blotch.mul(0.6));
  m.emissiveNode = color(0x140a07);
  return m;
}

/* ============================================================
 * 二、顶点建模工具
 * ============================================================ */

/**
 * 放样：把一串截面环沿 Y 轴串成曲面
 * section = { y, rx, rz?, cx?, cz?, e?, mod?(a), pleat?, pf? }
 *   e     超椭圆指数：1 = 椭圆，<1 越接近圆角矩形（男性胸廓用 0.86）
 *   mod   每角度半径修正（发罩用：正面内收藏进颅骨，背面外扩）
 *   pleat 褶皱振幅（裙摆用，沿角度正弦起伏形成竖向褶）
 */
function loft(sections, radial = 16, opt = {}) {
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
      // 超椭圆：|cos|^e 让截面从椭圆过渡到圆角方形
      const px = Math.sign(c) * Math.pow(Math.abs(c), e);
      const pz = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      let rx = s.rx;
      let rz = s.rz === undefined ? s.rx : s.rz;
      if (s.mod) { const d = s.mod(a); rx += d; rz += d; }
      if (s.pleat) {
        const w = Math.sin(a * (s.pf || 12)) * s.pleat;
        rx += w; rz += w;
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
    for (let j = 0; j < radial; j++) idx.push(base, off + (closed ? (j + 1) % radial : j + 1), off + j);
  }

  return buildGeo(pos, uvs, idx);
}

/** 带 V 形开口的放样：正前方缺一段角度，缺口宽度随高度变化（交领用） */
function openLoft(sections, radial, gapFn) {
  const rows = sections.length, cols = radial + 1;
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < rows; i++) {
    const s = sections[i];
    const g = gapFn(s.y);
    for (let j = 0; j < cols; j++) {
      const t = j / radial;
      const a = Math.PI / 2 + g + (TAU - 2 * g) * t;
      pos.push((s.cx || 0) + s.rx * Math.cos(a), s.y, (s.cz || 0) + (s.rz ?? s.rx) * Math.sin(a));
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

/** 参数曲面：fn(u,v) -> [x,y,z]，用于披风、衣摆、额发等布片 */
function sheet(nu, nv, fn) {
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

function buildGeo(pos, uvs, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 顶点雕刻：fn(v) 直接改 Vector3，再重算法线（做眉骨 / 颧骨 / 下颌） */
function sculpt(geo, fn) {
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

/** 区间软过渡：y 在 [a,b] 内为 1，外侧 ramp 距离内衰减到 0 */
const band = (y, a, b, ramp = 0.012) => {
  const d = Math.min(y - a, b - y);
  return d <= 0 ? Math.max(0, 1 + d / ramp) : 1;
};

/** 便捷建网格 */
function place(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], name = '') {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/** 可独立换装的部件容器 */
function part(name, parent) {
  const g = new THREE.Group();
  g.name = name;
  if (parent) parent.add(g);
  return g;
}

/* ============================================================
 * 三、角色尺寸（男性侠客，身高 1.86m，约 7.8 头身）
 * ============================================================ */
const DIM = {
  height: 1.86,
  ankleY: 0.12, kneeY: 0.50, crotchY: 0.90, hipY: 0.98,
  waistY: 1.14, chestY: 1.34, shoulderY: 1.50,
  neckY: 1.56, chinY: 1.62, headY: 1.73, headTop: 1.87,
  shoulderX: 0.205, wristX: 0.605, legX: 0.086
};

/* ============================================================
 * 四、角色建模（T-pose 静态造型）
 * ============================================================ */
export function createTangmenWarrior() {
  const MAT = {
    white: clothMaterial(0xf3f1eb, 0.86),        // 白色宽袖外袍
    white2: clothMaterial(0xe6e2d9, 0.88),       // 外袍暗部（内衬 / 内袖）
    purple: clothMaterial(0x46315f, 0.80),       // 深紫交领中衣
    purpleDeep: clothMaterial(0x2c1f44, 0.82),   // 披风 / 下摆内层
    black: clothMaterial(0x232030, 0.78),        // 黑裤 / 里衣
    gold: goldMaterial(),
    carved: carvedMaterial(),
    hair: hairMaterial(),
    skin: skinMaterial(),
    ink: new THREE.MeshStandardNodeMaterial({ color: 0x241a18, roughness: 0.55 }),
    lip: new THREE.MeshStandardNodeMaterial({ color: 0x8a4b46, roughness: 0.6 }),
    jade: new THREE.MeshStandardNodeMaterial({ color: 0x6fbfae, roughness: 0.22, metalness: 0.3 })
  };

  const root = part('tangmen_warrior');

  /* ============ 1. 躯干 body（黑内衬 + 颈） ============ */
  const body = part('body', root);
  // 内衬躯干：胸廓方、腰部收，超椭圆截面 e=0.86 给出男性方正感
  place(body, loft([
    { y: 0.90, rx: 0.140, rz: 0.100, e: 0.9 },
    { y: 1.00, rx: 0.132, rz: 0.094, e: 0.9 },
    { y: 1.10, rx: 0.126, rz: 0.090, e: 0.9 },
    { y: 1.20, rx: 0.140, rz: 0.096, e: 0.88 },
    { y: 1.30, rx: 0.158, rz: 0.104, e: 0.86 },
    { y: 1.40, rx: 0.170, rz: 0.110, e: 0.86 },
    { y: 1.48, rx: 0.168, rz: 0.108, e: 0.86 },
    { y: 1.54, rx: 0.115, rz: 0.086, e: 0.9 }
  ], 18), MAT.black, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'torsoInner');

  // 颈：略粗、上细下粗，顶端伸进下颌，避免「细脖子顶大头」
  place(body, loft([
    { y: 1.470, rx: 0.074, rz: 0.070, cz: -0.004 },
    { y: 1.556, rx: 0.064, rz: 0.061, cz: 0.000 },
    { y: 1.644, rx: 0.057, rz: 0.054, cz: 0.006 }
  ], 14), MAT.skin, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'neck');

  /* ============ 2. 头部 head（放样 + 顶点雕刻） ============ */
  const head = part('head', root);
  // 颅骨截面：窄下颌 + 方下颌角 + 阔颞部，男性偏长脸型（e=0.90 让截面略方）
  const skullSec = [
    { y: 1.634, rx: 0.024, rz: 0.034, cz: 0.016, e: 0.90 },
    { y: 1.648, rx: 0.043, rz: 0.055, cz: 0.010, e: 0.90 },
    { y: 1.664, rx: 0.061, rz: 0.070, cz: 0.004, e: 0.90 },
    { y: 1.682, rx: 0.072, rz: 0.079, cz: 0.001, e: 0.90 },
    { y: 1.702, rx: 0.078, rz: 0.084, cz: -0.001, e: 0.90 },
    { y: 1.726, rx: 0.082, rz: 0.087, cz: -0.002, e: 0.90 },
    { y: 1.754, rx: 0.082, rz: 0.085, cz: -0.003, e: 0.90 },
    { y: 1.790, rx: 0.077, rz: 0.077, cz: -0.004, e: 0.90 },
    { y: 1.824, rx: 0.065, rz: 0.063, cz: -0.002, e: 0.90 },
    { y: 1.852, rx: 0.045, rz: 0.043, cz: 0.000, e: 0.90 },
    { y: 1.866, rx: 0.019, rz: 0.019, cz: 0.000, e: 0.90 }
  ];
  const skull = loft(skullSec, 32, { e: 0.90, capEnd: true });

  // 截面查询：给定高度返回该处 rx / rz / cz，供五官与头发精确贴面
  const secAt = (y) => {
    for (let i = 0; i < skullSec.length - 1; i++) {
      const a = skullSec[i], b = skullSec[i + 1];
      if (y >= a.y && y <= b.y) {
        const t = (y - a.y) / (b.y - a.y);
        return {
          rx: a.rx + (b.rx - a.rx) * t,
          rz: a.rz + (b.rz - a.rz) * t,
          cz: (a.cz || 0) + ((b.cz || 0) - (a.cz || 0)) * t
        };
      }
    }
    const s = y < skullSec[0].y ? skullSec[0] : skullSec[skullSec.length - 1];
    return { rx: s.rx, rz: s.rz, cz: s.cz || 0 };
  };
  // 面部曲面：给定 (x,y) 返回该处颅面正前方的 z（超椭圆截面解算）
  const faceZ = (x, y) => {
    const s = secAt(y);
    const c = Math.min(1, Math.abs(x) / s.rx);
    const cs = Math.pow(c, 1 / 0.90);
    const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
    return s.cz + s.rz * Math.pow(sn, 0.90);
  };

  // 雕刻：眉骨前突、眼窝内收、颧骨外扩、下颌角方、下巴收平
  sculpt(skull, (v) => {
    if (v.z > 0.02) {
      v.z += band(v.y, 1.744, 1.762, 0.016) * 0.0060;                    // 眉骨
      const ch = band(v.y, 1.688, 1.714, 0.014) * Math.min(1, Math.abs(v.x) / 0.060);
      v.x += Math.sign(v.x) * ch * 0.0090;                               // 颧骨外扩
      v.z += ch * 0.0030;
      const so = band(v.y, 1.712, 1.734, 0.012) * Math.min(1, Math.abs(v.x) / 0.028);
      v.z -= so * 0.0040;                                                // 眼窝
    }
    if (v.y < 1.700) {
      const j = band(v.y, 1.648, 1.692, 0.014);                          // 下颌角方正
      v.x += Math.sign(v.x) * j * Math.max(0, 0.050 - Math.abs(v.x)) * 0.60;
      if (v.y < 1.652) v.z -= 0.004;                                    // 下巴收平
    }
    if (v.z < -0.03) v.z += 0.004;                                      // 后脑稍收
  });
  place(head, skull, MAT.skin, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'skull');

  // 鼻：直鼻梁 + 前伸鼻头 + 略窄鼻翼（男性鼻形）
  place(head, loft([
    { y: 1.760, rx: 0.0060, rz: 0.0070, cz: 0.0785 },
    { y: 1.742, rx: 0.0070, rz: 0.0090, cz: 0.0805 },
    { y: 1.724, rx: 0.0080, rz: 0.0105, cz: 0.0830 },
    { y: 1.712, rx: 0.0095, rz: 0.0120, cz: 0.0870 },
    { y: 1.703, rx: 0.0115, rz: 0.0115, cz: 0.0895 },
    { y: 1.697, rx: 0.0090, rz: 0.0090, cz: 0.0855 }
  ], 10, { capStart: true, capEnd: true }), MAT.skin, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'nose');

  // 眼：细长凤眼（薄透镜 + 顶点收尖成杏形），按颅面曲率贴面，外端上扬
  const eyeGeo = loft([{ y: -0.0016, rx: 0.0155, rz: 0.0046 }, { y: 0.0016, rx: 0.0155, rz: 0.0046 }],
    14, { capStart: true, capEnd: true });
  sculpt(eyeGeo, (v) => {
    const t = Math.min(1, Math.abs(v.x) / 0.0155);
    v.z *= 0.14 + 0.86 * Math.pow(Math.max(0, 1 - t * t), 0.55);
  });
  // 眉：细剑眉，内低外高
  const browGeo = loft([{ y: -0.0011, rx: 0.0135, rz: 0.0022 }, { y: 0.0011, rx: 0.0135, rz: 0.0022 }],
    10, { capStart: true, capEnd: true });
  for (const sx of [1, -1]) {
    const ex = sx * 0.033, ey = 1.726;
    place(head, eyeGeo, MAT.ink, [ex, ey, faceZ(ex, ey) - 0.0045],
      [Math.PI / 2, 0, sx * 0.11], [1, 1, 1], sx > 0 ? 'eye_R' : 'eye_L');
    const bx = sx * 0.030, by = 1.748;
    place(head, browGeo, MAT.ink, [bx, by, faceZ(bx, by) + 0.0058],
      [Math.PI / 2, 0, sx * 0.17], [1, 1, 1], sx > 0 ? 'brow_R' : 'brow_L');
  }
  // 唇：薄唇线（略窄，男性唇形）
  place(head, loft([{ y: -0.0010, rx: 0.0115, rz: 0.0020 }, { y: 0.0010, rx: 0.0115, rz: 0.0020 }],
    10, { capStart: true, capEnd: true }), MAT.lip,
    [0, 1.680, faceZ(0, 1.680) + 0.0014], [Math.PI / 2, 0, 0], [1, 1, 1], 'mouth');
  // 耳：贴颅侧的竖立薄片（法线朝 X），与颅面同曲率
  const earGeo = loft([
    { y: 0.019, rx: 0.0045, rz: 0.013 },
    { y: 0.000, rx: 0.0055, rz: 0.018 },
    { y: -0.021, rx: 0.0035, rz: 0.012 }
  ], 10, { capStart: true, capEnd: true });
  place(head, earGeo, MAT.skin, [0.0790, 1.706, -0.006], [0, 0, 0], [1, 1, 1], 'ear_R');
  place(head, earGeo, MAT.skin, [-0.0790, 1.706, -0.006], [0, 0, 0], [1, 1, 1], 'ear_L');

  /* ============ 3. 头发 hair（发罩 + 额发 + 束发 + 鬓角） ============ */
  const hair = part('hair', root);
  // 发罩：与颅骨同参数的同心壳（发量略厚），再按「发际线」把正面顶点收进颅面，
  // 由曲面相交自然形成发际线，避免「贴片硬边」
  const cap = loft([
    { y: 1.676, rx: 0.060, rz: 0.066, cz: 0.002, e: 0.90 },
    { y: 1.694, rx: 0.080, rz: 0.087, cz: 0.000, e: 0.90 },
    { y: 1.726, rx: 0.089, rz: 0.094, cz: -0.002, e: 0.90 },
    { y: 1.744, rx: 0.092, rz: 0.093, e: 0.90 },
    { y: 1.762, rx: 0.093, rz: 0.091, e: 0.90 },
    { y: 1.776, rx: 0.089, rz: 0.086, e: 0.90 },
    { y: 1.792, rx: 0.085, rz: 0.081, e: 0.90 },
    { y: 1.812, rx: 0.077, rz: 0.072, e: 0.90 },
    { y: 1.832, rx: 0.066, rz: 0.062, e: 0.90 },
    { y: 1.852, rx: 0.048, rz: 0.046, e: 0.90 },
    { y: 1.866, rx: 0.026, rz: 0.025, e: 0.90 }
  ], 44, { capEnd: true });
  sculpt(cap, (v) => {
    // 发丝起伏：沿角度正弦的凹凸（波数须远小于环向采样数，否则会锯齿翻面）
    const ang0 = Math.atan2(v.x, v.z);
    const fade = Math.min(1, Math.max(0, (v.y - 1.700) / 0.040));
    const g = 1 + 0.016 * Math.sin(ang0 * 10) * fade;
    v.x *= g; v.z *= g;
    const r = Math.hypot(v.x, v.z) || 1;
    if (v.y < 1.716) {
      const b = Math.min(1, Math.max(0, (1.716 - v.y) / 0.040));
      const s2 = Math.max(0.45, (r - 0.030 * Math.pow(b, 1.4)) / r);
      v.x *= s2; v.z *= s2;
      return;
    }
    const w = Math.pow(Math.max(0, v.z / r), 1.5);            // 正面权重：正前 1 → 两侧 0
    if (w <= 0.01) return;
    const ang = Math.atan2(Math.abs(v.x), v.z);
    const line = 1.778 + 0.026 * Math.min(1, ang / 0.60);     // 发际线：中央美人尖最低
    const k = Math.min(1, Math.max(0, (line - v.y) / 0.034));
    if (k <= 0) return;
    const s = Math.max(0.62, (r - 0.036 * k * w) / r);
    v.x *= s; v.z *= s;
  });
  place(hair, cap, MAT.hair, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairCap');

  // 后发：贴后脑向下延伸到颈，遮住发罩底边
  place(hair, sheet(18, 5, (u, v) => {
    const a = Math.PI * (0.56 + u * 0.88);
    const y = 1.730 - v * 0.088;
    const s = secAt(y);
    const ca = Math.cos(a), sa = Math.sin(a);
    return [Math.sign(ca) * Math.pow(Math.abs(ca), 0.90) * (s.rx + 0.006), y,
      s.cz + Math.sign(sa) * Math.pow(Math.abs(sa), 0.90) * (s.rz + 0.006)];
  }), MAT.hair, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairBack');

  // 束发长尾：自后脑向下、向后飘垂，逐段收细
  place(hair, loft([
    { y: 1.800, rx: 0.030, rz: 0.026, cz: -0.036 },
    { y: 1.740, rx: 0.036, rz: 0.030, cz: -0.068 },
    { y: 1.640, rx: 0.032, rz: 0.026, cz: -0.088 },
    { y: 1.540, rx: 0.026, rz: 0.021, cz: -0.098 },
    { y: 1.450, rx: 0.019, rz: 0.015, cz: -0.102 },
    { y: 1.380, rx: 0.010, rz: 0.008, cz: -0.100 }
  ], 10, { capEnd: true }), MAT.hair, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'ponytail');

  // 发髻（束在头顶，供发冠套住）
  place(hair, loft([
    { y: 1.862, rx: 0.024, rz: 0.024, cz: -0.010 },
    { y: 1.878, rx: 0.028, rz: 0.028, cz: -0.012 },
    { y: 1.894, rx: 0.014, rz: 0.014, cz: -0.012 }
  ], 12, { capEnd: true }), MAT.hair, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hairBun');

  // 鬓角：两侧各一缕垂到下颌（几何以顶部为原点，避免绕原点旋转产生位移）
  const strand = loft([
    { y: 0.000, rx: 0.0085, rz: 0.0055 },
    { y: -0.048, rx: 0.0070, rz: 0.0048 },
    { y: -0.096, rx: 0.0040, rz: 0.0032 }
  ], 8, { capStart: true, capEnd: true });
  place(hair, strand, MAT.hair, [0.0795, 1.746, 0.010], [0, 0, 0.05], [1, 1, 1], 'strand_R');
  place(hair, strand, MAT.hair, [-0.0795, 1.746, 0.010], [0, 0, -0.05], [1, 1, 1], 'strand_L');

  /* ============ 4. 发冠 crown ============ */
  const crown = part('crown', root);
  // 冠体：下宽上收的圆顶冠（束发冠），贴合发髻轮廓
  place(crown, loft([
    { y: 1.864, rx: 0.032, rz: 0.032, cz: -0.010 },
    { y: 1.874, rx: 0.034, rz: 0.034, cz: -0.011 },
    { y: 1.884, rx: 0.031, rz: 0.031, cz: -0.012 },
    { y: 1.894, rx: 0.022, rz: 0.022, cz: -0.012 },
    { y: 1.902, rx: 0.010, rz: 0.010, cz: -0.012 }
  ], 16, { capEnd: true }), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'crownRing');
  // 冠前立饰：窄金片（带弧）
  place(crown, sheet(6, 3, (u, v) => {
    const w = 0.018 * (1 - v * 0.35);
    const x = (u - 0.5) * 2 * w;
    const y = 1.868 + v * 0.026;
    const z = -0.010 + 0.033 - Math.pow(x / 0.022, 2) * 0.006;
    return [x, y, z];
  }), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'crownCrest');
  // 冠顶珠
  place(crown, loft([{ y: 1.902, rx: 0.008, rz: 0.008 }, { y: 1.914, rx: 0.0035, rz: 0.0035 }],
    10, { capEnd: true }), MAT.jade, [0, 0, -0.012], [0, 0, 0], [1, 1, 1], 'crownPearl');
  // 横穿发髻的金簪
  place(crown, new THREE.CylinderGeometry(0.0038, 0.0038, 0.076, 6), MAT.gold,
    [0, 1.870, -0.012], [0, 0, Math.PI / 2], [1, 1, 1], 'hairPin');

  /* ============ 5. 外袍 robe（白外袍 + 深紫交领 + 褶裙 + 披风） ============ */
  const robe = part('robe', root);

  // 深紫中衣：比外袍小一圈的闭合放样，从交领 V 口露出
  place(robe, loft([
    { y: 1.06, rx: 0.140, rz: 0.098, e: 0.9 },
    { y: 1.18, rx: 0.146, rz: 0.100, e: 0.9 },
    { y: 1.30, rx: 0.162, rz: 0.106, e: 0.88 },
    { y: 1.40, rx: 0.170, rz: 0.110, e: 0.88 },
    { y: 1.50, rx: 0.160, rz: 0.104, e: 0.9 },
    { y: 1.56, rx: 0.098, rz: 0.078, e: 0.9 }
  ], 18), MAT.purple, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'innerRobe');

  // 白色外袍胸片：正面 V 形开口（交领），开口宽度随高度线性张开
  const chestSec = [
    { y: 1.08, rx: 0.148, rz: 0.099 },
    { y: 1.16, rx: 0.153, rz: 0.102 },
    { y: 1.24, rx: 0.164, rz: 0.107 },
    { y: 1.32, rx: 0.176, rz: 0.113 },
    { y: 1.40, rx: 0.184, rz: 0.115 },
    { y: 1.46, rx: 0.180, rz: 0.110 },
    { y: 1.51, rx: 0.160, rz: 0.098 },
    { y: 1.545, rx: 0.120, rz: 0.082 }
  ];
  const vGap = (y) => {
    // 交领：y=1.30 处收成尖角，向上张开
    const t = Math.max(0, (y - 1.30) / 0.25);
    return 0.045 + Math.pow(t, 0.85) * 0.50;
  };
  place(robe, openLoft(chestSec, 20, vGap), MAT.white, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'robeChest');

  // 交领金边：沿 V 口两侧各贴一条窄金带（贴合袍面曲率）
  const vTrim = (sign) => sheet(2, chestSec.length - 1, (u, v) => {
    const i = Math.round(v * (chestSec.length - 1));
    const s = chestSec[i];
    const a = Math.PI / 2 + sign * (vGap(s.y) + (u - 0.5) * 0.036);
    return [(s.rx + 0.004) * Math.cos(a), s.y, (s.rz + 0.004) * Math.sin(a)];
  });
  place(robe, vTrim(1), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'collarTrim_R');
  place(robe, vTrim(-1), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'collarTrim_L');

  // 交领立领：颈后一圈紫领（压低高度，露出颈部与喉结区）
  place(robe, loft([
    { y: 1.538, rx: 0.082, rz: 0.078 },
    { y: 1.578, rx: 0.076, rz: 0.073 },
    { y: 1.598, rx: 0.070, rz: 0.068 }
  ], 16, { a0: 0.18, a1: TAU - 0.18, closed: false }), MAT.purple,
    [0, 0, 0], [0, 0, 0], [1, 1, 1], 'standCollar');

  // 褶裙：放样 + 竖向褶皱（pleat），收到膝上（短袍摆），露出黑裤与长靴
  // 注意：pleat 是沿角度的正弦波，采样数必须远大于波数，否则会产生锯齿与翻面黑块
  const skirtSec = [
    { y: 1.16, rx: 0.140, rz: 0.096, pleat: 0.006, pf: 12 },
    { y: 1.04, rx: 0.150, rz: 0.102, pleat: 0.007, pf: 12 },
    { y: 0.92, rx: 0.159, rz: 0.108, pleat: 0.008, pf: 12 },
    { y: 0.80, rx: 0.168, rz: 0.114, pleat: 0.009, pf: 12 },
    { y: 0.68, rx: 0.176, rz: 0.119, pleat: 0.010, pf: 12 },
    { y: 0.575, rx: 0.184, rz: 0.125, pleat: 0.011, pf: 12 }
  ];
  place(robe, loft(skirtSec, 60), MAT.white, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'robeSkirt');

  // 裙前深紫饰片：与裙摆同曲率的窄幅放样条，天然贴合
  const panelSec = [
    { y: 1.10, rx: 0.146, rz: 0.100 },
    { y: 0.96, rx: 0.156, rz: 0.106 },
    { y: 0.82, rx: 0.166, rz: 0.113 },
    { y: 0.68, rx: 0.175, rz: 0.119 },
    { y: 0.575, rx: 0.183, rz: 0.124 }
  ].map((s) => ({ ...s, rx: s.rx + 0.004, rz: s.rz + 0.004 }));
  place(robe, loft(panelSec, 7, { a0: Math.PI / 2 - 0.16, a1: Math.PI / 2 + 0.16, closed: false }),
    MAT.purple, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'skirtPanel');
  // 饰片两侧金边
  place(robe, loft(panelSec.map((s) => ({ ...s, rx: s.rx + 0.002, rz: s.rz + 0.002 })), 1,
    { a0: Math.PI / 2 + 0.16, a1: Math.PI / 2 + 0.20, closed: false }),
    MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'panelTrim_R');
  place(robe, loft(panelSec.map((s) => ({ ...s, rx: s.rx + 0.002, rz: s.rz + 0.002 })), 1,
    { a0: Math.PI / 2 - 0.20, a1: Math.PI / 2 - 0.16, closed: false }),
    MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'panelTrim_L');

  // 下摆金边（两行放样，略粗于裙摆）
  place(robe, loft([
    { y: 0.572, rx: 0.188, rz: 0.129 },
    { y: 0.598, rx: 0.185, rz: 0.127 }
  ], 28), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'skirtHemGold');

  // 披风：背后弧形布片，自肩线垂到腰下，带轻微褶皱与飘起
  place(robe, sheet(14, 8, (u, v) => {
    const a = Math.PI / 2 + 0.62 * Math.PI + u * 0.76 * Math.PI;
    const y = 1.47 - v * 0.62;
    const r = 0.186 + v * 0.072;
    const wave = Math.sin(u * 8) * 0.010 * v;
    const rz = r + wave;
    return [r * Math.cos(a), y - Math.abs(u - 0.5) * 0.02, rz * Math.sin(a) - v * 0.03];
  }), MAT.purpleDeep, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'cape');

  /* ============ 6. 护肩 pauldron（三层叠甲 + 金边） ============ */
  const pauldronR = part('pauldron_R', root);
  const pauldronL = part('pauldron_L', root);
  const pauldronGeo = (r0, r1, h) => loft([
    { y: h, rx: r0 * 0.62, rz: r0 * 0.64 },
    { y: h * 0.55, rx: r0 * 0.92, rz: r0 * 0.94 },
    { y: 0, rx: r1, rz: r1 * 1.02 },
    { y: -0.026, rx: r1 * 1.02, rz: r1 * 1.04 }
  ], 16, { capStart: true });
  for (const [g, sx] of [[pauldronR, 1], [pauldronL, -1]]) {
    // 护肩落在肩关节外侧，覆盖袖根，形成男性方肩
    place(g, pauldronGeo(0.086, 0.100, 0.076), MAT.carved,
      [sx * 0.184, 1.512, 0], [0, 0, -sx * 0.26], [1, 1, 1], 'plateTop');
    place(g, pauldronGeo(0.072, 0.086, 0.052), MAT.carved,
      [sx * 0.216, 1.470, 0], [0, 0, -sx * 0.58], [1, 1, 1], 'plateMid');
    place(g, loft([
      { y: 0.010, rx: 0.104, rz: 0.107 },
      { y: -0.008, rx: 0.106, rz: 0.109 }
    ], 16), MAT.gold, [sx * 0.184, 1.510, 0], [0, 0, -sx * 0.26], [1, 1, 1], 'plateRim');
    // 外缘金尖饰
    place(g, new THREE.ConeGeometry(0.020, 0.060, 5), MAT.gold,
      [sx * 0.256, 1.520, 0], [0, 0, -sx * 1.10], [1, 1, 1], 'plateSpike');
  }

  /* ============ 7. 手臂 + 宽袖 + 护臂 + 手 ============ */
  const armR = part('arm_R', root);
  const armL = part('arm_L', root);

  // 上臂到腕的皮肤（T-pose 沿 +X 伸展，故几何沿 Y 生成后绕 Z 旋转）
  const armGeo = loft([
    { y: 0.00, rx: 0.070, rz: 0.072 },
    { y: 0.03, rx: 0.074, rz: 0.076 },
    { y: 0.09, rx: 0.066, rz: 0.068 },
    { y: 0.16, rx: 0.058, rz: 0.060 },
    { y: 0.24, rx: 0.052, rz: 0.054 },
    { y: 0.32, rx: 0.048, rz: 0.050 },
    { y: 0.40, rx: 0.040, rz: 0.042 }
  ], 12, { capEnd: true });

  // 宽袖：袖筒自肩部向外逐渐「下垂 + 张开」（cx 向局部 +x 偏移 = 世界向下），形成垂坠广袖
  const sleeveGeo = loft([
    { y: 0.010, rx: 0.080, rz: 0.084, cx: 0.000 },
    { y: 0.090, rx: 0.088, rz: 0.091, cx: 0.006 },
    { y: 0.170, rx: 0.098, rz: 0.096, cx: 0.014 },
    { y: 0.245, rx: 0.108, rz: 0.102, cx: 0.024 },
    { y: 0.288, rx: 0.116, rz: 0.106, cx: 0.032 }
  ], 18);
  const cuffGeo = loft([
    { y: 0.286, rx: 0.118, rz: 0.108, cx: 0.032 },
    { y: 0.304, rx: 0.117, rz: 0.107, cx: 0.034 }
  ], 18);
  // 护臂：黑色雕花，自袖口覆盖到腕
  const bracerGeo = loft([
    { y: 0.298, rx: 0.064, rz: 0.066 },
    { y: 0.348, rx: 0.058, rz: 0.060 },
    { y: 0.402, rx: 0.047, rz: 0.049 }
  ], 12);
  const bracerRim = loft([
    { y: 0.336, rx: 0.060, rz: 0.062 },
    { y: 0.350, rx: 0.060, rz: 0.062 }
  ], 12);
  // 手：扁平掌 + 拇指（掌面朝前，符合 T-pose）
  const palmGeo = loft([
    { y: 0.398, rx: 0.040, rz: 0.024 },
    { y: 0.448, rx: 0.046, rz: 0.023 },
    { y: 0.498, rx: 0.041, rz: 0.019 },
    { y: 0.532, rx: 0.028, rz: 0.015 }
  ], 10, { capEnd: true });
  const thumbGeo = loft([
    { y: 0.424, rx: 0.014, rz: 0.012 },
    { y: 0.472, rx: 0.012, rz: 0.010 },
    { y: 0.494, rx: 0.008, rz: 0.007 }
  ], 8, { capEnd: true });

  for (const [g, sx, rotZ] of [[armR, 1, -Math.PI / 2], [armL, -1, Math.PI / 2]]) {
    place(g, armGeo, MAT.skin, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'arm');
    place(g, sleeveGeo, MAT.white, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'sleeve');
    place(g, cuffGeo, MAT.gold, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'sleeveCuff');
    place(g, bracerGeo, MAT.carved, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'bracer');
    place(g, bracerRim, MAT.gold, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'bracerRim');
    place(g, palmGeo, MAT.skin, [sx * DIM.shoulderX, DIM.shoulderY, 0], [0, 0, rotZ], [1, 1, 1], 'hand');
    place(g, thumbGeo, MAT.skin, [sx * DIM.shoulderX, DIM.shoulderY - 0.030, 0.030],
      [0, 0, rotZ], [1, 1, 1], 'thumb');
  }

  /* ============ 8. 腿 leg + 长武靴 boot ============ */
  const legR = part('leg_R', root);
  const legL = part('leg_L', root);

  const thighGeo = loft([
    { y: 0.95, rx: 0.068, rz: 0.078 },
    { y: 0.82, rx: 0.066, rz: 0.074 },
    { y: 0.68, rx: 0.062, rz: 0.068 },
    { y: 0.54, rx: 0.058, rz: 0.062 }
  ], 12);
  // 靴筒：小腿鼓起、脚踝收细（顶点雕刻出腓肠肌轮廓），筒口翻折成靴口
  const bootGeo = loft([
    { y: 0.600, rx: 0.070, rz: 0.074 },
    { y: 0.520, rx: 0.072, rz: 0.076 },
    { y: 0.400, rx: 0.064, rz: 0.068 },
    { y: 0.270, rx: 0.055, rz: 0.059 },
    { y: 0.145, rx: 0.048, rz: 0.052 }
  ], 14);
  const bootTop = loft([
    { y: 0.578, rx: 0.074, rz: 0.078 },
    { y: 0.604, rx: 0.074, rz: 0.078 }
  ], 14);
  // 脚：放样沿 Y 递减、cz 前移，形成鞋头前伸的靴脚
  const footGeo = loft([
    { y: 0.145, rx: 0.052, rz: 0.068, cz: 0.018 },
    { y: 0.085, rx: 0.057, rz: 0.096, cz: 0.042 },
    { y: 0.030, rx: 0.052, rz: 0.104, cz: 0.050 },
    { y: 0.008, rx: 0.040, rz: 0.092, cz: 0.048 }
  ], 12, { capEnd: true });
  sculpt(footGeo, (v) => {
    if (v.y < 0.06 && v.z > 0.10) v.y += 0.004;   // 鞋头微翘
  });

  for (const [g, sx] of [[legR, 1], [legL, -1]]) {
    place(g, thighGeo, MAT.black, [sx * DIM.legX, 0, 0], [0, 0, 0], [1, 1, 1], 'thigh');
    place(g, bootGeo, MAT.carved, [sx * DIM.legX, 0, 0], [0, 0, 0], [1, 1, 1], 'bootShaft');
    place(g, bootTop, MAT.gold, [sx * DIM.legX, 0, 0], [0, 0, 0], [1, 1, 1], 'bootTopGold');
    place(g, footGeo, MAT.carved, [sx * DIM.legX, 0, 0], [0, 0, 0], [1, 1, 1], 'bootFoot');
  }

  /* ============ 9. 腰带 belt（鎏金带 + 扣 + 绶带 + 佩剑） ============ */
  const belt = part('belt', root);
  place(belt, loft([
    { y: 1.10, rx: 0.168, rz: 0.114 },
    { y: 1.16, rx: 0.172, rz: 0.117 },
    { y: 1.21, rx: 0.166, rz: 0.113 }
  ], 24), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'beltBand');
  // 带扣：外圈环 + 内嵌玉
  place(belt, loft([
    { y: 1.128, rx: 0.040, rz: 0.010 },
    { y: 1.186, rx: 0.040, rz: 0.010 }
  ], 12, { capStart: true, capEnd: true }), MAT.gold,
    [0, 0, 0.120], [0, 0, 0], [1, 1, 1], 'buckle');
  place(belt, loft([
    { y: 1.140, rx: 0.020, rz: 0.008 },
    { y: 1.174, rx: 0.020, rz: 0.008 }
  ], 10, { capStart: true, capEnd: true }), MAT.jade,
    [0, 0, 0.130], [0, 0, 0], [1, 1, 1], 'buckleJade');

  // 垂坠绶带：沿裙摆前曲面挂下，带轻微飘动
  place(belt, sheet(3, 6, (u, v) => {
    const y = 1.14 - v * 0.34;
    const x = (u - 0.5) * 0.062;
    const z = 0.120 + v * 0.004 + Math.abs(u - 0.5) * 0.010;
    return [x, y, z];
  }), MAT.purple, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'sash');
  place(belt, sheet(3, 1, (u, v) => {
    const x = (u - 0.5) * 0.070;
    return [x, 0.798 - v * 0.014, 0.126 + Math.abs(u - 0.5) * 0.010];
  }), MAT.gold, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'sashHemGold');
  // 金穗
  place(belt, loft([{ y: 0.800, rx: 0.007, rz: 0.007 }, { y: 0.720, rx: 0.004, rz: 0.004 }],
    6, { capEnd: true }), MAT.gold, [0.020, 0, 0.128], [0, 0, 0], [1, 1, 1], 'tassel_R');
  place(belt, loft([{ y: 0.800, rx: 0.007, rz: 0.007 }, { y: 0.720, rx: 0.004, rz: 0.004 }],
    6, { capEnd: true }), MAT.gold, [-0.020, 0, 0.128], [0, 0, 0], [1, 1, 1], 'tassel_L');

  // 腰侧佩剑（鞘 + 护手 + 柄 + 首），近乎垂直地贴挂于左腰外侧，强化侠客气质
  const sword = part('sword', belt);
  const swPos = [-0.184, 0.145, 0.044];
  const swRot = [0.04, 0, 0.022];
  place(sword, loft([
    { y: 0.10, rx: 0.023, rz: 0.015 },
    { y: 0.55, rx: 0.021, rz: 0.014 },
    { y: 0.86, rx: 0.019, rz: 0.013 }
  ], 10, { capStart: true, capEnd: true }), MAT.carved,
    swPos, swRot, [1, 1, 1], 'scabbard');
  // 鞘口金环与鞘尾金箍
  place(sword, loft([{ y: 0.840, rx: 0.021, rz: 0.014 }, { y: 0.862, rx: 0.021, rz: 0.014 }],
    10, { capStart: true, capEnd: true }), MAT.gold, swPos, swRot, [1, 1, 1], 'scabbardThroat');
  place(sword, loft([{ y: 0.100, rx: 0.024, rz: 0.016 }, { y: 0.132, rx: 0.023, rz: 0.015 }],
    10, { capStart: true, capEnd: true }), MAT.gold, swPos, swRot, [1, 1, 1], 'scabbardTip');
  place(sword, loft([
    { y: 0.858, rx: 0.044, rz: 0.016 },
    { y: 0.876, rx: 0.044, rz: 0.016 }
  ], 12, { capStart: true, capEnd: true }), MAT.gold,
    swPos, swRot, [1, 1, 1], 'guard');
  place(sword, loft([
    { y: 0.876, rx: 0.016, rz: 0.012 },
    { y: 0.968, rx: 0.015, rz: 0.011 }
  ], 10, { capEnd: true }), MAT.black,
    swPos, swRot, [1, 1, 1], 'grip');
  place(sword, loft([{ y: 0.968, rx: 0.020, rz: 0.015 }, { y: 0.986, rx: 0.013, rz: 0.010 }],
    10, { capEnd: true }), MAT.gold,
    swPos, swRot, [1, 1, 1], 'pommel');

  /* ============ 10. 汇总 ============ */
  root.parts = {
    body, head, hair, crown, robe, belt, sword,
    armR, armL, legR, legL, pauldronR, pauldronL
  };

  root.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  root.name = 'tangmen_warrior';
  return root;
}

/* ============================================================
 * 五、展示场景（WebGPURenderer + 基础环境光 / 方向光）
 * ============================================================ */
export async function mountTangmenPreview(container) {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0a14);
  scene.fog = new THREE.Fog(0x0d0a14, 4.2, 9.5);

  const camera = new THREE.PerspectiveCamera(
    38, container.clientWidth / container.clientHeight, 0.1, 60
  );
  camera.position.set(1.55, 1.60, 3.25);

  /* ---------- 基础环境光 / 方向光 ---------- */
  scene.add(new THREE.HemisphereLight(0xa9b6ff, 0x2a1f38, 0.85));
  scene.add(new THREE.AmbientLight(0xffffff, 0.28));

  const key = new THREE.DirectionalLight(0xfff2dd, 2.5);
  key.position.set(2.4, 3.4, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -0.4;
  key.shadow.bias = -0.0008;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x8f7bff, 1.5);
  rim.position.set(-2.6, 2.0, -2.4);
  scene.add(rim);

  const fill = new THREE.DirectionalLight(0xd9e6ff, 0.55);
  fill.position.set(-1.4, 0.8, 2.6);
  scene.add(fill);

  /* ---------- 地面（TSL 程序化渐变 + 径向暗角） ---------- */
  const floorMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0.05 });
  const r = length(positionLocal.xz);
  const fade = smoothstep(2.6, 0.2, r);
  floorMat.colorNode = mix(color(0x0b0912), color(0x1e1733), fade);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  /* ---------- 角色 ---------- */
  const warrior = createTangmenWarrior();
  scene.add(warrior);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.02, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 1.3;
  controls.maxDistance = 8;
  controls.maxPolarAngle = Math.PI * 0.92;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.5;
  controls.update();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    // 轻微呼吸起伏：静态 T-pose 也要有生命感
    warrior.position.y = Math.sin(t * 1.05) * 0.007;
    warrior.rotation.y = Math.sin(t * 0.23) * 0.05;
    controls.update();
    renderer.render(scene, camera);
  });

  const onResize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  return { scene, camera, renderer, warrior, controls };
}