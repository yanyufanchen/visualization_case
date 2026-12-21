import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Points,
  PointsMaterial,
} from 'three';

const COUNT = 120000;
const ARMS = 4;
const RADIUS = 2.1;

export default {
  id: 'nebula',
  title: '星云粒子',
  category: '基础 · Points',
  desc: '十二万个点精灵沿四条旋臂排布，按半径从炽白过渡到洋红与靛蓝，叠加加色混合后缓慢自转。',
  camera: { position: [0, 2.1, 3.4], target: [0, 0, 0] },

  setup({ scene }) {
    const positions = new Float32Array(COUNT * 3);
    const colors = new Float32Array(COUNT * 3);

    const core = new Color('#fff3d0');
    const mid = new Color('#ff7ac0');
    const rim = new Color('#5f5bff');
    const star = new Color('#ffffff');
    const tint = new Color();

    for (let i = 0; i < COUNT; i += 1) {
      const r = Math.pow(Math.random(), 0.55) * RADIUS;
      const arm = i % ARMS;
      const angle = arm * ((Math.PI * 2) / ARMS) + r * 2.4 + (Math.random() - 0.5) * 0.42;
      const jitter = (Math.random() - 0.5) * 0.3 * (0.4 + r * 0.6);
      const x = Math.cos(angle) * (r + jitter);
      const z = Math.sin(angle) * (r + jitter);
      const bulge = 0.5 * Math.exp(-r * 2.4);
      const y = (Math.random() - 0.5) * 0.34 * (1 - r / (RADIUS * 1.3)) + (Math.random() - 0.5) * bulge;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const t = Math.min(r / RADIUS, 1);
      tint.copy(core);
      if (t > 0.35) tint.lerp(mid, (t - 0.35) / 0.35);
      if (t > 0.7) tint.lerp(rim, (t - 0.7) / 0.3);
      if (Math.random() < 0.06) tint.lerp(star, 0.7);

      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));

    const material = new PointsMaterial({
      size: 0.016,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: AdditiveBlending,
    });

    const points = new Points(geometry, material);
    const group = new Group();
    group.add(points);
    group.rotation.x = 0.42;
    scene.add(group);

    return {
      update(dt, time) {
        group.rotation.y += dt * 0.16;
        material.size = 0.014 + Math.sin(time * 0.9) * 0.002;
      },
      info: () => `${COUNT.toLocaleString('zh-CN')} 点精灵`,
      dispose() {
        scene.remove(group);
        geometry.dispose();
        material.dispose();
      },
    };
  },
};