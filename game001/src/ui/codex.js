/**
 * 资源图鉴弹窗（界面层，src/ui）
 * ------------------------------------------------------------
 * 一个居中的非全屏浮动面板（金线描边框 + 遮罩），不是铺满整屏的对话框；
 * 面板内沿用双栏骨架：左侧分类 + 条目列表 + 统计，
 * 右侧一块独立的预览画布（单独一个渲染器，只在弹窗打开时渲染）。
 *
 * 渲染管线用 Three.js 的 WebGPU 后端（无 WebGPU 的浏览器自动回落 WebGL2），
 * 后处理对齐官方 webgpu_water 示例的 RenderPipeline：
 * 场景 → MRT(output / emissive) → 色调映射 + sRGB → FXAA，默认不启用辉光。
 *
 * 兵器的自发光（刃面 lit、灵玉 emissive）由 emissive 通道单独输出，
 * 关闭辉光后它只表现为「亮」而非「溢」，衣服也不会再被光晕糊成白团。
 *
 * 交互：拖拽旋转 / 滚轮缩放 / 「自动旋转」开关 / ESC 关闭。
 * 数据全部来自 assets/index.js，因此新增服装或兵器后图鉴会自动出现对应条目。
 */

import * as THREE from 'three';
import { RenderPipeline, PMREMGenerator } from 'three/webgpu';
import { pass, mrt, output, emissive, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CATEGORIES, listAssets, buildAsset, assetStats, libraryTotals, disposeObject, baseReady,
} from '../assets/index.js';
import { POSE_LIST, createPosePlayer } from '../assets/poses.js';
import { createClothMotion } from '../assets/cloth.js';
import { tickForge } from '../assets/materials.js';
import { createEngine } from '../engine.js';

const SPIN_SPEED = 0.42;// 自动旋转速度
const YAW_START = 0.58; // 初始旋转角度
/* 辉光强度：0 = 关闭。开启后只对 MRT 的 emissive 通道做辉光，
 * 衣服这类受光照亮的布料永远不参与，因此不会糊成白团。
 * 刃面自发光（litGain / crackle）写进 emissive，所以这个值决定「剑体自发光」
 * 的强弱；火焰本身（体积火体 / 粒子火舌）是加法混合的亮体，不吃这条通道，
 * 它们的「溢」由自带的辉光几何体负责，不依赖后处理 */
const BLOOM_STRENGTH = 0.62; // 辉光强度

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function createCodex() {
  const dialog = document.getElementById('codex');
  const tabsEl = document.getElementById('codexTabs');
  const listEl = document.getElementById('codexList');
  const statsEl = document.getElementById('codexStats');
  const nameEl = document.getElementById('codexName');
  const descEl = document.getElementById('codexDesc');
  const stageEl = document.getElementById('codexStage');
  const canvas = document.getElementById('codexCanvas');
  const spinBtn = document.getElementById('codexSpin');
  const posesEl = document.getElementById('codexPoses');
  const closeBtn = document.getElementById('codexClose');

  const state = {
    category: CATEGORIES[0].id,
    id: null,
    yaw: YAW_START,
    elev: 0.16,
    zoom: 1,
    spin: true,
    pose: 0,
  };

  let engine = null;
  let renderer = null;
  let pipeline = null;
  let ready = null;
  let scene = null;
  let camera = null;
  let stage = null;
  let floor = null;
  let ring = null;
  let current = null;
  let posePlayer = null;
  let clothMotion = null;
  let baseDist = 3.4;
  let raf = 0;
  let lastTime = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let totals = null;

  /** 首次打开时才创建 GPU 上下文，避免拖慢入园加载；初始化是异步的 */
  function ensureRenderer() {
    if (ready) return ready;
    ready = (async () => {
      /* alpha:false → WebGPU 交换链用 alphaMode:'opaque'（three 的默认值也是 false）。
       * 透明画布每帧都要被合成器与背后的 CSS 渐变再做一次 alpha 混合，
       * 交换链纹理一旦迟到或重建，就会漏出没有 3D 的底色，表现为低频闪一下。
       * 改成不透明后画布就是一块实心图层，混合这一步彻底消失；
       * 代价是 #codexStage 的径向渐变被盖住，所以把底色刷进清屏色
       * （清屏色还要过一遍 ACES 色调映射，取值比目标色亮一档，
       * 最终落在原渐变 #1a2a2c → #0a1418 之间，观感基本一致） */
      engine = createEngine({ canvas, antialias: true, alpha: false, clearColor: 0x1c282e });
      renderer = engine.renderer;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      /* 像素比与尺寸统一交给 resize() 处理：engine.resize 带缓存判断，
       * 尺寸没变就不会重建交换链，避免开窗时多闪一下 */
      await engine.init();

      scene = new THREE.Scene();

      /* engine.init() 已在上面 await 过，fromScene 可以直接同步跑；
       * 旧的 fromSceneAsync 只是「await init + fromScene」的包装，r181 起已废弃 */
      const pmrem = new PMREMGenerator(renderer);
      const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.4;
      pmrem.dispose();

      camera = new THREE.PerspectiveCamera(32, 1, 0.04, 80);
      resize();

      const hemi = new THREE.HemisphereLight(0xdcefff, 0x241f1b, 0.55);
      const key = new THREE.DirectionalLight(0xffe7c8, 1.3);
      key.position.set(3.2, 5.4, 4.2);
      const rim = new THREE.DirectionalLight(0x9fc6e8, 0.7);
      rim.position.set(-3.6, 2.8, -3.2);
      scene.add(hemi, key, rim);

      floor = new THREE.Mesh(
        new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x1b282d, roughness: 0.86, metalness: 0.12 }),
      );
      floor.name = 'codexFloor';
      scene.add(floor);

      ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.008, 6, 96).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xd9b166, roughness: 0.4, metalness: 0.6 }),
      );
      ring.name = 'codexRing';
      scene.add(ring);

      stage = new THREE.Group();
      scene.add(stage);

      /* 后处理管线（对齐官方 webgpu_water 示例）：
       * 场景 → MRT(output / emissive) → 色调映射 + sRGB → FXAA。
       * outputColorTransform 关掉，把色调映射与 sRGB 交给 renderOutput，
       * 这样 FXAA 拿到的是已经压暗成 sRGB 的画面，抗锯齿按屏幕像素走。
       * BLOOM_STRENGTH 为 0：不启用辉光，自发光只「亮」不「溢」，
       * 衣服这类受光面不会再有光晕，需要辉光时把该值调到 1~2 即可。 */
      pipeline = new RenderPipeline(renderer);
      pipeline.outputColorTransform = false;

      const scenePass = pass(scene, camera);
      scenePass.setMRT(mrt({ output, emissive }));

      const beautyPass = scenePass.getTextureNode();
      const bloomPass = BLOOM_STRENGTH > 0
        ? bloom(scenePass.getTextureNode('emissive'), BLOOM_STRENGTH)
        : null;
      const composite = bloomPass ? beautyPass.add(bloomPass) : beautyPass;

      pipeline.outputNode = fxaa(renderOutput(composite));
    })();
    return ready;
  }

  function resize() {
    /* 初始化是异步的：renderer 先就绪、camera 要等 env 预烘焙之后才有，
     * 这期间 ResizeObserver 会先触发，必须两边都判空 */
    if (!engine || !camera) return;
    const width = Math.max(1, stageEl.clientWidth);
    const height = Math.max(1, stageEl.clientHeight);
    /* engine.resize 内部按「逻辑尺寸 + 像素比」做缓存判断，
     * 尺寸没变直接返回 false，不会去动交换链 */
    if (!engine.resize(width, height, devicePixelRatio || 1)) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function applyCamera() {
    if (!camera) return;
    const dist = baseDist * state.zoom;
    camera.position.set(0, Math.sin(state.elev) * dist, Math.cos(state.elev) * dist);
    camera.lookAt(0, 0, 0);
    stage.rotation.y = state.yaw;
  }

  /** 在挂到 stage 之前量出包围盒（此时物体仍为本地单位矩阵，测量不受旋转影响） */
  function measureObject(object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z, 0.2);
    return { size, center, span };
  }

  /** 把资源摆到原点、按包围盒自动取景，并让地面随尺寸缩放 */
  function frameObject(object, measure) {
    object.position.set(-measure.center.x, -measure.center.y, -measure.center.z);

    const halfFov = THREE.MathUtils.degToRad(camera.fov * 0.5);
    baseDist = (measure.span * 0.5) / Math.sin(halfFov) * 1.55;
    if (measure.span < 0.9) baseDist *= 1.14;

    const footY = -measure.size.y * 0.5;
    const floorRadius = Math.max(measure.size.z, measure.span * 0.3) * 0.92;
    floor.position.y = footY;
    floor.scale.setScalar(floorRadius);
    ring.position.y = footY + 0.001;
    ring.scale.setScalar(floorRadius);
  }

  function statsMarkup(object) {
    const stats = assetStats(object);
    const rows = [
      ['三角面', stats.tris.toLocaleString('en-US')],
      ['网格', stats.meshes + ' 个'],
      ['材质', stats.materials + ' 种'],
    ];
    if (totals) {
      rows.push(['全库', totals.items + ' 件']);
      rows.push(['全库面数', totals.tris.toLocaleString('en-US')]);
      rows.push(['全库材质', totals.materials + ' 种']);
    }
    return rows.map(([label, value]) => '<span><em>' + label + '</em><b>' + value + '</b></span>').join('');
  }

  function renderTabs() {
    tabsEl.innerHTML = '';
    for (const category of CATEGORIES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = category.label;
      button.title = category.desc;
      button.classList.toggle('on', category.id === state.category);
      button.addEventListener('click', () => {
        if (state.category === category.id) return;
        state.category = category.id;
        selectItem(category.id, listAssets(category.id)[0].id);
      });
      tabsEl.appendChild(button);
    }
  }

  function renderList() {
    listEl.innerHTML = '';
    for (const item of listAssets(state.category)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label;
      button.classList.toggle('on', item.id === state.id);
      button.addEventListener('click', () => selectItem(state.category, item.id));
      listEl.appendChild(button);
    }
  }

  function renderInfo() {
    const items = listAssets(state.category);
    const item = items.find((entry) => entry.id === state.id) || items[0];
    nameEl.textContent = item.label;
    descEl.textContent = item.desc || '';
  }

  /** 姿态按钮只在「角色」分类出现；四个姿态共用同一副骨架，切换即播放 */
  function renderPoses() {
    posesEl.innerHTML = '';
    posesEl.hidden = !posePlayer;
    if (!posePlayer) return;
    POSE_LIST.forEach((pose, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = pose.label;
      button.title = pose.desc;
      button.classList.toggle('on', i === state.pose);
      button.addEventListener('click', () => {
        state.pose = i;
        posePlayer.setPose(i);
        renderPoses();
      });
      posesEl.appendChild(button);
    });
  }

  function loadPreview() {
    /* 初始化完成前 scene / stage / camera 都还是 null，直接跳过等 ready 后再来 */
    if (!renderer || !scene || !stage || !camera) return;
    posePlayer = null;
    clothMotion = null;
    if (current) {
      if (current.userData.fx) current.userData.fx.dispose();
      stage.remove(current);
      disposeObject(current);
      current = null;
    }
    const object = buildAsset(state.category, state.id);
    const measure = measureObject(object);
    current = object;
    stage.add(object);

    posePlayer = object.userData.rig ? createPosePlayer(object.userData.rig.bones) : null;
    clothMotion = object.userData.rig ? createClothMotion(object) : null;
    if (posePlayer) posePlayer.setPose(state.pose);
    renderPoses();

    stage.rotation.y = state.yaw = YAW_START;
    state.elev = 0.16;
    state.zoom = 1;
    frameObject(object, measure);
    applyCamera();
    statsEl.innerHTML = statsMarkup(object);
  }

  function selectItem(categoryId, id) {
    state.category = categoryId;
    state.id = id;
    renderTabs();
    renderList();
    renderInfo();
    loadPreview();
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = lastTime ? Math.min(0.06, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    if (state.spin && !dragging) {
      state.yaw += dt * SPIN_SPEED;
      stage.rotation.y = state.yaw;
    }
    if (posePlayer) posePlayer.update(dt);
    if (clothMotion) clothMotion.update(dt);
    if (current && current.userData.fx) current.userData.fx.update(dt);
    tickForge(now / 1000);
    if (pipeline) pipeline.render();
    else renderer.render(scene, camera);
  }

  async function open() {
    if (dialog.open) return;
    /* 打上 codex-open：让 index.html 里的规则摘掉 HUD 面板的 backdrop-filter，
     * 否则那些 fixed 图层的独立合成会和 top layer 的弹窗抢顺序，闪出一帧主界面 */
    document.body.classList.add('codex-open');
    dialog.showModal();
    await ensureRenderer();
    if (!dialog.open) return;
    resize();
    if (current) {
      if (current.userData.fx) current.userData.fx.dispose();
      stage.remove(current);
      disposeObject(current);
      current = null;
      posePlayer = null;
      clothMotion = null;
    }
    renderTabs();
    renderList();
    renderInfo();
    /* 角色优先挂到外部基准骨架，加载完成前先不生成，避免先出一版程序化人台 */
    baseReady().then(() => {
      if (!dialog.open) return;
      if (!totals) totals = libraryTotals();
      selectItem(state.category, state.id || listAssets(state.category)[0].id);
      lastTime = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    });
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  dialog.addEventListener('close', () => {
    document.body.classList.remove('codex-open');
  });
  dialog.addEventListener('close', stopLoop);
  dialog.addEventListener('cancel', stopLoop);
  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    /* 弹窗已不是全屏：只有点在面板之外的遮罩上才关闭，
     * 面板自身的留白区域（事件目标同样是 dialog）不算 */
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) close();
  });

  spinBtn.addEventListener('click', () => {
    state.spin = !state.spin;
    spinBtn.classList.toggle('on', state.spin);
    spinBtn.textContent = state.spin ? '自动旋转 · 开' : '自动旋转 · 关';
  });
  spinBtn.classList.add('on');

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    state.yaw += (event.clientX - lastX) * 0.008;
    state.elev = clamp(state.elev + (event.clientY - lastY) * 0.005, -0.35, 0.9);
    lastX = event.clientX;
    lastY = event.clientY;
    applyCamera();
  });
  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('drag');
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.zoom = clamp(state.zoom * (event.deltaY > 0 ? 1.12 : 0.89), 0.55, 2.6);
    applyCamera();
  }, { passive: false });

  const observer = new ResizeObserver(() => {
    if (dialog.open) resize();
  });
  observer.observe(stageEl);
  addEventListener('resize', () => {
    if (dialog.open) resize();
  });

  return {
    open,
    close,
    toggle: () => (dialog.open ? close() : open()),
    isOpen: () => dialog.open,
    refresh: () => {
      totals = null;
      if (dialog.open) {
        totals = libraryTotals();
        selectItem(state.category, state.id || listAssets(state.category)[0].id);
      }
    },
    stats: () => (totals || (totals = libraryTotals())),
  };
}