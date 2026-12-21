import {
  Box3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  float,
  vec2,
  vec3,
  vec4,
  uv,
  attribute,
  mix,
  pow,
  cos,
  sin,
  exp,
  saturate,
  smoothstep,
  reflect,
  time,
  instanceIndex,
  instancedArray,
  uniformArray,
  positionWorld,
  cameraPosition,
  cameraViewMatrix,
  screenUV,
  viewportSharedTexture,
  pmremTexture,
  mx_noise_float,
} from 'three/tsl';
import { Simulation } from 'threejs-particle-fluids';

const GRAVITY = 9.81;

const POOL_SURFACE_Y = 0.16;
const POOL_R = 2.22;
const LOWER_RIM_R = 1.12;
const LOWER_RIM_Y = 0.62;
const LOWER_SURFACE_Y = 0.585;
const UPPER_RIM_R = 0.545;
const UPPER_RIM_Y = 1.24;
const UPPER_SURFACE_Y = 1.21;
const NOZZLE_Y = 1.32;
const NOZZLE_R = 0.045;

const JET_COUNT = 3600;
const UPPER_SPILL_COUNT = 3200;
const LOWER_SPILL_COUNT = 3800;
const SPLASH_COUNT = 3400;
const DROP_COUNT = JET_COUNT + UPPER_SPILL_COUNT + LOWER_SPILL_COUNT + SPLASH_COUNT;
const UPPER_STREAMS = 26;
const LOWER_STREAMS = 40;
const IMPACT_SLOTS = 12;
const BOWL_IMPACT_SLOTS = 10;
const BOWL_RIPPLE_LIFE = 1.15;

function latheMesh(profile, material, segments = 64) {
  const geometry = new LatheGeometry(profile, segments);
  geometry.computeVertexNormals();
  return new Mesh(geometry, material);
}

function createBowlWater(scene, radius, y, options = {}) {
  const { flow = 1, centerFoam = 0, waveScale = 1, impacts = null, rippleSpeed = 1.85 } = options;
  const sunDir = vec3(0.52, 0.7, 0.35).normalize();
  const envTexture = scene.environment;
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  material.colorNode = Fn(() => {
    const p = positionWorld.xz;
    const r = p.length().max(0.0001);
    const t = time.mul(flow);

    const k1 = float(13.0 * waveScale);
    const k2 = float(23.0 * waveScale);
    const k3 = float(41.0 * waveScale);
    const phase1 = t.mul(2.4);
    const phase2 = t.mul(3.9);
    const phase3 = t.mul(6.1);

    const slope = cos(r.mul(k1).sub(phase1)).mul(k1).mul(0.03)
      .add(cos(r.mul(k2).sub(phase2)).mul(k2).mul(0.014))
      .add(cos(r.mul(k3).sub(phase3)).mul(k3).mul(0.006));

    const q = vec3(p.x.mul(4.0 * waveScale), p.y.mul(4.0 * waveScale), t.mul(0.55));
    const n0 = mx_noise_float(q);
    const nx = mx_noise_float(q.add(vec3(0.06, 0.0, 0.0)));
    const nz = mx_noise_float(q.add(vec3(0.0, 0.06, 0.0)));
    const gx = nx.sub(n0).div(0.06).mul(0.03);
    const gz = nz.sub(n0).div(0.06).mul(0.03);

    const dir = p.add(vec2(0.0001, 0.0001)).normalize();
    const slopeX = dir.x.mul(slope).add(gx).toVar();
    const slopeZ = dir.y.mul(slope).add(gz).toVar();
    const rippleFoam = float(0).toVar();

    if (impacts) {
      Loop({ start: 0, end: BOWL_IMPACT_SLOTS }, ({ i: k }) => {
        const imp = impacts.element(k).toVar();
        If(imp.w.greaterThan(0.0), () => {
          const dx = p.x.sub(imp.x).toVar();
          const dz = p.y.sub(imp.y).toVar();
          const dist = dx.mul(dx).add(dz.mul(dz)).sqrt().max(0.0001).toVar();
          const front = imp.w.mul(rippleSpeed);
          const decay = exp(imp.w.mul(-2.4));
          const band = smoothstep(front.sub(0.18), front, dist)
            .mul(float(1.0).sub(smoothstep(front, front.add(0.36), dist)));
          const amp = imp.z.mul(decay).mul(band);
          const wave = sin(dist.sub(front).mul(28.0)).mul(amp).mul(0.5);
          const nx2 = dx.div(dist);
          const nz2 = dz.div(dist);
          slopeX.assign(slopeX.add(nx2.mul(wave)));
          slopeZ.assign(slopeZ.add(nz2.mul(wave)));
          rippleFoam.assign(rippleFoam.add(amp.mul(0.85)));
        });
      });
    }

    const normal = vec3(slopeX.negate(), 1.0, slopeZ.negate()).normalize();

    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const fresnel = pow(float(1.0).sub(saturate(normal.dot(viewDir))), 4.0);

    const envCol = envTexture
      ? pmremTexture(envTexture, reflect(viewDir.negate(), normal), float(0.06)).rgb.mul(1.15)
      : vec3(0.6, 0.72, 0.84);

    const viewNormal = cameraViewMatrix.mul(vec4(normal, 0.0)).xyz;
    const behind = viewportSharedTexture(screenUV.add(viewNormal.xy.mul(0.03))).rgb;
    const body = behind.mul(vec3(0.5, 0.88, 0.98)).add(vec3(0.05, 0.13, 0.17));

    const halfVec = sunDir.add(viewDir).normalize();
    const glint = pow(saturate(normal.dot(halfVec)), 240.0).mul(2.4)
      .add(pow(saturate(normal.dot(halfVec)), 26.0).mul(0.18));

    const rimBand = smoothstep(float(radius * 0.72), float(radius * 1.02), r);
    const rimNoise = mx_noise_float(vec3(p.x.mul(10.0), p.y.mul(10.0), t.mul(1.3)));
    const rimFoam = rimBand.mul(saturate(rimNoise.mul(0.5).add(0.55))).mul(0.55);

    const centerMask = centerFoam > 0
      ? float(1.0).sub(smoothstep(float(0.03), float(centerFoam), r))
      : float(0.0);
    const centerNoise = mx_noise_float(vec3(p.x.mul(16.0), p.y.mul(16.0), t.mul(2.2)));
    const centerAmount = centerMask.mul(saturate(centerNoise.mul(0.5).add(0.6))).mul(0.5);

    const foam = rimFoam.add(centerAmount).add(rippleFoam);
    const waterColor = mix(body, envCol, fresnel)
      .add(vec3(0.9, 0.96, 1.0).mul(glint))
      .add(vec3(0.82, 0.9, 0.95).mul(foam));
    const alpha = saturate(float(0.78).add(fresnel.mul(0.22)).add(foam.mul(0.3)));

    return vec4(waterColor, alpha);
  })();

  const mesh = new Mesh(new CircleGeometry(radius, 72), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.renderOrder = 2;
  return mesh;
}

function createPool(scene) {
  const stoneMaterial = new MeshStandardMaterial({ color: 0xc0a273, roughness: 0.82, metalness: 0.04 });
  const innerStoneMaterial = new MeshStandardMaterial({ color: 0x8f7a54, roughness: 0.9 });

  const floor = new Mesh(new CircleGeometry(POOL_R + 0.1, 64), innerStoneMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.005;
  scene.add(floor);

  const wallProfile = [
    new Vector2(2.08, 0),
    new Vector2(2.36, 0),
    new Vector2(2.36, 0.13),
    new Vector2(2.31, 0.18),
    new Vector2(2.17, 0.2),
    new Vector2(2.09, 0.16),
    new Vector2(2.08, 0),
  ];
  scene.add(latheMesh(wallProfile, stoneMaterial, 96));

  const ring = new Mesh(new CircleGeometry(3.6, 64), new MeshStandardMaterial({ color: 0x35513a, roughness: 0.95 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.002;
  scene.add(ring);
}

function createFountain(scene) {
  const stoneMaterial = new MeshStandardMaterial({ color: 0xc2a273, roughness: 0.78, metalness: 0.05 });
  const darkStoneMaterial = new MeshStandardMaterial({ color: 0x9c8258, roughness: 0.85 });

  const plinth = new Mesh(new CylinderGeometry(0.68, 0.72, 0.14, 48), darkStoneMaterial);
  plinth.position.y = 0.07;
  scene.add(plinth);

  const plinthTop = new Mesh(new CylinderGeometry(0.56, 0.66, 0.1, 48), stoneMaterial);
  plinthTop.position.y = 0.18;
  scene.add(plinthTop);

  const lowerStemProfile = [
    new Vector2(0, 0.22),
    new Vector2(0.46, 0.22),
    new Vector2(0.44, 0.28),
    new Vector2(0.3, 0.32),
    new Vector2(0.36, 0.38),
    new Vector2(0.21, 0.42),
    new Vector2(0.29, 0.48),
    new Vector2(0.15, 0.51),
    new Vector2(0, 0.5),
  ];
  scene.add(latheMesh(lowerStemProfile, stoneMaterial, 48));

  const lowerBowlProfile = [
    new Vector2(0.1, 0.5),
    new Vector2(0.42, 0.52),
    new Vector2(0.8, 0.565),
    new Vector2(1.02, 0.605),
    new Vector2(1.12, 0.625),
    new Vector2(1.14, 0.6),
    new Vector2(1.06, 0.565),
    new Vector2(0.86, 0.515),
    new Vector2(0.52, 0.44),
    new Vector2(0.22, 0.36),
    new Vector2(0.12, 0.32),
    new Vector2(0.1, 0.5),
  ];
  scene.add(latheMesh(lowerBowlProfile, stoneMaterial, 96));

  const upperStemProfile = [
    new Vector2(0, 0.46),
    new Vector2(0.26, 0.46),
    new Vector2(0.26, 0.52),
    new Vector2(0.17, 0.58),
    new Vector2(0.21, 0.68),
    new Vector2(0.13, 0.74),
    new Vector2(0.17, 0.88),
    new Vector2(0.11, 0.96),
    new Vector2(0.13, 1.08),
    new Vector2(0.07, 1.12),
    new Vector2(0, 1.12),
  ];
  scene.add(latheMesh(upperStemProfile, darkStoneMaterial, 40));

  const upperBowlProfile = [
    new Vector2(0.05, 1.12),
    new Vector2(0.2, 1.14),
    new Vector2(0.4, 1.19),
    new Vector2(0.5, 1.225),
    new Vector2(0.545, 1.24),
    new Vector2(0.56, 1.215),
    new Vector2(0.48, 1.18),
    new Vector2(0.34, 1.14),
    new Vector2(0.16, 1.09),
    new Vector2(0.06, 1.07),
    new Vector2(0.05, 1.12),
  ];
  scene.add(latheMesh(upperBowlProfile, stoneMaterial, 72));

  const lowerImpacts = Array.from({ length: BOWL_IMPACT_SLOTS }, () => new Vector4(0, 0, 0, 0));
  const upperImpacts = Array.from({ length: BOWL_IMPACT_SLOTS }, () => new Vector4(0, 0, 0, 0));
  const lowerImpactNode = uniformArray(lowerImpacts, 'vec4');
  const upperImpactNode = uniformArray(upperImpacts, 'vec4');

  scene.add(createBowlWater(scene, 0.96, LOWER_SURFACE_Y, {
    flow: 1.0, centerFoam: 0.34, waveScale: 1.0, impacts: lowerImpactNode, rippleSpeed: 1.6,
  }));
  scene.add(createBowlWater(scene, 0.5, UPPER_SURFACE_Y, {
    flow: 1.7, centerFoam: 0.14, waveScale: 2.1, impacts: upperImpactNode, rippleSpeed: 0.95,
  }));

  const nozzleMaterial = new MeshStandardMaterial({ color: 0x6f7a86, roughness: 0.35, metalness: 0.55 });
  const nozzle = new Mesh(new CylinderGeometry(0.05, 0.07, 0.1, 24), nozzleMaterial);
  nozzle.position.y = NOZZLE_Y - 0.03;
  scene.add(nozzle);

  return { lowerImpacts, upperImpacts };
}
function createPlanters(scene) {
  const potProfile = [
    new Vector2(0, 0),
    new Vector2(0.17, 0),
    new Vector2(0.12, 0.08),
    new Vector2(0.16, 0.16),
    new Vector2(0.23, 0.26),
    new Vector2(0.23, 0.3),
    new Vector2(0.19, 0.3),
    new Vector2(0.13, 0.22),
    new Vector2(0.07, 0.12),
    new Vector2(0, 0.08),
  ];
  const potMaterial = new MeshStandardMaterial({ color: 0xb99a63, roughness: 0.86, metalness: 0.03 });
  const foliageMaterial = new MeshStandardMaterial({ color: 0x5d8c4a, roughness: 0.72 });
  const foliageGeometry = new IcosahedronGeometry(0.045, 0);
  const foliage = new InstancedMesh(foliageGeometry, foliageMaterial, 6 * 9);

  const angles = [0.5, 2.1, 3.6, 5.1];
  const dummy = new Object3D();
  const color = new Color();
  let index = 0;

  for (const angle of angles) {
    const x = Math.cos(angle) * POOL_R;
    const z = Math.sin(angle) * POOL_R;
    const pot = latheMesh(potProfile, potMaterial, 28);
    pot.position.set(x, 0.19, z);
    pot.rotation.y = Math.random() * Math.PI;
    scene.add(pot);

    for (let i = 0; i < 9; i += 1) {
      const spread = 0.11;
      dummy.position.set(
        x + (Math.random() - 0.5) * spread,
        0.19 + 0.3 + Math.random() * 0.1,
        z + (Math.random() - 0.5) * spread,
      );
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      dummy.scale.setScalar(0.7 + Math.random() * 0.7);
      dummy.updateMatrix();
      foliage.setMatrixAt(index, dummy.matrix);
      foliage.setColorAt(index, color.setHSL(0.26 + Math.random() * 0.1, 0.42, 0.32 + Math.random() * 0.2));
      index += 1;
    }
  }

  foliage.instanceMatrix.needsUpdate = true;
  foliage.instanceColor.needsUpdate = true;
  scene.add(foliage);
}
export default {
  id: 'fountain',
  title: '古典喷泉',
  category: '流体 · 场景',
  desc: '喷嘴向上喷出中央水柱，水到顶后向外张开落进上层石碗；上层碗沿的水再溢出、沿抛物线垂落进下层碗，下层的溢水最后洒进池中，三层水帘循环不止。',
  camera: { position: [3.1, 2.35, 3.9], target: [0, 0.72, 0] },
  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-2.05, 0, -2.05), new Vector3(2.05, 1.7, 2.05));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 30000,
    });

    sim.addFloor({ height: 0, friction: 0.35 });

    const segments = 64;
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      sim.addCapsule({
        start: new Vector3(Math.cos(a0) * POOL_R, 0.08, Math.sin(a0) * POOL_R),
        end: new Vector3(Math.cos(a1) * POOL_R, 0.08, Math.sin(a1) * POOL_R),
        radius: 0.14,
        friction: 0.3,
      });
    }

    sim.addCapsule({
      start: new Vector3(0, 0.02, 0),
      end: new Vector3(0, 0.2, 0),
      radius: 0.72,
      friction: 0.4,
    });

    sim.addCapsule({
      start: new Vector3(0, 0.2, 0),
      end: new Vector3(0, 0.5, 0),
      radius: 0.5,
      friction: 0.4,
    });

    sim.addFluid({
      box: new Box3(new Vector3(-1.95, 0.02, -1.95), new Vector3(1.95, 0.16, 1.95)),
      color: 0x3fa9e8,
      viscosity: 0.012,
      surfaceTension: 0.14,
      vorticity: 0.02,
      appearance: {
        roughness: 0.04,
        ior: 1.333,
        scattering: 0.1,
        attenuationDistance: 0.6,
      },
    });

    createPool(scene);
    const fountain = createFountain(scene);
    createPlanters(scene);

    function flightTime(y0, vy0, yLand) {
      const drop = y0 - yLand;
      return (vy0 + Math.sqrt(vy0 * vy0 + 2 * GRAVITY * drop)) / GRAVITY;
    }

    const dropY0 = new Float32Array(DROP_COUNT);
    const dropR0 = new Float32Array(DROP_COUNT);
    const dropAngle = new Float32Array(DROP_COUNT);
    const dropVy = new Float32Array(DROP_COUNT);
    const dropVh = new Float32Array(DROP_COUNT);
    const dropT = new Float32Array(DROP_COUNT);
    const dropPhase = new Float32Array(DROP_COUNT);
    const dropSize = new Float32Array(DROP_COUNT);
    const dropTarget = new Uint8Array(DROP_COUNT);
    const dropBoost = new Float32Array(DROP_COUNT);
    const microBias = () => Math.pow(Math.random(), 2.4);

    function spawnJet(i) {
      const dir = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * NOZZLE_R;
      const outward = Math.random();
      const toLower = outward < 0.28;
      const landY = toLower ? LOWER_SURFACE_Y : UPPER_SURFACE_Y;
      const landR = toLower ? 0.48 + Math.random() * 0.38 : 0.04 + Math.random() * 0.3;
      const speed = 2.7 + Math.random() * 1.05;
      const spread = 0.9 + Math.random() * 0.22;

      dropAngle[i] = dir;
      dropR0[i] = radius;
      dropY0[i] = NOZZLE_Y;
      dropVy[i] = speed;
      dropT[i] = flightTime(NOZZLE_Y, speed, landY);
      dropVh[i] = Math.max(0.02, (landR - radius) / dropT[i]) * spread;
      dropSize[i] = 0.0042 + microBias() * 0.021;
      dropTarget[i] = toLower ? 1 : 0;
    }

    function spawnUpperSpill(i) {
      const stream = i % UPPER_STREAMS;
      const jitter = (Math.random() - 0.5) * 0.16;
      dropAngle[i] = (stream / UPPER_STREAMS) * Math.PI * 2 + jitter;
      dropR0[i] = UPPER_RIM_R - 0.014 + Math.random() * 0.02;
      dropY0[i] = UPPER_RIM_Y - 0.026 + Math.random() * 0.016;
      dropVy[i] = -0.1 - Math.random() * 0.12;
      dropT[i] = flightTime(dropY0[i], dropVy[i], LOWER_SURFACE_Y + 0.01);
      dropVh[i] = (0.46 + Math.random() * 0.42 - dropR0[i]) / dropT[i];
      dropSize[i] = 0.0032 + microBias() * 0.013;
      dropTarget[i] = 1;
    }

    function spawnLowerSpill(i) {
      const stream = i % LOWER_STREAMS;
      const jitter = (Math.random() - 0.5) * 0.11;
      dropAngle[i] = (stream / LOWER_STREAMS) * Math.PI * 2 + jitter;
      dropR0[i] = LOWER_RIM_R - 0.02 + Math.random() * 0.026;
      dropY0[i] = LOWER_RIM_Y - 0.026 + Math.random() * 0.016;
      dropVy[i] = -0.06 - Math.random() * 0.1;
      dropT[i] = flightTime(dropY0[i], dropVy[i], POOL_SURFACE_Y);
      dropVh[i] = (1.02 + Math.random() * 0.78 - dropR0[i]) / dropT[i];
      dropSize[i] = 0.0036 + microBias() * 0.015;
      dropTarget[i] = 2;
    }

    const splashSeeds = [];

    function spawnSplash(i) {
      const seed = splashSeeds.length > 0 ? splashSeeds.pop() : null;
      const strength = seed ? seed.s : 0.35;
      const angle = seed ? seed.a : Math.random() * Math.PI * 2;
      const r = seed ? seed.r : 1.02 + Math.random() * 0.82;
      const vy = 0.55 + Math.random() * (0.55 + strength * 1.15);

      dropAngle[i] = angle;
      dropR0[i] = r;
      dropY0[i] = POOL_SURFACE_Y - 0.01;
      dropVy[i] = vy;
      dropVh[i] = (0.08 + Math.random() * (0.26 + strength * 0.34)) * (r > 1.62 ? 0.35 : 1.0);
      dropT[i] = flightTime(dropY0[i], vy, POOL_SURFACE_Y);
      dropSize[i] = 0.0018 + microBias() * 0.0085;
      dropTarget[i] = 3;
    }

    function spawn(i) {
      if (i < JET_COUNT) spawnJet(i);
      else if (i < JET_COUNT + UPPER_SPILL_COUNT) spawnUpperSpill(i);
      else if (i < JET_COUNT + UPPER_SPILL_COUNT + LOWER_SPILL_COUNT) spawnLowerSpill(i);
      else spawnSplash(i);
      dropBoost[i] = Math.min(1.7, Math.max(0.34, 0.012 / dropSize[i]));
    }

    for (let i = 0; i < DROP_COUNT; i += 1) {
      spawn(i);
      dropPhase[i] = Math.random();
    }

    const impacts = instancedArray(IMPACT_SLOTS, 'vec4');
    const impactQueue = [];
    const activeImpacts = [];

    function pushBowlImpact(list, x, z, strength) {
      let slot = null;
      for (const entry of list) {
        if (entry.w === 0) {
          slot = entry;
          break;
        }
      }
      if (slot === null) {
        slot = list[0];
        for (const entry of list) {
          if (entry.w > slot.w) slot = entry;
        }
      }
      slot.set(x, z, strength, 0.001);
    }

    function updateBowlImpacts(dt) {
      for (const list of [fountain.lowerImpacts, fountain.upperImpacts]) {
        for (const entry of list) {
          if (entry.w > 0) {
            entry.w += dt;
            if (entry.w > BOWL_RIPPLE_LIFE) entry.w = 0;
          }
        }
      }
    }

    let splashKernel = null;
    let prepared = false;

    async function prepare() {
      await sim.start();
      const particles = sim.particleSystem;
      splashKernel = Fn(() => {
        const i = instanceIndex;
        If(particles.invMass.element(i).greaterThan(0), () => {
          const p = particles.positions.element(i).xyz.toVar();
          If(p.y.greaterThan(0.1), () => {
            const v = particles.velocities.element(i).toVar();
            Loop({ start: 0, end: IMPACT_SLOTS }, ({ i: k }) => {
              const imp = impacts.element(k).toVar();
              If(imp.z.greaterThan(0.001), () => {
                const dx = p.x.sub(imp.x).toVar();
                const dz = p.z.sub(imp.y).toVar();
                const d2 = dx.mul(dx).add(dz.mul(dz)).toVar();
                const rr = imp.w.mul(imp.w).toVar();
                If(d2.lessThan(rr), () => {
                  const falloff = float(1).sub(d2.div(rr)).toVar();
                  const push = imp.z.mul(falloff).mul(falloff).toVar();
                  v.assign(vec4(v.x, v.y.sub(push), v.z, 0));
                });
              });
            });
            particles.velocities.element(i).assign(v);
          });
        });
      })()
        .compute(particles.capacity)
        .setName('fountain.splash');
      prepared = true;
    }

    function updateImpacts(dt) {
      for (let k = activeImpacts.length - 1; k >= 0; k -= 1) {
        activeImpacts[k].life -= dt;
        if (activeImpacts[k].life <= 0) activeImpacts.splice(k, 1);
      }
      while (activeImpacts.length < IMPACT_SLOTS && impactQueue.length > 0) {
        const entry = impactQueue.pop();
        activeImpacts.push({
          x: entry[0],
          z: entry[1],
          strength: 0.75,
          radius: 0.22,
          life: 0.13,
          duration: 0.13,
        });
      }
      impactQueue.length = 0;

      const array = impacts.value.array;
      array.fill(0);
      for (let k = 0; k < activeImpacts.length && k < IMPACT_SLOTS; k += 1) {
        const entry = activeImpacts[k];
        array[k * 4] = entry.x;
        array[k * 4 + 1] = entry.z;
        array[k * 4 + 2] = entry.strength * (entry.life / entry.duration);
        array[k * 4 + 3] = entry.radius;
      }
      impacts.value.needsUpdate = true;
    }

    const dropletMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });

    dropletMaterial.colorNode = Fn(() => {
      const d = uv().sub(vec2(0.5, 0.5)).mul(2.0);
      const r2 = d.dot(d);
      const nz = float(1.0).sub(r2).max(0.0).sqrt();
      const n = vec3(d.x, d.y, nz).normalize();

      const lightDir = vec3(-0.42, 0.6, 0.68).normalize();
      const halfVec = lightDir.add(vec3(0.0, 0.0, 1.0)).normalize();
      const spec = pow(saturate(n.dot(halfVec)), 110.0).mul(3.4)
        .add(pow(saturate(n.dot(halfVec)), 14.0).mul(0.28));

      const rim = pow(float(1.0).sub(nz), 2.2);
      const edge = float(1.0).sub(smoothstep(float(0.9), float(1.0), r2));

      const refracted = viewportSharedTexture(screenUV.add(n.xy.mul(0.0026))).rgb;
      const boost = attribute('aBoost', 'float');

      const alpha = saturate(edge.mul(boost.mul(float(0.13).add(rim.mul(0.5))).add(spec.mul(0.9))));
      const col = refracted.mul(vec3(0.88, 0.96, 1.0))
        .add(vec3(0.74, 0.87, 0.97).mul(rim.mul(0.42)))
        .add(vec3(1.0, 1.0, 1.0).mul(spec));

      return vec4(col, alpha);
    })();

    const dropletGeometry = new PlaneGeometry(1, 1);
    const boostAttribute = new InstancedBufferAttribute(dropBoost, 1);
    boostAttribute.setUsage(DynamicDrawUsage);
    dropletGeometry.setAttribute('aBoost', boostAttribute);
    const droplets = new InstancedMesh(dropletGeometry, dropletMaterial, DROP_COUNT);
    droplets.instanceMatrix.setUsage(DynamicDrawUsage);
    droplets.frustumCulled = false;
    droplets.renderOrder = 8;
    scene.add(droplets);

    const elements = droplets.instanceMatrix.array;

    return {
      async update(dt) {
        if (!prepared) await prepare();

        for (let i = 0; i < DROP_COUNT; i += 1) {
          dropPhase[i] += dt / dropT[i];
          if (dropPhase[i] >= 1) {
            dropPhase[i] -= 1;
            const target = dropTarget[i];
            if (target < 3) {
              const a = dropAngle[i];
              const r = dropR0[i] + dropVh[i] * dropT[i];
              const hx = Math.cos(a) * r;
              const hz = Math.sin(a) * r;
              if (target === 0) {
                pushBowlImpact(fountain.upperImpacts, hx, hz, 0.5);
              } else if (target === 1) {
                pushBowlImpact(fountain.lowerImpacts, hx, hz, 0.62);
              } else {
                if (impactQueue.length < 40) impactQueue.push([hx, hz]);
                if (splashSeeds.length < 240) {
                  splashSeeds.push({ r: Math.hypot(hx, hz), a: Math.atan2(hz, hx), s: 0.75 });
                }
              }
            }
            spawn(i);
          }
        }

        updateBowlImpacts(dt);

        const q = camera.quaternion;
        const qx = q.x;
        const qy = q.y;
        const qz = q.z;
        const qw = q.w;
        const r00 = 1 - 2 * (qy * qy + qz * qz);
        const r01 = 2 * (qx * qy - qw * qz);
        const r10 = 2 * (qx * qy + qw * qz);
        const r11 = 1 - 2 * (qx * qx + qz * qz);
        const r20 = 2 * (qx * qz - qw * qy);
        const r21 = 2 * (qy * qz + qw * qx);

        for (let i = 0; i < DROP_COUNT; i += 1) {
          const t = dropPhase[i] * dropT[i];
          const y = dropY0[i] + dropVy[i] * t - 0.5 * GRAVITY * t * t;
          const radial = dropR0[i] + dropVh[i] * t;
          const a = dropAngle[i];
          const x = Math.cos(a) * radial;
          const z = Math.sin(a) * radial;

          const vy = dropVy[i] - GRAVITY * t;
          const vh = dropVh[i];
          const vx = Math.cos(a) * vh;
          const vz = Math.sin(a) * vh;

          const px = vx * r00 + vy * r10 + vz * r20;
          const py = vx * r01 + vy * r11 + vz * r21;
          const len = Math.sqrt(px * px + py * py) || 1;
          const ux = (r00 * px + r01 * py) / len;
          const uy = (r10 * px + r11 * py) / len;
          const uz = (r20 * px + r21 * py) / len;
          const wx = (r01 * px - r00 * py) / len;
          const wy = (r11 * px - r10 * py) / len;
          const wz = (r21 * px - r20 * py) / len;
          const cx = wy * uz - wz * uy;
          const cy = wz * ux - wx * uz;
          const cz = wx * uy - wy * ux;

          const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
          const stretch = 1 + Math.min(0.26, speed * 0.032);
          const s = dropSize[i];
          const st = s * stretch;
          const o = i * 16;
          elements[o] = wx * s;
          elements[o + 1] = wy * s;
          elements[o + 2] = wz * s;
          elements[o + 3] = 0;
          elements[o + 4] = ux * st;
          elements[o + 5] = uy * st;
          elements[o + 6] = uz * st;
          elements[o + 7] = 0;
          elements[o + 8] = cx * s;
          elements[o + 9] = cy * s;
          elements[o + 10] = cz * s;
          elements[o + 11] = 0;
          elements[o + 12] = x;
          elements[o + 13] = y;
          elements[o + 14] = z;
          elements[o + 15] = 1;
        }

        droplets.instanceMatrix.needsUpdate = true;
        boostAttribute.needsUpdate = true;

        updateImpacts(dt);
        await renderer.computeAsync([splashKernel]);
        await sim.step(dt);
      },
      info: () => `${sim.particleCount} 池水粒子 · ${DROP_COUNT} 水珠`,
      dispose() {
        sim.dispose();
        scene.remove(droplets);
        dropletGeometry.dispose();
        dropletMaterial.dispose();
      },
    };
  },
};