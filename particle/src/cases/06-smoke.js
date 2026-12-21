import { Box3, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';
import { addTank } from '../lib/studio.js';

export default {
  id: 'smoke',
  title: '热烟羽流',
  category: '气体 · Smoke',
  desc: '底部热源持续加热空气，浮力把示踪粒子托起并卷成蘑菇状烟柱，密度由气态求解器驱动。',
  camera: { position: [1.7, 1.15, 2.4], target: [0, 0.9, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-0.8, 0, -0.8), new Vector3(0.8, 2.4, 0.8));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      closed: true,
      particles: 14000,
    });

    const smoke = sim.addSmoke({
      source: new Vector3(0, 0.08, 0),
      radius: 0.16,
      rate: 1200,
      lifetime: 7,
      heat: 4.5,
      cooling: 0.5,
      opacity: 0.62,
      color: 0xe7eef7,
      shadowColor: 0x2b3547,
    });

    const tank = addTank(scene, container, 0x2a3d55);

    return {
      async update(dt, time) {
        smoke.heat = 3.5 + Math.sin(time * 0.6) * 1.4;
        await sim.step(dt);
      },
      info: () => `${sim.particleCount} 气体粒子`,
      dispose() {
        sim.dispose();
        scene.remove(tank);
        tank.geometry.dispose();
        tank.material.dispose();
      },
    };
  },
};