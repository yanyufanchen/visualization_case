import {
  ACESFilmicToneMapping,
  Clock,
  PerspectiveCamera,
  Scene,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createParticleRenderer } from 'threejs-particle-fluids';
import { CASES } from './cases/index.js';
import { createEnvironment, decorateScene, disposeScene } from './lib/studio.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene-canvas');
const listEl = document.getElementById('case-list');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const hudIndex = document.getElementById('hud-index');
const hudTitle = document.getElementById('hud-title');
const hudDesc = document.getElementById('hud-desc');
const hudFps = document.getElementById('hud-fps');
const hudInfo = document.getElementById('hud-info');
const gpuDot = document.getElementById('gpu-dot');
const gpuText = document.getElementById('gpu-text');
const freezeCanvas = document.getElementById('freeze-canvas');
const freezeCtx = freezeCanvas.getContext('2d');
const overlayMeter = document.getElementById('overlay-meter');
const overlayFill = document.getElementById('overlay-fill');
const overlayStage = document.getElementById('overlay-stage');
const overlayPercent = document.getElementById('overlay-percent');

let renderer = null;
let envTarget = null;
let scene = new Scene();
let camera = new PerspectiveCamera(48, 1, 0.05, 60);
let controls = null;
let active = null;
let currentIndex = -1;
let token = 0;
let busy = false;
let elapsed = 0;
let fps = 0;

const clock = new Clock();

let progressValue = 0;
let progressTarget = 0;
let progressRaf = 0;
let progressCreep = 0;
let snapshotWaiter = null;

function paintProgress() {
  const value = Math.max(0, Math.min(100, progressValue));
  overlayFill.style.transform = `scaleX(${value / 100})`;
  overlayPercent.textContent = `${Math.round(value)}%`;
}

function tickProgress() {
  progressRaf = 0;
  const diff = progressTarget - progressValue;
  if (Math.abs(diff) < 0.4) {
    progressValue = progressTarget;
  } else {
    progressValue += diff * 0.16;
  }
  paintProgress();
  if (progressValue !== progressTarget) progressRaf = requestAnimationFrame(tickProgress);
}

function setProgress(value, stage) {
  progressTarget = Math.min(100, Math.max(progressTarget, value));
  if (stage) overlayStage.textContent = stage;
  paintProgress();
  if (!progressRaf) progressRaf = requestAnimationFrame(tickProgress);
}

function stopCreep() {
  if (progressCreep) clearInterval(progressCreep);
  progressCreep = 0;
}

function startCreep(cap, stage) {
  stopCreep();
  if (stage) overlayStage.textContent = stage;
  progressCreep = setInterval(() => {
    if (progressTarget >= cap) return;
    progressTarget = Math.min(cap, progressTarget + Math.max(0.5, (cap - progressTarget) * 0.06));
    if (!progressRaf) progressRaf = requestAnimationFrame(tickProgress);
  }, 200);
}

function resetProgress(stage) {
  stopCreep();
  progressTarget = 0;
  progressValue = 0;
  if (progressRaf) {
    cancelAnimationFrame(progressRaf);
    progressRaf = 0;
  }
  overlayStage.textContent = stage ?? '';
  overlayFill.classList.remove('is-error');
  overlayMeter.classList.remove('is-off');
  overlayFill.style.transition = 'none';
  paintProgress();
  void overlayFill.offsetWidth;
  overlayFill.style.transition = '';
}

function showOverlay(title, text, isError = false) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlayFill.classList.toggle('is-error', isError);
  overlayEl.classList.remove('hidden');
}

function hideOverlay() {
  stopCreep();
  overlayEl.classList.add('hidden');
  freezeCanvas.classList.add('hidden');
}

function yieldFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

function captureSnapshot() {
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  if (freezeCanvas.width !== width || freezeCanvas.height !== height) {
    freezeCanvas.width = width;
    freezeCanvas.height = height;
  }
  try {
    freezeCtx.drawImage(canvas, 0, 0, width, height);
    return true;
  } catch (error) {
    return false;
  }
}

function requestSnapshot() {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (ok) => {
      if (settled) return;
      settled = true;
      if (snapshotWaiter === settle) snapshotWaiter = null;
      resolve(ok);
    };
    snapshotWaiter = settle;
    setTimeout(() => settle(false), 600);
  });
}

function buildList() {
  CASES.forEach((meta, index) => {
    const button = document.createElement('button');
    button.className = 'case-item';
    button.type = 'button';
    button.dataset.index = String(index);
    button.innerHTML = `
      <span class="num">${String(index + 1).padStart(2, '0')}</span>
      <span class="body">
        <span class="name">${meta.title}</span>
        <span class="cat">${meta.category}</span>
      </span>
    `;
    button.addEventListener('click', () => selectCase(index));
    listEl.appendChild(button);
  });
}

function highlight(index) {
  listEl.querySelectorAll('.case-item').forEach((item, i) => {
    item.classList.toggle('active', i === index);
  });
}

function resize() {
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  if (renderer) {
    renderer.setSize(width, height, false);
  }
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function applyCamera(meta) {
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.position.set(...meta.camera.position);
  camera.lookAt(meta.camera.target[0], meta.camera.target[1], meta.camera.target[2]);

  if (!controls) {
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.5;
    controls.maxDistance = 9;
  }
  controls.target.set(...meta.camera.target);
  controls.update();
}

async function selectCase(index) {
  if (!renderer) return;

  const mine = (token += 1);
  const meta = CASES[index];
  const hasPrevious = active !== null;
  currentIndex = index;

  highlight(index);
  hudIndex.textContent = String(index + 1).padStart(2, '0');
  hudTitle.textContent = meta.title;
  hudDesc.textContent = meta.desc;
  hudInfo.textContent = '构建中…';

  if (hasPrevious) {
    const captured = await requestSnapshot();
    if (mine !== token) return;
    freezeCanvas.classList.toggle('hidden', !captured);
  }

  resetProgress(hasPrevious ? '清理场景' : '构建场景');
  showOverlay('正在加载场景', meta.title);

  if (active?.dispose) active.dispose();
  active = null;
  disposeScene(scene);

  await yieldFrame();
  if (mine !== token) return;

  setProgress(16, '布置环境');
  scene = new Scene();
  decorateScene(scene, envTarget);
  applyCamera(meta);

  await yieldFrame();
  if (mine !== token) return;

  try {
    setProgress(30, '构建粒子');
    startCreep(62, '构建粒子');
    const instance = await meta.setup({ renderer, scene, camera, controls });
    if (mine !== token) {
      instance?.dispose?.();
      return;
    }

    stopCreep();
    setProgress(64, '初始化物理');
    startCreep(74, '初始化物理');
    await yieldFrame();
    if (mine !== token) {
      instance?.dispose?.();
      return;
    }
    if (instance.update) await instance.update(0.016, 0.016);
    if (mine !== token) {
      instance?.dispose?.();
      return;
    }

    stopCreep();
    setProgress(78, '编译着色器');
    try {
      await renderer.compileAsync(scene, camera, null, (event) => {
        if (!event.total) return;
        const ratio = Math.min(1, event.loaded / event.total);
        setProgress(78 + ratio * 18);
      });
    } catch (error) {
      console.warn('[案例库] 着色器预编译跳过', error);
    }
    if (mine !== token) {
      instance?.dispose?.();
      return;
    }

    setProgress(97, '首帧渲染');
    await yieldFrame();
    if (mine !== token) {
      instance?.dispose?.();
      return;
    }
    renderer.render(scene, camera);
    active = instance;

    setProgress(100, '就绪');
    await new Promise((resolve) => setTimeout(resolve, 160));
    if (mine !== token) return;
    hideOverlay();
  } catch (error) {
    stopCreep();
    console.error(`[案例库] ${meta.title} 创建失败`, error);
    showOverlay('场景创建失败', String(error?.message ?? error), true);
  }
}

function updateHud(dt) {
  const instant = dt > 0 ? 1 / dt : 0;
  fps = fps === 0 ? instant : fps * 0.9 + instant * 0.1;
  hudFps.textContent = `${Math.round(fps)} FPS`;
  if (active?.info) hudInfo.textContent = active.info();
}

async function frame() {
  requestAnimationFrame(frame);
  if (!renderer || busy) return;

  busy = true;
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  try {
    if (active?.update) await active.update(dt, elapsed);
    controls?.update();
    renderer.render(scene, camera);
    updateHud(dt);
    if (snapshotWaiter) {
      const settle = snapshotWaiter;
      settle(captureSnapshot());
    }
  } catch (error) {
    console.error('[案例库] 渲染循环出错', error);
    if (snapshotWaiter) snapshotWaiter(false);
    showOverlay('运行出错', String(error?.message ?? error), true);
    active = null;
  } finally {
    busy = false;
  }
}

function bindKeyboard() {
  window.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectCase((currentIndex + 1) % CASES.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectCase((currentIndex - 1 + CASES.length) % CASES.length);
    } else if (event.key >= '1' && Number(event.key) <= CASES.length) {
      const index = Number(event.key) - 1;
      if (index < CASES.length) selectCase(index);
    }
  });
}

async function boot() {
  buildList();
  bindKeyboard();

  if (!navigator.gpu) {
    gpuDot.classList.add('bad');
    gpuText.textContent = '当前浏览器不支持 WebGPU';
    overlayMeter.classList.add('is-off');
    showOverlay(
      '需要 WebGPU',
      'threejs-particle-fluids 只能运行在 WebGPU 上。请使用 Chrome / Edge 113 及以上版本，并开启硬件加速。',
      true,
    );
    return;
  }

  setProgress(8, 'WebGPU');

  try {
    renderer = await createParticleRenderer({ antialias: true, canvas });
  } catch (error) {
    console.error('[案例库] WebGPU 初始化失败', error);
    gpuDot.classList.add('bad');
    gpuText.textContent = 'WebGPU 初始化失败';
    showOverlay('无法初始化 WebGPU', String(error?.message ?? error), true);
    return;
  }

  setProgress(34, '渲染器就绪');

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  setProgress(44, '环境贴图');
  envTarget = createEnvironment(renderer);

  gpuDot.classList.add('ok');
  gpuText.textContent = 'WebGPU 就绪';

  resize();
  requestAnimationFrame(frame);
  await selectCase(0);
}

new ResizeObserver(() => resize()).observe(stage);
boot();