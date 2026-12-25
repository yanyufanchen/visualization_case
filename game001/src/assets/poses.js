/**
 * 角色骨骼姿态库
 * ------------------------------------------------------------
 * 程序化骨骼动画：待机呼吸 / 行走巡游 / 奔跑疾行 / 斜劈挥斩 / 骑乘跨坐。
 * 每套姿态只改写骨骼的局部旋转（欧拉角），不触碰骨骼位移，
 * 因此蒙皮权重与 T-pose 静止姿态完全一致，切换姿态不会破坏网格。
 *
 * 骨骼局部轴向约定（与 rig.js 的 T-pose 一致）：
 *   脊柱链朝 +Y 生长 → 绕 X 正旋为前俯，绕 Y 为左右扭转；
 *   手臂链朝 ±X 生长 → 右臂绕 Z 正旋为上抬、绕 Y 负旋为前摆；
 *   腿链朝 −Y 生长   → 绕 X 负旋为前迈，胫骨绕 X 正旋为屈膝。
 *   角色正面朝 +Z（五官与鼻梁都在 +Z 侧）。
 *
 * 播放器负责「上一姿态 → 当前姿态」的 0.28s smoothstep 交叉淡入，
 * 图鉴切换按钮时不会出现姿态跳变。
 */

const TAU = Math.PI * 2;
const FADE = 0.28;

function smooth(t, a, b) {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** 待机：重心微沉、胸腔呼吸、头部轻摆 */
function idle(s, t) {
  const breath = Math.sin(t * 1.35);
  s('spine01', 0.020 + breath * 0.016, 0, 0);
  s('spine02', 0.016 + Math.sin(t * 1.35 + 0.5) * 0.020, Math.sin(t * 0.55) * 0.030, 0);
  s('neck', -0.018 - breath * 0.012, Math.sin(t * 0.42) * 0.060, 0);
  s('head', Math.sin(t * 1.35 + 0.9) * 0.026, Math.sin(t * 0.62) * 0.070, Math.sin(t * 0.5) * 0.020);
  s('clavicleR', 0, 0, -0.030 + breath * 0.016);
  s('clavicleL', 0, 0, 0.030 - breath * 0.016);
  /* 双臂自然垂落：绕 Z 负旋约 74°，上臂贴住身侧只留一点外张避免穿袍；
   * 肘部微屈、手心内收，佩剑才会稳稳落在掌中而不是浮在体侧 */
  s('upperArmR', 0, -0.10 - breath * 0.030, -1.290 + breath * 0.026);
  s('upperArmL', 0, 0.10 + breath * 0.030, 1.290 - breath * 0.026);
  s('foreArmR', 0, -0.16, -0.10);
  s('foreArmL', 0, 0.16, 0.10);
  s('handR', 0, -0.06, 0.05);
  s('handL', 0, 0.06, -0.05);
  s('thighR', -0.020, 0, -0.030);
  s('thighL', 0.020, 0, 0.030);
  s('shinR', 0.040, 0, 0);
  s('shinL', 0.020, 0, 0);
  s('footR', -0.020, 0, 0);
  s('footL', -0.020, 0, 0);
}

/** 行走：骨盆与胸腔反向扭转，四肢交替摆动，1.15 秒一个完整步频 */
function walk(s, t) {
  const ph = ((t % 1.15) / 1.15) * TAU;
  const swing = Math.sin(ph);
  s('hips', 0, -0.070 * swing, 0);
  s('spine01', 0.030, 0.050 * swing, 0);
  s('spine02', 0.020, 0.090 * swing, 0);
  s('neck', -0.020, -0.050 * swing, 0);
  s('head', 0, -0.060 * swing, 0);
  s('thighR', -0.480 * swing, 0, -0.030);
  s('thighL', 0.480 * swing, 0, 0.030);
  s('shinR', 0.130 + 0.550 * Math.max(0, Math.sin(ph - 1.0)), 0, 0);
  s('shinL', 0.130 + 0.550 * Math.max(0, Math.sin(ph - 1.0 + Math.PI)), 0, 0);
  s('footR', 0.100 - 0.200 * swing, 0, 0);
  s('footL', 0.100 + 0.200 * swing, 0, 0);
  s('upperArmR', 0, 0.340 * swing - 0.100, -1.180);
  s('upperArmL', 0, -0.340 * swing + 0.100, 1.180);
  s('foreArmR', 0, -0.260, -0.080);
  s('foreArmL', 0, 0.260, 0.080);
}

/**
 * 奔跑：躯干前倾、大步幅高抬腿，0.62 秒一个完整步频（约为行走的 1.85 倍）。
 * 与行走的差别不只是「放快」：前倾角、摆幅、屈膝深度、摆臂幅度都按疾行重设，
 * 疾行时一眼就能和巡游区分开。持剑的右臂摆幅收小、肘部常屈，
 * 剑身才不会随大摆臂扫到地面或自己腿。
 */
function run(s, t) {
  const ph = ((t % 0.62) / 0.62) * TAU;
  const swing = Math.sin(ph);
  const liftR = Math.max(0, Math.sin(ph - 1.0));
  const liftL = Math.max(0, Math.sin(ph - 1.0 + Math.PI));
  /* 单脚触地带来的上下起伏，一倍步频 */
  const bounce = Math.cos(ph * 2);

  s('hips', 0.070 + bounce * 0.020, -0.140 * swing, 0);
  s('spine01', 0.150, 0.090 * swing, 0);
  s('spine02', 0.080, 0.170 * swing, 0);
  s('neck', -0.120, -0.090 * swing, 0);
  s('head', -0.110 - bounce * 0.020, -0.100 * swing, 0);
  s('clavicleR', 0, 0, -0.060);
  s('clavicleL', 0, 0, 0.060);

  s('thighR', -0.150 - 0.900 * swing, 0, -0.045);
  s('thighL', -0.150 + 0.900 * swing, 0, 0.045);
  s('shinR', 0.220 + 1.150 * liftR, 0, 0);
  s('shinL', 0.220 + 1.150 * liftL, 0, 0);
  s('footR', 0.020 - 0.340 * swing, 0, 0);
  s('footL', 0.020 + 0.340 * swing, 0, 0);

  /* 左摆臂（空手）幅度大；右臂持剑，摆幅小且肘部保持弯曲，剑尖收在身后 */
  s('upperArmR', 0, -0.180 + 0.850 * swing, -1.050);
  s('foreArmR', 0, -1.050, -0.120);
  s('handR', 0, -0.150, 0.080);
  s('upperArmL', 0, 0.060 - 0.340 * swing, 1.060);
  s('foreArmL', 0, 0.620, 0.120);
  s('handL', 0, 0.120, -0.060);
}

/**
 * 挥斩：斜向横劈，左右交替 —— 不是上举直劈。
 *   dir = +1 正手斜劈：右上起势，剑身斜着扫过体前落到左下；
 *   dir = −1 反手斜劈：收肘于左肩前，反手向右下劈出。
 * 0.62 秒一轮，与战斗系统 0.6 秒的出招节奏对齐；起势与收势都回到垂落位，
 * 收招后交叉淡回待机不会跳变。
 * 注意：持剑手是 rig 的 L 骨 —— 手臂链朝 −X 生长，那一侧才是角色右手。
 */
function strike(s, t, dir = 1) {
  const p = (t % 0.62) / 0.62;
  const d = dir < 0 ? -1 : 1;

  /* 三段关键帧：rest → 起势 high → 劈出 low → 收回 rest。
   * 起势 0.02–0.22，劈出 0.22–0.50，收势 0.50–0.88，剩下的时间停在垂落位，
   * 出招结束（0.6s）时姿态已经回稳，淡回待机不会有突兀的残余动作 */
  const up = smooth(p, 0.02, 0.22);
  const cut = smooth(p, 0.22, 0.50);
  const back = smooth(p, 0.50, 0.88);
  const seq = (rest, high, low) => rest + (high - rest) * up + (low - high) * cut + (rest - low) * back;

  /* 躯干：起势反向开肩蓄力，劈出顺着刀势扭转，收势回正 */
  const twist = d * seq(0, -0.300, 0.340);
  s('hips', 0, twist * 0.550, 0);
  s('spine01', seq(0.030, 0.020, 0.120), twist * 0.700, 0);
  s('spine02', seq(0.020, 0.010, 0.070), twist, 0);
  s('neck', seq(-0.020, -0.010, -0.030), -twist * 0.550, 0);
  s('head', seq(0, 0.020, -0.060), -twist * 0.750, 0);

  /* 持剑臂。Z 负＝上抬、Z 正＝下压（手臂链朝 −X 生长，所以正旋是往下）：
   *   正手：−1.10（右上）一路扫到 +1.85（左下），是贯穿体前的斜向横劈；
   *   反手：起势留在右上但收肘，靠翻腕把剑指向左上，再反手压到右下 */
  const zUp = d > 0 ? -1.100 : -0.950;
  const zLow = d > 0 ? 1.850 : 0.550;
  s('upperArmL', 0, seq(0.100, d > 0 ? -0.300 : 0.200, d > 0 ? 0.550 : 0.350), seq(1.290, zUp, zLow));
  /* 锁骨前送：劈到体前时整条手臂平面向前旋，握拳落在身前而不是压进胸腔，
   * 剑身也顺势转到体前，横劈的收势才不会穿过袍子 */
  s('clavicleL', 0, seq(0, d > 0 ? -0.080 : 0.120, 0.380), seq(0.030, -0.090, -0.020));
  s('foreArmL', 0,
    seq(0.160, d > 0 ? 0.450 : 1.350, d > 0 ? 0.150 : 0.200),
    seq(0.100, d > 0 ? -0.100 : -0.050, 0.050));
  /* 翻腕：正手顺劈势把刃压向左下，反手先向上翻再压回右下 */
  s('handL', 0,
    seq(0.060, d > 0 ? -0.300 : 0.900, d > 0 ? 0.500 : -0.350),
    seq(-0.050, d > 0 ? -0.150 : 0.150, 0.250));

  /* 另一只手甩开做配重 */
  s('upperArmR', 0, seq(-0.100, 0.050, 0.350), seq(-1.290, -1.150, -1.000));
  s('foreArmR', 0, seq(-0.160, -0.400, -0.650), -0.100);
  s('handR', 0, -0.060, 0.050);

  /* 劈出时沉身进步，持剑侧腿在前 */
  s('thighL', seq(0.020, 0.060, -0.180), 0, seq(0.030, 0.050, 0.070));
  s('thighR', seq(-0.020, -0.060, 0.120), 0, seq(-0.030, -0.050, -0.070));
  s('shinL', seq(0.020, 0.040, 0.240), 0, 0);
  s('shinR', seq(0.040, 0.060, 0.160), 0, 0);
  s('footL', seq(-0.020, -0.010, 0.060), 0, 0);
  s('footR', seq(-0.020, -0.010, 0.030), 0, 0);
}

/** 行礼：双肘前收抱拳、上身微躬，呼吸带动幅度 */
function salute(s, t) {
  const breath = Math.sin(t * 1.1);
  const bow = 0.160 + breath * 0.035;
  s('hips', 0.020, 0, 0);
  s('spine01', bow * 0.6, 0, 0);
  s('spine02', bow * 0.8, 0, 0);
  s('neck', 0.040, 0, 0);
  s('head', 0.100 + breath * 0.020, 0, 0);
  s('clavicleR', 0, -0.100, -0.050);
  s('clavicleL', 0, 0.100, 0.050);
  s('upperArmR', 0, -0.620, -0.640);
  s('upperArmL', 0, 0.620, 0.640);
  s('foreArmR', 0, -1.350, 0.300);
  s('foreArmL', 0, 1.350, -0.300);
  s('handR', 0, -0.300, 0.200);
  s('handL', 0, 0.300, -0.200);
  s('thighR', -0.020, 0, -0.030);
  s('thighL', 0.020, 0, 0.030);
  s('shinR', 0.050, 0, 0);
  s('shinL', 0.050, 0, 0);
}

/**
 * 骑乘：跨坐龙背，双腿向两侧大幅张开、膝盖抬到胯高，双臂前伸控缰。
 * 这套姿态由龙在每帧强制播放，玩家在龙背上与地面上的造型完全一致，
 * 只有骨骼姿态不同。躯干随龙背起伏做低频摆动，避免像钉在鞍上的木偶。
 */
function ride(s, t) {
  const sway = Math.sin(t * 1.6);
  const bob = Math.sin(t * 2.4);
  s('hips', 0.120 + bob * 0.020, sway * 0.040, 0);
  s('spine01', 0.070, sway * 0.050, 0);
  s('spine02', 0.040, sway * 0.060, 0);
  s('neck', -0.090, -sway * 0.030, 0);
  s('head', -0.060, -sway * 0.050, 0);
  /* 双臂前伸：上臂绕 Z 收下、绕 Y 前摆，肘部随龙背起伏微屈 */
  s('clavicleR', 0, -0.120, -0.040);
  s('clavicleL', 0, 0.120, 0.040);
  s('upperArmR', 0, -0.860 - bob * 0.040, -0.760);
  s('upperArmL', 0, 0.860 + bob * 0.040, 0.760);
  s('foreArmR', 0, -0.520, 0.140);
  s('foreArmL', 0, 0.520, -0.140);
  s('handR', 0, -0.160, 0.120);
  s('handL', 0, 0.160, -0.120);
  /* 跨坐：大腿前抬近水平并外张，小腿下垂扣住龙身两侧 */
  s('thighR', -1.240, 0, -0.560);
  s('thighL', -1.240, 0, 0.560);
  s('shinR', 1.380, 0, 0);
  s('shinL', 1.380, 0, 0);
  s('footR', -0.180, 0, 0);
  s('footL', -0.180, 0, 0);
}

const POSES = [
  { id: 'idle', label: '待机 · 呼吸', desc: '重心微沉，胸腔起伏，头部轻摆', apply: idle },
  { id: 'walk', label: '行走 · 巡游', desc: '四肢交替摆动，骨盆与胸腔反向扭转', apply: walk },
  { id: 'run', label: '奔跑 · 疾行', desc: '躯干前倾、大步高抬腿，持剑臂收肘护剑', apply: run },
  { id: 'strike', label: '挥斩 · 斜劈', desc: '正手与反手斜向横劈交替，右上→左下、左上→右下', apply: strike },
  { id: 'salute', label: '抱拳 · 行礼', desc: '双肘前收抱拳，上身微躬', apply: salute },
  { id: 'ride', label: '骑乘 · 跨坐', desc: '跨坐龙背，双腿外张扣住龙身，双臂前伸控缰', apply: ride },
];

export const POSE_LIST = POSES.map(({ id, label, desc }) => ({ id, label, desc }));

export function poseMeta(index) {
  const pose = POSES[Math.max(0, Math.min(POSES.length - 1, index))];
  return { id: pose.id, label: pose.label, desc: pose.desc };
}

/**
 * 生成一个姿态播放器
 * @param {object} bones rig.js 产出的骨骼字典（名称 → Bone）
 */
export function createPosePlayer(bones) {
  const names = Object.keys(bones);
  const prevMap = {};
  const nextMap = {};
  for (const name of names) {
    prevMap[name] = [0, 0, 0];
    nextMap[name] = [0, 0, 0];
  }

  let index = 0;
  let from = 0;
  let blend = 1;
  let clock = 0;
  /* 姿态参数：目前只有挥斩用（+1 正手斜劈 / −1 反手斜劈） */
  let arg = 1;

  function evaluate(map, poseIndex, time) {
    for (const name of names) {
      const v = map[name];
      v[0] = 0;
      v[1] = 0;
      v[2] = 0;
    }
    POSES[poseIndex].apply((name, x, y, z) => {
      const v = map[name];
      if (!v) return;
      v[0] += x;
      v[1] += y;
      v[2] += z;
    }, time, arg);
  }

  function commit(k) {
    for (const name of names) {
      const a = prevMap[name];
      const b = nextMap[name];
      bones[name].rotation.set(
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
      );
    }
  }

  function update(dt) {
    clock += dt;
    blend = Math.min(1, blend + dt / FADE);
    const k = blend * blend * (3 - 2 * blend);
    evaluate(prevMap, from, clock);
    evaluate(nextMap, index, clock);
    commit(k);
  }

  /**
   * 切换姿态；arg 会立刻生效（换向时不必等下一次过渡）
   */
  function setPose(next, poseArg) {
    if (poseArg !== undefined) arg = poseArg;
    const target = Math.max(0, Math.min(POSES.length - 1, next));
    if (target === index) return;
    from = index;
    index = target;
    blend = 0;
    clock = 0;
  }

  /**
   * 重起当前姿态的时钟：连招时姿态还是挥斩，但每一刀都要从头播，
   * 并且要把新的劈砍方向换进去
   */
  function restart(poseArg) {
    if (poseArg !== undefined) arg = poseArg;
    clock = 0;
    blend = 1;
  }

  function reset() {
    for (const name of names) bones[name].rotation.set(0, 0, 0);
  }

  evaluate(nextMap, index, 0);
  commit(1);

  return {
    update,
    setPose,
    restart,
    reset,
    get index() { return index; },
    get pose() { return POSES[index].id; },
  };
}