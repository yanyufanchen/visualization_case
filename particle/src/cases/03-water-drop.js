import { Box3, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';
import { addTank } from '../lib/studio.js';

export default {
  id: 'water-drop',
  title: '水滴入池',
  category: '流体 · Fluid',
  desc: '一颗水滴从空中坠落砸入浅水，表面张力把它重新拉圆，并激起一圈向外扩散的涟漪。',
  camera: { position: [1.8, 1.05, 2.15], target: [0, 0.35, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-0.9, 0, -0.9), new Vector3(0.9, 1.35, 0.9));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 16000,
    });

    sim.addFloor({ height: 0, friction: 0.25 });

    sim.addFluid({
      box: new Box3(new Vector3(-0.85, 0.02, -0.85), new Vector3(0.85, 0.17, 0.85)),
      color: 0x2f9dff,
      surfaceTension: 0.14,
      appearance: {
        roughness: 0.05,
        ior: 1.333,
        scattering: 0.1,
        attenuationDistance: 0.7,
      },
    });

    sim.addFluid({
      box: new Box3(new Vector3(-0.15, 0.86, -0.15), new Vector3(0.15, 1.16, 0.15)),
      color: 0x8fd8ff,
      surfaceTension: 0.18,
      appearance: {
        roughness: 0.04,
        ior: 1.333,
        scattering: 0.08,
        attenuationDistance: 0.6,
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