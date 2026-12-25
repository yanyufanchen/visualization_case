import * as THREE from 'three';
import { createSwordsman } from './swordsman.js';

const SAMPLES = 46;
const SIDES = 14;
const HEAD_Z = -11;
const TAIL_Z = 9;
const BODY_SPAN = TAIL_Z - HEAD_Z;

const GOLD = new THREE.Color(0xf0cd84);
const GOLD_TOP = new THREE.Color(0xcf9d47);
const BELLY = new THREE.Color(0xf7e8bf);

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function scaleTexture() {
  const size = 512;
  const cols = 8;
  const rows = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e8c67f';
  ctx.fillRect(0, 0, size, size);
  const w = size / cols;
  const h = size / rows;
  for (let row = -1; row <= rows; row++) {
    const offset = (row % 2) * w * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * w + offset;
      const y = row * h;
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#fff0c6');
      grad.addColorStop(0.45, '#efcd86');
      grad.addColorStop(1, '#c69440');
      ctx.beginPath();
      ctx.moveTo(x + w * 0.06, y);
      ctx.quadraticCurveTo(x + w * 0.5, y + h * 1.22, x + w * 0.94, y);
      ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.72, x + w * 0.06, y);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,78,26,0.55)';
      ctx.lineWidth = Math.max(1, w * 0.055);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function radiusAt(s) {
  const neck = 0.62 + 0.34 * Math.sin(Math.min(1, s / 0.22) * Math.PI * 0.5);
  const body = Math.sin(Math.PI * Math.pow(Math.min(1, s * 1.02), 0.62)) * 0.42;
  const tail = 1 - 0.86 * Math.pow(Math.max(0, s - 0.42) / 0.58, 1.25);
  return Math.max(0.07, (neck * 0.6 + body * 0.72) * tail);
}

function spinePoint(s, time, out) {
  const wave = Math.pow(s, 0.72);
  out.set(
    Math.sin(s * Math.PI * 1.65 - time * 1.35) * 1.15 * wave,
    Math.sin(s * Math.PI * 2.25 - time * 1.95) * 1.05 * wave,
    HEAD_Z + s * BODY_SPAN
  );
  return out;
}

function tubeAlong(points, radius, material, segments = 10, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, radial, false), material);
}

function buildHead(materials) {
  const head = new THREE.Group();
  const gold = materials.gold;
  const deep = materials.deep;
  const horn = materials.horn;
  const ink = materials.ink;
  const eye = materials.eye;
  const tooth = materials.tooth;
  const maw = materials.maw;
  const tongue = materials.tongue;

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 16), gold);
  skull.scale.set(1.0, 0.92, 1.2);
  skull.position.set(0, 0.1, -0.26);
  head.add(skull);

  const jowl = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), gold);
  jowl.scale.set(1.18, 0.72, 1.05);
  jowl.position.set(0, -0.04, -0.46);
  head.add(jowl);

  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), deep);
  crown.scale.set(1.26, 0.4, 1.1);
  crown.position.set(0, 0.46, -0.3);
  head.add(crown);

  const snoutBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.58, 14), gold);
  snoutBase.rotation.x = Math.PI / 2;
  snoutBase.position.set(0, 0.05, -0.85);
  snoutBase.scale.set(1.06, 0.82, 1);
  head.add(snoutBase);

  const snoutMid = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.185, 0.52, 14), gold);
  snoutMid.rotation.x = Math.PI / 2;
  snoutMid.position.set(0, 0.04, -1.32);
  snoutMid.scale.set(1.04, 0.8, 1);
  head.add(snoutMid);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 10), gold);
  noseTip.scale.set(1.06, 0.84, 0.9);
  noseTip.position.set(0, 0.04, -1.5);
  head.add(noseTip);

  const noseBridge = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), deep);
  noseBridge.scale.set(0.6, 0.48, 2.3);
  noseBridge.position.set(0, 0.24, -1.06);
  head.add(noseBridge);

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), deep);
    nostril.scale.set(1, 0.85, 1.1);
    nostril.position.set(side * 0.085, 0.13, -1.6);
    head.add(nostril);

    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), deep);
    brow.scale.set(1.35, 0.5, 0.95);
    brow.position.set(side * 0.35, 0.4, -0.5);
    brow.rotation.set(0, side * 0.2, side * -0.22);
    head.add(brow);

    const socket = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 16), deep);
    socket.rotation.y = side * Math.PI / 2;
    socket.scale.set(1, 0.92, 1.06);
    socket.position.set(side * 0.48, 0.26, -0.5);
    head.add(socket);

    const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), eye);
    eyeBall.scale.set(1, 1.08, 1.22);
    eyeBall.position.set(side * 0.46, 0.26, -0.5);
    head.add(eyeBall);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), ink);
    pupil.scale.set(0.42, 1.55, 0.62);
    pupil.position.set(side * 0.6, 0.26, -0.52);
    head.add(pupil);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 6), deep);
    ear.position.set(side * 0.4, 0.42, 0.06);
    ear.rotation.set(-1.05, 0, side * 0.8);
    head.add(ear);

    for (let i = 0; i < 3; i++) {
      const cheek = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), deep);
      cheek.scale.set(0.4, 0.7, 1.1);
      cheek.position.set(side * (0.36 - i * 0.01), -0.1 - i * 0.04, -0.5 - i * 0.13);
      cheek.rotation.set(0, side * 0.22, side * 0.1);
      head.add(cheek);
    }
  }

  const jawHinge = new THREE.Group();
  jawHinge.position.set(0, -0.2, -0.5);
  jawHinge.rotation.x = -0.3;
  head.add(jawHinge);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.15, 0.9, 10), gold);
  jaw.rotation.x = Math.PI / 2;
  jaw.position.set(0, -0.04, -0.45);
  jaw.scale.set(1.06, 0.62, 1);
  jawHinge.add(jaw);

  const jawTip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), gold);
  jawTip.scale.set(1.0, 0.72, 0.9);
  jawTip.position.set(0, -0.04, -0.9);
  jawHinge.add(jawTip);

  const jawPlate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.78), deep);
  jawPlate.position.set(0, -0.14, -0.45);
  jawHinge.add(jawPlate);

  const mawInner = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.7), maw);
  mawInner.position.set(0, -0.18, -1.0);
  head.add(mawInner);

  const tongueMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.55, 4, 8), tongue);
  tongueMesh.rotation.x = Math.PI / 2;
  tongueMesh.scale.set(1.45, 1, 0.55);
  tongueMesh.position.set(0, 0.1, -0.42);
  jawHinge.add(tongueMesh);

  for (const side of [-1, 1]) {
    const lowerFang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), tooth);
    lowerFang.position.set(side * 0.12, 0.15, -0.72);
    jawHinge.add(lowerFang);

    const upperFang = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 6), tooth);
    upperFang.position.set(side * 0.14, -0.16, -1.28);
    upperFang.rotation.x = Math.PI;
    head.add(upperFang);

    for (let i = 0; i < 4; i++) {
      const toothSmall = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.1, 5), tooth);
      toothSmall.position.set(side * (0.055 + i * 0.022), -0.14 - i * 0.005, -1.2 + i * 0.14);
      toothSmall.rotation.x = Math.PI;
      head.add(toothSmall);
    }
  }

  const antlers = [];
  for (const side of [-1, 1]) {
    const antler = new THREE.Group();
    antler.position.set(side * 0.22, 0.5, -0.1);
    antler.rotation.set(0.62, 0, side * 0.26);
    antler.scale.setScalar(0.86);
    head.add(antler);

    const beam = tubeAlong([
      [0, 0, 0],
      [side * 0.06, 0.46, 0.18],
      [side * 0.12, 0.92, 0.3],
      [side * 0.16, 1.32, 0.16]
    ], 0.075, horn, 12, 7);
    antler.add(beam);

    const beamTip = tubeAlong([
      [side * 0.16, 1.32, 0.16],
      [side * 0.2, 1.55, -0.02],
      [side * 0.18, 1.72, -0.22]
    ], 0.048, horn, 8, 6);
    antler.add(beamTip);

    const tines = [
      [[side * 0.1, 0.72, 0.26], [side * 0.34, 0.96, 0.06], [side * 0.46, 1.14, -0.14]],
      [[side * 0.13, 1.04, 0.28], [side * 0.2, 1.26, 0.06], [side * 0.24, 1.44, -0.14]],
      [[side * 0.05, 0.34, 0.14], [side * 0.1, 0.56, -0.14], [side * 0.12, 0.76, -0.3]]
    ];
    for (const pts of tines) {
      const tine = tubeAlong(pts, 0.032, horn, 7, 5);
      antler.add(tine);
    }
    antlers.push(antler);
  }

  const whiskers = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const baseY = 0.02 - k * 0.12;
      const base = [side * 0.15, baseY, -1.66];
      const whisker = tubeAlong([
        base,
        [side * 0.5, baseY - 0.08, -2.02],
        [side * 1.05, baseY - 0.2, -2.24],
        [side * 1.6, baseY - 0.34, -2.1],
        [side * 1.95, baseY - 0.46, -1.86]
      ], 0.026 - k * 0.006, horn, 18, 5);
      whisker.geometry.translate(-base[0], -base[1], -base[2]);
      whisker.position.set(base[0], base[1], base[2]);
      head.add(whisker);
      whiskers.push(whisker);
    }
  }

  for (let i = 0; i < 5; i++) {
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.4, 5), horn);
    beard.position.set((i - 2) * 0.075, -0.2 - Math.abs(i - 2) * 0.02, -0.82);
    beard.rotation.set(1.95 + i * 0.04, 0, (i - 2) * 0.16);
    jawHinge.add(beard);
  }

  const jawMane = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.5 + i * 0.06, 5), horn);
      flame.position.set(side * (0.36 - i * 0.03), 0.1 - i * 0.1, -0.22 + i * 0.2);
      flame.rotation.set(1.32 + i * 0.1, 0, side * (0.5 + i * 0.08));
      flame.userData.baseZ = side * (0.5 + i * 0.08);
      head.add(flame);
      jawMane.push(flame);
    }
  }

  head.scale.setScalar(1.6);
  return { head, whiskers, antlers, jawHinge, jawMane };
}

function buildLeg(materials, front, side) {
  const gold = materials.gold;
  const deep = materials.deep;
  const horn = materials.horn;

  const holder = new THREE.Group();

  const shoulderPlate = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), deep);
  shoulderPlate.scale.set(0.9, 0.62, 1.25);
  shoulderPlate.position.y = -0.1;
  holder.add(shoulderPlate);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.235, 1.0, 8), gold);
  upper.position.y = -0.55;
  holder.add(upper);

  for (let i = 0; i < 3; i++) {
    const scale = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), deep);
    scale.scale.set(0.8, 0.5, 1.1);
    scale.position.set(0, -0.28 - i * 0.26, -0.17);
    scale.rotation.x = 0.2;
    holder.add(scale);
  }

  const joint = new THREE.Group();
  joint.position.y = -1.06;
  holder.add(joint);

  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), deep);
  joint.add(elbow);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.165, 0.86, 8), gold);
  lower.position.y = -0.44;
  lower.rotation.x = 0.3;
  joint.add(lower);

  const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 5, 12), deep);
  wristRing.rotation.x = Math.PI / 2 - 0.3;
  wristRing.position.set(0, -0.86, -0.26);
  joint.add(wristRing);

  const paw = new THREE.Group();
  paw.position.set(0, -0.9, -0.3);
  joint.add(paw);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), gold);
  palm.scale.set(1.0, 0.6, 1.15);
  paw.add(palm);

  for (let t = 0; t < 4; t++) {
    const toe = new THREE.Group();
    toe.position.set((t - 1.5) * 0.135, -0.02, -0.12);
    toe.rotation.set(-0.5, (t - 1.5) * 0.26, 0);
    paw.add(toe);

    const proximal = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.22, 7), gold);
    proximal.rotation.x = Math.PI / 2;
    proximal.position.z = -0.11;
    toe.add(proximal);

    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), deep);
    knuckle.position.z = -0.23;
    toe.add(knuckle);

    const talon = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.32, 7), horn);
    talon.rotation.x = -Math.PI / 2 - 0.25;
    talon.position.set(0, -0.04, -0.38);
    toe.add(talon);

    const hook = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.18, 6), horn);
    hook.rotation.x = -Math.PI / 2 - 0.95;
    hook.position.set(0, -0.16, -0.5);
    toe.add(hook);
  }

  const dew = new THREE.Group();
  dew.position.set(0, -0.04, 0.13);
  dew.rotation.set(0.9, 0, 0);
  paw.add(dew);

  const dewTalon = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 6), horn);
  dewTalon.rotation.x = -Math.PI / 2;
  dewTalon.position.z = -0.14;
  dew.add(dewTalon);

  if (!front) {
    const hipPlate = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), deep);
    hipPlate.scale.set(0.9, 0.66, 1.2);
    hipPlate.position.y = 0.12;
    holder.add(hipPlate);
  }

  return { holder, joint, paw };
}

export function createDragon() {
  const group = new THREE.Group();
  group.name = 'dragon';

  const bodyTexture = scaleTexture();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    map: bodyTexture,
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.72,
    envMapIntensity: 1.35,
    side: THREE.DoubleSide
  });

  const plateMaterial = new THREE.MeshStandardMaterial({
    color: 0xf7dd9c,
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.6
  });

  const materials = {
    gold: new THREE.MeshStandardMaterial({ color: 0xf2cf86, roughness: 0.28, metalness: 0.7, envMapIntensity: 1.3 }),
    deep: new THREE.MeshStandardMaterial({ color: 0xcf9a45, roughness: 0.36, metalness: 0.55, envMapIntensity: 1.2 }),
    horn: new THREE.MeshStandardMaterial({ color: 0xb98b4a, roughness: 0.46, metalness: 0.3 }),
    ink: new THREE.MeshStandardMaterial({ color: 0x241209, roughness: 0.35 }),
    eye: new THREE.MeshStandardMaterial({ color: 0xffd970, emissive: 0xff9d33, emissiveIntensity: 1.4, roughness: 0.2 }),
    tooth: new THREE.MeshStandardMaterial({ color: 0xf6efdd, roughness: 0.32, metalness: 0.1 }),
    maw: new THREE.MeshStandardMaterial({ color: 0x5c1512, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide }),
    tongue: new THREE.MeshStandardMaterial({ color: 0xa83a3c, roughness: 0.5, metalness: 0.08 })
  };

  const tube = new THREE.BufferGeometry();
  const vertexCount = SAMPLES * SIDES;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const colors = new Float32Array(vertexCount * 3);
  const index = [];

  for (let i = 0; i < SAMPLES; i++) {
    const s = i / (SAMPLES - 1);
    for (let j = 0; j < SIDES; j++) {
      const v = i * SIDES + j;
      uvs[v * 2] = j / SIDES;
      uvs[v * 2 + 1] = s * 11;
      const angle = (j / SIDES) * Math.PI * 2;
      const down = 0.5 + 0.5 * Math.cos(angle);
      const c = GOLD_TOP.clone().lerp(GOLD, 1 - down * 0.5).lerp(BELLY, Math.pow(down, 2.4));
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
    if (i < SAMPLES - 1) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * SIDES + j;
        const b = i * SIDES + ((j + 1) % SIDES);
        const c = (i + 1) * SIDES + j;
        const d = (i + 1) * SIDES + ((j + 1) % SIDES);
        index.push(a, c, b, b, c, d);
      }
    }
  }

  tube.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  tube.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  tube.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  tube.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tube.setIndex(index);
  const bodyMesh = new THREE.Mesh(tube, bodyMaterial);
  bodyMesh.frustumCulled = false;
  group.add(bodyMesh);

  const plateGeometry = new THREE.OctahedronGeometry(0.5, 0);
  const PLATE_ROWS = [-1.24, -0.62, 0, 0.62, 1.24];
  const PLATE_COUNT = PLATE_ROWS.length * (SAMPLES - 8);
  const plates = new THREE.InstancedMesh(plateGeometry, plateMaterial, PLATE_COUNT);
  plates.frustumCulled = false;
  plates.castShadow = true;
  group.add(plates);

  const maneGeometry = new THREE.ConeGeometry(0.5, 1, 6);
  const MANE_COUNT = 46;
  const maneMaterial = new THREE.MeshStandardMaterial({
    color: 0xfaf5e8,
    roughness: 0.62,
    metalness: 0.04,
    envMapIntensity: 1.05,
    side: THREE.DoubleSide
  });
  const mane = new THREE.InstancedMesh(maneGeometry, maneMaterial, MANE_COUNT);
  mane.frustumCulled = false;
  group.add(mane);

  const { head, whiskers, jawHinge, jawMane } = buildHead(materials);
  group.add(head);

  const legs = [];
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const side = i % 2 === 0 ? -1 : 1;
    const { holder, joint, paw } = buildLeg(materials, front, side);
    group.add(holder);
    legs.push({ holder, joint, paw, front, side, index: i });
  }

  /* 骑手直接复用图鉴里的「侠客 · 男」：与地面上的玩家是同一套几何、材质与骨架，
   * 只是强制播放骑乘姿态，所以上龙后造型与地面上完全一致（含当前装扮与佩剑）。
   * 坐姿基准用侠客胯高（MEASURE.hip = 0.92）乘缩放，保证臀部正好落在龙背上方。 */
  const RIDER_SCALE = 1.28;
  const RIDER_HIP = 0.92 * RIDER_SCALE;
  const rider = createSwordsman();
  rider.group.scale.setScalar(RIDER_SCALE);
  group.add(rider.group);

  const spine = [];
  for (let i = 0; i < SAMPLES; i++) spine.push(new THREE.Vector3());
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const frameMatrix = new THREE.Matrix4();
  const plateMatrix = new THREE.Matrix4();
  const scaleVector = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const dirVector = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const basisX = new THREE.Vector3();
  const basisY = new THREE.Vector3();
  const basisZ = new THREE.Vector3();
  const riderPos = new THREE.Vector3();
  const riderQuat = new THREE.Quaternion();
  const riderMatrix = new THREE.Matrix4();

  function updateFrame(i, time) {
    const s = i / (SAMPLES - 1);
    spinePoint(s, time, spine[i]);
    const sPrev = Math.max(0, s - 0.02);
    const sNext = Math.min(1, s + 0.02);
    spinePoint(sPrev, time, prev);
    spinePoint(sNext, time, next);
    tangent.subVectors(next, prev).normalize();
    normal.crossVectors(UP_AXIS, tangent);
    if (normal.lengthSq() < 1e-5) normal.set(1, 0, 0);
    normal.normalize();
    binormal.crossVectors(tangent, normal).normalize();
    return radiusAt(s);
  }

  function update(time) {
    let radius = 0;
    for (let i = 0; i < SAMPLES; i++) {
      radius = updateFrame(i, time);
      const s = i / (SAMPLES - 1);
      const r = radius;
      const width = r * 1.02;
      const height = r * 0.94;
      for (let j = 0; j < SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const v = i * SIDES + j;
        dirVector.copy(normal).multiplyScalar(ca * width).addScaledVector(binormal, sa * height);
        positions[v * 3] = spine[i].x + dirVector.x;
        positions[v * 3 + 1] = spine[i].y + dirVector.y;
        positions[v * 3 + 2] = spine[i].z + dirVector.z;
        normals[v * 3] = dirVector.x;
        normals[v * 3 + 1] = dirVector.y;
        normals[v * 3 + 2] = dirVector.z;
      }
      if (i === 0) {
        head.position.copy(spine[0]);
        basisZ.copy(tangent);
        basisY.copy(binormal);
        basisX.crossVectors(basisY, basisZ).normalize();
        basisY.crossVectors(basisZ, basisX).normalize();
        frameMatrix.makeBasis(basisX, basisY, basisZ);
        head.quaternion.setFromRotationMatrix(frameMatrix);
      }
    }
    tube.attributes.position.needsUpdate = true;
    tube.attributes.normal.needsUpdate = true;
    tube.computeBoundingSphere();

    let pi = 0;
    for (let i = 4; i < SAMPLES - 4; i++) {
      const s = i / (SAMPLES - 1);
      radius = updateFrame(i, time);
      for (let row = 0; row < PLATE_ROWS.length; row++) {
        const angle = PLATE_ROWS[row];
        dirVector.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(binormal, Math.sin(angle));
        tmp.copy(spine[i]).addScaledVector(dirVector, radius * 0.92);
        basisY.copy(dirVector).normalize();
        basisZ.copy(tangent);
        basisX.crossVectors(basisY, basisZ).normalize();
        basisZ.crossVectors(basisX, basisY).normalize();
        plateMatrix.makeBasis(basisX, basisY, basisZ);
        plateMatrix.setPosition(tmp);
        const size = Math.max(0.1, radius * 0.4);
        scaleVector.set(size * 1.15, size * 0.42, size * 1.35);
        plateMatrix.scale(scaleVector);
        plates.setMatrixAt(pi++, plateMatrix);
      }
    }
    plates.count = pi;
    plates.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MANE_COUNT; i++) {
      const s = 0.035 + (i / (MANE_COUNT - 1)) * 0.925;
      const idx = Math.min(SAMPLES - 1, Math.round(s * (SAMPLES - 1)));
      const r = updateFrame(idx, time);
      const sway = Math.sin(time * 2.6 + i * 0.55) * 0.26;
      dirVector
        .copy(binormal)
        .addScaledVector(tangent, 0.62 + sway)
        .addScaledVector(normal, Math.sin(i * 1.7) * 0.14)
        .normalize();
      tmp.copy(spine[idx]).addScaledVector(binormal, r * 0.88);
      quaternion.setFromUnitVectors(UP_AXIS, dirVector);
      const crest = Math.sin(Math.min(1, s * 1.55) * Math.PI);
      const len = (0.42 + crest * 1.25) * (1 - s * 0.42);
      scaleVector.set(len * 0.12, len, len * 0.095);
      plateMatrix.compose(tmp, quaternion, scaleVector);
      mane.setMatrixAt(i, plateMatrix);
    }
    mane.instanceMatrix.needsUpdate = true;

    for (const leg of legs) {
      const s = leg.front ? 0.13 : 0.52;
      const idx = Math.min(SAMPLES - 1, Math.round(s * (SAMPLES - 1)));
      const r = updateFrame(idx, time);
      leg.holder.position.copy(spine[idx]).addScaledVector(binormal, -r * 0.55).addScaledVector(normal, leg.side * r * 0.86);
      const swing = Math.sin(time * 2.2 + leg.index * 1.7) * 0.35;
      leg.holder.rotation.set(leg.side * 0.32 + swing * 0.4, 0, -leg.side * 0.5);
      leg.joint.rotation.x = 0.5 + swing;
    }

    const rs = 0.3;
    const ridx = Math.min(SAMPLES - 1, Math.round(rs * (SAMPLES - 1)));
    const rr = updateFrame(ridx, time);
    riderPos.copy(spine[ridx]).addScaledVector(binormal, rr + 0.05 - RIDER_HIP);
    basisZ.copy(tangent);
    basisY.copy(binormal);
    basisX.crossVectors(basisY, basisZ).normalize();
    basisY.crossVectors(basisZ, basisX).normalize();
    riderMatrix.makeBasis(basisX, basisY, basisZ);
    riderQuat.setFromRotationMatrix(riderMatrix);
    rider.group.position.copy(riderPos);
    rider.group.quaternion.copy(riderQuat);

    rider.setPose('ride');
    rider.update(time, false, 1);

    for (let i = 0; i < whiskers.length; i++) {
      whiskers[i].rotation.y = Math.sin(time * 2.6 + i * 2.1) * 0.22;
      whiskers[i].rotation.z = Math.cos(time * 2.1 + i) * 0.14;
    }

    jawHinge.rotation.x = -0.26 + Math.sin(time * 1.6) * 0.07;
    for (let i = 0; i < jawMane.length; i++) {
      jawMane[i].rotation.z = jawMane[i].userData.baseZ + Math.sin(time * 2.2 + i) * 0.1;
    }
  }

  update(0);

  return { group, update, rider };
}