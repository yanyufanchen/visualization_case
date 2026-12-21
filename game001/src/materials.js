import * as THREE from 'three';

const TEXTURE_LOADER = new THREE.TextureLoader();

function averageGain(texture) {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(texture.image, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += (0.32 * data[i] + 0.56 * data[i + 1] + 0.12 * data[i + 2]) / 255;
  }
  const avg = sum / (data.length / 4);
  return avg > 0.02 ? 1 / avg : 1;
}

function loadTexture(url, srgb) {
  return new Promise((resolve) => {
    TEXTURE_LOADER.load(
      url,
      (texture) => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.userData.gain = srgb ? averageGain(texture) : 1;
        resolve(texture);
      },
      undefined,
      () => resolve(null)
    );
  });
}

export async function loadDetailTextures() {
  const [plaster, wood, rock, ground] = await Promise.all([
    loadTexture('tex/plaster_a.jpg', true),
    loadTexture('tex/wood_a.jpg', true),
    loadTexture('tex/rock_a.jpg', true),
    loadTexture('tex/ground_a.jpg', true)
  ]);
  return { plaster, wood, rock, ground };
}

const DETAIL_LAYER_SPECS = {
  '彩绘与石木': [
    { key: 'plaster', scale: 0.052, strength: 0.62 },
    { key: 'wood', scale: 0.32, strength: 0.34 }
  ],
  '琉璃与瓦面': [
    { key: 'plaster', scale: 0.085, strength: 0.3 }
  ],
  '草木': [
    { key: 'ground', scale: 0.14, strength: 0.78 },
    { key: 'plaster', scale: 0.42, strength: 0.16 }
  ]
};

const WHITE_TEXTURE = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  return texture;
})();

const DETAIL_SLOTS = 2;

function injectDetail(material, layers) {
  const slots = [];
  for (let i = 0; i < DETAIL_SLOTS; i++) {
    const layer = layers[i];
    slots.push({
      tex: layer ? layer.tex : WHITE_TEXTURE,
      scale: layer ? layer.scale : 0.05,
      gain: layer ? layer.gain : 1,
      strength: layer ? layer.strength : 0
    });
  }

  const uniforms = {};
  const decl = [];
  for (let i = 0; i < DETAIL_SLOTS; i++) {
    uniforms['uTex' + i] = { value: slots[i].tex };
    uniforms['uScale' + i] = { value: slots[i].scale };
    uniforms['uGain' + i] = { value: slots[i].gain };
    uniforms['uStrength' + i] = { value: slots[i].strength };
    decl.push(
      `uniform sampler2D uTex${i}; uniform float uScale${i}; uniform float uGain${i}; uniform float uStrength${i};`
    );
  }

  const body = slots
    .map(
      (_, i) => `
      {
        vec3 dP${i} = vWorldPos * uScale${i};
        vec3 dC${i} = texture2D(uTex${i}, dP${i}.zy).rgb * dWn.x
                    + texture2D(uTex${i}, dP${i}.xz).rgb * dWn.y
                    + texture2D(uTex${i}, dP${i}.xy).rgb * dWn.z;
        float dL${i} = dot(dC${i}, vec3(0.32, 0.56, 0.12)) * uGain${i};
        float dMul${i} = mix(1.0, clamp(dL${i}, 0.62, 1.55), uStrength${i});
        dShade *= dMul${i};
      }`
    )
    .join('');

  material.customProgramCacheKey = () => 'park-detail-2';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vWorldPos;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 dWorld = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        dWorld = instanceMatrix * dWorld;
      #endif
      vWorldPos = ( modelMatrix * dWorld ).xyz;`
    );

    shader.fragmentShader = 'varying vec3 vWorldPos;\n' + decl.join('\n') + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec3 dNrm = cross( dFdx( vWorldPos ), dFdy( vWorldPos ) );
      float dNrmLen = length( dNrm );
      vec3 dWn = dNrmLen > 1e-9 ? abs( dNrm / dNrmLen ) : vec3( 0.0, 1.0, 0.0 );
      dWn = pow( dWn, vec3( 5.0 ) );
      dWn /= max( 1e-4, dWn.x + dWn.y + dWn.z );
      float dShade = 1.0;
      ${body}
      diffuseColor.rgb *= dShade;`
    );
  };
  material.needsUpdate = true;
}

function rippleTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const data = image.data;

  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const hash = (a, b) => {
      const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  const fbm = (x, y) => {
    let total = 0;
    let amp = 0.5;
    let freq = 1;
    for (let o = 0; o < 4; o++) {
      total += noise(x * freq, y * freq) * amp;
      amp *= 0.5;
      freq *= 2;
    }
    return total;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 6;
      const ny = (y / size) * 6;
      const value = fbm(nx, ny) * 0.7 + fbm(nx * 2.4 + 11.3, ny * 2.4 + 7.7) * 0.3;
      const c = Math.max(0, Math.min(255, Math.round(value * 255)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const waterUniforms = {
  uRipple: { value: rippleTexture() },
  uWaterTime: { value: 0 }
};

function injectWater(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRipple = waterUniforms.uRipple;
    shader.uniforms.uWaterTime = waterUniforms.uWaterTime;
    shader.vertexShader = 'varying vec3 vWorldPos;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 wWorld = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        wWorld = instanceMatrix * wWorld;
      #endif
      vWorldPos = ( modelMatrix * wWorld ).xyz;`
    );
    shader.fragmentShader =
      'varying vec3 vWorldPos;\nuniform sampler2D uRipple;\nuniform float uWaterTime;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec2 wUv1 = vWorldPos.xz * 0.011 + vec2( uWaterTime * 0.012, uWaterTime * 0.0074 );
      vec2 wUv2 = vWorldPos.xz * 0.029 - vec2( uWaterTime * 0.019, uWaterTime * 0.0142 );
      float wH1 = texture2D( uRipple, wUv1 ).r;
      float wH2 = texture2D( uRipple, wUv2 ).r;
      float wH3 = texture2D( uRipple, wUv1 * 2.3 + vec2( 0.37, 0.71 ) ).r;
      vec2 wGrad = vec2( wH2 - wH3, wH1 - wH2 ) * 6.4 + vec2( wH1 - wH2, wH3 - wH1 ) * 2.2;
      vec3 wNormalView = normalize( mat3( viewMatrix ) * normalize( vec3( -wGrad.x, 1.0, -wGrad.y ) ) );
      float wSlope = clamp( length( wGrad ), 0.0, 1.0 );
      float wFres = pow( 1.0 - clamp( dot( wNormalView, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.0 );
      vec3 wDeep = diffuseColor.rgb * 0.42;
      vec3 wShallow = diffuseColor.rgb * 0.86 + vec3( 0.035, 0.062, 0.06 );
      diffuseColor.rgb = mix( wDeep, wShallow, 0.55 + 0.45 * wFres );
      diffuseColor.rgb += vec3( 0.24, 0.33, 0.36 ) * wFres * 0.55;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix( 0.038, 0.19, wSlope );`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      normal = wNormalView;`
    );
  };
  material.needsUpdate = true;
}

export function dressPark(root, textures, opts = {}) {
  const waterMaterials = [];
  const names = new Set();
  root.traverse((object) => {
    if (!object.isMesh) return;
    const material = object.material;
    if (!material || names.has(material.uuid)) return;
    names.add(material.uuid);
    material.needsUpdate = true;
    material.envMapIntensity = opts.envIntensity ?? 1.15;
    const name = material.name || '';

    if (name.includes('湖水')) {
      material.metalness = 0.62;
      material.roughness = 0.055;
      material.color.setHex(0x8fd0cf);
      injectWater(material);
      waterMaterials.push(material);
      return;
    }
    if (name.includes('喷泉')) {
      material.roughness = 0.08;
      material.metalness = 0.1;
      material.opacity = 0.26;
      material.transparent = true;
      material.depthWrite = false;
      return;
    }

    const spec = DETAIL_LAYER_SPECS[name];
    if (!spec || !textures) return;
    const layers = spec
      .map((layer) => {
        const tex = textures[layer.key];
        if (!tex) return null;
        return {
          tex,
          scale: layer.scale,
          strength: layer.strength,
          gain: tex.userData.gain || 1
        };
      })
      .filter(Boolean);
    if (!layers.length) return;
    if (name.includes('琉璃')) {
      material.metalness = Math.max(material.metalness, 0.28);
      material.roughness = Math.min(material.roughness, 0.42);
    }
    injectDetail(material, layers);
  });

  return {
    waterMaterials,
    tick(elapsed) {
      waterUniforms.uWaterTime.value = elapsed;
    }
  };
}