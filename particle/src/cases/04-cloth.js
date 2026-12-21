import { Box3, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';

export default {
  id: 'cloth',
  title: '风中布料',
  category: '布料 · Cloth',
  desc: '一块丝质布料只固定上角，周期性风场把它鼓起又放下，褶皱与自阴影由粒子约束求解。',
  camera: { position: [0.15, 1.45, 2.9], target: [0, 1.1, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-1.4, 0, -1.4), new Vector3(1.4, 2.2, 1.4));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 11000,
    });

    const cloth = sim.addCloth({
      width: 1.5,
      height: 1.3,
      position: new Vector3(0, 1.65, 0),
      pin: 'top-corners',
      softness: 0.85,
      weight: 0.12,
      wind: new Vector3(0.8, 0, -0.4),
      color: 0xd12b63,
    });

    return {
      async update(dt, time) {
        cloth.wind.set(Math.sin(time * 0.9) * 1.3, 0, Math.cos(time * 0.6) * 0.9);
        await sim.step(dt);
      },
      info: () => `${cloth.particleCount} 布料粒子`,
      dispose() {
        sim.dispose();
      },
    };
  },
};