/**
 * 资源图鉴弹窗
 * ------------------------------------------------------------
 * 复用「三园舆图」的双栏弹窗骨架：左侧分类 + 条目列表 + 统计，
 * 右侧一块独立的预览画布（单独一个 WebGLRenderer，只在弹窗打开时渲染）。
 *
 * 交互：拖拽旋转 / 滚轮缩放 / 「自动旋转」开关 / ESC 关闭。
 * 数据全部来自 assets/index.js，因此新增服装或兵器后图鉴会自动出现对应条目。
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CATEGORIES, listAssets, buildAsset, assetStats, libraryTotals, disposeObject,
} from './assets/index.js';

const SPIN_SPEED = 0.42;
const YAW_START = 0.58;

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
  const closeBtn = document.getElementById('codexClose');

  const state = {
    category: CATEGORIES[0].id,
    id: null,
    yaw: YAW_START,
    elev: 0.16,
    zoom: 1,
    spin: true,
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let stage = null;
  let floor = null;
  let ring = null;
  let current = null;
  let baseDist = 3.4;
  let raf = 0;
  let lastTime = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let totals = null;

  /** 首次打开时才创建 WebGL 上下文，避免拖慢入园加载 */
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));

    scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.9;
    pmrem.dispose();

    camera = new THREE.PerspectiveCamera(32, 1, 0.04, 80);

    const hemi = new THREE.HemisphereLight(0xdcefff, 0x241f1b, 1.2);
    const key = new THREE.DirectionalLight(0xffe7c8, 2.2);
    key.position.set(3.2, 5.4, 4.2);
    const rim = new THREE.DirectionalLight(0x9fc6e8, 1.2);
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
  }

  function resize() {
    if (!renderer) return;
    const width = Math.max(1, stageEl.clientWidth);
    const height = Math.max(1, stageEl.clientHeight);
    renderer.setSize(width, height, false);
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

  function loadPreview() {
    if (!renderer) return;
    if (current) {
      stage.remove(current);
      disposeObject(current);
      current = null;
    }
    const object = buildAsset(state.category, state.id);
    if (state.category === 'weapon') {
      const scabbard = object.getObjectByName('scabbard');
      if (scabbard) {
        scabbard.position.x += 0.062;
        scabbard.position.z += 0.05;
        scabbard.rotation.y = 0.14;
      }
    }
    const measure = measureObject(object);
    current = object;
    stage.add(object);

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
    renderer.render(scene, camera);
  }

  function open() {
    if (dialog.open) return;
    ensureRenderer();
    if (!totals) totals = libraryTotals();
    dialog.showModal();
    resize();
    if (current) {
      disposeObject(current);
      stage.remove(current);
      current = null;
    }
    selectItem(state.category, state.id || listAssets(state.category)[0].id);
    lastTime = 0;
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  dialog.addEventListener('close', stopLoop);
  dialog.addEventListener('cancel', stopLoop);
  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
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