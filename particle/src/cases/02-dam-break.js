import { Box3, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';
import { addTank } from '../lib/studio.js';

export default {
  id: 'dam-break',
  title: '水坝溃决',
  category: '流体 · Fluid',
  desc: '左侧高水柱在重力下整块崩塌，SPH 求解出翻卷的浪头与破碎的液面。',
  camera: { position: [2.4, 1.6, 2.6], target: [0, 0.45, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-1, 0, -0.6), new Vector3(1, 1.25, 0.6));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 18000,
    });

    sim.addFloor({ height: 0, friction: 0.2 });
    sim.addFluid({
      box: new Box3(new Vector3(-0.94, 0.02, -0.54), new Vector3(-0.3, 1.05, 0.54)),
      color: 0x38a9ff,
      appearance: {
        roughness: 0.06,
        ior: 1.333,
        scattering: 0.12,
        attenuationDistance: 0.8,
      },
    });

    const tank = addTank(scene, container);

    return {
      async update(dt) {
        await sim.step(dt);
      },
      info: () => `${sim.particleCount} 流体粒子`,
      dispose() {
        sim.dispose();
        scene.remove(tank);
        tank.geometry.dispose();
        tank.material.dispose();
      },
    };
  },
};