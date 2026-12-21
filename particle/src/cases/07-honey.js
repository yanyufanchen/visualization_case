import { Box3, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { Simulation } from 'threejs-particle-fluids';
import { addTank } from '../lib/studio.js';

export default {
  id: 'honey',
  title: '蜂蜜滴落',
  category: '高黏度 · Thick Fluid',
  desc: '启用额外厚度求解器后，高黏度液体不再散开，而是拉出细长的糖丝，顺着金属球缓缓流下。',
  camera: { position: [1.35, 1.05, 2.05], target: [0, 0.42, 0] },

  setup({ renderer, scene, camera }) {
    const container = new Box3(new Vector3(-0.7, 0, -0.7), new Vector3(0.7, 1.45, 0.7));

    const sim = new Simulation({
      renderer,
      scene,
      camera,
      container,
      particles: 12000,
    });

    sim.addFloor({ height: 0, friction: 0.4 });
    sim.addSphere({ center: new Vector3(0, 0.3, 0), radius: 0.22, friction: 0.45 });

    const sphereGeometry = new SphereGeometry(0.22, 48, 32);
    const sphereMaterial = new MeshStandardMaterial({
      color: 0xcfd8e4,
      metalness: 1,
      roughness: 0.18,
    });
    const obstacle = new Mesh(sphereGeometry, sphereMaterial);
    obstacle.position.set(0, 0.3, 0);
    scene.add(obstacle);

    sim.addFluid({
      box: new Box3(new Vector3(-0.07, 0.98, -0.07), new Vector3(0.07, 1.2, 0.07)),
      thickness: 20,
      viscosity: 0.24,
      surfaceTension: 0.12,
      adhesion: 0.2,
      color: 0xdd8a1c,
      appearance: {
        roughness: 0.16,
        ior: 1.49,
        scattering: 0.85,
        attenuationDistance: 0.05,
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
        scene.remove(obstacle);
        sphereGeometry.dispose();
        sphereMaterial.dispose();
        scene.remove(tank);
        tank.geometry.dispose();
        tank.material.dispose();
      },
    };
  },
};