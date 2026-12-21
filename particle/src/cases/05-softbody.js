import { Box3, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';

export default {
  id: 'softbody',
  title: '果冻软体',
  category: '软体 · Soft Body',
  desc: '球体被转成形状匹配的软体，落地时先压扁再回弹，网格随内部粒子一起抖动。',
  camera: { position: [1.45, 1.2, 2.15], target: [0, 0.5, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 1.8, 1));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 14000,
    });

    sim.addFloor({ height: 0, friction: 0.35 });

    const geometry = new SphereGeometry(0.27, 40, 28);
    const material = new MeshStandardMaterial({
      color: 0xff6f91,
      roughness: 0.32,
      metalness: 0.05,
    });

    const jelly = new Mesh(geometry, material);
    jelly.position.set(0, 0.95, 0);
    scene.add(jelly);

    const body = sim.addSoftbody({
      mesh: jelly,
      softness: 0.6,
      density: 420,
    });

    return {
      async update(dt, time) {
        body.softness = 0.45 + Math.sin(time * 0.7) * 0.25;
        await sim.step(dt);
      },
      info: () => `${body.particleCount} 软体粒子`,
      dispose() {
        sim.dispose();
        scene.remove(jelly);
        geometry.dispose();
        material.dispose();
      },
    };
  },
};