import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rand = (a, b) => a + Math.random() * (b - a);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w, h, draw, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = 4;
  return texture;
}

function std(color, roughness = 0.85, metalness = 0.05, map = null) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, map });
}

const enemyClothTex = canvasTex(128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#31353f';
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#454c5a';
  for (let i = 0; i < w; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#171a20';
  for (let i = 0; i < 8; i++) ctx.fillRect(0, i * 16 + 4, w, 6);
}, true);

const chestWoodTex = canvasTex(128, 128, (ctx, w, h) => {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#6b4227');
  grad.addColorStop(0.55, '#57331d');
  grad.addColorStop(1, '#402413');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = '#2a160b';
  for (let y = 0; y < h; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = '#a8763f';
  for (let x = 0; x < w; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 6, h);
    ctx.stroke();
  }
});

const glowTex = canvasTex(128, 128, (ctx, w, h) => {
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.32, 'rgba(206,235,255,0.62)');
  grad.addColorStop(1, 'rgba(120,180,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
});

const qiTex = canvasTex(256, 128, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(140,215,255,0)');
  grad.addColorStop(0.45, 'rgba(222,246,255,0.95)');
  grad.addColorStop(0.7, 'rgba(160,225,255,0.55)');
  grad.addColorStop(1, 'rgba(110,180,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(150, 64, 56, -Math.PI * 0.72, Math.PI * 0.72, false);
  ctx.arc(150, 64, 34, Math.PI * 0.72, -Math.PI * 0.72, true);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(150, 64, 47, -Math.PI * 0.66, Math.PI * 0.66, false);
  ctx.stroke();
});

const slashTex = canvasTex(256, 256, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, h, w, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(236,248,255,0.92)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(40, 40, 200, Math.PI * 0.12, Math.PI * 0.52);
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(40, 40, 196, Math.PI * 0.18, Math.PI * 0.46);
  ctx.stroke();
});

const ringTex = canvasTex(256, 256, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(128, 128, 78, 128, 128, 126);
  grad.addColorStop(0, 'rgba(255,214,140,0)');
  grad.addColorStop(0.55, 'rgba(255,238,200,0.92)');
  grad.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();
});

const TIER_LOOK = [
  { robe: 0x30343f, trim: 0x7f2b22, metal: 0x9aa0aa, eye: 0xff6a4a, hp: 58, dmg: 7, speed: 2.5, name: '游魂刀客' },
  { robe: 0x3a3048, trim: 0x8a4a22, metal: 0xb0a89a, eye: 0xffa14a, hp: 88, dmg: 10, speed: 2.9, name: '铁面刀卫' },
  { robe: 0x22343c, trim: 0x5a2f6b, metal: 0xb6c0cc, eye: 0x9ad4ff, hp: 126, dmg: 14, speed: 3.2, name: '玄甲刀将' }
];

const OUTFIT_ORDER = ['jade', 'crimson', 'ink', 'gold'];
const OUTFIT_NAME = { white: '素白', jade: '青玉', crimson: '赤霞', ink: '玄墨', gold: '鎏金' };

function makeBar() {
  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = 56;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.16, 0.3, 1);
  sprite.renderOrder = 6;
  return { sprite, canvas, ctx: canvas.getContext('2d'), texture, ratio: -1 };
}

function paintBar(bar, ratio) {
  if (Math.abs(bar.ratio - ratio) < 0.008 && bar.ratio >= 0) return;
  bar.ratio = ratio;
  const ctx = bar.ctx;
  const w = bar.canvas.width;
  const h = bar.canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(4,9,12,0.94)';
  ctx.fillRect(3, 6, w - 6, h - 12);
  ctx.strokeStyle = 'rgba(20,26,30,1)';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 7, w - 8, h - 14);
  ctx.strokeStyle = 'rgba(236,203,138,1)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 7, w - 8, h - 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(8, 11, w - 16, h - 22);

  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.fillRect(9, 12, w - 18, h - 24);

  const fillW = Math.max(0, (w - 18) * ratio);
  const grad = ctx.createLinearGradient(0, 12, 0, h - 12);
  if (bar.jade && ratio > 0.55) {
    grad.addColorStop(0, '#b7f0b8');
    grad.addColorStop(0.5, '#5cc07a');
    grad.addColorStop(1, '#1f5f3c');
  } else if (ratio > 0.55) {
    grad.addColorStop(0, '#ff9d72');
    grad.addColorStop(0.5, '#e04a2c');
    grad.addColorStop(1, '#7d1c12');
  } else if (ratio > 0.25) {
    grad.addColorStop(0, '#ffd680');
    grad.addColorStop(0.5, '#e29a28');
    grad.addColorStop(1, '#8a4d10');
  } else {
    grad.addColorStop(0, '#ff8a8a');
    grad.addColorStop(0.5, '#d02f2f');
    grad.addColorStop(1, '#5e1010');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(9, 12, fillW, h - 24);
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.fillRect(9, 12, fillW, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(9, h - 20, fillW, 5);

  ctx.fillStyle = 'rgba(255,248,224,0.95)';
  ctx.font = '600 15px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(ratio * 100) + '%', w / 2, h / 2 + 1);
  bar.texture.needsUpdate = true;
}

const enemyGeoCache = new Map();
const enemyMatCache = new Map();

function markShared(value) {
  if (!value) return;
  if (value.isBufferGeometry) {
    value.userData.shared = true;
    return;
  }
  for (const item of Object.values(value)) {
    if (item && item.isBufferGeometry) item.userData.shared = true;
  }
}

function sharedGeo(key, build) {
  let value = enemyGeoCache.get(key);
  if (!value) {
    value = build();
    markShared(value);
    enemyGeoCache.set(key, value);
  }
  return value;
}

function latheGeo(profile, segments = 16, thetaStart = 0, thetaLength = Math.PI * 2) {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius, y));
  return new THREE.LatheGeometry(points, segments, thetaStart, thetaLength);
}

function placed(geo, opts = {}) {
  const matrix = new THREE.Matrix4();
  matrix.compose(
    new THREE.Vector3(opts.x || 0, opts.y || 0, opts.z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.rx || 0, opts.ry || 0, opts.rz || 0)),
    new THREE.Vector3(opts.sx || 1, opts.sy || 1, opts.sz || 1)
  );
  return geo.clone().applyMatrix4(matrix);
}

function combine(parts) {
  return mergeGeometries(parts, false);
}

function bladeGeo() {
  const rings = [
    { y: 0, w: 0.03, t: 0.008, c: 0 },
    { y: 0.4, w: 0.032, t: 0.007, c: 0.016 },
    { y: 0.72, w: 0.027, t: 0.006, c: 0.052 },
    { y: 0.9, w: 0.014, t: 0.004, c: 0.098 },
    { y: 0.98, w: 0.002, t: 0.002, c: 0.132 }
  ];
  const positions = [];
  const uvs = [];
  const indices = [];
  for (const ring of rings) {
    positions.push(
      ring.w + ring.c, ring.y, 0,
      ring.c, ring.y, ring.t,
      -ring.w + ring.c, ring.y, 0,
      ring.c, ring.y, -ring.t
    );
    uvs.push(0, ring.y / 0.98, 0.5, ring.y / 0.98, 1, ring.y / 0.98, 0.5, ring.y / 0.98);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < 4; k++) {
      const a = r * 4 + k;
      const b = r * 4 + ((k + 1) % 4);
      const c = (r + 1) * 4 + k;
      const d = (r + 1) * 4 + ((k + 1) % 4);
      indices.push(a, c, b, b, c, d);
    }
  }
  const last = (rings.length - 1) * 4;
  indices.push(last, last + 1, last + 2, last, last + 2, last + 3);
  indices.push(2, 1, 0, 3, 1, 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function enemyMaterials(tier) {
  let mats = enemyMatCache.get(tier);
  if (mats) return mats;
  const look = TIER_LOOK[tier];
  mats = {
    robe: std(look.robe, 0.9, 0.03, enemyClothTex),
    trim: std(look.trim, 0.68, 0.12),
    metal: std(look.metal, 0.32, 0.86),
    skin: std(0xbfa894, 0.72, 0.02),
    dark: std(0x1b1e24, 0.84, 0.06),
    hair: std(0x2c2620, 0.6, 0.04),
    eye: new THREE.MeshStandardMaterial({
      color: look.eye, emissive: look.eye, emissiveIntensity: 2.2, roughness: 0.4
    })
  };
  for (const material of Object.values(mats)) material.userData.shared = true;
  enemyMatCache.set(tier, mats);
  return mats;
}

function enemyStaticGeos(tier) {
  return sharedGeo('static:' + tier, () => {
    const robe = [];
    const trim = [];
    const metal = [];
    const skin = [];
    const hair = [];

    robe.push(placed(latheGeo([[0.286, -0.44], [0.25, -0.32], [0.198, -0.14], [0.16, 0.02]], 18), { y: 0.94, sz: 0.86 }));
    robe.push(placed(latheGeo([[0.262, -0.46], [0.24, -0.34], [0.2, -0.16], [0.17, 0]], 10, Math.PI * 0.62, Math.PI * 0.76), { y: 0.93, sz: 0.92 }));
    robe.push(placed(latheGeo([[0.158, -0.06], [0.162, 0.06], [0.178, 0.18], [0.192, 0.28], [0.178, 0.36], [0.14, 0.42], [0.1, 0.45]], 18), { y: 1.0, sz: 0.74 }));

    for (const side of [-1, 1]) {
      robe.push(placed(new THREE.BoxGeometry(0.05, 0.42, 0.022), {
        x: side * 0.042, y: 1.2, z: -0.126, rx: -0.06, ry: side * 0.28, rz: side * 0.3
      }));
      trim.push(placed(new THREE.BoxGeometry(0.014, 0.42, 0.028), {
        x: side * 0.07, y: 1.196, z: -0.132, rx: -0.06, ry: side * 0.28, rz: side * 0.3
      }));
      if (tier === 0) {
        robe.push(placed(new THREE.SphereGeometry(0.09, 12, 8), { x: side * 0.2, y: 1.335, sx: 1.2, sy: 0.66, sz: 1.02 }));
      } else {
        metal.push(placed(new THREE.SphereGeometry(0.098, 12, 8), { x: side * 0.212, y: 1.35, sx: 1.22, sy: 0.72, sz: 1.04 }));
        metal.push(placed(new THREE.SphereGeometry(0.082, 10, 8), { x: side * 0.232, y: 1.3, sx: 1.1, sy: 0.56, sz: 0.96 }));
      }
      if (tier === 2) {
        trim.push(placed(new THREE.TorusGeometry(0.104, 0.01, 5, 14), { x: side * 0.212, y: 1.31, rx: Math.PI / 2, sy: 0.9 }));
      }
    }

    trim.push(placed(new THREE.TorusGeometry(0.286, 0.016, 6, 20), { y: 0.5, rx: Math.PI / 2, sy: 0.86 }));
    trim.push(placed(new THREE.TorusGeometry(0.176, 0.03, 8, 20), { y: 0.99, rx: Math.PI / 2, sx: 1.02, sy: 0.8 }));
    trim.push(placed(new THREE.BoxGeometry(0.07, 0.07, 0.032), { y: 0.985, z: -0.15 }));
    trim.push(placed(new THREE.BoxGeometry(0.04, 0.2, 0.014), { x: -0.032, y: 0.86, z: -0.155, rz: 0.1 }));
    trim.push(placed(new THREE.BoxGeometry(0.04, 0.2, 0.014), { x: 0.032, y: 0.86, z: -0.155, rz: -0.1 }));
    trim.push(placed(new THREE.BoxGeometry(0.34, 0.062, 0.02), { y: 1.14, z: -0.128 }));

    skin.push(placed(new THREE.CylinderGeometry(0.045, 0.058, 0.1, 10), { y: 1.47 }));
    skin.push(placed(new THREE.SphereGeometry(0.125, 18, 14), { y: 1.585, sx: 0.96, sy: 1.04, sz: 0.97 }));
    skin.push(placed(new THREE.SphereGeometry(0.075, 14, 10), { y: 1.52, z: -0.018, sx: 0.92, sy: 0.72, sz: 0.9 }));
    skin.push(placed(new THREE.SphereGeometry(0.02, 8, 6), { y: 1.552, z: -0.122, sx: 0.9, sy: 1.12, sz: 0.9 }));
    for (const side of [-1, 1]) {
      skin.push(placed(new THREE.SphereGeometry(0.024, 8, 6), { x: side * 0.117, y: 1.585, z: 0.012, sx: 0.42, sy: 1, sz: 0.7 }));
    }

    hair.push(placed(new THREE.SphereGeometry(0.132, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), { y: 1.598 }));
    hair.push(placed(new THREE.SphereGeometry(0.128, 18, 14), { y: 1.585, z: 0.042, sx: 0.96, sy: 0.98, sz: 0.9 }));
    hair.push(placed(new THREE.SphereGeometry(0.055, 12, 10), { y: 1.722, z: 0.032, sy: 1.1 }));
    for (const side of [-1, 1]) {
      hair.push(placed(new THREE.CylinderGeometry(0.012, 0.03, 0.2, 7, 1, true), { x: side * 0.112, y: 1.5, z: 0.02, rz: side * 0.12 }));
    }

    if (tier === 0) {
      robe.push(placed(new THREE.BoxGeometry(0.2, 0.078, 0.02), { y: 1.522, z: -0.108 }));
      trim.push(placed(new THREE.TorusGeometry(0.132, 0.014, 6, 18), { y: 1.646, rx: Math.PI / 2, sy: 0.97 }));
    } else {
      metal.push(placed(new THREE.BoxGeometry(0.186, 0.1, 0.046), { y: 1.545, z: -0.1 }));
      metal.push(placed(new THREE.SphereGeometry(0.142, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), { y: 1.6 }));
      trim.push(placed(new THREE.TorusGeometry(0.139, 0.012, 6, 18), { y: 1.628, rx: Math.PI / 2, sy: 0.97 }));
      if (tier === 2) {
        trim.push(placed(new THREE.ConeGeometry(0.042, 0.28, 6), { y: 1.83, z: 0.03, rx: 0.3 }));
        metal.push(placed(new THREE.ConeGeometry(0.03, 0.06, 8), { y: 1.735, z: 0.03 }));
      }
    }

    const toMeshGeo = (list) => (list.length ? combine(list) : null);
    return {
      robe: toMeshGeo(robe),
      trim: toMeshGeo(trim),
      metal: toMeshGeo(metal),
      skin: toMeshGeo(skin),
      hair: toMeshGeo(hair),
      eyes: sharedGeo('eyes', () => combine([
        placed(new THREE.SphereGeometry(0.014, 8, 6), { x: -0.045, y: 1.6, z: -0.108, sz: 0.7 }),
        placed(new THREE.SphereGeometry(0.014, 8, 6), { x: 0.045, y: 1.6, z: -0.108, sz: 0.7 })
      ]))
    };
  });
}

function enemyLimbGeos() {
  return sharedGeo('limbs', () => ({
    thigh: placed(new THREE.CapsuleGeometry(0.078, 0.24, 4, 10), { y: -0.16 }),
    boot: combine([
      placed(new THREE.CylinderGeometry(0.062, 0.08, 0.34, 10), { y: -0.5 }),
      placed(new THREE.TorusGeometry(0.078, 0.012, 5, 12), { y: -0.34, rx: Math.PI / 2 }),
      placed(new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), { y: -0.82, z: -0.03, rx: Math.PI / 2, sx: 1.02, sy: 0.94, sz: 0.86 }),
      placed(new THREE.BoxGeometry(0.09, 0.022, 0.2), { y: -0.875, z: -0.03 })
    ]),
    sleeve: placed(new THREE.CylinderGeometry(0.058, 0.135, 0.32, 12, 1, true), { y: -0.15 }),
    bracer: combine([
      placed(new THREE.CylinderGeometry(0.05, 0.064, 0.2, 10), { y: -0.08 }),
      placed(new THREE.TorusGeometry(0.062, 0.01, 5, 12), { y: -0.14, rx: Math.PI / 2 })
    ]),
    hand: placed(new THREE.SphereGeometry(0.045, 10, 8), { y: -0.2, sy: 1.12, sz: 0.86 })
  }));
}

function enemyWeaponGeos() {
  return sharedGeo('weapon', () => ({
    grip: placed(new THREE.CylinderGeometry(0.016, 0.018, 0.16, 8), { y: 0.03 }),
    blade: combine([
      placed(new THREE.BoxGeometry(0.09, 0.016, 0.042), { y: 0.13 }),
      placed(bladeGeo(), { y: 0.15 })
    ]),
    tassel: placed(new THREE.ConeGeometry(0.022, 0.12, 6), { y: -0.11, rx: Math.PI })
  }));
}

function buildEnemy(tier, level) {
  const look = TIER_LOOK[tier];
  const mats = enemyMaterials(tier);
  const statics = enemyStaticGeos(tier);
  const limbs = enemyLimbGeos();
  const weapon = enemyWeaponGeos();
  const group = new THREE.Group();
  const model = new THREE.Group();
  group.add(model);

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.108, 0.9, 0);
    model.add(hip);
    hip.add(new THREE.Mesh(limbs.thigh, mats.robe));
    hip.add(new THREE.Mesh(limbs.boot, mats.dark));
    legs.push(hip);
  }

  if (statics.robe) model.add(new THREE.Mesh(statics.robe, mats.robe));
  if (statics.trim) model.add(new THREE.Mesh(statics.trim, mats.trim));
  if (statics.metal) model.add(new THREE.Mesh(statics.metal, mats.metal));
  if (statics.skin) model.add(new THREE.Mesh(statics.skin, mats.skin));
  if (statics.hair) model.add(new THREE.Mesh(statics.hair, mats.hair));
  if (statics.eyes) model.add(new THREE.Mesh(statics.eyes, mats.eye));

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.232, 1.3, 0);
    model.add(shoulder);
    shoulder.add(new THREE.Mesh(limbs.sleeve, mats.robe));
    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);
    elbow.add(new THREE.Mesh(limbs.bracer, mats.dark));
    elbow.add(new THREE.Mesh(limbs.hand, mats.skin));
    arms.push({ shoulder, elbow, side });
  }

  const bladeRig = new THREE.Group();
  bladeRig.position.set(0, -0.2, -0.02);
  bladeRig.rotation.set(-Math.PI / 2 + 0.2, 0, 0);
  arms[1].elbow.add(bladeRig);
  bladeRig.add(new THREE.Mesh(weapon.grip, mats.dark));
  bladeRig.add(new THREE.Mesh(weapon.blade, mats.metal));
  bladeRig.add(new THREE.Mesh(weapon.tassel, mats.trim));

  const bar = makeBar();
  bar.sprite.position.y = 2.06;
  group.add(bar.sprite);

  group.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });

  const maxHp = Math.round(look.hp * (1 + (level - 1) * 0.32));
  paintBar(bar, 1);
  return {
    group, model, bar, legs, arms, look, tier,
    maxHp, hp: maxHp,
    state: 'idle', phase: Math.random() * 6.28,
    wind: 0, strike: 0, hitDone: false, cd: rand(0.4, 1.4),
    yaw: 0, dead: false, deathT: 0, moving: false, stun: 0
  };
}

export function createCombat({ scene, walker, camera, terrain, notify }) {
  const root = new THREE.Group();
  root.name = 'combat';
  root.visible = false;
  scene.add(root);

  const enemies = [];
  const chests = [];
  const effects = [];
  const projectiles = [];
  const camps = [];
  const respawns = [];
  let campClock = 0;
  let active = true;
  const tmpVec = new THREE.Vector3();
  const tmpVec2 = new THREE.Vector3();
  const forward = new THREE.Vector3();

  const CAMP_COUNT = 20;
  const MAX_CAMPS = 3;
  const CAMP_ENTER = 100;
  const CAMP_LEAVE = 160;
  const BAR_RANGE = 34;
  const LIVE_RANGE = 100;

  const player = {
    hp: 120, maxHp: 120, weapon: 0, outfit: 'white',
    gems: 0, kills: 0, damage: 26, defeated: false, shake: 0
  };
  const level = { index: 1, phase: 'fight', timer: 0, total: 0, goal: 8, kills: 0 };

  const el = {
    hpFill: document.getElementById('hpFill'),
    hpText: document.getElementById('hpText'),
    levelLabel: document.getElementById('levelLabel'),
    killCount: document.getElementById('killCount'),
    gemCount: document.getElementById('gemCount'),
    stanceChip: document.getElementById('stanceChip'),
    stanceText: document.getElementById('stanceText'),
    atkState: document.getElementById('atkState'),
    banner: document.getElementById('levelBanner'),
    toasts: document.getElementById('toasts'),
    hurt: document.getElementById('hurtFlash'),
    weaponLabel: document.getElementById('weaponLabel'),
    outfitLabel: document.getElementById('outfitLabel'),
    btnSlash: document.getElementById('btnSlash'),
    btnSpin: document.getElementById('btnSpin'),
    btnQi: document.getElementById('btnQi')
  };
  const cooldowns = { slash: 0, spin: 0, qi: 0 };
  const playerBar = makeBar();
  playerBar.jade = true;
  playerBar.sprite.scale.set(1.04, 0.27, 1);
  playerBar.sprite.renderOrder = 7;
  root.add(playerBar.sprite);

  const hudCache = {};
  function setText(node, key, text) {
    if (!node) return;
    if (hudCache[key] === text) return;
    hudCache[key] = text;
    node.textContent = text;
  }

  function syncHud() {
    const ratio = Math.max(0, player.hp / player.maxHp);
    paintBar(playerBar, ratio);
    if (el.hpFill) {
      el.hpFill.style.width = (ratio * 100).toFixed(1) + '%';
      el.hpFill.style.background = ratio > 0.5
        ? 'linear-gradient(90deg,#6fbf7a,#a9e0a2)'
        : ratio > 0.25
          ? 'linear-gradient(90deg,#d3a33c,#efd38a)'
          : 'linear-gradient(90deg,#a83a2a,#e2705a)';
    }
    setText(el.hpText, 'hp', Math.round(Math.max(0, player.hp)) + ' / ' + player.maxHp);
    setText(el.killCount, 'kills', String(player.kills));
    setText(el.gemCount, 'gems', String(player.gems));
    setText(el.levelLabel, 'level', '第 ' + level.index + ' 关 · 斩敌 ' + level.kills + '/' + level.goal);
    setText(el.weaponLabel, 'weapon', ['青锋', '流云', '霜刃', '赤霄', '龙渊'][Math.min(player.weapon, 4)]);
    setText(el.outfitLabel, 'outfit', OUTFIT_NAME[player.outfit] || '素白');
  }

  function toast(text, tone = 'gold') {
    if (!el.toasts) return;
    const node = document.createElement('div');
    node.className = 'toast ' + tone;
    node.textContent = text;
    el.toasts.appendChild(node);
    setTimeout(() => node.classList.add('out'), 1900);
    setTimeout(() => node.remove(), 2600);
  }

  function banner(title, sub) {
    if (!el.banner) return;
    el.banner.innerHTML = '<b>' + title + '</b><i>' + (sub || '') + '</i>';
    el.banner.classList.add('show');
    clearTimeout(banner.timer);
    banner.timer = setTimeout(() => el.banner.classList.remove('show'), 1900);
  }

  function groundY(x, z) {
    if (!terrain) return 0;
    const h = terrain.groundAt(x, z);
    return h === null ? null : h;
  }

  function findSpawn(center, radius, rng = Math.random) {
    for (let pass = 0; pass < 4; pass++) {
      const r = radius * (1 - pass * 0.24);
      for (let i = 0; i < 48; i++) {
        const angle = rng() * Math.PI * 2;
        const dist = r * (0.72 + rng() * 0.5);
        const x = center.x + Math.cos(angle) * dist;
        const z = center.z + Math.sin(angle) * dist;
        const y = groundY(x, z);
        if (y === null) continue;
        if (terrain && terrain.isBlocked(x, z)) continue;
        return new THREE.Vector3(x, y, z);
      }
    }
    return null;
  }

  function disposeEnemy(enemy) {
    enemy.group.traverse((object) => {
      if (object.isMesh) {
        if (object.geometry && !object.geometry.userData.shared) object.geometry.dispose();
        if (object.material && !object.material.userData.shared) object.material.dispose();
      }
    });
    enemy.bar.texture.dispose();
    enemy.bar.sprite.material.dispose();
  }

  function spawnRoamer(camp, rng = Math.random) {
    const spot = findSpawn(camp.center, 14, rng);
    if (!spot) return null;
    const enemy = buildEnemy(camp.tier, level.index + camp.tier);
    enemy.group.position.copy(spot);
    enemy.yaw = rng() * Math.PI * 2;
    enemy.group.rotation.y = enemy.yaw;
    enemy.camp = camp;
    enemy.roam = {
      home: camp.center.clone(),
      target: null,
      timer: rng() * 3.6,
      radius: 14,
      aggro: false
    };
    root.add(enemy.group);
    enemies.push(enemy);
    return enemy;
  }

  function loadCamp(camp) {
    if (camp.loaded) return;
    camp.loaded = true;
    const rng = mulberry32(camp.seed);
    for (let i = 0; i < CAMP_COUNT; i++) {
      const enemy = spawnRoamer(camp, rng);
      if (enemy) camp.enemies.push(enemy);
    }
  }

  function unloadCamp(camp) {
    camp.loaded = false;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.camp !== camp) continue;
      root.remove(enemy.group);
      enemies.splice(i, 1);
      disposeEnemy(enemy);
    }
    camp.enemies.length = 0;
    for (let i = respawns.length - 1; i >= 0; i--) {
      if (respawns[i].camp === camp) respawns.splice(i, 1);
    }
  }

  function refreshCamps(pos, force) {
    for (const camp of camps) {
      camp.dist = Math.hypot(camp.center.x - pos.x, camp.center.z - pos.z);
      if (camp.loaded && !force && camp.dist > CAMP_LEAVE) unloadCamp(camp);
    }
    let loaded = 0;
    let farthest = null;
    for (const camp of camps) {
      if (!camp.loaded) continue;
      loaded += 1;
      if (!farthest || camp.dist > farthest.dist) farthest = camp;
    }
    const pending = camps
      .filter((camp) => !camp.loaded && camp.dist < CAMP_ENTER)
      .sort((a, b) => a.dist - b.dist);
    for (const camp of pending) {
      if (loaded >= MAX_CAMPS) {
        if (!farthest || camp.dist > farthest.dist - 40) break;
        unloadCamp(farthest);
        loaded -= 1;
        farthest = null;
        for (const other of camps) {
          if (!other.loaded) continue;
          if (!farthest || other.dist > farthest.dist) farthest = other;
        }
      }
      loadCamp(camp);
      loaded += 1;
      if (!farthest || camp.dist > farthest.dist) farthest = camp;
    }
  }

  function populate(spots) {
    if (!spots || !spots.length) return;
    for (const camp of camps) unloadCamp(camp);
    camps.length = 0;
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i].position;
      const gy = groundY(p.x, p.z);
      camps.push({
        site: spots[i].site,
        label: spots[i].label,
        center: new THREE.Vector3(p.x, gy === null ? p.y : gy, p.z),
        tier: i % 3,
        seed: ((Number(spots[i].site) || i + 1) * 7919 + 12345) >>> 0,
        enemies: [],
        loaded: false
      });
    }
    level.phase = 'fight';
    level.index = 1;
    level.goal = 8;
    level.kills = 0;
    campClock = 0.6;
    banner('三园敌踪', '各景点皆有敌驻守 · 斩敌 ' + level.goal + ' 人过关');
    syncHud();
  }

  function advanceLevel() {
    level.index += 1;
    level.goal = 6 + level.index * 2;
    level.kills = 0;
    banner('第 ' + level.index + ' 关', '斩敌 ' + level.goal + ' 人 · 敌势更盛');
    syncHud();
  }

  function damagePlayer(amount) {
    if (player.defeated) return;
    player.hp -= amount;
    player.shake = Math.min(0.5, player.shake + 0.2 + amount * 0.006);
    syncHud();
    if (el.hurt) {
      el.hurt.classList.remove('on');
      void el.hurt.offsetWidth;
      el.hurt.classList.add('on');
    }
    if (player.hp <= 0) {
      player.hp = 0;
      player.defeated = true;
      level.phase = 'down';
      level.timer = 2.6;
      banner('战败', '整备再战');
      syncHud();
    }
  }

  function spawnEffect(mesh, life, step) {
    root.add(mesh);
    effects.push({ mesh, life, age: 0, step });
  }

  function spawnSpark(pos, color) {
    const material = new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(pos);
    sprite.scale.setScalar(0.55);
    spawnEffect(sprite, 0.26, (obj, p) => {
      obj.scale.setScalar(0.55 + p * 1.5);
      obj.material.opacity = 1 - p;
    });
  }

  const numberTexCache = new Map();
  function numberTexture(text, color) {
    const key = text + color;
    if (numberTexCache.has(key)) return numberTexCache.get(key);
    const texture = canvasTex(128, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '700 40px "Songti SC",serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(6,12,16,0.85)';
      ctx.strokeText(text, w / 2, h / 2);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h / 2);
    });
    numberTexCache.set(key, texture);
    return texture;
  }

  function spawnNumber(pos, value, color) {
    const material = new THREE.SpriteMaterial({
      map: numberTexture(String(value), color), transparent: true, depthWrite: false, depthTest: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(pos);
    sprite.scale.set(0.9, 0.45, 1);
    sprite.renderOrder = 8;
    const startY = pos.y;
    spawnEffect(sprite, 0.75, (obj, p) => {
      obj.position.y = startY + p * 0.85;
      obj.material.opacity = 1 - p * p;
    });
  }

  function spawnSlash() {
    walker.bladeTip.getWorldPosition(tmpVec);
    const yaw = walker.group.rotation.y;
    const material = new THREE.MeshBasicMaterial({
      map: slashTex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, color: 0xd8ecff
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), material);
    mesh.position.copy(tmpVec);
    mesh.rotation.set(0.24, yaw + Math.PI / 2, -0.7);
    spawnEffect(mesh, 0.24, (obj, p) => {
      obj.scale.setScalar(0.72 + p * 0.7);
      obj.material.opacity = (1 - p) * 0.95;
      obj.rotation.z = -0.7 + p * 0.55;
    });
  }

  function spawnShock(pos) {
    const y = groundY(pos.x, pos.z);
    const material = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd9a0
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, (y === null ? pos.y : y) + 0.06, pos.z);
    spawnEffect(mesh, 0.55, (obj, p) => {
      obj.scale.setScalar(1.2 + p * 10);
      obj.material.opacity = (1 - p) * 0.9;
    });
  }

  function fireQi() {
    walker.bladeTip.getWorldPosition(tmpVec);
    forward.set(-Math.sin(walker.group.rotation.y), 0, -Math.cos(walker.group.rotation.y));
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({
      map: qiTex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, color: 0xbfe6ff
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), material);
    plane.rotation.y = walker.group.rotation.y;
    group.add(plane);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x9ed6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    halo.scale.setScalar(1.8);
    group.add(halo);
    group.position.copy(tmpVec).addScaledVector(forward, 0.5);
    group.position.y += 0.15;
    root.add(group);
    projectiles.push({ group, dir: forward.clone(), life: 1.5, age: 0, hits: new Set(), halo, plane });
  }

  function hitEnemy(enemy, damage, color) {
    if (enemy.dead) return;
    enemy.hp -= damage;
    enemy.stun = 0.16;
    tmpVec2.set(enemy.group.position.x, enemy.group.position.y + 1.35, enemy.group.position.z);
    spawnSpark(tmpVec2, color || 0xffd2a0);
    spawnNumber(tmpVec2.clone(), damage, color ? '#bfe6ff' : '#ffe8bc');
    paintBar(enemy.bar, Math.max(0, enemy.hp / enemy.maxHp));
    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.deathT = 0;
      enemy.bar.sprite.visible = false;
      player.kills += 1;
      level.kills += 1;
      dropChest(enemy.group.position);
      if (enemy.camp) respawns.push({ timer: rand(12, 20), camp: enemy.camp });
      syncHud();
      if (level.kills >= level.goal) advanceLevel();
    }
  }

  function coneHit(radius, damage, dotLimit) {
    forward.set(-Math.sin(walker.group.rotation.y), 0, -Math.cos(walker.group.rotation.y));
    const origin = walker.group.position;
    for (const enemy of enemies) {
      if (enemy.dead) continue;
      const dx = enemy.group.position.x - origin.x;
      const dz = enemy.group.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius) continue;
      if (dotLimit !== null) {
        const dot = (dx / (dist || 1)) * forward.x + (dz / (dist || 1)) * forward.z;
        if (dot < dotLimit) continue;
      }
      hitEnemy(enemy, damage);
      enemy.group.position.x += (dx / (dist || 1)) * 0.28;
      enemy.group.position.z += (dz / (dist || 1)) * 0.28;
    }
  }

  function attack(kind) {
    if (!root.visible || !active || player.defeated) return;
    if (kind === 'slash') {
      if (cooldowns.slash > 0) return;
      cooldowns.slash = 0.4;
      walker.setStance('combat');
      walker.swing('slash');
      spawnSlash();
      setTimeout(() => {
        if (root.visible && active) coneHit(3.9, player.damage + player.weapon * 5, 0.12);
      }, 210);
    } else if (kind === 'spin') {
      if (cooldowns.spin > 0) return;
      cooldowns.spin = 2.1;
      walker.setStance('combat');
      walker.swing('spin');
      spawnShock(walker.group.position);
      setTimeout(() => {
        if (root.visible && active) coneHit(4.8, (player.damage + player.weapon * 5) * 1.45, null);
      }, 240);
    }
  }

  function skill() {
    if (!root.visible || !active || player.defeated) return;
    if (cooldowns.qi > 0) return;
    cooldowns.qi = 4.6;
    walker.setStance('combat');
    walker.swing('slash');
    fireQi();
    toast('剑气 · 纵横', 'jade');
  }

  function dropChest(position) {
    const group = new THREE.Group();
    const woodMat = std(0xffffff, 0.72, 0.08, chestWoodTex);
    const goldMat = std(0xd8b062, 0.3, 0.85);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.42), woodMat);
    body.position.y = 0.19;
    group.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.46), woodMat);
    lid.position.y = 0.42;
    group.add(lid);
    for (const side of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.48), goldMat);
      band.position.set(side * 0.24, 0.28, 0);
      group.add(band);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.05), goldMat);
    lock.position.set(0, 0.32, -0.22);
    group.add(lock);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffcf86, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    glow.scale.setScalar(2.1);
    glow.position.y = 0.36;
    group.add(glow);
    group.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
    });

    const y = groundY(position.x, position.z);
    group.position.set(position.x, (y === null ? position.y : y) + 0.02, position.z);
    root.add(group);
    chests.push({ group, glow, age: 0, baseY: group.position.y, picked: false, spin: Math.random() * 6.28 });
    if (chests.length === 1) toast('宝箱现世 · 走近拾取', 'gold');
  }

  function grantReward() {
    player.gems += 1 + Math.floor(Math.random() * 3);
    const roll = Math.random();
    if (roll < 0.34) {
      const next = OUTFIT_ORDER.find((id) => id !== player.outfit) || 'white';
      player.outfit = next;
      walker.applyOutfit(next);
      toast('获得装扮 · ' + OUTFIT_NAME[next], 'gold');
    } else if (roll < 0.68) {
      player.weapon = Math.min(4, player.weapon + 1);
      walker.applyWeapon(player.weapon);
      toast('获得兵器 · ' + ['青锋', '流云', '霜刃', '赤霄', '龙渊'][player.weapon], 'jade');
    } else {
      player.maxHp += 18;
      player.hp = Math.min(player.maxHp, player.hp + 40);
      toast('血条上限 +18', 'red');
    }
    syncHud();
  }

  function updateChests(dt, t) {
    const p = walker.group.position;
    for (let i = chests.length - 1; i >= 0; i--) {
      const chest = chests[i];
      chest.age += dt;
      chest.group.rotation.y = chest.spin + t * 0.7;
      chest.group.position.y = chest.baseY + Math.sin(t * 2.2 + chest.spin) * 0.09;
      chest.glow.material.opacity = 0.55 + Math.sin(t * 4 + chest.spin) * 0.2;
      if (chest.age > 32) {
        root.remove(chest.group);
        chests.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(p.x - chest.group.position.x, p.z - chest.group.position.z);
      if (active && dist < 2.7 && !chest.picked) {
        chest.picked = true;
        tmpVec.set(chest.group.position.x, chest.group.position.y + 0.4, chest.group.position.z);
        spawnSpark(tmpVec, 0xffe2a8);
        spawnNumber(tmpVec.clone(), '+' + (1 + Math.floor(Math.random() * 3)) + ' 灵石', '#ffe9b8');
        grantReward();
        root.remove(chest.group);
        chests.splice(i, 1);
      }
    }
  }

  function poseEnemy(enemy, dt, moved, swingScale) {
    enemy.moving = moved;
    enemy.phase += dt * (moved ? 6.2 : 1.4);
    const bob = moved ? Math.abs(Math.sin(enemy.phase)) * 0.045 : Math.sin(enemy.phase) * 0.012;
    enemy.model.position.y = bob;
    enemy.model.rotation.x = 0;
    const stride = Math.sin(enemy.phase);
    const swing = moved ? 1 : swingScale;
    enemy.legs[0].rotation.x = stride * 0.5 * swing;
    enemy.legs[1].rotation.x = -stride * 0.5 * swing;
    const rightArm = enemy.arms[1];
    const leftArm = enemy.arms[0];
    rightArm.shoulder.rotation.x = stride * 0.35 * swing;
    rightArm.shoulder.rotation.z = 0.12;
    rightArm.elbow.rotation.x = -0.25 - Math.abs(stride) * 0.2 * swing;
    leftArm.shoulder.rotation.x = -stride * 0.35 * swing;
    leftArm.shoulder.rotation.z = -0.12;
    leftArm.elbow.rotation.x = -0.25;
    enemy.group.rotation.y = enemy.yaw;
    const gy = groundY(enemy.group.position.x, enemy.group.position.z);
    if (gy !== null) enemy.group.position.y += (gy - enemy.group.position.y) * Math.min(1, dt * 7);
  }

  function updateRoamer(enemy, dt) {
    const roam = enemy.roam;
    const pos = enemy.group.position;
    enemy.stun = Math.max(0, enemy.stun - dt);
    paintBar(enemy.bar, Math.max(0, enemy.hp / enemy.maxHp));
    roam.timer -= dt;
    let moved = false;

    if (roam.target) {
      const dx = roam.target.x - pos.x;
      const dz = roam.target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.6) {
        roam.target = null;
        roam.timer = rand(1.4, 4.2);
      } else {
        const step = Math.min(dist, enemy.look.speed * 0.3 * dt);
        const nx = pos.x + (dx / dist) * step;
        const nz = pos.z + (dz / dist) * step;
        if (!terrain || !terrain.isBlocked(nx, nz)) {
          pos.x = nx;
          pos.z = nz;
          moved = true;
        } else if (!terrain.isBlocked(nx, pos.z)) {
          pos.x = nx;
          moved = true;
        } else if (!terrain.isBlocked(pos.x, nz)) {
          pos.z = nz;
          moved = true;
        } else {
          roam.target = null;
          roam.timer = rand(0.8, 2.2);
        }
        const targetYaw = Math.atan2(-dx, -dz);
        let delta = targetYaw - enemy.yaw;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        enemy.yaw += delta * Math.min(1, dt * 3.2);
      }
    } else if (roam.timer <= 0) {
      roam.target = findSpawn(roam.home, roam.radius);
      roam.timer = rand(2.8, 6.4);
    }

    poseEnemy(enemy, dt, moved, 0.18);
  }

  function updateEnemy(enemy, dt, t, live) {
    if (enemy.dead) {
      enemy.deathT += dt;
      const p = Math.min(1, enemy.deathT / 0.6);
      enemy.group.rotation.z = p * 1.5;
      enemy.group.position.y -= dt * 0.5;
      enemy.group.scale.setScalar(1 - p * 0.85);
      if (p >= 1) {
        root.remove(enemy.group);
        const index = enemies.indexOf(enemy);
        if (index >= 0) enemies.splice(index, 1);
        const camp = enemy.camp;
        if (camp) {
          const ci = camp.enemies.indexOf(enemy);
          if (ci >= 0) camp.enemies.splice(ci, 1);
        }
        disposeEnemy(enemy);
      }
      return;
    }

    const p = walker.group.position;
    const pdx = p.x - enemy.group.position.x;
    const pdz = p.z - enemy.group.position.z;
    const near = Math.hypot(pdx, pdz);

    if (enemy.roam) {
      const roam = enemy.roam;
      if (live && near < 9) {
        roam.aggro = true;
      } else if (roam.aggro && (!live || near > 24)) {
        roam.aggro = false;
        roam.target = null;
        roam.timer = rand(0.8, 2.4);
        enemy.state = 'idle';
        enemy.cd = rand(0.6, 1.6);
      }
      if (roam.aggro && live) combatEnemy(enemy, dt, near);
      else updateRoamer(enemy, dt);
      return;
    }

    if (!live) {
      paintBar(enemy.bar, Math.max(0, enemy.hp / enemy.maxHp));
      poseEnemy(enemy, dt, false, 0.06);
      enemy.group.rotation.y = enemy.yaw + Math.sin(enemy.phase * 0.4) * 0.09;
      return;
    }

    combatEnemy(enemy, dt, near);
  }

  function combatEnemy(enemy, dt, near) {
    const p = walker.group.position;
    const dx = p.x - enemy.group.position.x;
    const dz = p.z - enemy.group.position.z;
    const dist = near || Math.hypot(dx, dz) || 1;
    const look = enemy.look;
    paintBar(enemy.bar, Math.max(0, enemy.hp / enemy.maxHp));

    enemy.cd -= dt;
    enemy.stun -= dt;

    const targetYaw = Math.atan2(-dx, -dz);
    let delta = targetYaw - enemy.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    enemy.yaw += delta * Math.min(1, dt * 6);
    enemy.group.rotation.y = enemy.yaw;

    const chasing = dist > 2.5 && enemy.state !== 'windup' && enemy.state !== 'strike' && enemy.stun <= 0;
    enemy.moving = chasing;
    if (chasing) {
      const step = look.speed * dt;
      const nx = enemy.group.position.x + (dx / dist) * step;
      const nz = enemy.group.position.z + (dz / dist) * step;
      if (!terrain || !terrain.isBlocked(nx, nz)) {
        enemy.group.position.x = nx;
        enemy.group.position.z = nz;
      } else if (!terrain.isBlocked(nx, enemy.group.position.z)) {
        enemy.group.position.x = nx;
      } else if (!terrain.isBlocked(enemy.group.position.x, nz)) {
        enemy.group.position.z = nz;
      }
    }

    if (enemy.roam) {
      const hdx = enemy.group.position.x - enemy.roam.home.x;
      const hdz = enemy.group.position.z - enemy.roam.home.z;
      const hd = Math.hypot(hdx, hdz);
      if (hd > 22) {
        enemy.group.position.x = enemy.roam.home.x + (hdx / hd) * 22;
        enemy.group.position.z = enemy.roam.home.z + (hdz / hd) * 22;
      }
    }

    const gy = groundY(enemy.group.position.x, enemy.group.position.z);
    if (gy !== null) enemy.group.position.y += (gy - enemy.group.position.y) * Math.min(1, dt * 8);

    if (dist < 3.1 && enemy.cd <= 0 && enemy.state === 'idle') {
      enemy.state = 'windup';
      enemy.wind = 0;
    }

    enemy.phase += dt * (enemy.moving ? 7 : 1.6);
    const bob = enemy.moving ? Math.abs(Math.sin(enemy.phase)) * 0.045 : Math.sin(enemy.phase) * 0.012;
    enemy.model.position.y = bob;
    const stride = Math.sin(enemy.phase);

    enemy.legs[0].rotation.x = stride * 0.5 * (enemy.moving ? 1 : 0);
    enemy.legs[1].rotation.x = -stride * 0.5 * (enemy.moving ? 1 : 0);

    const rightArm = enemy.arms[1];
    const leftArm = enemy.arms[0];

    if (enemy.state === 'windup') {
      enemy.wind += dt;
      const k = Math.min(1, enemy.wind / 0.5);
      rightArm.shoulder.rotation.x = -0.3 - k * 1.5;
      rightArm.shoulder.rotation.z = 0.3;
      rightArm.elbow.rotation.x = -0.3 - k * 0.5;
      enemy.model.rotation.x = -k * 0.1;
      if (enemy.wind >= 0.5) {
        enemy.state = 'strike';
        enemy.strike = 0;
        enemy.hitDone = false;
      }
    } else if (enemy.state === 'strike') {
      enemy.strike += dt;
      const k = Math.min(1, enemy.strike / 0.16);
      rightArm.shoulder.rotation.x = -1.8 + k * 2.4;
      rightArm.shoulder.rotation.z = 0.3 - k * 0.4;
      rightArm.elbow.rotation.x = -0.8 + k * 0.6;
      enemy.model.rotation.x = -0.1 + k * 0.3;
      if (!enemy.hitDone && enemy.strike >= 0.13) {
        enemy.hitDone = true;
        if (dist < 3.6 && !player.defeated) {
          damagePlayer(Math.round(look.dmg * (1 + (level.index - 1) * 0.18)));
          spawnSpark(tmpVec.set(p.x, p.y + 1.2, p.z), 0xff7a5a);
        }
      }
      if (enemy.strike >= 0.5) {
        enemy.state = 'idle';
        enemy.cd = rand(1.2, 2);
        enemy.model.rotation.x = 0;
      }
    } else {
      rightArm.shoulder.rotation.x = stride * 0.35;
      rightArm.shoulder.rotation.z = 0.12;
      rightArm.elbow.rotation.x = -0.25 - Math.abs(stride) * 0.2;
      leftArm.shoulder.rotation.x = -stride * 0.35;
      leftArm.shoulder.rotation.z = -0.12;
      leftArm.elbow.rotation.x = -0.25;
    }
  }

  function separateEnemies() {
    const cam = camera.position;
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (a.dead) continue;
      const adx = a.group.position.x - cam.x;
      const adz = a.group.position.z - cam.z;
      if (adx * adx + adz * adz > 900) continue;
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (b.dead) continue;
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.9 || dist === 0) continue;
        const push = (0.9 - dist) * 0.5;
        a.group.position.x -= (dx / dist) * push;
        a.group.position.z -= (dz / dist) * push;
        b.group.position.x += (dx / dist) * push;
        b.group.position.z += (dz / dist) * push;
      }
    }
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const shot = projectiles[i];
      shot.age += dt;
      shot.group.position.addScaledVector(shot.dir, 26 * dt);
      shot.halo.scale.setScalar(1.8 + Math.sin(shot.age * 30) * 0.25);
      shot.plane.material.opacity = 0.9;
      for (const enemy of enemies) {
        if (enemy.dead || shot.hits.has(enemy)) continue;
        const dx = enemy.group.position.x - shot.group.position.x;
        const dz = enemy.group.position.z - shot.group.position.z;
        if (Math.hypot(dx, dz) < 1.5) {
          shot.hits.add(enemy);
          hitEnemy(enemy, (player.damage + player.weapon * 5) * 2.1, 0xbfe6ff);
          spawnSpark(shot.group.position.clone(), 0xbfe6ff);
        }
      }
      if (shot.age > shot.life || shot.hits.size >= 3) {
        root.remove(shot.group);
        shot.plane.geometry.dispose();
        shot.plane.material.dispose();
        shot.halo.material.dispose();
        projectiles.splice(i, 1);
      }
    }
  }

  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      effect.age += dt;
      const p = Math.min(1, effect.age / effect.life);
      effect.step(effect.mesh, p);
      if (p >= 1) {
        root.remove(effect.mesh);
        if (effect.mesh.geometry) effect.mesh.geometry.dispose();
        if (effect.mesh.material) effect.mesh.material.dispose();
        effects.splice(i, 1);
      }
    }
  }

  function setEnabled(on) {
    root.visible = on;
    if (!on) {
      for (const enemy of enemies) enemy.group.visible = false;
      for (const chest of chests) chest.group.visible = false;
      if (el.stanceChip) el.stanceChip.classList.remove('on');
    } else {
      for (const enemy of enemies) enemy.group.visible = true;
      for (const chest of chests) chest.group.visible = true;
      refreshCamps(camera.position, false);
      syncHud();
    }
  }

  function setActive(on) {
    active = on;
    if (!on && el.atkState) {
      el.atkState.textContent = '待机';
      el.atkState.classList.remove('busy');
    }
  }

  function refresh() {
    refreshCamps(camera.position, false);
  }

  function setStance(mode) {
    walker.setStance(mode);
    if (el.stanceChip) el.stanceChip.classList.toggle('on', mode === 'combat');
    if (el.stanceText) el.stanceText.textContent = mode === 'combat' ? '持剑' : '收剑';
  }

  function updateButton(button, remain, total) {
    if (!button) return;
    const ratio = Math.max(0, Math.min(1, remain / total));
    button.style.setProperty('--cd', (ratio * 100).toFixed(0) + '%');
    button.classList.toggle('cooling', remain > 0.02);
  }

  function update(dt, t) {
    if (!root.visible) return;
    const w = walker.group.position;
    playerBar.sprite.position.set(w.x, w.y + 2.44, w.z);
    playerBar.sprite.visible = active && !player.defeated;
    player.shake = Math.max(0, player.shake - dt * 1.9);
    cooldowns.slash = Math.max(0, cooldowns.slash - dt);
    cooldowns.spin = Math.max(0, cooldowns.spin - dt);
    cooldowns.qi = Math.max(0, cooldowns.qi - dt);
    updateButton(el.btnSlash, cooldowns.slash, 0.4);
    updateButton(el.btnSpin, cooldowns.spin, 2.1);
    updateButton(el.btnQi, cooldowns.qi, 4.6);
    if (el.atkState && active) {
      el.atkState.textContent = walker.attacking >= 0 ? '攻击中' : '待机';
      el.atkState.classList.toggle('busy', walker.attacking >= 0);
    }

    campClock -= dt;
    if (campClock <= 0) {
      campClock = 0.3;
      refreshCamps(camera.position, false);
    }

    const cam = camera.position;
    const barSq = BAR_RANGE * BAR_RANGE;
    const liveSq = LIVE_RANGE * LIVE_RANGE;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      const dx = enemy.group.position.x - cam.x;
      const dz = enemy.group.position.z - cam.z;
      const sq = dx * dx + dz * dz;
      const inLive = sq < liveSq;
      if (enemy.group.visible !== inLive) enemy.group.visible = inLive;
      if (enemy.bar.sprite.visible !== (inLive && sq < barSq && !enemy.dead)) {
        enemy.bar.sprite.visible = inLive && sq < barSq && !enemy.dead;
      }
      if (!inLive && !enemy.dead) continue;
      updateEnemy(enemy, dt, t, active);
    }
    separateEnemies();

    for (let i = respawns.length - 1; i >= 0; i--) {
      const item = respawns[i];
      item.timer -= dt;
      if (item.timer > 0) continue;
      respawns.splice(i, 1);
      if (item.camp && item.camp.loaded) {
        const enemy = spawnRoamer(item.camp);
        if (enemy) item.camp.enemies.push(enemy);
      }
    }

    if (level.phase === 'down') {
      level.timer -= dt;
      if (level.timer <= 0) {
        player.defeated = false;
        player.hp = player.maxHp;
        level.phase = 'fight';
        level.kills = 0;
        banner('再战', '第 ' + level.index + ' 关 · 重整旗鼓');
        syncHud();
      }
    }

    updateChests(dt, t);
    updateProjectiles(dt);
    updateEffects(dt);
    syncHud();
  }

  if (el.stanceChip) {
    el.stanceChip.addEventListener('click', () => {
      setStance(walker.stance === 'combat' ? 'peace' : 'combat');
    });
  }
  if (el.btnSlash) el.btnSlash.addEventListener('click', () => attack('slash'));
  if (el.btnSpin) el.btnSpin.addEventListener('click', () => attack('spin'));
  if (el.btnQi) el.btnQi.addEventListener('click', () => skill());

  setStance('peace');
  syncHud();

  return {
    root,
    update,
    attack,
    skill,
    setEnabled,
    setActive,
    setStance,
    populate,
    refresh,
    player,
    level,
    enemies,
    chests,
    camps
  };
}