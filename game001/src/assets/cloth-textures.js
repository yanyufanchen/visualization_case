/**
 * 程序化服装贴图（Canvas 生成，WebGPU 采样）
 * ------------------------------------------------------------
 * white    : 白缎外袍底 + 金线云纹、回纹边饰
 * purple   : 深紫暗纹内衬（菱格提花 + 金点）
 * brocade  : 黑金织锦（护肩、护腕、靴、腰封雕花）
 * gold     : 鎏金錾刻（金属带、压边）
 * 纹理均做四方连续排布，配合 RepeatWrapping 平铺，
 * 便于 UV 规整后直接铺满长袍/裙摆。
 */

import * as THREE from 'three';

const SIZE = 512;

function createCanvas(size = SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function grain(ctx, size, amount = 8) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function weave(ctx, size, stroke, step = 6, alpha = 0.05) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function scroll(ctx, x, y, s, stroke, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = stroke;
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-0.5, 0.18);
  ctx.bezierCurveTo(-0.38, -0.22, 0.08, -0.3, 0.3, 0.02);
  ctx.bezierCurveTo(0.44, 0.24, 0.14, 0.38, 0.04, 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.13, 0.05, 0.1, 0.7, 4.4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.13, 0.05, 0.05, 0.9, 3.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.5, 0.18);
  ctx.bezierCurveTo(-0.72, 0.3, -0.82, 0.06, -0.7, -0.04);
  ctx.stroke();
  ctx.restore();
}

function finish(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function whiteRobe() {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3efe5';
  ctx.fillRect(0, 0, SIZE, SIZE);
  weave(ctx, SIZE, '#b9a98b', 5, 0.045);
  grain(ctx, SIZE, 6);

  const gold = '#c9a45a';
  scroll(ctx, 150, 150, 120, gold, 0.42);
  scroll(ctx, 362, 150, 120, gold, 0.42);
  scroll(ctx, 150, 362, 120, gold, 0.42);
  scroll(ctx, 362, 362, 120, gold, 0.42);
  scroll(ctx, 256, 256, 150, gold, 0.22);

  ctx.save();
  ctx.fillStyle = gold;
  ctx.globalAlpha = 0.26;
  for (let y = 56; y < SIZE; y += 64) {
    for (let x = 56; x < SIZE; x += 64) {
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return finish(canvas);
}

function purpleRobe() {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3f2c56';
  ctx.fillRect(0, 0, SIZE, SIZE);
  grain(ctx, SIZE, 8);

  ctx.save();
  ctx.strokeStyle = '#6b4d92';
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  for (let i = -SIZE; i < SIZE * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + SIZE, SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, SIZE);
    ctx.lineTo(i + SIZE, 0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  for (let y = 32; y < SIZE; y += 64) {
    for (let x = 32; x < SIZE; x += 64) {
      ctx.fillStyle = '#8a68b4';
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.moveTo(x, y - 13);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 13);
      ctx.lineTo(x - 13, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c9a45a';
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return finish(canvas);
}

function brocade() {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#191722';
  ctx.fillRect(0, 0, SIZE, SIZE);
  grain(ctx, SIZE, 9);

  ctx.save();
  ctx.strokeStyle = '#c9a45a';
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.6;
  for (let i = -SIZE; i < SIZE * 2; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + SIZE, SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, SIZE);
    ctx.lineTo(i + SIZE, 0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  for (let y = 24; y < SIZE; y += 48) {
    for (let x = 24; x < SIZE; x += 48) {
      ctx.fillStyle = '#e2c47d';
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a3a3f';
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  return finish(canvas);
}

function goldPlate() {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, SIZE);
  grad.addColorStop(0, '#7d5c1c');
  grad.addColorStop(0.35, '#e7c778');
  grad.addColorStop(0.5, '#f7e5ab');
  grad.addColorStop(0.72, '#d9ab4c');
  grad.addColorStop(1, '#8a6420');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.save();
  ctx.strokeStyle = '#5a3f10';
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 2;
  for (let y = 0; y < SIZE; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(SIZE, y + 4);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.12;
  ctx.lineWidth = 1;
  for (let i = -SIZE; i < SIZE * 2; i += 9) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + SIZE, SIZE);
    ctx.stroke();
  }
  ctx.restore();
  grain(ctx, SIZE, 10);
  return finish(canvas);
}

let cache = null;

export function createClothTextures() {
  if (!cache) {
    cache = {
      white: whiteRobe(),
      purple: purpleRobe(),
      brocade: brocade(),
      gold: goldPlate(),
    };
  }
  return cache;
}