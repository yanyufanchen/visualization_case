import {
  AmbientLight,
  Box3Helper,
  Color,
  DirectionalLight,
  PMREMGenerator,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createEnvironment(renderer) {
  try {
    const generator = new PMREMGenerator(renderer);
    const target = generator.fromScene(new RoomEnvironment(), 0.04);
    generator.dispose();
    return target;
  } catch (error) {
    console.warn('[案例库] 环境贴图生成失败，将只使用方向光照明', error);
    return null;
  }
}

export function decorateScene(scene, envTarget) {
  scene.background = new Color(0x070a12);

  if (envTarget) {
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 1.15;
  }

  const sun = new DirectionalLight(0xffffff, 2.6);
  sun.position.set(2.4, 3.2, 1.6);
  scene.add(sun);

  const fill = new AmbientLight(0x9dbcff, 0.35);
  scene.add(fill);

  return { sun, fill };
}

export function addTank(scene, box, color = 0x2c4a68) {
  const helper = new Box3Helper(box, new Color(color));
  helper.material.transparent = true;
  helper.material.opacity = 0.55;
  scene.add(helper);
  return helper;
}

export function disposeScene(scene) {
  scene.traverse((object) => {
    object.geometry?.dispose?.();
    const material = object.material;
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose?.());
    } else {
      material?.dispose?.();
    }
  });
  scene.clear();
}