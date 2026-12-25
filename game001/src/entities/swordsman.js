/**
 * 侠客 · 男（玩家角色）
 * ------------------------------------------------------------
 * 直接复用资源库里的程序化角色与佩剑，不再另建一套人形：
 *   骨骼（rig.js）→ 自动蒙皮 → 姿态库（poses.js）→ 布料风场（cloth.js）→ 手中佩剑（weapons.js）
 * 与资源图鉴里看到的「侠客 · 男」是同一套几何与材质，初始手持青锋剑（兵器 0 级）。
 *
 * 对外 API 与原 rider.js 保持一致（group / update / setPose / setStance /
 * swing / applyOutfit / applyWeapon / bladeTip / attacking / stance），
 * 另加 prefetchWeapons(warm) / prefetchOutfits(warm) 供开局预热五柄兵器与五套装扮，
 * 以及 setPose('ride') 这一强制姿态供骑龙时使用；战斗系统与 main.js 无需改动。
 *
 * 朝向约定：资源库角色正面朝 +Z，而外层 group 沿用原 rider 的「正面朝 -Z」语义，
 * 因此内层 bodyRoot 统一转 180°，外层 yaw 的计算方式保持不变。
 */

import * as THREE from 'three';
import { MEASURE, buildCharacter, outfitShape, attachOutfitAura } from '../assets/characters.js';
import { WEAPONS, buildWeapon } from '../assets/weapons.js';
import { rigDim, disposeObject } from '../assets/index.js';
import { createHumanoidRig, buildSkinnedRig, createPoseBones } from './rig.js';
import { createPosePlayer } from '../assets/poses.js';
import { OUTFIT_IDS } from '../assets/outfits.js';
import { createClothMotion } from '../assets/cloth.js';

const CHARACTER = 'swordsman';
const START_OUTFIT = 'white';
const START_WEAPON = 0;

/* 握把中心在剑体局部坐标里的 y：护手顶 0.004 与柄底 -0.124 的中点。
 * 把剑整体上移这个量，手骨原点就正好落在握把正中 */
const GRIP_Y = 0.06;

const POSE = { idle: 0, walk: 1, run: 2, strike: 3, ride: 5 };

/* ------------------------------------------------------------
 * 贴地接触阴影
 * 一块水平圆片 + 一张径向渐变的画布贴图，压在地面上当阴影。
 * 几何体与贴图整个模块共享，每个角色只多一次 draw call；
 * depthWrite 关掉、renderOrder 靠后，保证压在草皮与台阶之上又不抢深度。
 * ------------------------------------------------------------ */
let blobGeometry = null;
let blobTexture = null;

function shadowTexture() {
  if (blobTexture) return blobTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
  gradient.addColorStop(0.45, 'rgba(0, 0, 0, 0.52)');
  gradient.addColorStop(0.78, 'rgba(0, 0, 0, 0.14)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  blobTexture = new THREE.CanvasTexture(canvas);
  blobTexture.colorSpace = THREE.SRGBColorSpace;
  return blobTexture;
}

export function createBlobShadow(radius = 1.6, opacity = 0.5) {
  if (!blobGeometry) {
    blobGeometry = new THREE.PlaneGeometry(1, 1);
    blobGeometry.rotateX(-Math.PI / 2);
  }
  const mesh = new THREE.Mesh(
    blobGeometry,
    new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      color: 0x0b1014,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false
    })
  );
  mesh.name = 'contactShadow';
  mesh.scale.set(radius * 2, 1, radius * 2);
  mesh.renderOrder = 12;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createSwordsman() {
  const group = new THREE.Group();
  group.name = 'swordsman';

  /* 内层承担 180° 转向，外层继续用 -Z 作为正面 */
  const bodyRoot = new THREE.Group();
  bodyRoot.name = 'swordsmanBody';
  bodyRoot.rotation.y = Math.PI;
  group.add(bodyRoot);

  const rig = createHumanoidRig(rigDim(MEASURE));
  const poseBones = createPoseBones(rig.bones);
  const player = createPosePlayer(poseBones);

  let body = null;
  let cloth = null;
  let outfit = null;

  /* 佩剑挂在「角色右手」对应的那根手骨。
   * rig.js 的手臂链朝 ±X 生长、角色正面朝 +Z，于是角色的右手落在 −X 一侧，
   * 也就是这套骨架里命名为 L 的那根骨（R 骨其实长在角色左侧），
   * 想让他右手持剑就必须挂到 handL。
   * 挂载旋转是旧 handR 解（剑身世界方向 ≈ (−0.10, −0.34, −0.93)）的镜像：
   * 欧拉角 (rx, ry, rz) → (rx, −ry, −rz)、位移 x → −x，剑身便朝 (+0.10, −0.34, −0.93)，
   * 剑尖朝角色正面偏下、刃面竖直，既不穿身也不上扬，是自然垂落握持；
   *   position.x 把握把推入掌心；
   *   三个欧拉角由 handL 世界朝向反解得到，改姿态时剑会跟着手腕一起动 */
  const weaponHolder = new THREE.Group();
  weaponHolder.name = 'weaponHolder';
  weaponHolder.position.set(-0.045, 0, 0);
  weaponHolder.rotation.set(1.316, 0.150, 0.565);
  rig.bones.handL.add(weaponHolder);

  const bladeTip = new THREE.Object3D();
  bladeTip.name = 'bladeTip';

  let weapon = null;
  let weaponLevel = -1;
  let attack = null;
  let stance = 'peace';
  let lastTime = null;
  /* 强制姿态：骑乘时由龙每帧指定，非空期间覆盖「走 / 跑 / 待机」的自动判定 */
  let forcedPose = null;
  /* 挥斩方向按出招次数左右交替：首次为正手斜劈（右上→左下），
   * 第二刀反手斜劈（左上→右下），连招就是一路左右横劈 */
  let slashDir = -1;

  /* 每套装扮只构建一次，之后常驻缓存、靠 visible 翻转切换：
   * 换装不再走「销毁旧网格 + 重建 50+ 网格」的路径，
   * 领奖时确认穿戴只花一次可见性翻转，不会在帧内造成卡顿尖峰。 */
  const outfitCache = new Map();

  function ensureOutfitBody(id) {
    const cached = outfitCache.get(id);
    if (cached) return cached;
    const source = buildCharacter(CHARACTER, { outfit: id });
    const built = buildSkinnedRig(source, rig, { poseBones });
    /* 灵气是 Points，自动蒙皮只会搬走 Mesh，因此在蒙皮结果上重新挂一次 */
    attachOutfitAura(built, outfitShape(CHARACTER, id));
    disposeObject(source);
    built.visible = false;
    built.userData.cloth = createClothMotion(built);
    bodyRoot.add(built);
    /* 骨骼是五套装扮共用的一套，buildSkinnedRig 每建一套都会把骨骼根挪进新身体。
     * 开局预热是逐套建、建完立刻标成不可见，骨骼若留在最后建的那套里，
     * 挂在手骨上的佩剑会跟着那套身体一起被隐藏——所以建完就搬回可见的身体 */
    if (body && built !== body && rig.rootBone.parent !== body) body.add(rig.rootBone);
    outfitCache.set(id, built);
    return built;
  }

  /* 接触阴影
   * ------------------------------------------------------------
   * 角色每帧都在动，而阴影图只在光源/范围变化时才重绘（见 main.js 的 refreshShadow），
   * 逐帧重绘整张阴影图代价太高，所以贴一张「径向渐变的贴地圆片」当接触阴影：
   *   · 位置每帧跟着脚底走，随时跟脚，不像阴影图那样有滞后；
   *   · 几何体与贴图全模块共享，每个角色只多一次 draw call；
   *   · 保留深度测试，被台阶、墙面挡住时自然消失。 */
  const shadowRoot = new THREE.Group();
  shadowRoot.name = 'swordsmanShadow';
  shadowRoot.add(createBlobShadow(1.7, 0.5));

  function showOutfitBody(id) {
    const next = ensureOutfitBody(id);
    if (next !== body) {
      if (body) body.visible = false;
      next.visible = true;
      body = next;
      cloth = next.userData.cloth || null;
    }
    /* 换装时骨骼同样要跟着身体走：骨骼（以及手骨上的佩剑）留在上一套里的话，
     * 新身体只会剩下一具不会动的网格，佩剑则继续隐身 */
    if (rig.rootBone.parent !== next) next.add(rig.rootBone);
    outfit = id;
  }

  /* 预生成全部装扮并逐套交给 warm 钩子做离屏预编译，
   * 正式换装时管线已经编译好，切换只剩一次 visible 翻转 */
  let outfitWarmHook = null;

  async function prefetchOutfits(warm) {
    if (warm) outfitWarmHook = warm;
    for (const id of OUTFIT_IDS) {
      const built = ensureOutfitBody(id);
      if (!outfitWarmHook) continue;
      built.visible = true;
      await outfitWarmHook(built);
      built.visible = built === body;
    }
  }

  /* 兵器建好一次就常驻缓存：换武器只是把对应的那一柄从隐藏翻成可见，
   * 几何构建、材质生成、特效实例都不再落在切换的那次调用栈里。
   * 五柄剑在开局后的空闲帧里预生成 + 离屏预编译（prefetchWeapons），
   * 真正拿到新兵器时只剩一次 visible 翻转，主线程不会被阻断。 */
  const weaponCache = new Map();

  function ensureWeapon(level) {
    const cached = weaponCache.get(level);
    if (cached) return cached;
    const built = buildWeapon(level);
    built.position.set(0, GRIP_Y, 0);
    built.visible = false;
    weaponHolder.add(built);
    weaponCache.set(level, built);
    return built;
  }

  function showWeapon(level) {
    const next = ensureWeapon(level);
    if (next === weapon) return;
    if (weapon) weapon.visible = false;
    next.visible = true;
    const spec = WEAPONS[level];
    /* 剑尖节点给战斗系统取世界坐标用（剑气 / 挥斩特效都从这里发射）；
     * add() 会自动把它从上一柄剑上摘下来 */
    bladeTip.position.set(0, (spec.baseY ?? 0.052) + spec.blade + 0.03, 0);
    next.add(bladeTip);
    weapon = next;
    weaponLevel = level;
  }

  /* 预生成队列：逐柄生成，每柄生成后交给 warm 钩子做离屏预编译。
   * 钩子是异步的（compileAsync），整批自然摊到多帧上，不会一帧里堆满活 */
  let warmHook = null;
  let warmQueue = [];

  async function warmNext() {
    while (warmQueue.length) {
      const level = warmQueue.shift();
      const built = ensureWeapon(level);
      if (!warmHook) continue;
      built.visible = true;
      await warmHook(built);
      /* 预热期间刚好切到这一柄（领奖时）就别把它藏回去 */
      built.visible = built === weapon;
    }
  }

  function prefetchWeapons(warm) {
    if (warm) warmHook = warm;
    warmQueue = [];
    for (let level = 0; level < WEAPONS.length; level++) warmQueue.push(level);
    return warmNext();
  }

  /* 姿态由「是否移动 + 是否出招」自动决定，这里只保留对外的兼容入口；
   * ride 是强制姿态（骑龙时由龙每帧指定），下一次普通姿态调用会解除它 */
  function setPose(next) {
    if (next === 'strike') {
      swing('slash');
      return;
    }
    if (next === 'ride') {
      forcedPose = POSE.ride;
      return;
    }
    if (next === 'idle' || next === 'walk' || next === 'run') forcedPose = null;
  }

  function setStance(next) {
    stance = next === 'combat' ? 'combat' : 'peace';
  }

  function swing(kind = 'slash') {
    slashDir = -slashDir;
    attack = { kind, t: 0, dur: kind === 'spin' ? 0.72 : 0.6 };
    /* 连招时姿态还停在挥斩上，setPose 对同一姿态不会重开时钟，
     * 这里显式重起一轮，顺便把新的劈砍方向喂进姿态 */
    if (player.pose === 'strike') player.restart(slashDir);
  }

  function applyOutfit(next) {
    if (!next || next === outfit) return;
    showOutfitBody(next);
  }

  function applyWeapon(level) {
    const next = Math.max(0, Math.min(WEAPONS.length - 1, level));
    if (next === weaponLevel) return;
    showWeapon(next);
  }

  function update(time, moving, speed = 1, running = false) {
    /* 用真实帧间隔推进姿态与布料，掉帧时动作不会跟着变慢；
     * 首帧与切模式回来时 lastTime 为空或跳变过大，一律按一帧起步 */
    const raw = lastTime === null ? 0 : Math.max(0, time - lastTime);
    lastTime = time;
    const dt = Math.min(0.05, raw || 1 / 60);
    const target = forcedPose !== null
      ? forcedPose
      : attack ? POSE.strike : moving ? (running ? POSE.run : POSE.walk) : POSE.idle;
    player.setPose(target, slashDir);
    player.update(dt);
    if (cloth) cloth.update(dt);
    if (body && body.userData.fx) body.userData.fx.update(dt);
    if (weapon && weapon.userData.fx) weapon.userData.fx.update(dt);
    /* 阴影贴着脚底走：group.position.y 就是脚下的可站表面（地面/桥面/台阶），
     * 角色被隐藏（御龙飞行）时阴影一起收起 */
    shadowRoot.position.set(group.position.x, group.position.y + 0.05, group.position.z);
    shadowRoot.visible = group.visible;
    if (attack) {
      attack.t += dt * speed;
      if (attack.t >= attack.dur) attack = null;
    }
  }

  showOutfitBody(START_OUTFIT);
  showWeapon(START_WEAPON);
  player.setPose(POSE.idle);

  return {
    group,
    shadowRoot,
    update,
    setPose,
    setStance,
    swing,
    applyOutfit,
    applyWeapon,
    prefetchWeapons,
    prefetchOutfits,
    bladeTip,
    get attacking() { return attack ? attack.t / attack.dur : -1; },
    get stance() { return stance; },
    get outfit() { return outfit; },
    get weaponLevel() { return weaponLevel; },
    get drawn() { return weapon; },
  };
}