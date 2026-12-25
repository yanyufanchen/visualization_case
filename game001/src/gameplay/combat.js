import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createBlobShadow } from '../entities/swordsman.js';
import { buildCharacter, MEASURE } from '../assets/characters.js';
import { rigDim, disposeObject } from '../assets/index.js';
import { createHumanoidRig, buildSkinnedRig, createPoseBones } from '../entities/rig.js';
import { createPosePlayer } from '../assets/poses.js';
import { buildWeapon } from '../assets/weapons.js';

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

/* 三档敌兵只差数值与佩剑等级：外观统一使用图鉴里的「敌兵 · 甲」，
 * 兵器按档位取图鉴的五柄剑（0 青锋 / 1 流云 / 2 霜刃），等级越高剑身越亮 */
const TIER_LOOK = [
  { weapon: 0, hp: 58, dmg: 7, speed: 2.5, name: '游魂刀客' },
  { weapon: 1, hp: 88, dmg: 10, speed: 2.9, name: '铁面刀卫' },
  { weapon: 2, hp: 126, dmg: 14, speed: 3.2, name: '玄甲刀将' }
];

const OUTFIT_ORDER = ['jade', 'crimson', 'ink', 'gold'];
const OUTFIT_NAME = { white: '素白', jade: '青玉', crimson: '赤霞', ink: '玄墨', gold: '鎏金' };
const WEAPON_NAME = ['青锋', '流云', '霜刃', '赤霄', '龙渊'];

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

/* 敌兵统一使用图鉴里的「敌兵 · 甲」角色：
 *   原型只构建一次（建模 + 自动蒙皮 + 按材质合并网格），之后每个敌人都是
 *   SkeletonUtils 克隆 —— 几何与材质全程共享，新增一个敌人只需复制骨骼并绑定，
 *   不再重建几十个网格，营地进出时也不会再出现帧内构建导致的卡顿尖峰。
 * 兵器按档位取图鉴的五柄剑，同样只建一次、之后克隆复用。 */
const ENEMY_CHARACTER = 'soldier';
/* 持剑手与玩家一致：骨架的 L 骨才是角色右手，握把旋转沿用 swordsman 的解 */
const ENEMY_GRIP = { pos: [-0.045, 0, 0], rot: [1.316, 0.150, 0.565] };
const ENEMY_POSE = { idle: 0, walk: 1, run: 2, strike: 3 };

let enemyProto = null;
const enemyWeaponProtos = new Map();

/** 把同一材质的网格合并成一个 SkinnedMesh：46 个网格 → 19 个，Draw Call 减半 */
function mergeByMaterial(root, skeleton) {
  const groups = new Map();
  for (const mesh of root.userData.rig.meshes) {
    const list = groups.get(mesh.material);
    if (list) list.push(mesh);
    else groups.set(mesh.material, [mesh]);
  }
  const merged = [];
  for (const [material, list] of groups) {
    if (list.length === 1) {
      merged.push(list[0]);
      continue;
    }
    /* 属性集合不一致（比如宝石用非索引几何、布面用索引几何）时
     * mergeGeometries 会返回 null，这时原样保留，绝不丢部件 */
    const geometry = mergeGeometries(list.map((mesh) => mesh.geometry), false);
    if (!geometry) {
      merged.push(...list);
      continue;
    }
    root.remove(...list);
    for (const mesh of list) mesh.geometry.dispose();
    const sm = new THREE.SkinnedMesh(geometry, material);
    sm.name = 'enemy-' + (list[0].name || 'merged');
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.bind(skeleton);
    root.add(sm);
    merged.push(sm);
  }
  root.userData.rig.meshes = merged;
  return merged;
}

function buildEnemyProto() {
  if (enemyProto) return enemyProto;
  const source = buildCharacter(ENEMY_CHARACTER);
  const m = source.userData.measure || MEASURE;
  const rig = createHumanoidRig(rigDim(m));
  const skinned = buildSkinnedRig(source, rig);
  disposeObject(source);
  mergeByMaterial(skinned, rig.skeleton);
  /* userData.rig 里是骨骼与骨架的循环引用，SkeletonUtils 克隆会先 JSON 化
   * userData，留着它必然报循环引用；克隆后骨骼按名字重新收集即可 */
  delete skinned.userData.rig;
  skinned.traverse((object) => { object.userData = {}; });
  enemyProto = { object: skinned, boneNames: Object.keys(rig.bones), height: m.top };
  return enemyProto;
}

function enemyWeaponProto(level) {
  const cached = enemyWeaponProtos.get(level);
  if (cached) return cached;
  const weapon = buildWeapon(level, { fx: false });
  weapon.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });
  enemyWeaponProtos.set(level, weapon);
  return weapon;
}

/** 克隆一套敌兵外观：骨架独立（可单独做动作），几何与材质与原形共享 */
function cloneEnemyRig() {
  const proto = buildEnemyProto();
  const body = cloneSkinned(proto.object);
  const wanted = new Set(proto.boneNames);
  const boneMap = {};
  body.traverse((object) => {
    if (object.isBone && wanted.has(object.name)) boneMap[object.name] = object;
  });
  /* 必须在挂进场景之前建立姿态适配器：适配器按「父骨世界朝向」换算局部四元数，
   * 此时整棵树还没有任何世界旋转，换算出的基准才是干净的 T-pose */
  const poseBones = createPoseBones(boneMap);
  const player = createPosePlayer(poseBones);
  return { body, bones: boneMap, player };
}

/* 敌兵外观池：营地离开视野后不销毁、只回收，再次进入视野时直接取用，
 * 省掉重新克隆骨架与上传贴图的开销，这是原版营地进出卡顿的主因 */
const enemyRigPool = [];
const ENEMY_POOL_MAX = 72;

function takeEnemyRig() {
  return enemyRigPool.pop() || cloneEnemyRig();
}

function recycleEnemyRig(visual) {
  /* 佩剑是原型的克隆，档位可能不同，回收时摘下、复用时按新档位重新挂 */
  if (visual.weapon) {
    visual.weapon.removeFromParent();
    visual.weapon = null;
  }
  /* 骨架网格的几何体与原形共享，不能 dispose，超出池容量时直接丢弃引用交给 GC */
  if (enemyRigPool.length < ENEMY_POOL_MAX) enemyRigPool.push(visual);
}

function buildEnemy(tier, level) {
  const look = TIER_LOOK[tier];
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  const model = new THREE.Group();
  model.rotation.y = Math.PI;
  pivot.add(model);
  group.add(pivot);

  const visual = takeEnemyRig();
  model.add(visual.body);
  const weapon = enemyWeaponProto(look.weapon).clone(true);
  weapon.position.set(...ENEMY_GRIP.pos);
  weapon.rotation.set(...ENEMY_GRIP.rot);
  visual.bones.handL.add(weapon);
  visual.weapon = weapon;

  const bar = makeBar();
  bar.sprite.position.y = 2.14;
  group.add(bar.sprite);

  const maxHp = Math.round(look.hp * (1 + (level - 1) * 0.32));
  paintBar(bar, 1);
  return {
    group, pivot, model, bar, visual, look, tier,
    maxHp, hp: maxHp,
    state: 'idle', phase: Math.random() * 6.28,
    wind: 0, strike: 0, hitDone: false, cd: rand(0.4, 1.4),
    slashDir: 1,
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
  /* 营地加载半径与常驻数量都放宽：原来是 100 进 / 160 出、最多 3 个营地，
   * 漫游时一旦走出这个圈，身后的营地连同敌兵会被整体回收，看起来就是「敌人不见了」。
   * 现在 210 进 / 340 出、常驻 5 个营地，敌兵活动半径同步放大到 220，
   * 走回头路时营地还在、敌兵也还在原地。 */
  const MAX_CAMPS = 5;
  const CAMP_ENTER = 210;
  const CAMP_LEAVE = 340;
  const BAR_RANGE = 40;
  const LIVE_RANGE = 220;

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
    btnQi: document.getElementById('btnQi'),
    rewardCard: document.getElementById('rewardCard'),
    rewardTitle: document.getElementById('rewardTitle'),
    rewardName: document.getElementById('rewardName'),
    rewardHint: document.getElementById('rewardHint'),
    rewardWear: document.getElementById('rewardWear'),
    rewardKeep: document.getElementById('rewardKeep')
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

  /* 右下角「新得」确认卡：拿到新兵器 / 新装扮时先问一句，确认后才真正换上。
   * 不确认则收进行囊（数值与外观都不变），避免玩家被强行换掉顺手的装备 */
  let pendingReward = null;
  /* 行囊：选「暂存」的装备不会丢，同类各留一件；
   * 之后点 HUD 上的「兵 / 衣」名字就能重新翻出来穿戴 */
  const pouch = [];

  function stashReward(reward) {
    const index = pouch.findIndex((item) => item.kind === reward.kind);
    if (index >= 0) pouch.splice(index, 1);
    pouch.unshift(reward);
  }

  function reopenReward(kind) {
    const reward = pouch.find((item) => item.kind === kind);
    if (reward) showRewardCard(reward);
  }

  function showRewardCard(reward) {
    if (!el.rewardCard) return;
    /* 前一张卡还没处理完就又掉了一件：先把上一件按「暂存」处理掉，不吞奖励 */
    if (pendingReward) settleReward(false);
    pendingReward = reward;
    el.rewardTitle.textContent = reward.title;
    el.rewardName.textContent = reward.name;
    el.rewardHint.textContent = reward.hint;
    el.rewardWear.textContent = reward.wearLabel;
    el.rewardCard.classList.add('show');
  }

  function hideRewardCard() {
    if (el.rewardCard) el.rewardCard.classList.remove('show');
    pendingReward = null;
  }

  function settleReward(wear) {
    const reward = pendingReward;
    if (!reward) return;
    hideRewardCard();
    const index = pouch.indexOf(reward);
    if (index >= 0) pouch.splice(index, 1);
    if (wear) {
      reward.apply();
      toast('已换上 · ' + reward.name, reward.tone || 'gold');
    } else {
      stashReward(reward);
      toast('已收下 · 留在行囊', 'jade');
    }
    syncHud();
  }

  if (el.rewardWear) el.rewardWear.addEventListener('click', () => settleReward(true));
  if (el.rewardKeep) el.rewardKeep.addEventListener('click', () => settleReward(false));
  if (el.weaponLabel) el.weaponLabel.addEventListener('click', () => reopenReward('weapon'));
  if (el.outfitLabel) el.outfitLabel.addEventListener('click', () => reopenReward('outfit'));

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
    /* 角色几何与材质由原型共享，这里只能把外观摘下来放回池子，
     * 逐敌独有的只有血条贴图与它的精灵材质 */
    enemy.pivot.remove(enemy.model);
    if (enemy.shadow) enemy.shadow.removeFromParent();
    recycleEnemyRig(enemy.visual);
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
    /* 接触阴影挂在战斗根节点上，而不是敌兵 group：
     * 敌兵死亡时会整体侧翻并缩水，挂在 group 下阴影会跟着歪掉 */
    enemy.shadow = createBlobShadow(1.35, 0.42);
    root.add(enemy.shadow);
    root.add(enemy.group);
    enemies.push(enemy);
    return enemy;
  }

  /* 营地入视野时不再一口气放出 20 个敌兵：那样单帧要克隆 20 套骨架、
   * 挂 20 把剑、建 20 张血条贴图，必然掉一帧。
   * 现在只登记「还差几个」，由 drainCamps 每帧补 3 个，
   * 半秒内自然铺满，玩家几乎察觉不到，帧时间也保持平稳 */
  const CAMP_SPAWN_PER_FRAME = 3;

  function drainCamp(camp, budget) {
    const take = Math.min(budget, camp.pending);
    for (let i = 0; i < take; i++) {
      camp.pending -= 1;
      const enemy = spawnRoamer(camp, camp.rng);
      if (enemy) camp.enemies.push(enemy);
    }
    return take;
  }

  function drainCamps() {
    /* 御龙飞行时战斗暂停，此时补兵只会在飞行中制造无谓的帧开销，
     * 等落地恢复战斗再继续补 */
    if (!active) return;
    let budget = CAMP_SPAWN_PER_FRAME;
    for (const camp of camps) {
      if (!budget) break;
      if (!camp.loaded || !camp.pending) continue;
      budget -= drainCamp(camp, budget);
    }
  }

  function loadCamp(camp) {
    if (camp.loaded) return;
    camp.loaded = true;
    camp.rng = mulberry32(camp.seed);
    camp.pending = CAMP_COUNT;
    /* 这里不再当帧放出第一个敌兵：降落时会一次装载好几个营地，每个营地当帧
     * 克隆一具骨架、挂一把剑、再建一张血条贴图，就是「落地卡一下」的来源。
     * 统一交给 drainCamps 按帧分摊，半秒内自然铺满，肉眼几乎看不出空营地 */
  }

  function unloadCamp(camp) {
    camp.loaded = false;
    camp.pending = 0;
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
        loaded: false,
        pending: 0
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
      /* 装扮按顺序轮转：素白 → 青玉 → 赤霞 → 玄墨 → 鎏金 → 青玉… */
      const index = OUTFIT_ORDER.indexOf(player.outfit);
      const next = OUTFIT_ORDER[(index + 1) % OUTFIT_ORDER.length];
      showRewardCard({
        kind: 'outfit',
        title: '获得新装扮',
        name: OUTFIT_NAME[next],
        hint: '是否即刻换上新衣？',
        wearLabel: '换 上',
        tone: 'gold',
        apply: () => {
          player.outfit = next;
          walker.applyOutfit(next);
        }
      });
    } else if (roll < 0.68 && player.weapon < WEAPON_NAME.length - 1) {
      const next = player.weapon + 1;
      showRewardCard({
        kind: 'weapon',
        title: '获得新兵器',
        name: WEAPON_NAME[next],
        hint: '是否即刻换用这柄剑？',
        wearLabel: '换 用',
        tone: 'jade',
        apply: () => {
          /* 行囊里的旧奖励可能比当前兵器还低一档，取大值避免被穿回去 */
          player.weapon = Math.max(player.weapon, next);
          walker.applyWeapon(player.weapon);
        }
      });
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

  /* 敌兵动作全部交给姿态播放器：走路 / 待机 / 斜劈三套姿态与玩家、图鉴同源，
   * 只是这里不做插值覆盖，营地里的杂兵按巡逻速度选走路或待机 */
  function poseEnemy(enemy, dt, moved) {
    enemy.moving = moved;
    enemy.phase += dt * (moved ? 6.2 : 1.4);
    const bob = moved ? Math.abs(Math.sin(enemy.phase)) * 0.045 : Math.sin(enemy.phase) * 0.012;
    enemy.pivot.position.y = bob;
    enemy.visual.player.setPose(moved ? ENEMY_POSE.walk : ENEMY_POSE.idle);
    enemy.visual.player.update(dt);
    enemy.group.rotation.y = enemy.yaw;
    const gy = groundY(enemy.group.position.x, enemy.group.position.z);
    if (gy !== null) enemy.group.position.y += (gy - enemy.group.position.y) * Math.min(1, dt * 7);
    /* 阴影跟着脚底走：位置取敌兵 group 的 XZ 与贴地高度，每帧同步一次 */
    if (enemy.shadow && !enemy.dead) {
      enemy.shadow.position.set(
        enemy.group.position.x,
        enemy.group.position.y + 0.05,
        enemy.group.position.z
      );
    }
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

    poseEnemy(enemy, dt, moved);
  }

  function updateEnemy(enemy, dt, t, live) {
    if (enemy.dead) {
      enemy.deathT += dt;
      const p = Math.min(1, enemy.deathT / 0.6);
      enemy.group.rotation.z = p * 1.5;
      enemy.group.position.y -= dt * 0.5;
      if (enemy.shadow) enemy.shadow.visible = false;
      enemy.group.scale.setScalar(1 - p * 0.85);
      if (p >= 1) {
        root.remove(enemy.group);
        if (enemy.shadow) enemy.shadow.removeFromParent();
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
      enemy.slashDir = -enemy.slashDir;
    }

    enemy.phase += dt * (enemy.moving ? 7 : 1.6);
    const bob = enemy.moving ? Math.abs(Math.sin(enemy.phase)) * 0.045 : Math.sin(enemy.phase) * 0.012;
    enemy.pivot.position.y = bob;

    /* 挥斩姿态是 0.62 秒一轮：起势 0.01–0.14s、劈出 0.14–0.31s、收势 0.31–0.55s。
     * 前摇与命中判定直接对齐这段时钟，不必再手写关节角度 */
    if (enemy.state === 'windup') {
      enemy.wind += dt;
      if (enemy.wind >= 0.14) {
        enemy.state = 'strike';
        enemy.strike = 0;
        enemy.hitDone = false;
      }
    } else if (enemy.state === 'strike') {
      enemy.strike += dt;
      if (!enemy.hitDone && enemy.strike >= 0.17) {
        enemy.hitDone = true;
        if (dist < 3.6 && !player.defeated) {
          damagePlayer(Math.round(look.dmg * (1 + (level.index - 1) * 0.18)));
          spawnSpark(tmpVec.set(p.x, p.y + 1.2, p.z), 0xff7a5a);
        }
      }
      if (enemy.strike >= 0.41) {
        enemy.state = 'idle';
        enemy.cd = rand(1.2, 2);
      }
    }

    const posePlayer = enemy.visual.player;
    if (enemy.state === 'windup' || enemy.state === 'strike') {
      posePlayer.setPose(ENEMY_POSE.strike, enemy.slashDir);
    } else {
      posePlayer.setPose(enemy.moving ? ENEMY_POSE.walk : ENEMY_POSE.idle);
    }
    posePlayer.update(dt);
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
      for (const enemy of enemies) {
        enemy.group.visible = false;
        if (enemy.shadow) enemy.shadow.visible = false;
      }
      for (const chest of chests) chest.group.visible = false;
      if (el.stanceChip) el.stanceChip.classList.remove('on');
    } else {
      for (const enemy of enemies) {
        enemy.group.visible = true;
        if (enemy.shadow) enemy.shadow.visible = true;
      }
      for (const chest of chests) chest.group.visible = true;
      refreshCamps(camera.position, false);
      syncHud();
    }
  }

  function setActive(on) {
    active = on;
    /* 战斗暂停时把确认卡收起：未决的奖励转入行囊，不丢；
     * 落地回到漫游后再点 HUD 上的兵器名就能重新翻出来穿戴 */
    if (!on && pendingReward) settleReward(false);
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
    /* 营地敌兵分帧补齐：每帧最多 3 个，避免整营地一次性构建造成的掉帧 */
    drainCamps();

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
      if (enemy.shadow) enemy.shadow.visible = inLive && !enemy.dead;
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

  /* 敌兵预热：原型与三档佩剑在加载阶段就建好并编译管线。
   * 营地第一次进入视野时只剩「克隆骨架」这一步，不会再出现编译卡顿 */
  async function prefetch(warm) {
    await warm(buildEnemyProto().object);
    for (const look of TIER_LOOK) await warm(enemyWeaponProto(look.weapon));
  }

  setStance('peace');
  syncHud();

  return {
    root,
    update,
    attack,
    skill,
    prefetch,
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