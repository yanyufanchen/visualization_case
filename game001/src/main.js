import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { createEngine } from './engine.js';
import { loadGarden } from './world/loader.js';
import { createDragon } from './entities/dragon.js';
import { createSwordsman } from './entities/swordsman.js';
import { createCombat } from './gameplay/combat.js';
import { createCodex } from './ui/codex.js';
import { loadDetailTextures, dressPark } from './world/materials.js';
import { plantTrees } from './world/foliage.js';
import { buildTerrain, plantGrass } from './world/terrain.js';
import { buildWater } from './world/water.js';
import { buildLandscape } from './world/landscape.js';
import { batchStatic } from './world/batch.js';
import { RenderPipeline } from 'three/webgpu';
import { pass, mrt, output, emissive, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

const MODEL_URLS = ['model/park.gz'];
const SKY_HDR_URL = 'env/sky.hdr';

const view = document.getElementById('view');
const bar = document.getElementById('bar');
const loadingText = document.getElementById('loadingText');
const busy = document.getElementById('busy');
const statusEl = document.getElementById('status');
const hint = document.getElementById('hint');
const mini = document.getElementById('mini');
const miniCtx = mini.getContext('2d');
const parkMap = document.getElementById('parkMap');
const atlas = document.getElementById('atlas');
const actView = document.getElementById('actView');
const actUp = document.getElementById('actUp');
const actDown = document.getElementById('actDown');
const timeSlider = document.getElementById('timeSlider');
const timeLabel = document.getElementById('timeLabel');
const weatherLabel = document.getElementById('weatherLabel');
const bearingCanvas = document.getElementById('bearing');
const bearingCtx = bearingCanvas.getContext('2d');
const bearingText = document.getElementById('bearingText');
const plateSpot = document.getElementById('plateSpot');
const plateCoord = document.getElementById('plateCoord');
const plateMode = document.getElementById('plateMode');
const spotListEl = document.getElementById('spotList');
const miniNeedle = document.getElementById('miniNeedle');
const fovRange = document.getElementById('fovRange');
const combatHud = document.getElementById('combatHud');
const skillBar = document.getElementById('skillBar');

/* 渲染器、尺寸缓存、阴影刷新、纹理上限全部由 engine 收口：
 * WebGPU 可用就走 WebGPU 后端，不可用时 WebGPURenderer 自动回退 WebGL 2。
 * 地址栏带 ?backend=webgl 可强制走 WebGL 2，驱动异常时用来对比排查 */
const engine = createEngine({
  antialias: true,
  clearColor: 0x000000,
  clearAlpha: 1,
  forceWebGL: new URLSearchParams(location.search).get('backend') === 'webgl'
});
const renderer = engine.renderer;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
view.appendChild(engine.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8fa7b8, 493, 1210);
scene.backgroundIntensity = 1.62;
scene.backgroundRotation.y = 1.15;

const camera = new THREE.PerspectiveCamera(37, 1, 0.12, 8500);
camera.rotation.order = 'YXZ';
camera.position.set(660, 34, 26);

/* 后处理管线与图鉴（codex.js）用同一套：
 * 场景 → MRT(output / emissive) → 辉光 → 色调映射 + sRGB → FXAA。
 * 辉光只吃 emissive 通道：剑体自发光、龙眼、火体这些会「溢」，
 * 受光的墙面 / 衣服 / 天空根本不进这条通道，所以亮部不会被糊成白团。
 * outputColorTransform 关掉，色调映射与 sRGB 交给 renderOutput，
 * FXAA 拿到的才是按屏幕像素压暗后的画面 */
const BLOOM_STRENGTH = 0.62; // 辉光强度，与 codex.js 对齐

const scenePass = pass(scene, camera);
scenePass.setMRT(mrt({ output, emissive }));
const glowPass = bloom(scenePass.getTextureNode('emissive'), BLOOM_STRENGTH);
const pipeline = new RenderPipeline(renderer);
pipeline.outputColorTransform = false;
pipeline.outputNode = fxaa(renderOutput(scenePass.getTextureNode().add(glowPass)));

const NO_SHADOW_CAST = ['earth', 'water', 'road'];
const SHADOW_MIN_SPAN = 25;
const SHADOW_MAX_SPAN = 1450;
const SHADOW_SPAN_RATIO = 0.76;
const SHADOW_TARGET_DISTANCE = 560;
const sun = new THREE.DirectionalLight(0xffe1ba, 4.23);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(Math.min(engine.maxTextureSize, 2048));
sun.shadow.bias = -0.000049;
sun.shadow.normalBias = 0.066;
scene.add(sun);
scene.add(sun.target);
/* 阴影图不再逐帧重绘，改由 refreshShadow() 在光源/范围变化时显式标脏 */
engine.registerShadowLight(sun);

const hemi = new THREE.HemisphereLight(0xd8edff, 0xd8c4ac, 1.72);
scene.add(hemi);

const sunDir = new THREE.Vector3(0, 1, 0);
const moonDir = new THREE.Vector3(0, -1, 0);
const sunDirPrev = new THREE.Vector3(0, 1, 0);
const casterList = [];

const dragon = createDragon();
dragon.group.visible = false;
scene.add(dragon.group);

let parkFx = null;
let foliage = null;
let terrain = null;
let grass = null;
let combat = null;
let water = null;
let landscape = null;
let batch = null;

/* 资源库的角色本身约 1.86 米（原 rider 约 1.75 米），
 * 缩放 1.2 让入园漫游时的身高与第三人称机位（地面 +2.62）保持原观感 */
const walker = createSwordsman();
walker.group.scale.setScalar(1.2);
walker.group.visible = false;
scene.add(walker.group);
/* 接触阴影挂在场景根节点上：它要贴在世界坐标的地面上，
 * 挂在 walker.group 下面会跟着角色的缩放与朝向一起歪 */
scene.add(walker.shadowRoot);
walker.shadowRoot.visible = false;

function shadowSpan() {
  return Math.min(SHADOW_MAX_SPAN, Math.max(SHADOW_MIN_SPAN, SHADOW_TARGET_DISTANCE * SHADOW_SPAN_RATIO));
}

function refreshShadow(force) {
  const span = shadowSpan();
  const turned = sunDirPrev.distanceToSquared(sunDir) > 0.000076;
  const resized = Math.abs(sun.shadow.camera.right - span) > span * 0.12;
  const moved = sun.target.position.distanceToSquared(camera.position) > span * span * 0.04;
  if (!force && !turned && !resized && !moved) return;
  sunDirPrev.copy(sunDir);
  sun.position.copy(camera.position).addScaledVector(sunDir, span * 1.75);
  sun.target.position.copy(camera.position);
  sun.shadow.camera.left = -span;
  sun.shadow.camera.right = span;
  sun.shadow.camera.top = span;
  sun.shadow.camera.bottom = -span;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = span * 4.8;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = Math.max(0.009, span * 0.0003, Math.min(0.052, (2.7 * span) / sun.shadow.mapSize.x));
  const cull = span * 1.7;
  for (const caster of casterList) {
    const reach = caster.sphere.radius + cull;
    caster.object.castShadow = caster.sphere.center.distanceToSquared(camera.position) < reach * reach;
  }
  engine.refreshShadows();
}

new HDRLoader().load(SKY_HDR_URL, (texture) => {
  texture.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = texture;
  scene.background = texture;
  refreshShadow(true);
});

const TIME_COLORS = {
  sunDusk: new THREE.Color(0xff8141),
  sunWarm: new THREE.Color(0xffb872),
  sunNoon: new THREE.Color(0xfff3e4),
  sunMoon: new THREE.Color(0xb3d9ff),
  skyBase: new THREE.Color(0xc5cff1),
  skyDay: new THREE.Color(0xcde6ff),
  skyNight: new THREE.Color(0x7fa9eb),
  groundNight: new THREE.Color(0x91a1c6),
  fogNight: new THREE.Color().setRGB(0.014, 0.036, 0.073),
  hazeNight: new THREE.Color().setRGB(0.008, 0.021, 0.046)
};
const groundDay = hemi.groundColor.clone();
const fogColor = new THREE.Color();
const hazeColor = new THREE.Color();
const sunColor = new THREE.Color(0xfff3e4);
const VIEW_DISTANCE = 560;

const state = {
  minute: 720,
  mode: 'air',
  weather: 'clear',
  yaw: 0,
  pitch: -0.09,
  baseFov: 37,
  spots: [],
  moving: false,
  walkYaw: 0,
  walkGroundY: null,
  /* 第三人称漫游：角色是世界主体，相机挂在角色身后跟随。
   * walkPos 是角色脚底坐标，walkY 是脚底高度，vy 是竖直速度，
   * jumps 记录已经用掉几段跳（0 落地 / 1 一段 / 2 二段） */
  walkPos: new THREE.Vector3(),
  walkY: 0,
  vy: 0,
  grounded: true,
  jumps: 0,
  walkReady: false,
  spawn: new THREE.Vector3(660, 34, 26)
};

/* 每帧要用的方向 / 落点向量统一预分配：
 * 逐帧 new Vector3 会给 GC 持续制造垃圾，长跑时容易攒出一次掉帧 */
const camForward = new THREE.Vector3();
const camRight = new THREE.Vector3();
const camMove = new THREE.Vector3();
const camAnchor = new THREE.Vector3();
const camDirTmp = new THREE.Vector3();

function smoothstep(x, a, b) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}



function applyTime(minute) {
  state.minute = ((minute % 1440) + 1440) % 1440;
  const angle = ((state.minute / 60) - 12) * Math.PI / 12;
  const cy = Math.cos(angle);
  const sy = Math.sin(angle);
  const height = 0.7660444431 * cy;
  const night = 1 - smoothstep(height, -0.1983, 0.1);
  const day = smoothstep(height, 0.04, 0.69);
  const dusk = smoothstep(height, -0.19, 0.026) * (1 - smoothstep(height, 0.08, 0.52));
  const moon = 1 - smoothstep(height, -0.122, -0.022);

  sunDir.set(-sy, height, 0.6427876097 * cy);
  moonDir.copy(sunDir).negate();
  sunDir.lerp(moonDir, moon);
  sunDir.y = Math.max(0.156, sunDir.y) + 2.4 * moon * (1 - moon);
  sunDir.normalize();

  sunColor.copy(TIME_COLORS.sunDusk)
    .lerp(TIME_COLORS.sunWarm, smoothstep(height, 0, 0.13))
    .lerp(TIME_COLORS.sunNoon, day)
    .lerp(TIME_COLORS.sunMoon, moon);
  sun.color.copy(sunColor);
  const rise = smoothstep(height, -0.023, 0.112);
  sun.intensity = (6.14 - 1.89 * day) * rise + 0.68 * smoothstep(-height, 0.116, 0.46);

  const fill = (1.07 + 0.79 * day) * (1 - night) + 0.46 * night;
  hemi.color.copy(TIME_COLORS.skyBase)
    .lerp(TIME_COLORS.skyDay, smoothstep(height, 0.06, 0.48))
    .lerp(TIME_COLORS.skyNight, night);
  hemi.groundColor.copy(groundDay).lerp(TIME_COLORS.groundNight, night);
  hemi.intensity = fill * 0.52;
  scene.environmentIntensity = fill * 0.243 * (1 - night * 0.69);
  scene.backgroundIntensity = fill * (1 - night * 0.91);
  scene.environmentRotation.y = scene.backgroundRotation.y = angle + 0.33;

  fogColor.setRGB(0.257 + day * 0.125, 0.315 + day * 0.177, 0.342 + day * 0.215);
  fogColor.r += 0.085 * dusk;
  fogColor.b -= 0.042 * dusk;
  fogColor.lerp(TIME_COLORS.fogNight, night);
  hazeColor.setRGB(0.135 + day * 0.079, 0.18 + day * 0.103, 0.213 + day * 0.126);
  hazeColor.lerp(TIME_COLORS.hazeNight, night);
  applyFog();
  refreshShadow(true);
  if (timeSlider) timeSlider.value = String(state.minute);
  syncTimeLabel();
}

let aerial = 0;
let aerialTarget = 0;

function updateAerial(dt) {
  const target = state.mode === 'air' ? 1 : smoothstep(camera.position.y, 4, 27);
  if (target === aerialTarget && Math.abs(aerial - target) < 0.002) return;
  aerialTarget = target;
  aerial += (target - aerial) * Math.min(1, dt * 6);
  if (Math.abs(aerial - target) < 0.004) aerial = target;
  applyFog();
}

function applyFog() {
  let near = VIEW_DISTANCE < 560 ? VIEW_DISTANCE * 0.88 : VIEW_DISTANCE * 0.95;
  let far = near + Math.max(272, VIEW_DISTANCE * 1.28);
  /* 飞行视角把雾拉远：园外 TerrainGenerator 的山峦要看得见，
   * 走路时（哪怕站在高处）仍保持原来的薄雾观感 */
  far += aerial * ((state.mode === 'air' ? 2400 : 916) - far);
  near += aerial * (42 + camera.position.y * 0.45 - near);
  const color = fogColor.clone().lerp(hazeColor, aerial);
  if (state.weather === 'rain') {
    scene.fog.near = near * 0.42;
    scene.fog.far = far * 0.46;
    scene.fog.color.copy(color).multiplyScalar(0.82);
  } else if (state.weather === 'snow') {
    scene.fog.near = near * 0.62;
    scene.fog.far = far * 0.66;
    scene.fog.color.copy(color).multiplyScalar(0.94);
  } else {
    scene.fog.near = near;
    scene.fog.far = far;
    scene.fog.color.copy(color);
  }
  updateProjection();
}

function updateProjection() {
  if (state.mode === 'air') {
    camera.near = 0.067 + 0.35 * smoothstep(camera.position.y, 5, 27);
  } else {
    camera.near = Math.max(0.108, VIEW_DISTANCE / 390);
  }
  camera.far = Math.max(3400, VIEW_DISTANCE + 3000);
  camera.updateProjectionMatrix();
}

const RAIN_COUNT = 9000;
const weatherPositions = new Float32Array(RAIN_COUNT * 3);
const weatherGeometry = new THREE.BufferGeometry();
weatherGeometry.setAttribute('position', new THREE.BufferAttribute(weatherPositions, 3));
const weatherMaterial = new THREE.PointsMaterial({
  color: 0xc6d8e4, size: 0.08, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true
});
const weatherPoints = new THREE.Points(weatherGeometry, weatherMaterial);
weatherPoints.frustumCulled = false;
scene.add(weatherPoints);

function seedWeather() {
  for (let i = 0; i < RAIN_COUNT; i++) {
    weatherPositions[i * 3] = camera.position.x + (Math.random() - 0.5) * 90;
    weatherPositions[i * 3 + 1] = camera.position.y + (Math.random() - 0.5) * 60;
    weatherPositions[i * 3 + 2] = camera.position.z + (Math.random() - 0.5) * 90;
  }
  weatherGeometry.attributes.position.needsUpdate = true;
}

function setWeather(mode) {
  state.weather = mode;
  seedWeather();
  if (mode === 'rain') {
    weatherMaterial.color.setHex(0xc2d6e2);
    weatherMaterial.size = 0.075;
    weatherMaterial.opacity = 0.55;
  } else if (mode === 'snow') {
    weatherMaterial.color.setHex(0xffffff);
    weatherMaterial.size = 0.17;
    weatherMaterial.opacity = 0.85;
  } else {
    weatherMaterial.opacity = 0;
  }
  applyTime(state.minute);
  weatherLabel.textContent = WEATHER_TEXT[mode];
  for (const button of skyButtons) button.classList.toggle('on', button.dataset.sky === mode);
  refreshShadow(true);
}

function updateWeather(dt) {
  if (state.weather === 'clear' || !weatherMaterial.opacity) return;
  const rain = state.weather === 'rain';
  const fall = rain ? 34 : 3.4;
  const drift = rain ? 5 : 1.6;
  const cam = camera.position;
  for (let i = 0; i < RAIN_COUNT; i++) {
    const ix = i * 3;
    weatherPositions[ix + 1] -= fall * dt;
    weatherPositions[ix] += drift * dt;
    weatherPositions[ix + 2] += drift * 0.4 * dt;
    if (weatherPositions[ix + 1] < cam.y - 26
      || Math.abs(weatherPositions[ix] - cam.x) > 48
      || Math.abs(weatherPositions[ix + 2] - cam.z) > 48) {
      weatherPositions[ix] = cam.x + (Math.random() - 0.5) * 84;
      weatherPositions[ix + 1] = cam.y + 20 + Math.random() * 26;
      weatherPositions[ix + 2] = cam.z + (Math.random() - 0.5) * 84;
    }
  }
  weatherGeometry.attributes.position.needsUpdate = true;
}

const keyState = new Set();
/* Timer 取代了已废弃的 Clock：内部按毫秒累积，getDelta/getElapsed 输出秒。
 * connect(document) 接上 Page Visibility，切后台时 delta 归零，
 * 避免回到前台时出现一个巨大的时间跳变。 */
const timer = new THREE.Timer();
timer.connect(document);

/* 第三人称漫游参数：相机吊在角色身后 camDist 处，看向角色胸口；
 * 走 / 跑速度、可直接迈上的台阶高度、重力与两段跳初速。
 * 一段跳约 2.5 米，二段跳再抬约 2.2 米，连续两次空格才够上矮屋顶 */
const WALK = {
  camDist: 5.6,
  camLook: 1.45,
  walkSpeed: 2.9,
  runSpeed: 6.4,
  step: 0.55,
  airStep: 0.3,
  gravity: 22,
  jump: 10.6,
  jump2: 9.8,
};

function camDirOf(yaw, pitch, out = new THREE.Vector3()) {
  const c = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
}

/** 把相机瞬时摆到角色背后（切模式或初始化时用，避免第一帧从旧位置飞过来） */
function snapCamera() {
  const dir = camDirOf(state.yaw, state.pitch, camDirTmp);
  const anchor = camAnchor.set(state.walkPos.x, state.walkY + WALK.camLook, state.walkPos.z);
  camera.position.copy(anchor).addScaledVector(dir, -WALK.camDist);
  camera.rotation.set(state.pitch, state.yaw, 0);
}

/** 把角色放到指定落点：脚底取该点地面高度，竖直速度与跳跃段数清零 */
function placeWalker(x, z, yaw) {
  const g = terrain ? terrain.groundAt(x, z) : null;
  state.walkPos.set(x, 0, z);
  state.walkY = g === null ? 0 : g;
  state.walkYaw = yaw;
  state.walkGroundY = state.walkY;
  state.vy = 0;
  state.grounded = true;
  state.jumps = 0;
  state.walkReady = true;
  walker.group.position.set(x, state.walkY, z);
  walker.group.rotation.y = yaw;
  snapCamera();
}

/** 试探一步：返回该点可站高度，null 表示走不过去（墙、深水或地图外）。
 * 水面判定放在取到表面之后：拱桥桥面本身就架在水上，
 * 只要脚下表面高出水面（或水很浅可以涉水），就不该被当成深水挡住 */
function walkProbe(x, z, step) {
  if (!terrain) return 0;
  const floor = terrain.standAt(x, z, state.walkY, step);
  if (floor === null) return null;
  const water = terrain.waterAt(x, z);
  if (water > -1e8 && water - floor > 0.28) return null;
  return floor;
}

/** 落地后跟随地面高度：往下掉得多就交给重力，往上迈就直接抬脚 */
function applyFloor(floor) {
  if (floor === null || !state.grounded) return;
  if (floor < state.walkY - 0.06) {
    state.grounded = false;
    state.vy = 0;
    return;
  }
  state.walkY = floor;
}

function jump() {
  if (state.mode !== 'walk') return;
  if (state.grounded) {
    state.vy = WALK.jump;
    state.grounded = false;
    state.jumps = 1;
    return;
  }
  if (state.jumps < 2) {
    /* 连续第二次空格：在空中再给一次冲量，比单跳多抬一截 */
    state.vy = WALK.jump2;
    state.jumps = 2;
  }
}

function walkUpdate(dt, move, fast) {
  if (!state.walkReady) placeWalker(camera.position.x, camera.position.z, state.yaw);

  const speed = fast ? WALK.runSpeed : WALK.walkSpeed;
  const pos = state.walkPos;
  const step = state.grounded ? WALK.step : WALK.airStep;

  if (state.moving) {
    move.y = 0;
    move.normalize();
    const nx = pos.x + move.x * speed * dt;
    const nz = pos.z + move.z * speed * dt;
    /* 整体走不通时按轴分别试，沿建筑边缘滑过去而不是卡住 */
    const whole = walkProbe(nx, nz, step);
    if (whole !== null) {
      pos.x = nx;
      pos.z = nz;
      applyFloor(whole);
    } else {
      const alongX = walkProbe(nx, pos.z, step);
      const alongZ = walkProbe(pos.x, nz, step);
      if (alongX !== null) {
        pos.x = nx;
        applyFloor(alongX);
      }
      if (alongZ !== null) {
        pos.z = nz;
        applyFloor(alongZ);
      }
    }
    const target = Math.atan2(-move.x, -move.z);
    let delta = target - state.walkYaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    state.walkYaw += delta * Math.min(1, dt * 11);
  }

  /* 竖直方向：空中按重力积分，落地时吸附到「上一帧脚高以下」的最高表面。
   * 上限取上一帧脚高，高速下落也不会一帧穿过屋顶直接掉回地面 */
  if (!state.grounded) {
    const prevY = state.walkY;
    state.vy -= WALK.gravity * dt;
    state.walkY += state.vy * dt;
    const floor = terrain ? terrain.standAt(pos.x, pos.z, prevY + 0.06, 0.06) : 0;
    const base = floor === null ? 0 : floor;
    if (state.vy <= 0 && state.walkY <= base) {
      state.walkY = base;
      state.vy = 0;
      state.grounded = true;
      state.jumps = 0;
    }
  }

  state.walkGroundY = state.walkY;
  walker.group.position.set(pos.x, state.walkY, pos.z);
  walker.group.rotation.y = state.walkYaw;
  walker.update(timer.getElapsed(), state.moving, fast ? 1.8 : 1, fast);

  /* 相机跟随：水平位置直接贴住角色（转身不拖影），竖直方向平滑一下，
   * 跳跃时画面才不会跟着一起上下弹；再钳一次地面，防止镜头钻进地形 */
  const dir = camDirOf(state.yaw, state.pitch, camDirTmp);
  const anchor = camAnchor.set(pos.x, state.walkY + WALK.camLook, pos.z);
  camera.position.x = anchor.x - dir.x * WALK.camDist;
  camera.position.z = anchor.z - dir.z * WALK.camDist;
  const wantY = anchor.y - dir.y * WALK.camDist;
  camera.position.y += (wantY - camera.position.y) * Math.min(1, dt * 9);
  if (terrain) {
    const g = terrain.groundAt(camera.position.x, camera.position.z);
    if (g !== null) camera.position.y = Math.max(camera.position.y, g + 0.6);
  }
  camera.rotation.set(state.pitch, state.yaw, 0);

  if (combat && combat.player.shake > 0.004) {
    const s = combat.player.shake;
    camera.position.x += (Math.random() - 0.5) * s * 0.42;
    camera.position.y += (Math.random() - 0.5) * s * 0.3;
    camera.position.z += (Math.random() - 0.5) * s * 0.42;
    camera.rotation.z = (Math.random() - 0.5) * s * 0.16;
  }
}

function updateCamera(dt) {
  const air = state.mode === 'air';
  const forward = camForward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const right = camRight.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const move = camMove.set(0, 0, 0);
  if (keyState.has('KeyW') || keyState.has('ArrowUp')) move.add(forward);
  if (keyState.has('KeyS') || keyState.has('ArrowDown')) move.sub(forward);
  if (keyState.has('KeyD') || keyState.has('ArrowRight')) move.add(right);
  if (keyState.has('KeyA') || keyState.has('ArrowLeft')) move.sub(right);
  state.moving = move.lengthSq() > 0;

  const fast = keyState.has('ShiftLeft') || keyState.has('ShiftRight');

  if (air) {
    const speed = fast ? 96 : 32;
    if (state.moving) {
      move.y = Math.sin(state.pitch);
      move.normalize();
      camera.position.addScaledVector(move, speed * dt);
    }
    if (keyState.has('Space')) camera.position.y += speed * 0.5 * dt;
    if (keyState.has('KeyC')) camera.position.y -= speed * 0.5 * dt;
    camera.position.y = Math.max(7, camera.position.y);
    camera.rotation.set(state.pitch, state.yaw, 0);
    return;
  }

  walkUpdate(dt, move, fast);
}

let dragPointer = null;
let lastX = 0;
let lastY = 0;
let dragDist = 0;

renderer.domElement.addEventListener('pointerdown', (event) => {
  dragPointer = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
  dragDist = 0;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', (event) => {
  if (event.pointerId !== dragPointer) return;
  dragDist += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY);
  state.yaw -= (event.clientX - lastX) * 0.0017;
  /* 漫游时相机挂在角色身后，仰角放宽会直接钻到地平面以下，
   * 因此按模式给不同的俯仰区间 */
  const lo = state.mode === 'walk' ? -1.05 : -1.35;
  const hi = state.mode === 'walk' ? 0.42 : 1.2;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch - (event.clientY - lastY) * 0.0015));
  lastX = event.clientX;
  lastY = event.clientY;
});
const endDrag = (event) => {
  if (event.pointerId !== dragPointer) return;
  dragPointer = null;
  if (dragDist < 8 && state.mode === 'walk' && combat) combat.attack('slash');
};
renderer.domElement.addEventListener('pointerup', endDrag);
renderer.domElement.addEventListener('pointercancel', endDrag);

function showStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.add('show');
  clearTimeout(showStatus.timer);
  showStatus.timer = setTimeout(() => statusEl.classList.remove('show'), 1800);
}

const timeButtons = [...document.querySelectorAll('#timeRow button')];
const skyButtons = [...document.querySelectorAll('#skyRow button')];
const spotSelect = document.getElementById('spot');
const modeButton = document.getElementById('mode');

for (const button of timeButtons) {
  button.addEventListener('click', () => {
    applyTime(Number(button.dataset.minute));
    for (const other of timeButtons) other.classList.toggle('on', other === button);
    showStatus(button.textContent.trim());
  });
}
for (const button of skyButtons) {
  button.addEventListener('click', () => setWeather(button.dataset.sky));
}

function syncMode() {
  const air = state.mode === 'air';
  modeButton.textContent = air ? '御龙飞行' : '入园漫游';
  modeButton.classList.toggle('on', air);
  dragon.group.visible = air;
  walker.group.visible = !air;
  /* 阴影独立挂在场景根上，不会跟着 group.visible 一起隐藏，这里显式同步 */
  walker.shadowRoot.visible = !air;
  actView.classList.toggle('on', air);
  combatHud.classList.toggle('off', air);
  skillBar.classList.toggle('off', air);
  if (combat) {
    combat.setEnabled(true);
    combat.setActive(!air);
    combat.setStance(air ? 'peace' : 'combat');
  }
  hint.textContent = air
    ? '拖动画面环顾　W A S D 御风　Shift 疾飞　空格 上升　C 下降　R 降落　M 舆图'
    : '拖动环顾　W A S D 行走　Shift 疾行　空格 跳跃（连按二段跳）　左键 挥剑　Q 回旋斩　E 剑气　V 御龙　M 舆图';
  hint.classList.remove('fade');
  applyFog();
}

function nearestFreeSpot(x, z) {
  if (!terrain) return null;
  if (!terrain.isBlocked(x, z)) return { x, z };
  for (let r = 2; r <= 40; r += 2) {
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * Math.PI * 2 + r * 0.4;
      const px = x + Math.cos(angle) * r;
      const pz = z + Math.sin(angle) * r;
      if (!terrain.isBlocked(px, pz) && terrain.groundAt(px, pz) !== null) return { x: px, z: pz };
    }
  }
  return null;
}

function toggleMode(force) {
  const next = force || (state.mode === 'walk' ? 'air' : 'walk');
  if (next === state.mode) return;
  state.mode = next;
  if (state.mode === 'air') {
    camera.position.y = Math.max(camera.position.y, 30);
    state.pitch = Math.min(0.1, Math.max(-0.42, state.pitch));
  } else {
    state.pitch = Math.max(-1.0, Math.min(0.2, state.pitch));
    /* 角色落在相机前方的空地上，相机再退到角色背后：进入漫游的第一帧
     * 就是标准的第三人称机位，不会从旧位置滑过来 */
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    const spot = nearestFreeSpot(camera.position.x + fx * 7, camera.position.z + fz * 7)
      || nearestFreeSpot(camera.position.x, camera.position.z)
      || { x: camera.position.x, z: camera.position.z };
    placeWalker(spot.x, spot.z, state.yaw);
  }
  syncMode();
  showStatus(state.mode === 'walk' ? '落于园林 · 入园漫游' : '御龙而起');
}

modeButton.addEventListener('click', () => toggleMode());
syncMode();

addEventListener('keydown', (event) => {
  if (event.isComposing || event.ctrlKey || event.metaKey) return;
  if (document.getElementById('codex').open) return;
  keyState.add(event.code);
  if (event.code === 'KeyV') toggleMode();
  if (event.code === 'KeyR' && state.mode === 'air') toggleMode('walk');
  if (event.code === 'KeyM') toggleAtlas();
  if (event.code === 'Space' && !event.repeat) jump();
  if (event.code === 'KeyQ' && state.mode === 'walk' && combat && !event.repeat) combat.attack('spin');
  if (event.code === 'KeyE' && state.mode === 'walk' && combat && !event.repeat) combat.skill();
  if (event.code === 'KeyH') {
    const hidden = document.getElementById('docks').style.display === 'none';
    document.getElementById('docks').style.display = hidden ? '' : 'none';
    document.getElementById('mapPanel').style.display = hidden ? '' : 'none';
    document.getElementById('actions').style.display = hidden ? '' : 'none';
    combatHud.style.display = hidden ? '' : 'none';
    skillBar.style.display = hidden ? '' : 'none';
  }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
});
addEventListener('keyup', (event) => keyState.delete(event.code));
addEventListener('blur', () => keyState.clear());

const qualitySelect = document.getElementById('quality');
let qualityLevel = qualitySelect.value;

function pixelRatioFor(width, height) {
  const area = Math.max(1, width * height);
  if (qualityLevel === 'high') {
    return Math.min(Math.max(1.66, devicePixelRatio), 2, Math.sqrt(4500000 / area));
  }
  if (qualityLevel === 'low') {
    return Math.min(devicePixelRatio, 1, Math.sqrt(1800000 / area));
  }
  return Math.min(Math.max(1.27, devicePixelRatio), 1.64, Math.sqrt(3300000 / area));
}

qualitySelect.addEventListener('change', () => {
  qualityLevel = qualitySelect.value;
  const size = Math.min(engine.maxTextureSize, qualityLevel === 'low' ? 1024 : 2048);
  /* 节点管线里 shadow.map 是渲染目标，尺寸变了 renderShadow() 会自己 setSize，
   * 这里只改 mapSize 再标脏即可，别手动 dispose / 置空 */
  if (sun.shadow.mapSize.x !== size) sun.shadow.mapSize.setScalar(size);
  /* 低画质先关辉光：BloomNode 的强度是 uniform，置 0 后只剩几趟模糊，
   * 高画质才吃满 0.62 */
  glowPass.strength.value = qualityLevel === 'low' ? 0 : BLOOM_STRENGTH;
  resize();
  refreshShadow(true);
  showStatus('画质 · ' + qualitySelect.options[qualitySelect.selectedIndex].text);
});

let renderScale = 1;
const perfProbe = { accum: 0, frames: 0 };

function resize() {
  const width = innerWidth;
  const height = innerHeight;
  engine.resize(width, height, pixelRatioFor(width, height) * renderScale);
  camera.aspect = width / height;
  const stretch = Math.min(3.64, Math.max(1, 1.45 / camera.aspect));
  camera.fov = (360 / Math.PI) * Math.atan(Math.tan((state.baseFov * Math.PI) / 360) * stretch);
  updateProjection();
}

function adaptResolution(dt) {
  perfProbe.accum += dt;
  if (++perfProbe.frames < 45) return;
  const avg = perfProbe.accum / perfProbe.frames;
  perfProbe.accum = 0;
  perfProbe.frames = 0;
  let next = renderScale;
  if (avg > 0.0215) next = Math.max(0.7, renderScale - 0.13);
  else if (avg < 0.0132) next = Math.min(1, renderScale + 0.06);
  if (Math.abs(next - renderScale) > 0.02) {
    renderScale = next;
    resize();
  }
}
addEventListener('resize', resize);
resize();

const PALETTE = {
  paper: {
    bg: '#efe1c2', earth: '#cfb78d', water: '#3d6f80', basin: '#4d8496', road: '#dbcfab',
    stone: '#b6a88c', halls: '#c9a06a', roofs: '#a2452f', bridges: '#8d8778',
    trees: '#5c7350', canopy: '#8a6444', spray: '#7fb6c8'
  },
  ink: {
    bg: '#12242b', earth: '#3a4a3f', water: '#3f7f92', basin: '#4a8ea1', road: '#6f7561',
    stone: '#5b5d52', halls: '#8a7047', roofs: '#b5543a', bridges: '#6c6a61',
    trees: '#41583a', canopy: '#5b4630', spray: '#8fc4d4'
  }
};

const FLAT_LAYERS = ['earth', 'water', 'basin', 'road'];
const BOX_LAYERS = ['stone', 'halls', 'roofs', 'bridges', 'trees', 'canopy', 'spray'];

function collectItems(root) {
  const items = [];
  root.traverse((object) => {
    if (!object.isMesh) return;
    const layer = object.userData.layer;
    if (!layer || layer === 'grass') return;
    let box = null;
    if (object.isInstancedMesh) {
      if (!object.boundingBox) object.computeBoundingBox();
      box = object.boundingBox ? object.boundingBox.clone() : null;
    } else {
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      box = object.geometry.boundingBox ? object.geometry.boundingBox.clone() : null;
    }
    if (!box) return;
    box.applyMatrix4(object.matrixWorld);
    items.push({ layer, box, object });
  });
  return items;
}

function makeProjection(items, width, height) {
  const bounds = new THREE.Box3();
  for (const item of items) bounds.union(item.box);
  const spanX = bounds.max.x - bounds.min.x;
  const spanZ = bounds.max.z - bounds.min.z;
  const scale = Math.min(width / spanX, height / spanZ);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanZ * scale) / 2;
  return {
    width, height, scale, bounds,
    toX: (x) => offsetX + (x - bounds.min.x) * scale,
    toY: (z) => offsetY + (z - bounds.min.z) * scale,
    fromX: (px) => bounds.min.x + (px - offsetX) / scale,
    fromZ: (py) => bounds.min.z + (py - offsetY) / scale
  };
}

function fillTriangles(ctx, object, projection, color) {
  const geometry = object.geometry;
  const index = geometry.index;
  const position = geometry.attributes.position;
  if (!index || !position) return;
  const elements = object.matrixWorld.elements;
  const values = position.array;
  const indices = index.array;
  const { toX, toY } = projection;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = indices[i + k] * 3;
      const x = values[v];
      const y = values[v + 1];
      const z = values[v + 2];
      const wx = elements[0] * x + elements[4] * y + elements[8] * z + elements[12];
      const wz = elements[2] * x + elements[6] * y + elements[10] * z + elements[14];
      if (k === 0) ctx.moveTo(toX(wx), toY(wz));
      else ctx.lineTo(toX(wx), toY(wz));
    }
  }
  ctx.fill();
}

function drawMap(ctx, width, height, items, palette, spots) {
  const projection = makeProjection(items, width, height);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const { toX, toY } = projection;
  for (const layer of FLAT_LAYERS) {
    for (const item of items) {
      if (item.layer === layer) fillTriangles(ctx, item.object, projection, palette[layer]);
    }
  }

  for (const layer of BOX_LAYERS) {
    ctx.fillStyle = palette[layer];
    ctx.globalAlpha = layer === 'trees' || layer === 'spray' ? 0.55 : 0.85;
    for (const item of items) {
      if (item.layer !== layer) continue;
      const box = item.box;
      const x = toX(box.min.x);
      const y = toY(box.min.z);
      const w = Math.max(1, (box.max.x - box.min.x) * projection.scale);
      const h = Math.max(1, (box.max.z - box.min.z) * projection.scale);
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.globalAlpha = 1;

  if (spots && spots.length) {
    ctx.font = '600 15px "Songti SC",serif';
    ctx.textBaseline = 'middle';
    for (const spot of spots) {
      const x = toX(spot.position.x);
      const y = toY(spot.position.z);
      ctx.fillStyle = '#8a3b28';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a2a18';
      ctx.fillText(spot.label, x + 9, y);
    }
  }

  ctx.strokeStyle = '#d9b16655';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);
  return projection;
}

let miniProjection = null;
let atlasProjection = null;
const miniBuffer = document.createElement('canvas');
miniBuffer.width = mini.width;
miniBuffer.height = mini.height;

function paintMini() {
  if (!miniProjection) return;
  const ctx = miniBuffer.getContext('2d');
  ctx.drawImage(miniBuffer.mapSource, 0, 0);
  const px = miniProjection.toX(camera.position.x);
  const py = miniProjection.toY(camera.position.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-state.yaw);
  ctx.fillStyle = '#fff3ce';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  miniCtx.clearRect(0, 0, mini.width, mini.height);
  miniCtx.drawImage(miniBuffer, 0, 0);
}

function toggleAtlas() {
  if (atlas.open) atlas.close();
  else atlas.showModal();
}
document.getElementById('mapBtn').addEventListener('click', toggleAtlas);
document.getElementById('atlasClose').addEventListener('click', () => atlas.close());
mini.addEventListener('click', toggleAtlas);

const codex = createCodex();
document.getElementById('codexBtn').addEventListener('click', () => codex.toggle());

const DIRECTIONS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

function headingDegrees() {
  const deg = (-state.yaw * 180) / Math.PI % 360;
  return deg < 0 ? deg + 360 : deg;
}

function directionName(deg) {
  return DIRECTIONS[Math.round(deg / 45) % 8];
}

function paintBearing() {
  const w = bearingCanvas.width;
  const h = bearingCanvas.height;
  const heading = headingDegrees();
  const pxPerDeg = w / 96;
  const cy = h * 0.6;
  const cx = w * 0.5;
  bearingCtx.clearRect(0, 0, w, h);

  const grad = bearingCtx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(217,177,102,0)');
  grad.addColorStop(0.22, 'rgba(217,177,102,0.5)');
  grad.addColorStop(0.5, 'rgba(243,224,180,0.85)');
  grad.addColorStop(0.78, 'rgba(217,177,102,0.5)');
  grad.addColorStop(1, 'rgba(217,177,102,0)');
  bearingCtx.strokeStyle = grad;
  bearingCtx.lineWidth = 2;
  bearingCtx.beginPath();
  bearingCtx.moveTo(0, cy);
  bearingCtx.lineTo(w, cy);
  bearingCtx.stroke();

  bearingCtx.textAlign = 'center';
  bearingCtx.textBaseline = 'alphabetic';
  const start = Math.floor(heading - 48);
  const end = Math.ceil(heading + 48);
  for (let deg = start; deg <= end; deg += 5) {
    const abs = ((deg % 360) + 360) % 360;
    const x = cx + (deg - heading) * pxPerDeg;
    if (x < 6 || x > w - 6) continue;
    const major = abs % 45 === 0;
    const mid = abs % 15 === 0;
    const fade = 1 - Math.min(1, Math.abs(deg - heading) / 54);
    bearingCtx.globalAlpha = 0.24 + fade * 0.7;
    bearingCtx.strokeStyle = major ? '#f3e0b4' : '#d9b166';
    bearingCtx.lineWidth = major ? 2.4 : mid ? 1.6 : 1;
    const len = major ? 16 : mid ? 11 : 6;
    bearingCtx.beginPath();
    bearingCtx.moveTo(x, cy - len);
    bearingCtx.lineTo(x, cy + len);
    bearingCtx.stroke();
    if (major) {
      bearingCtx.fillStyle = '#f7e7bd';
      bearingCtx.font = '600 22px "Songti SC",serif';
      bearingCtx.fillText(directionName(abs), x, cy + 46);
    }
  }
  bearingCtx.globalAlpha = 1;

  bearingCtx.fillStyle = '#fff3ce';
  bearingCtx.beginPath();
  bearingCtx.moveTo(cx, cy - 22);
  bearingCtx.lineTo(cx - 5, cy - 10);
  bearingCtx.lineTo(cx + 5, cy - 10);
  bearingCtx.closePath();
  bearingCtx.fill();

  bearingText.textContent = directionName(heading) + ' · ' + Math.round(heading) + '°';
}

const SHICHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

function timeText(minute) {
  const hh = Math.floor(minute / 60);
  const mm = minute % 60;
  const index = Math.floor(((minute + 60) % 1440) / 120);
  const clock = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  return SHICHEN[index] + '时 · ' + clock;
}

function syncTimeLabel() {
  timeLabel.textContent = timeText(state.minute);
  for (const button of timeButtons) {
    button.classList.toggle('on', Math.abs(Number(button.dataset.minute) - state.minute) < 6);
  }
}

const WEATHER_TEXT = { clear: '晴', rain: '烟雨', snow: '飞雪' };

function nearestSpot() {
  let best = null;
  let bestDist = Infinity;
  for (const spot of state.spots) {
    const dist = (spot.position.x - camera.position.x) ** 2 + (spot.position.z - camera.position.z) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = spot;
    }
  }
  return bestDist < 160000 ? best : null;
}

function geoText(x, z) {
  if (!atlasProjection) return '';
  const bounds = atlasProjection.bounds;
  const u = (x - bounds.min.x) / Math.max(1e-4, bounds.max.x - bounds.min.x);
  const v = (z - bounds.min.z) / Math.max(1e-4, bounds.max.z - bounds.min.z);
  const lon = 116.288 + u * 0.026;
  const lat = 40.012 - v * 0.018;
  return '东经 ' + lon.toFixed(3) + '　北纬 ' + lat.toFixed(3);
}

function updatePlate() {
  const spot = nearestSpot();
  plateSpot.textContent = spot ? spot.label : '御园中枢 · 后湖';
  plateCoord.textContent = geoText(camera.position.x, camera.position.z);
  plateMode.textContent = (state.mode === 'air' ? '御龙飞行 · 高 ' : '入园漫游 · 高 ')
    + Math.round(camera.position.y);
  miniNeedle.style.transform = 'rotate(' + (state.yaw * 180) / Math.PI + 'deg)';
  paintBearing();
}

function buildMaps(root, spots) {
  const items = collectItems(root);
  if (!items.length) return;
  const source = document.createElement('canvas');
  source.width = mini.width;
  source.height = mini.height;
  miniProjection = drawMap(source.getContext('2d'), mini.width, mini.height, items, PALETTE.ink, null);
  miniBuffer.mapSource = source;
  atlasProjection = drawMap(parkMap.getContext('2d'), parkMap.width, parkMap.height, items, PALETTE.paper, spots);
  paintMini();
}

function collectSpots(root) {
  const spots = [];
  const seen = new Set();
  root.traverse((object) => {
    if (!object.isMesh || !object.name) return;
    const site = object.userData.site;
    if (site === undefined || seen.has(site)) return;
    seen.add(site);
    const parts = object.name.trim().split(/\s+/);
    const code = /^[A-Z]\d{1,3}$/.test(parts[0]) ? parts[0] : '';
    const label = (code ? parts.slice(1).join(' ') : object.name).split('·')[0].trim() || code || object.name;
    spots.push({ site, code, label, name: object.name, position: object.position.clone() });
  });
  spots.sort((a, b) => a.site - b.site);
  return spots;
}

function teleport(spot) {
  camera.position.set(spot.position.x, state.mode === 'air' ? 26 : 2.05, spot.position.z + 26);
  state.yaw = 0;
  state.pitch = -0.03;
  if (combat) combat.refresh();
  showStatus(spot.label);
}

function flyTo(x, z) {
  camera.position.set(x, state.mode === 'air' ? Math.max(camera.position.y, 26) : 2.62, z);
  if (combat) combat.refresh();
  showStatus('御风前往');
}

const atlasZoom = { value: 1 };

function applyAtlasZoom() {
  parkMap.style.transform = 'scale(' + atlasZoom.value + ')';
  parkMap.style.transformOrigin = '50% 50%';
}

document.getElementById('zoomIn').addEventListener('click', () => {
  atlasZoom.value = Math.min(3, atlasZoom.value * 1.25);
  applyAtlasZoom();
});
document.getElementById('zoomOut').addEventListener('click', () => {
  atlasZoom.value = Math.max(0.6, atlasZoom.value / 1.25);
  applyAtlasZoom();
});

parkMap.addEventListener('click', (event) => {
  if (!atlasProjection) return;
  const rect = parkMap.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * parkMap.width;
  const py = ((event.clientY - rect.top) / rect.height) * parkMap.height;
  const x = atlasProjection.fromX(px);
  const z = atlasProjection.fromZ(py);
  flyTo(x, z);
  atlas.close();
});

function buildSpotList() {
  spotListEl.innerHTML = '';
  for (const spot of state.spots.slice(0, 40)) {
    const button = document.createElement('button');
    button.textContent = (spot.code ? spot.code + ' ' : '') + spot.label;
    button.addEventListener('click', () => {
      teleport(spot);
      atlas.close();
    });
    spotListEl.appendChild(button);
  }
}

timeSlider.addEventListener('input', () => {
  applyTime(Number(timeSlider.value));
});
timeSlider.addEventListener('change', () => showStatus(timeText(state.minute)));

for (const button of document.querySelectorAll('#dockTabs button')) {
  button.addEventListener('click', () => {
    const tab = button.dataset.tab;
    for (const other of document.querySelectorAll('#dockTabs button')) other.classList.toggle('on', other === button);
    document.getElementById('tabTravel').style.display = tab === 'travel' ? '' : 'none';
    document.getElementById('tabSetting').style.display = tab === 'setting' ? '' : 'none';
  });
}

actView.addEventListener('click', () => toggleMode());
actUp.addEventListener('click', () => {
  if (state.mode !== 'air') toggleMode('air');
  camera.position.y += 12;
});
actDown.addEventListener('click', () => {
  if (state.mode !== 'air') return;
  if (camera.position.y <= 14) toggleMode('walk');
  else camera.position.y -= 12;
});
document.getElementById('plateLand').addEventListener('click', () => toggleMode('walk'));
document.getElementById('plateMap').addEventListener('click', toggleAtlas);

fovRange.addEventListener('input', () => {
  state.baseFov = Number(fovRange.value);
  resize();
});

document.getElementById('homeBtn').addEventListener('click', () => {
  camera.position.copy(state.spawn);
  state.yaw = 0;
  state.pitch = -0.09;
  toggleMode('air');
  showStatus('重返出生点');
});

document.getElementById('fullBtn').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});

const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16];
let audioCtx = null;
let musicTimer = 0;
let musicOn = false;
const musicBtn = document.getElementById('musicBtn');
const scoreLabel = document.getElementById('scoreLabel');

function pluck(freq, when, gain) {
  const osc = audioCtx.createOscillator();
  const amp = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, when);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2200, when);
  filter.frequency.exponentialRampToValueAtTime(420, when + 1.4);
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(gain, when + 0.03);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + 2.2);
  osc.connect(filter).connect(amp).connect(audioCtx.destination);
  osc.start(when);
  osc.stop(when + 2.4);
}

function scheduleMusic() {
  if (!musicOn || !audioCtx) return;
  const base = 196;
  const now = audioCtx.currentTime + 0.06;
  for (let i = 0; i < 4; i++) {
    const step = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
    const freq = base * Math.pow(2, step / 12);
    pluck(freq, now + i * 0.62 + Math.random() * 0.12, 0.16 + Math.random() * 0.1);
  }
  musicTimer = setTimeout(scheduleMusic, 2600);
}

musicBtn.addEventListener('click', () => {
  musicOn = !musicOn;
  if (musicOn) {
    audioCtx = audioCtx || new AudioContext();
    audioCtx.resume();
    scheduleMusic();
  } else {
    clearTimeout(musicTimer);
  }
  musicBtn.textContent = musicOn ? '止 乐' : '奏 乐';
  scoreLabel.textContent = musicOn ? '奏' : '静';
});

async function boot() {
  try {
    /* 后端初始化与资源加载并行：init 只负责探测能力（纹理上限、是否 WebGPU），
     * 真正必须就绪的是第一次 render。串行 await 会让 requestDevice 慢的环境
     * 一直停在「正在入园…」，所以先让加载跑起来，渲染循环启动前再收敛 */
    const initPromise = engine.init();
    /* 超时兜底后 init 可能迟到才失败，先挂个空 catch 免得变成 unhandled rejection */
    initPromise.catch(() => {});

    const result = await loadGarden(MODEL_URLS, (percent) => {
      bar.style.width = percent + '%';
      loadingText.textContent = percent < 100 ? '绘就三园　' + percent + '%' : '天光初映…';
    });
    scene.add(result.root);
    result.root.updateMatrixWorld(true);
    result.root.traverse((object) => {
      if (!object.isMesh) return;
      const layer = object.userData.layer;
      object.receiveShadow = true;
      if (NO_SHADOW_CAST.includes(layer)) {
        object.castShadow = false;
      } else {
        if (object.isInstancedMesh && !object.boundingBox) object.computeBoundingBox();
        const sphere = object.isInstancedMesh
          ? object.boundingBox.getBoundingSphere(new THREE.Sphere())
          : object.geometry.boundingSphere.clone();
        sphere.applyMatrix4(object.matrixWorld);
        casterList.push({ object, sphere });
      }
      const material = object.material;
      if (!material) return;
      if (layer === 'spray') {
        material.transparent = true;
        material.opacity = 0.31;
        material.depthWrite = false;
      }
      if (layer === 'water') {
        material.roughness = 0.57;
        material.color.setHex(0xa9e4e0);
      }
      material.needsUpdate = true;
    });
    refreshShadow(true);

    terrain = buildTerrain(result.root, { cell: 1.4 });

    const detailTextures = await loadDetailTextures();
    parkFx = dressPark(result.root, detailTextures, { envIntensity: 1.12 });
    foliage = plantTrees(result.root, { maxInstances: 420 });
    if (foliage) {
      result.root.updateMatrixWorld(true);
      foliage.traverse((object) => {
        if (!object.isInstancedMesh) return;
        if (!object.boundingSphere) object.computeBoundingSphere();
        const sphere = object.boundingSphere.clone().applyMatrix4(object.matrixWorld);
        casterList.push({ object, sphere });
      });
      refreshShadow(true);
    }
    grass = plantGrass(result.root, terrain, { count: 11000 });

    /* 福海整片水面换成官方 WaterMesh：法线扰动 + 菲涅尔 + 平面反射，
     * 原模型的湖水网格保留几何、隐藏可见性，反射内容仍然能映到岸上楼阁 */
    water = buildWater(result.root, {
      sunDirection: sunDir,
      sunColor,
      waterColor: 0x16333b,
      distortionScale: 7.2,
      size: 1.3,
      alpha: 0.9,
      resolutionScale: 0.32
    });


    /* 园外远景：TerrainGenerator 的山峦铺到雾的尽头，
     * 园内范围被压到水面以下，不会与手工建模的园区地面打架 */
    landscape = buildLandscape(detailTextures, {
      bounds: terrain?.bounds,
      size: 5400,
      segments: 190,
      heightScale: 235,
      basin: -1.4,
      blend: 620,
      envIntensity: 0.9
    });
    if (landscape) {
      scene.add(landscape.group);
      result.root.updateMatrixWorld(true);
      landscape.group.updateMatrixWorld(true);
    }

    combat = createCombat({ scene, walker, camera, terrain, notify: showStatus });
    syncMode();
    window.__debug = { walker, dragon, terrain, state, camera, grass, foliage, renderer, engine, scene, combat, codex, water, landscape, batch, pipeline, glowPass, updateCamera, resize };

    bar.style.width = '100%';
    loadingText.textContent = '天光初映…';
    applyTime(state.minute);
    setWeather('clear');
    timeButtons[1].classList.add('on');

    state.spots = collectSpots(result.root);
    combat.populate(state.spots);
    spotSelect.innerHTML = '<option value="">— 三园景点 —</option>';
    for (const spot of state.spots) {
      const option = document.createElement('option');
      option.value = String(spot.site);
      option.textContent = (spot.code ? spot.code + ' ' : '') + spot.label;
      spotSelect.appendChild(option);
    }
    spotSelect.addEventListener('change', () => {
      const spot = state.spots.find((item) => String(item.site) === spotSelect.value);
      if (spot) teleport(spot);
    });

    buildMaps(result.root, state.spots);
    buildSpotList();
    updatePlate();
    paintBearing();

    /* 静态合批必须排在这些之后：景点信息（collectSpots）与小地图轮廓（collectItems）
     * 都是按「单个网格」的 position / 几何取的，合批会把它们并成区块网格，
     * 之后再取就只剩区块的名字了。等两张图都画完，再把剩下的零散网格
     * 按「材质 + 320 米区块」合并：树与草是实例化网格、原湖水网格已隐藏，
     * 都不会被并进来，合并后的区块仍带自己的包围球，视锥剔除照旧生效 */
    const casterSet = new WeakSet();
    for (const caster of casterList) casterSet.add(caster.object);
    batch = batchStatic(result.root, { chunkSize: 320, isCaster: (object) => casterSet.has(object) });
    if (batch.mergedCount) {
      result.root.updateMatrixWorld(true);
      /* 源网格已经从场景里摘掉了，先把它们从阴影投射名单里清出去：
       * 否则每帧刷新阴影时还会去翻一批不在场景里的网格 */
      for (let i = casterList.length - 1; i >= 0; i--) {
        if (!casterList[i].object.parent) casterList.splice(i, 1);
      }
      for (const mesh of batch.meshes) {
        if (mesh.userData.castsShadow !== true) continue;
        const sphere = mesh.geometry.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
        casterList.push({ object: mesh, sphere });
      }
      refreshShadow(true);
      if (window.__debug) window.__debug.batch = batch;
    }

    /* 渲染循环启动前收敛后端初始化：此时能力探测（maxTextureSize）才拿得到，
     * 顺手把阴影图尺寸按真实上限修正一次。15 秒还没起来就报错，不再无限等待 */
    let initTimer;
    await Promise.race([
      initPromise,
      new Promise((_, reject) => {
        initTimer = setTimeout(() => reject(new Error('渲染后端初始化超时')), 15000);
      })
    ]);
    clearTimeout(initTimer);
    const shadowSize = Math.min(engine.maxTextureSize, qualityLevel === 'low' ? 1024 : 2048);
    if (sun.shadow.mapSize.x !== shadowSize) sun.shadow.mapSize.setScalar(shadowSize);
    /* 画质选择存在本地，低画质启动时也要先把辉光关掉，
     * 不能等玩家手动切一次画质才生效 */
    if (qualityLevel === 'low') glowPass.strength.value = 0;
    refreshShadow(true);

    /* 传统材质在这里一次性升级为节点材质：渲染器自己也会按需转换，
     * 但那是构建程序时临时造实例，同一份材质会被反复转换、共享关系散掉；
     * 提前升级后每份材质只有一份节点实现，后续改属性也能稳定生效 */
    engine.upgradeMaterials(result.root);

    /* 离屏预编译钩子：把待编译对象临时挂到镜头正前方、编译完再还回原位。
     * compileAsync 只编译可见且在视锥内的对象，藏在剑柄 / 身体里、visible=false
     * 的部件不会被编译，所以必须先搬进视口 */
    const warmObject = async (built) => {
      const parent = built.parent;
      const rest = built.position.clone();
      scene.add(built);
      built.position.copy(camera.position);
      built.updateMatrixWorld(true);
      /* 编译时必须把 pass 的 MRT 挂上：主场景现在走 output + emissive 双目标，
       * 不带 MRT 编译出来的是另一套管线，换武器时第一次绘制仍要重编一遍 */
      const previousMRT = renderer.getMRT();
      renderer.setMRT(scenePass.getMRT());
      await renderer.compileAsync(built, camera, scene);
      renderer.setMRT(previousMRT);
      scene.remove(built);
      /* 位移必须无条件还原：敌兵原型本来就不在场景里（parent 为空），
       * 早先只在有 parent 时才还原，原型就带着镜头位置的偏移留了下来，
       * 之后克隆出来的每一具敌兵身体都被整体挪走，看上去就是「敌人不见了」 */
      built.position.copy(rest);
      built.updateMatrixWorld(true);
      if (parent) parent.add(built);
    };

    /* 兵器预热：五柄剑全部提前生成并提前编译管线。
     * WebGPU 的管线是「第一次真正绘制」时才同步构建的，换武器时新剑第一次出现
     * 就会卡一下。等真的拿到新兵器时，只剩一次 visible 翻转 */
    await walker.prefetchWeapons(warmObject);

    /* 装扮预热：五套装扮同样预生成 + 预编译，领奖确认穿戴时不再重建网格 */
    await walker.prefetchOutfits(warmObject);

    /* 敌兵预热：图鉴「敌兵 · 甲」原型与三档佩剑提前编译，
     * 营地第一次进入视野时只剩克隆骨架，不会再有编译卡顿 */
    if (combat) await combat.prefetch(warmObject);

    /* 首帧之前把整场景连同 MRT 变体编译一遍：PassNode 的 compileAsync 会先把
     * renderer 的 MRT 切成本 pass 的那一套再编译，编出来的管线与正式渲染一致。
     * 这次预热藏在加载遮罩后面，进场第一帧就不会因为整场景重编管线而卡一下 */
    await scenePass.compileAsync(renderer);

    renderer.setAnimationLoop((now) => {
      /* Timer 需要先 update 才能读 delta/elapsed；
       * 直接喂 rAF 的时间戳，避免多一次 performance.now 调用 */
      timer.update(now);
      const dt = Math.min(timer.getDelta(), 0.08);
      const elapsed = timer.getElapsed();
      /* 图鉴打开时主场景被弹窗整块盖住，这里彻底停绘，并把 WebGL 画布摘掉。
       * 早先的做法是「冻结 + 每 100ms 重绘一帧」来防止前台缓冲失效后闪出黑帧，
       * 但画布一直挂在合成器里，弹窗遮罩就会反复重新采样这张随时可能失效的
       * 画布纹理，于是打开图鉴后会偶发闪烁。画布彻底退出合成后，遮罩背后只剩
       * 静止的页面底色与 HUD，既不会闪黑帧，也没有可被重采样的东西，GPU 开销归零。 */
      if (codex.isOpen()) {
        if (viewVisible) {
          viewVisible = false;
          /* 用 display:none 而不是 visibility:hidden：前者把画布从合成器里彻底
           * 摘掉，WebGL 图层不复存在，也就不存在「旧图层被重新合成」的闪帧。
           * resize() 用的是 innerWidth/innerHeight，不受这个画布是否参与布局影响 */
          renderer.domElement.style.display = 'none';
        }
        return;
      }
      if (!viewVisible) {
        /* 弹窗关闭后的第一帧：恢复显示画布。这一步与本次循环末尾的 render
         * 在同一个任务里执行，合成器拿到的就是这一帧刚画好的缓冲 */
        viewVisible = true;
        renderer.domElement.style.display = '';
      }
      updateCamera(dt);
      if (combat) combat.update(dt, elapsed);
      updateWeather(dt);
      updateAerial(dt);
      if (state.mode === 'air') {
        dragon.update(elapsed);
        const fwdX = -Math.sin(state.yaw);
        const fwdZ = -Math.cos(state.yaw);
        dragon.group.position.set(
          camera.position.x + fwdX * 13,
          camera.position.y - 3.4,
          camera.position.z + fwdZ * 13
        );
        dragon.group.rotation.set(state.pitch * 0.72, state.yaw, 0);
      } else if (dragon.group.visible) {
        dragon.update(elapsed);
      }
      if (parkFx) parkFx.tick(elapsed);
      if (water) water.tick(sunDir, sunColor);
      if (foliage) foliage.userData.tick?.(elapsed);
      refreshShadow(false);
      /* 雾外的合批区块整块关掉：它们本来就被雾吞没，隐藏只省 GPU 不露馅 */
      if (batch) batch.cull(camera.position, 1240);
      adaptResolution(dt);
      /* 走后处理管线：MRT + 辉光 + FXAA 都在 outputNode 里，不能再用 renderer.render */
      pipeline.render();
      if (frameCount++ % 12 === 0) {
        paintMini();
        updatePlate();
      }
    });

    setTimeout(() => {
      busy.classList.add('done');
      setTimeout(() => busy.remove(), 900);
    }, 260);
    setTimeout(() => hint.classList.add('fade'), 9000);
  } catch (error) {
    loadingText.textContent = '入园失败：' + error.message;
    bar.style.background = '#a5402c';
    console.error(error);
  }
}

let frameCount = 0;
let viewVisible = true;
boot();