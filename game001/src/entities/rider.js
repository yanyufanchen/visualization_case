import * as THREE from 'three';

const SKIN = 0xf2d8be;
const HAIR = 0x6b5f54;
const ROBE = 0xeceef2;
const ROBE_SHADE = 0xd2d8df;
const ROBE_INNER = 0xf7f8fa;
const TRIM = 0x47505c;
const SASH = 0x7b8794;
const SASH_DARK = 0x39414b;
const SILVER = 0xb9c0c8;
const BOOT = 0x2b2621;

function paint(w, h, draw, repeat = true) {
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

function fabricTexture(base, weave, shade) {
  return paint(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = weave;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
    for (let i = 0; i < h; i += 4) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const x = (i / 14) * w + 6;
      const grad = ctx.createLinearGradient(x, 0, x + 26, h);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, shade);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 26, h);
    }
  });
}

function brocadeTexture(base, thread) {
  return paint(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = thread;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.6;
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.arc(x + 16, y + 16, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 16, y + 16, 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + 16);
        ctx.lineTo(x + 5, y + 16);
        ctx.moveTo(x + 27, y + 16);
        ctx.lineTo(x + 32, y + 16);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 260; i++) {
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
  });
}

function bracerTexture() {
  return paint(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#22262d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8d949e';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const y = 18 + i * 30;
      ctx.beginPath();
      ctx.arc(w * 0.5, y, 26, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.5, y + 12, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < w; i += 3) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  });
}

function bladeTexture() {
  return paint(64, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#8f98a2');
    grad.addColorStop(0.42, '#eef3f8');
    grad.addColorStop(0.56, '#ffffff');
    grad.addColorStop(1, '#7d868f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = '#5f6a74';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#aab3bd';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 4);
    ctx.lineTo(w * 0.5, h - 4);
    ctx.stroke();
  }, false);
}

function gripTexture() {
  return paint(64, 128, (ctx, w, h) => {
    ctx.fillStyle = '#2f2620';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#7d6a4f';
    ctx.lineWidth = 5;
    for (let y = -w; y < h + w; y += 13) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + w);
      ctx.stroke();
    }
  });
}

function hairTexture() {
  return paint(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9c8e80';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#cdbcaa';
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * w;
      ctx.globalAlpha = 0.12 + Math.random() * 0.26;
      ctx.lineWidth = 0.6 + Math.random() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 7, h * 0.34, x - 7, h * 0.7, x + 2, h);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = '#e8d9c6';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 7; i++) {
      const y = (i / 7) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + 4);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#4a3f36';
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + Math.random() * 6, 1.4 + Math.random() * 3, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function mat(color, roughness = 0.86, metalness = 0.03, map = null) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, map });
}

function capsule(radius, length, material, radial = 10) {
  return new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, radial), material);
}

function taper(top, bottom, height, material, radial = 12, open = false, thetaStart = 0, thetaLength = Math.PI * 2) {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(top, bottom, height, radial, 1, open, thetaStart, thetaLength),
    material
  );
}

function lathe(profile, material, segments = 20, flatZ = 1) {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius, y));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(points, segments), material);
  mesh.scale.z = flatZ;
  return mesh;
}

function bladeGeometry(length, width, thick) {
  const rings = [
    { y: 0, w: width, t: thick },
    { y: length * 0.5, w: width * 0.97, t: thick * 0.94 },
    { y: length * 0.86, w: width * 0.78, t: thick * 0.74 },
    { y: length, w: width * 0.05, t: thick * 0.1 }
  ];
  const positions = [];
  const uvs = [];
  const indices = [];
  for (const ring of rings) {
    positions.push(ring.w, ring.y, 0, 0, ring.y, ring.t, -ring.w, ring.y, 0, 0, ring.y, -ring.t);
    uvs.push(0, ring.y / length, 0.5, ring.y / length, 1, ring.y / length, 0.5, ring.y / length);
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
  const first = 0;
  indices.push(first + 2, first + 1, first, first + 3, first + 1, first + 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function clothGeometry(width, height, curve) {
  const cols = 8;
  const rows = 10;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const spread = 1 + v * 0.34;
      const x = (u - 0.5) * width * spread;
      const y = -v * height;
      const z = Math.sin(u * Math.PI) * curve * (1 - v * 0.3) + v * v * curve * 0.5;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createRider() {
  const group = new THREE.Group();
  group.name = 'rider';

  const robeTex = fabricTexture('#e8ebef', '#ffffff', 'rgba(96,108,124,0.5)');
  const innerTex = fabricTexture('#f6f8fa', '#ffffff', 'rgba(120,132,148,0.4)');
  const silkTex = brocadeTexture('#eef1f5', '#ffffff');
  const bracerTex = bracerTexture();
  const bladeTex = bladeTexture();
  const gripTex = gripTexture();
  const hairTex = hairTexture();
  hairTex.repeat.set(2, 2);

  const skin = mat(SKIN, 0.6);
  const robe = mat(0xffffff, 0.9, 0.02, robeTex);
  const robeShade = mat(0xffffff, 0.92, 0.02, robeTex);
  robeShade.color.setHex(ROBE_SHADE).multiplyScalar(1.06);
  const robeInner = mat(0xffffff, 0.88, 0.02, innerTex);
  robeInner.color.setHex(ROBE_INNER);
  robeInner.side = THREE.DoubleSide;
  const silk = mat(0xffffff, 0.62, 0.1, silkTex);
  silk.color.setHex(ROBE_SHADE);
  silk.side = THREE.DoubleSide;
  const trim = mat(TRIM, 0.66);
  const sash = mat(SASH, 0.72);
  sash.side = THREE.DoubleSide;
  const sashDark = mat(SASH_DARK, 0.76);
  const bracer = mat(0xffffff, 0.46, 0.34, bracerTex);
  const silver = mat(SILVER, 0.24, 0.88);
  const hairMat = mat(0xffffff, 0.5, 0.04, hairTex);
  hairMat.color.setHex(HAIR);
  const boot = mat(BOOT, 0.7);
  const steel = mat(0xffffff, 0.13, 0.96, bladeTex);
  const grip = mat(0xffffff, 0.6, 0.1, gripTex);

  const hips = new THREE.Group();
  hips.position.y = 0.95;
  group.add(hips);

  const cloth = [];

  const underSkirt = lathe([[0.29, -0.5], [0.268, -0.42], [0.216, -0.26], [0.176, -0.1], [0.152, 0.05]], robeInner, 18, 0.82);
  underSkirt.position.y = 0.02;
  hips.add(underSkirt);

  const pelvis = lathe([[0.148, -0.14], [0.152, -0.02], [0.168, 0.08], [0.176, 0.14]], robe, 18, 0.74);
  hips.add(pelvis);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.171, 0.036, 8, 20), sash);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.03, 0.78, 1);
  belt.position.y = 0.08;
  hips.add(belt);

  const beltLower = new THREE.Mesh(new THREE.TorusGeometry(0.173, 0.015, 6, 20), sashDark);
  beltLower.rotation.x = Math.PI / 2;
  beltLower.scale.set(1.03, 0.78, 1);
  beltLower.position.y = 0.045;
  hips.add(beltLower);

  const beltUpper = new THREE.Mesh(new THREE.TorusGeometry(0.169, 0.012, 6, 20), sashDark);
  beltUpper.rotation.x = Math.PI / 2;
  beltUpper.scale.set(1.03, 0.78, 1);
  beltUpper.position.y = 0.115;
  hips.add(beltUpper);

  const beltPlate = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.062, 0.026), silver);
  beltPlate.position.set(0, 0.082, -0.152);
  hips.add(beltPlate);

  const beltGem = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), mat(0x7fae86, 0.26, 0.16));
  beltGem.scale.set(1, 1.25, 0.5);
  beltGem.position.set(0, 0.082, -0.166);
  hips.add(beltGem);

  for (const side of [-1, 1]) {
    const ribbon = new THREE.Group();
    ribbon.position.set(side * 0.055, 0.03, -0.15);
    ribbon.rotation.z = side * 0.16;
    hips.add(ribbon);
    const strip = clothGeometry(0.06, 0.34, 0.02);
    const stripMesh = new THREE.Mesh(strip, sash);
    ribbon.add(stripMesh);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.02, 0.014), sashDark);
    tip.position.y = -0.34;
    ribbon.add(tip);
    cloth.push({
      object: ribbon, restX: 0.14, restZ: side * 0.16,
      rx: 0.14, rz: side * 0.16, vx: 0, vz: 0, k: 7, c: 0.5
    });
  }

  const torso = new THREE.Group();
  torso.position.y = 0.07;
  hips.add(torso);

  const chest = lathe(
    [[0.148, -0.12], [0.15, -0.02], [0.166, 0.1], [0.19, 0.22], [0.196, 0.3], [0.184, 0.38], [0.142, 0.44], [0.1, 0.46]],
    robe, 20, 0.68
  );
  torso.add(chest);

  const chestShade = lathe(
    [[0.152, 0.06], [0.176, 0.2], [0.19, 0.3], [0.178, 0.39]],
    robeShade, 16, 0.7
  );
  chestShade.position.z = 0.014;
  torso.add(chestShade);

  for (const side of [-1, 1]) {
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.44, 0.026), robeInner);
    collar.position.set(side * 0.043, 0.2, -0.121);
    collar.rotation.set(-0.05, side * 0.26, side * 0.3);
    torso.add(collar);

    const collarEdge = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.44, 0.03), trim);
    collarEdge.position.set(side * 0.072, 0.196, -0.125);
    collarEdge.rotation.set(-0.05, side * 0.26, side * 0.3);
    torso.add(collarEdge);

    const shoulderSeam = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.01, 5, 12, Math.PI * 1.05), trim);
    shoulderSeam.rotation.set(Math.PI / 2, 0, side > 0 ? Math.PI * 0.5 : Math.PI * 1.5);
    shoulderSeam.position.set(side * 0.09, 0.34, 0);
    shoulderSeam.scale.set(1, 0.72, 1);
    torso.add(shoulderSeam);
  }

  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.02), robeShade);
  backPanel.position.set(0, 0.2, 0.118);
  torso.add(backPanel);

  const brooch = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), silver);
  brooch.position.set(0, 0.316, -0.134);
  torso.add(brooch);

  const broochGem = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), mat(0x9fbfa2, 0.24, 0.18));
  broochGem.scale.set(1, 1.1, 0.5);
  broochGem.position.set(0, 0.316, -0.13);
  torso.add(broochGem);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.055, 0.1, 10), skin);
  neck.position.y = 0.45;
  torso.add(neck);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.018, 6, 16), robeInner);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.446;
  torso.add(collarRing);

  const capeRig = new THREE.Group();
  capeRig.position.set(0, 0.4, 0.05);
  torso.add(capeRig);

  const cape = new THREE.Mesh(clothGeometry(0.42, 0.92, 0.1), silk);
  cape.position.set(0, 0.02, 0.05);
  cape.rotation.x = -0.06;
  capeRig.add(cape);

  const capeCollar = taper(0.13, 0.2, 0.1, robeShade, 14, true, -1.5, 3);
  capeCollar.position.set(0, 0.02, 0.02);
  capeCollar.scale.z = 0.86;
  capeRig.add(capeCollar);

  const capeEdge = new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.009, 5, 18, 3), trim);
  capeEdge.rotation.set(Math.PI / 2, 0, -1.5);
  capeEdge.position.set(0, -0.03, 0.02);
  capeEdge.scale.set(1, 0.88, 1);
  capeRig.add(capeEdge);

  cloth.push({
    object: capeRig, restX: 0.16, restZ: 0, rx: 0.16, rz: 0, vx: 0, vz: 0, k: 3.6, c: 0.44
  });

  const head = new THREE.Group();
  head.position.y = 0.55;
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.106, 22, 18), skin);
  skull.scale.set(0.94, 1.04, 0.98);
  head.add(skull);

  const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.082, 16, 12), skin);
  cheek.scale.set(0.9, 0.84, 0.92);
  cheek.position.set(0, -0.046, -0.03);
  head.add(cheek);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), skin);
  jaw.scale.set(0.92, 0.7, 0.86);
  jaw.position.set(0, -0.078, -0.026);
  head.add(jaw);

  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.062, 8), skin);
  noseBridge.position.set(0, 0.006, -0.09);
  noseBridge.rotation.set(1.64, 0, 0);
  head.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 10, 8), skin);
  noseTip.scale.set(1.1, 0.86, 0.9);
  noseTip.position.set(0, -0.018, -0.1);
  head.add(noseTip);

  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.0032, 0.023, 3, 6), mat(0xa86b63, 0.62));
  mouth.rotation.set(0, 0, Math.PI / 2);
  mouth.scale.set(1, 1, 0.7);
  mouth.position.set(0, -0.057, -0.1065);
  head.add(mouth);

  const eyeWhite = mat(0xfcf8f4, 0.32);
  const eyeIrisMat = mat(0x352a20, 0.22, 0.08);
  const eyePupilMat = mat(0x0c0a09, 0.16);

  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), eyeWhite);
    socket.scale.set(1.5, 0.82, 0.74);
    socket.position.set(side * 0.039, 0.012, -0.0885);
    head.add(socket);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0092, 10, 8), eyeIrisMat);
    iris.scale.set(1, 1, 0.55);
    iris.position.set(side * 0.039, 0.011, -0.0985);
    head.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 8, 6), eyePupilMat);
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(side * 0.039, 0.011, -0.1035);
    head.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 5), mat(0xffffff, 0.1, 0));
    glint.position.set(side * 0.0425, 0.016, -0.1055);
    head.add(glint);

    const lash = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0016, 0.034, 6), mat(0x1a1412, 0.5));
    lash.position.set(side * 0.04, 0.025, -0.09);
    lash.rotation.set(0, 0, Math.PI / 2 + side * 0.18);
    head.add(lash);

    const brow = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0018, 0.05, 6), hairMat);
    brow.position.set(side * 0.038, 0.039, -0.09);
    brow.rotation.set(0.12, 0, Math.PI / 2 + side * 0.16);
    head.add(brow);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 6), skin);
    ear.scale.set(0.5, 1, 0.7);
    ear.position.set(side * 0.098, -0.002, 0.006);
    head.add(ear);
  }

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.y = 0.008;
  hairCap.scale.set(0.98, 1.05, 1.0);
  head.add(hairCap);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.113, 20, 16), hairMat);
  hairBack.scale.set(0.95, 0.98, 0.88);
  hairBack.position.set(0, 0.004, 0.034);
  head.add(hairBack);

  const hairLow = new THREE.Mesh(new THREE.SphereGeometry(0.108, 18, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.42), hairMat);
  hairLow.scale.set(0.94, 1, 0.9);
  hairLow.position.set(0, -0.004, 0.036);
  head.add(hairLow);

  for (const side of [-1, 1]) {
    const sideburn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.026, 0.21, 8, 1, true), hairMat);
    sideburn.position.set(side * 0.093, -0.062, 0.012);
    sideburn.rotation.set(0.08, 0, side * 0.12);
    head.add(sideburn);

    const fringe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.013, 0.08, 8, 1, true), hairMat);
    fringe.position.set(side * 0.05, 0.05, -0.086);
    fringe.rotation.set(-0.28, 0, side * 0.3);
    head.add(fringe);

    const fringeLong = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.006, 0.15, 7, 1, true), hairMat);
    fringeLong.position.set(side * 0.072, -0.004, -0.084);
    fringeLong.rotation.set(-0.12, 0, side * 0.36);
    head.add(fringeLong);

    const templeLock = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.008, 0.13, 7, 1, true), hairMat);
    templeLock.position.set(side * 0.088, 0.026, 0.03);
    templeLock.rotation.set(0.12, 0, side * 0.22);
    head.add(templeLock);
  }

  for (let i = 0; i < 5; i++) {
    const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.008, 0.15, 7, 1, true), hairMat);
    const a = -0.62 + i * 0.31;
    lock.position.set(Math.sin(a) * 0.1, 0.042 - Math.abs(i - 2) * 0.006, -Math.cos(a) * 0.098);
    lock.rotation.set(0.52, 0, -a * 0.9);
    head.add(lock);
  }

  const topknot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), hairMat);
  topknot.position.set(0, 0.108, 0.03);
  topknot.scale.set(1, 1.1, 1.02);
  head.add(topknot);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.043, 0.05, 12, 1, true), silver);
  crown.position.set(0, 0.116, 0.03);
  crown.scale.z = 0.92;
  head.add(crown);

  const crownRim = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 16), silver);
  crownRim.rotation.x = Math.PI / 2;
  crownRim.position.set(0, 0.092, 0.03);
  crownRim.scale.z = 0.92;
  head.add(crownRim);

  const crownJade = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), mat(0x8fbfae, 0.22, 0.2));
  crownJade.scale.set(1, 1.5, 0.55);
  crownJade.position.set(0, 0.118, -0.014);
  head.add(crownJade);

  const hairpin = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.14, 6), silver);
  hairpin.position.set(0.012, 0.116, 0.03);
  hairpin.rotation.set(0, 0, 1.22);
  head.add(hairpin);

  const hairpinHead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), mat(0xc9d2dc, 0.2, 0.7));
  hairpinHead.position.set(0.078, 0.128, 0.03);
  head.add(hairpinHead);

  const ponytail = [];
  let ponyParent = head;
  const ponySegments = 6;
  const ponyRadii = [0.05, 0.046, 0.039, 0.031, 0.022, 0.012];
  for (let i = 0; i < ponySegments; i++) {
    const seg = new THREE.Group();
    if (i === 0) {
      seg.position.set(0, 0.108, 0.062);
      seg.rotation.x = 0.52;
    } else {
      seg.position.y = -0.11;
    }
    ponyParent.add(seg);
    const radius = ponyRadii[i];
    const piece = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, ponyRadii[i + 1] || 0.008, 0.145, 8, 1, true),
      hairMat
    );
    piece.position.y = -0.07;
    seg.add(piece);
    ponytail.push({
      object: seg,
      restX: i === 0 ? 0.52 : 0.14,
      restZ: 0,
      rx: i === 0 ? 0.52 : 0.14,
      rz: 0,
      vx: 0,
      vz: 0,
      k: i === 0 ? 8 : 6.4 - i * 0.6,
      c: 0.42
    });
    ponyParent = seg;
  }

  const hairWisps = [];
  for (const side of [-1, 1]) {
    const wisp = new THREE.Group();
    wisp.position.set(side * 0.1, 0.06, 0.06);
    head.add(wisp);
    const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.004, 0.22, 6, 1, true), hairMat);
    strand.position.y = -0.11;
    wisp.add(strand);
    hairWisps.push({
      object: wisp, restX: 0.2, restZ: side * 0.3, rx: 0.2, rz: side * 0.3, vx: 0, vz: 0, k: 5, c: 0.4
    });
  }

  const hairRibbons = [];
  for (const side of [-1, 1]) {
    const rig = new THREE.Group();
    rig.position.set(side * 0.026, 0.112, 0.05);
    rig.rotation.x = 0.4;
    head.add(rig);
    const band = new THREE.Mesh(clothGeometry(0.034, 0.46, 0.03), sash);
    band.position.y = -0.02;
    rig.add(band);
    const bandTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.012), sashDark);
    bandTip.position.y = -0.48;
    rig.add(bandTip);
    hairRibbons.push({
      object: rig, restX: 0.34, restZ: side * 0.1, rx: 0.34, rz: side * 0.1, vx: 0, vz: 0, k: 4.6, c: 0.46
    });
  }

  const arms = [];
  const legs = [];

  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.192, 0.34, 0);
    torso.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), robe);
    deltoid.scale.set(1, 0.9, 0.9);
    shoulder.add(deltoid);

    const pauldron = taper(0.058, 0.098, 0.085, robeShade, 12, true, Math.PI * 0.42, Math.PI * 1.16);
    pauldron.position.y = 0.008;
    pauldron.scale.z = 0.94;
    shoulder.add(pauldron);

    const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 5, 16), trim);
    pauldronRim.rotation.x = Math.PI / 2;
    pauldronRim.position.y = -0.032;
    pauldronRim.scale.set(1, 0.94, 1);
    shoulder.add(pauldronRim);

    const pauldronStud = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), silver);
    pauldronStud.scale.set(1, 1, 0.6);
    pauldronStud.position.set(side * 0.036, 0.03, -0.03);
    shoulder.add(pauldronStud);

    const upper = capsule(0.05, 0.15, robe);
    upper.position.y = -0.11;
    shoulder.add(upper);

    const sleeve = taper(0.082, 0.156, 0.32, robe, 16, true);
    sleeve.position.y = -0.185;
    sleeve.scale.z = 0.9;
    shoulder.add(sleeve);

    const sleeveInner = taper(0.078, 0.148, 0.3, robeInner, 14, true);
    sleeveInner.position.y = -0.2;
    sleeveInner.scale.z = 0.86;
    shoulder.add(sleeveInner);

    const sleeveFold = taper(0.084, 0.16, 0.32, robeShade, 8, true, Math.PI * 0.4, Math.PI * 0.34);
    sleeveFold.position.y = -0.185;
    sleeveFold.scale.z = 0.88;
    shoulder.add(sleeveFold);

    const sleeveCuff = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.011, 5, 18), trim);
    sleeveCuff.rotation.x = Math.PI / 2;
    sleeveCuff.position.y = -0.345;
    sleeveCuff.scale.set(1, 0.9, 1);
    shoulder.add(sleeveCuff);

    const sleeveTail = new THREE.Group();
    sleeveTail.position.set(0, -0.34, 0.02);
    shoulder.add(sleeveTail);
    const tailCloth = new THREE.Mesh(clothGeometry(0.24, 0.34, 0.05), robeInner);
    tailCloth.rotation.set(Math.PI * 0.02, 0, 0);
    sleeveTail.add(tailCloth);
    cloth.push({
      object: sleeveTail, restX: 0.1, restZ: side * 0.1, rx: 0.1, rz: side * 0.1, vx: 0, vz: 0, k: 6, c: 0.45
    });

    const elbow = new THREE.Group();
    elbow.position.y = -0.26;
    shoulder.add(elbow);

    const forearm = taper(0.05, 0.062, 0.2, bracer, 12);
    forearm.position.y = -0.09;
    elbow.add(forearm);

    for (const y of [-0.02, -0.16]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.011, 5, 14), silver);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      elbow.add(ring);
    }

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.02), silver);
    plate.position.set(0, -0.09, -0.052);
    plate.rotation.x = -0.06;
    elbow.add(plate);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.043, 12, 10), skin);
    hand.position.y = -0.212;
    hand.scale.set(1, 1.14, 0.82);
    elbow.add(hand);

    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.026, 3, 8), skin);
    fingers.rotation.x = Math.PI / 2;
    fingers.scale.set(1.12, 1, 0.9);
    fingers.position.set(0, -0.238, -0.016);
    elbow.add(fingers);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 3, 7), skin);
    thumb.position.set(side * 0.028, -0.214, -0.026);
    thumb.rotation.set(0.5, 0, side * 0.55);
    elbow.add(thumb);

    arms.push({ shoulder, elbow, hand, side, fingers, thumb });

    const hip = new THREE.Group();
    hip.position.set(side * 0.088, -0.02, 0);
    hips.add(hip);

    const thigh = capsule(0.072, 0.28, robeShade);
    thigh.position.y = -0.2;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const shin = capsule(0.058, 0.24, robeShade);
    shin.position.y = -0.18;
    knee.add(shin);

    for (let i = 0; i < 3; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.062 - i * 0.004, 0.011, 5, 14), trim);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.y = -0.2 - i * 0.055;
      knee.add(wrap);
    }

    const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.062, 0.16, 10), boot);
    ankle.position.set(0, -0.42, -0.008);
    knee.add(ankle);

    const bootCuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 5, 14), sashDark);
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.set(0, -0.36, -0.008);
    knee.add(bootCuff);

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.115, 4, 10), boot);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.04, 0.94, 0.86);
    shoe.position.set(0, -0.468, -0.03);
    knee.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.19), mat(0x1b1815, 0.82));
    sole.position.set(0, -0.496, -0.03);
    knee.add(sole);

    legs.push({ hip, knee, shoe, side });
  }

  const skirtPanels = [];
  const panelSpecs = [
    { start: Math.PI - 0.5, span: 1.0, rest: 0, radius: 0.4 },
    { start: Math.PI - 1.36, span: 1.08, rest: -0.1, radius: 0.395 },
    { start: Math.PI + 0.3, span: 1.06, rest: 0.1, radius: 0.395 },
    { start: Math.PI - 2.46, span: 1.16, rest: -0.14, radius: 0.39 },
    { start: Math.PI + 1.36, span: 1.16, rest: 0.14, radius: 0.39 },
    { start: Math.PI + 2.26, span: 1.18, rest: 0.06, radius: 0.385 }
  ];
  for (const spec of panelSpecs) {
    const panel = new THREE.Group();
    hips.add(panel);
    const outer = taper(0.172, spec.radius, 0.66, robe, 14, true, spec.start, spec.span);
    outer.position.y = -0.24;
    outer.scale.z = 0.84;
    panel.add(outer);
    const mid = taper(0.166, spec.radius * 0.92, 0.56, robeShade, 12, true, spec.start, spec.span);
    mid.position.y = -0.24;
    mid.scale.z = 0.82;
    panel.add(mid);
    const edge = taper(spec.radius, spec.radius + 0.006, 0.03, trim, 14, true, spec.start, spec.span);
    edge.position.y = -0.575;
    edge.scale.z = 0.84;
    panel.add(edge);
    skirtPanels.push({
      object: panel, restX: 0, restZ: spec.rest, rx: 0, rz: spec.rest, vx: 0, vz: 0, k: 4.4, c: 0.5
    });
  }

  for (const spec of [{ start: -1.15, span: 2.3, rest: 0.04 }, { start: Math.PI - 1.15, span: 2.3, rest: -0.04 }]) {
    const panel = new THREE.Group();
    hips.add(panel);
    const veil = taper(0.176, 0.33, 0.78, silk, 14, true, spec.start, spec.span);
    veil.position.y = -0.3;
    veil.scale.z = 0.86;
    panel.add(veil);
    skirtPanels.push({
      object: panel, restX: 0, restZ: spec.rest, rx: 0, rz: spec.rest, vx: 0, vz: 0, k: 3.4, c: 0.5
    });
  }

  const swordRig = new THREE.Group();
  swordRig.position.set(-0.155, 0.0, 0.075);
  swordRig.rotation.set(0.16, 0.44, 0.4);
  hips.add(swordRig);

  const scabbard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.76, 0.028), mat(0x211a15, 0.56));
  scabbard.position.y = -0.14;
  swordRig.add(scabbard);

  const scabbardSpine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.74, 0.012), silver);
  scabbardSpine.position.set(0, -0.14, -0.018);
  swordRig.add(scabbardSpine);

  const scabbardTrim = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.05, 0.032), silver);
  scabbardTrim.position.y = 0.21;
  swordRig.add(scabbardTrim);

  const scabbardMid = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, 0.03), silver);
  scabbardMid.position.y = -0.06;
  swordRig.add(scabbardMid);

  const scabbardTip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.07, 6), silver);
  scabbardTip.position.y = -0.53;
  scabbardTip.rotation.x = Math.PI;
  swordRig.add(scabbardTip);

  const drawn = new THREE.Group();
  drawn.position.set(0, -0.212, -0.02);
  drawn.rotation.set(-Math.PI / 2 - 0.18, 0, 0);
  drawn.visible = false;
  arms[1].elbow.add(drawn);

  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 10), grip);
  hilt.position.y = 0.06;
  drawn.add(hilt);

  const hiltRing = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.005, 5, 12), silver);
  hiltRing.rotation.x = Math.PI / 2;
  hiltRing.position.y = 0.09;
  drawn.add(hiltRing);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), silver);
  pommel.scale.set(1, 0.8, 1);
  pommel.position.y = -0.032;
  drawn.add(pommel);

  const tsuba = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.016, 0.05), silver);
  tsuba.position.y = 0.152;
  drawn.add(tsuba);

  const tsubaRim = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 5, 16), silver);
  tsubaRim.rotation.x = Math.PI / 2;
  tsubaRim.scale.set(1.05, 0.55, 1);
  tsubaRim.position.y = 0.152;
  drawn.add(tsubaRim);

  const blade = new THREE.Mesh(bladeGeometry(0.94, 0.032, 0.008), steel);
  blade.position.y = 0.158;
  drawn.add(blade);

  const bladeEdge = new THREE.Mesh(bladeGeometry(0.9, 0.036, 0.004), mat(0xf2f6fa, 0.08, 0.98));
  bladeEdge.position.y = 0.16;
  bladeEdge.scale.x = 0.92;
  drawn.add(bladeEdge);

  const tasselGroup = new THREE.Group();
  tasselGroup.position.set(0, -0.036, 0);
  drawn.add(tasselGroup);

  const tasselCord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 6), sash);
  tasselCord.position.y = -0.035;
  tasselGroup.add(tasselCord);

  const tasselKnot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), sashDark);
  tasselKnot.position.y = -0.075;
  tasselGroup.add(tasselKnot);

  for (let i = 0; i < 5; i++) {
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0016, 0.15, 5, 1, true), sash);
    thread.position.set((i - 2) * 0.007, -0.155, 0);
    thread.rotation.z = (i - 2) * 0.06;
    tasselGroup.add(thread);
  }

  const tasselRig = {
    object: tasselGroup, restX: 0.1, restZ: 0, rx: 0.1, rz: 0, vx: 0, vz: 0, k: 5.5, c: 0.44
  };

  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 1.09, 0);
  drawn.add(bladeTip);

  group.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });

  let pose = 'walk';
  let stance = 'peace';
  let attack = null;

  function setPose(next) {
    pose = next;
  }

  function setStance(next) {
    stance = next;
    drawn.visible = next === 'combat' || Boolean(attack);
  }

  function swing(name = 'slash') {
    attack = { name, t: 0, dur: name === 'spin' ? 0.72 : 0.6, hit: 0 };
    drawn.visible = true;
  }

  function easeOut(x) {
    return 1 - Math.pow(1 - x, 3);
  }

  function step(rig, dt, driveX, driveZ) {
    const k = rig.k;
    const c = rig.c * k;
    rig.vx += (-k * (rig.rx - rig.restX) - c * rig.vx + driveX) * dt;
    rig.vz += (-k * (rig.rz - rig.restZ) - c * rig.vz + driveZ) * dt;
    rig.rx += rig.vx * dt;
    rig.rz += rig.vz * dt;
    rig.object.rotation.x = rig.rx;
    rig.object.rotation.z = rig.rz;
  }

  function update(t, moving, speed = 1) {
    const dt = Math.min(0.033, 1 / 60);
    const stride = pose === 'ride' ? 0 : t * (5.2 + speed * 0.5);
    const swingAmt = pose === 'ride' ? 0.08 : (moving ? 1 : 0);
    const bob = pose === 'ride' ? Math.sin(t * 1.8) * 0.02 : (moving ? Math.abs(Math.sin(stride)) * 0.045 : 0);

    hips.position.y = 0.95 + bob;
    torso.rotation.x = pose === 'ride' ? -0.14 : 0.06 + Math.sin(stride * 2) * 0.02 * swingAmt;
    torso.rotation.z = pose === 'ride' ? 0 : Math.sin(stride) * 0.05 * swingAmt;
    torso.rotation.y = 0;
    head.rotation.x = pose === 'ride' ? 0.08 : 0.03;
    head.rotation.y = pose === 'ride' ? 0 : Math.sin(stride * 0.5) * 0.08 * swingAmt;

    for (const arm of arms) {
      if (pose === 'ride') {
        arm.shoulder.rotation.x = -1.14;
        arm.shoulder.rotation.z = arm.side * 0.18;
        arm.elbow.rotation.x = -0.5;
      } else {
        arm.shoulder.rotation.x = Math.sin(stride + (arm.side > 0 ? Math.PI : 0)) * 0.6 * swingAmt;
        arm.shoulder.rotation.z = arm.side * 0.1;
        arm.elbow.rotation.x = -0.16 - Math.abs(Math.sin(stride)) * 0.32 * swingAmt;
      }
    }

    for (const leg of legs) {
      if (pose === 'ride') {
        leg.hip.rotation.z = leg.side * 1.12;
        leg.hip.rotation.x = -1.2;
        leg.knee.rotation.x = 1.45;
      } else {
        leg.hip.rotation.x = Math.sin(stride + (leg.side > 0 ? Math.PI : 0)) * 0.56 * swingAmt;
        leg.hip.rotation.z = leg.side * 0.03;
        leg.knee.rotation.x = Math.max(0, -Math.sin(stride + (leg.side > 0 ? Math.PI : 0)) * 0.68) * swingAmt;
      }
    }

    if (attack) {
      attack.t += dt;
      const p = Math.min(1, attack.t / attack.dur);
      const arm = arms[1];
      if (attack.name === 'spin') {
        const turn = p < 0.45 ? easeOut(p / 0.45) : 1 - easeOut((p - 0.45) / 0.55);
        torso.rotation.y = -turn * Math.PI * 1.55;
        arm.shoulder.rotation.x = -0.5 - turn * 0.9;
        arm.shoulder.rotation.z = 0.55;
        arm.elbow.rotation.x = -0.4;
        hips.position.y = 0.95 + bob + turn * 0.03;
      } else {
        const windup = Math.min(1, p / 0.32);
        const strike = Math.max(0, Math.min(1, (p - 0.32) / 0.2));
        const recover = Math.max(0, Math.min(1, (p - 0.52) / 0.48));
        arm.shoulder.rotation.x = -0.2 - easeOut(windup) * 1.45 + easeOut(strike) * 2.15 - easeOut(recover) * 0.55;
        arm.shoulder.rotation.z = 0.12 + easeOut(windup) * 0.34 - easeOut(strike) * 0.4;
        arm.elbow.rotation.x = -0.24 - easeOut(windup) * 0.72 + easeOut(strike) * 0.5;
        torso.rotation.y = -easeOut(windup) * 0.34 + easeOut(strike) * 0.72 - easeOut(recover) * 0.36;
        torso.rotation.x = 0.06 - easeOut(windup) * 0.1 + easeOut(strike) * 0.26 - easeOut(recover) * 0.18;
        head.rotation.y = -easeOut(windup) * 0.18 + easeOut(strike) * 0.3 - easeOut(recover) * 0.2;
      }
      if (p >= 1) {
        attack = null;
        if (stance === 'peace') drawn.visible = false;
      }
    }

    const rush = moving ? speed : 0.14;
    for (let i = 0; i < ponytail.length; i++) {
      const rig = ponytail[i];
      step(
        rig, dt,
        -rush * (1.1 - i * 0.12) + Math.sin(t * 3.4 + i * 0.7) * 0.5,
        Math.sin(t * 2.2 + i * 0.9) * 0.55
      );
    }
    for (let i = 0; i < hairWisps.length; i++) {
      const rig = hairWisps[i];
      step(rig, dt, -rush * 0.8 + Math.sin(t * 4.1 + i) * 0.6, Math.sin(t * 3.3 + i * 1.4) * 0.5);
    }
    for (let i = 0; i < hairRibbons.length; i++) {
      const rig = hairRibbons[i];
      step(rig, dt, -rush * 0.9 + Math.sin(t * 3.2 + i * 1.1) * 0.45, Math.sin(t * 2.6 + i * 0.8) * 0.4);
    }
    for (let i = 0; i < skirtPanels.length; i++) {
      const rig = skirtPanels[i];
      const flutter = Math.sin(t * (4.2 + i * 0.32) + i * 1.7) * (moving ? 1 : 0.32);
      step(rig, dt, -rush * 0.5 + flutter * 0.55, Math.sin(t * 3.1 + i * 1.2) * 0.3);
    }
    for (let i = 0; i < cloth.length; i++) {
      const rig = cloth[i];
      const flutter = Math.sin(t * (5.1 + i * 0.4) + i * 2.1) * (moving ? 1 : 0.4);
      step(rig, dt, -rush * 0.62 + flutter * 0.6, Math.sin(t * 3.6 + i) * 0.35);
    }
    step(tasselRig, dt, -rush * 0.7 + Math.sin(t * 4.6) * 0.5, Math.sin(t * 3.8) * 0.4);
  }

  update(0, false, 1);

  const outfits = {
    white: { robe: ROBE, shade: ROBE_SHADE, inner: ROBE_INNER, sash: SASH, trim: TRIM, silk: 0xdde3ea },
    jade: { robe: 0xdceee6, shade: 0xb2cfc4, inner: 0xf2fbf6, sash: 0x4a7a68, trim: 0x2b4740, silk: 0xc2ded2 },
    crimson: { robe: 0xf3e2de, shade: 0xd7b8b2, inner: 0xfff5f2, sash: 0x8e3830, trim: 0x4a201d, silk: 0xe3c4bc },
    ink: { robe: 0x39414e, shade: 0x262d38, inner: 0x59626f, sash: 0x1d222a, trim: 0x0f1318, silk: 0x2f3742 },
    gold: { robe: 0xf4ecd9, shade: 0xd8c9a6, inner: 0xfffaf0, sash: 0xb08843, trim: 0x574220, silk: 0xe6d7b4 }
  };

  function applyOutfit(id) {
    const spec = outfits[id] || outfits.white;
    robe.color.setHex(spec.robe);
    robeShade.color.setHex(spec.shade);
    robeInner.color.setHex(spec.inner);
    sash.color.setHex(spec.sash);
    sashDark.color.setHex(spec.sash).multiplyScalar(0.6);
    trim.color.setHex(spec.trim);
    silk.color.setHex(spec.silk);
  }

  function applyWeapon(level) {
    const tint = [0xd2d8de, 0xd8e6f2, 0xe6dcc0, 0xdff0e8, 0xf0dcd8][Math.min(level, 4)];
    steel.color.setHex(tint);
    steel.roughness = Math.max(0.05, 0.15 - level * 0.02);
    silver.color.setHex([0xb9c0c8, 0xc6d2dd, 0xd9c79a, 0xc9e2d6, 0xe6cfcb][Math.min(level, 4)]);
  }

  return {
    group,
    update,
    setPose,
    setStance,
    swing,
    applyOutfit,
    applyWeapon,
    bladeTip,
    drawn,
    get pose() { return pose; },
    get stance() { return stance; },
    get attacking() { return attack ? attack.t / attack.dur : -1; }
  };
}