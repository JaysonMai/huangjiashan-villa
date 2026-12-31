import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const DAY_FOG = new THREE.Color(0x9aadaf);
const DUSK_FOG = new THREE.Color(0x4a5972);
const SKY_ROTATION = -0.5;

// Render the photographed sky at infinity. The foreground is real geometry
// rendered with the existing camera, including shadows and parallax.
export function createSiteEnvironment(scene, onChange) {
  const loader = new HDRLoader().setDataType(THREE.FloatType);
  const fog = new THREE.Fog(DAY_FOG, 92, 166);
  scene.fog = fog;
  scene.environmentRotation.y = -SKY_ROTATION;

  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      dayMap: { value: null },
      duskMap: { value: null },
      duskMix: { value: 0 },
      hasDay: { value: false },
      hasDusk: { value: false },
      horizon: { value: fog.color },
      skyRotation: { value: SKY_ROTATION },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform sampler2D dayMap;
      uniform sampler2D duskMap;
      uniform float duskMix;
      uniform bool hasDay;
      uniform bool hasDusk;
      uniform vec3 horizon;
      uniform float skyRotation;
      varying vec3 vDirection;

      void main() {
        vec3 ray = normalize(vDirection);
        float altitude = asin(clamp(ray.y, -1.0, 1.0));
        float azimuth = atan(ray.z, ray.x);
        vec2 uv = vec2(fract(0.5 + (azimuth + skyRotation) * 0.15915494),
          0.5 + altitude * 0.31830989);
        float height = smoothstep(0.0, 0.76, ray.y);
        vec3 daylight = hasDay ? texture2D(dayMap, uv).rgb
          : mix(vec3(0.52, 0.64, 0.73), vec3(0.12, 0.30, 0.56), height);
        vec3 twilight = hasDusk ? texture2D(duskMap, uv).rgb
          : mix(vec3(0.35, 0.30, 0.31), vec3(0.035, 0.075, 0.18), height);
        vec3 duskGround = daylight * vec3(0.23, 0.28, 0.43);
        vec3 evening = mix(duskGround, twilight, smoothstep(-0.035, 0.09, ray.y));
        vec3 sky = mix(daylight, evening, duskMix);
        if (!hasDay || !hasDusk) sky = mix(horizon, sky, smoothstep(-0.09, 0.04, ray.y));
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);

  let disposed = false;
  let night = 0;
  let inside = 0;
  const uniforms = skyMaterial.uniforms;

  const update = (nightMix, indoorMix) => {
    night = nightMix;
    inside = indoorMix;
    uniforms.duskMix.value = night;
    fog.color.copy(DAY_FOG).lerp(DUSK_FOG, night);
    scene.environment = (night < 0.5 ? uniforms.dayMap.value : uniforms.duskMap.value)
      || uniforms.dayMap.value || uniforms.duskMap.value;
    // Smooth the switch between the two HDR probes.
    const blend = Math.min(1, Math.abs(night - 0.5) * 7);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.63, 0.48, night)
      * THREE.MathUtils.lerp(0.38, 1, blend)
      * THREE.MathUtils.lerp(1, 0.55, inside);
  };

  async function loadSky(name, key, flag, brightness) {
    try {
      const texture = await loader.loadAsync(`./assets/environment/${name}.hdr`);
      if (disposed) { texture.dispose(); return; }
      // Normalize the upper hemisphere rather than the sun disc, whose
      // intensity varies by several stops between the two captures.
      const { data, width, height } = texture.image;
      const samples = [];
      for (let y = Math.floor(height * 0.10); y < height * 0.45; y += 4) {
        for (let x = 0; x < width; x += 8) {
          const i = (y * width + x) * 4;
          samples.push(data[i] * 0.213 + data[i + 1] * 0.715 + data[i + 2] * 0.072);
        }
    }
      samples.sort((a, b) => a - b);
      const scale = brightness / Math.max(0.001, samples[samples.length >> 1]);
      const pixels = new Uint16Array(data.length);
      const toHalf = THREE.DataUtils.toHalfFloat;
      for (let i = 0; i < data.length; i += 4) {
        pixels[i] = toHalf(Math.min(9, data[i] * scale));
        pixels[i + 1] = toHalf(Math.min(9, data[i + 1] * scale));
        pixels[i + 2] = toHalf(Math.min(9, data[i + 2] * scale));
        pixels[i + 3] = 0x3c00; // 1.0 as a half float
      }
      texture.image.data = pixels;
      texture.type = THREE.HalfFloatType;
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.needsUpdate = true;
      uniforms[key].value = texture;
      uniforms[flag].value = true;
      update(night, inside);
      onChange();
    } catch (error) {
      if (!disposed) console.warn(`Could not load the ${name} sky.`, error);
    }
  }

  loadSky('day', 'dayMap', 'hasDay', 0.58);
  loadSky('dusk', 'duskMap', 'hasDusk', 0.19);
  update(0, 0);
  return {
    update,
    dispose() {
      disposed = true;
      scene.environment = null;
      uniforms.dayMap.value?.dispose();
      uniforms.duskMap.value?.dispose();
    },
  };
}

export function terrainHeight(x, z) {
  const radius = Math.hypot(x, z);
  const edge = THREE.MathUtils.smoothstep(radius, 22, 68);
  return -0.074 + edge * (
    0.58 * Math.sin(x * 0.045 + 0.48) * Math.cos(z * 0.047)
    + 0.17 * Math.sin(x * 0.09 + z * 0.053)
  );
}

// Blend the schematic site into the photographed surroundings.
function fadeAtDistance(material, start, end) {
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSitePosition;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSitePosition = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSitePosition;')
      .replace('#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(${start}.0, ${end}.0, length(vSitePosition));`);
  };
  material.customProgramCacheKey = () => `site-fade-${start}-${end}`;
}

export function addSiteGround(scene, offset, materials, groundMap, extendRoads = true) {
  const site = new THREE.Group();
  scene.add(site);
  const groundGeometry = new THREE.PlaneGeometry(330, 330, 96, 96).rotateX(-Math.PI / 2);
  const groundPositions = groundGeometry.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  const green = new THREE.Color(0x9caa7f);
  const earth = new THREE.Color(0xb8a98e);
  for (let i = 0; i < groundPositions.count; i++) {
    const x = groundPositions.getX(i);
    const z = groundPositions.getZ(i);
    groundPositions.setY(i, terrainHeight(x, z));
    const patch = 0.5 + 0.22 * Math.sin(x * 0.29 + z * 0.15) + 0.2 * Math.cos(z * 0.38 - x * 0.18);
    color.copy(green).lerp(earth, patch);
    colors.push(color.r, color.g, color.b);
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  groundGeometry.computeVertexNormals();
  const groundMaterial = new THREE.MeshStandardMaterial({
    map: groundMap, vertexColors: true, roughness: 0.94,
  });
  fadeAtDistance(groundMaterial, extendRoads ? 52 : 125, extendRoads ? 124 : 175);
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.renderOrder = -1;
  ground.receiveShadow = true;
  site.add(ground);
  if (!extendRoads) return;

  // Continue the modeled approaches beyond the drawing boundary. These
  // extensions are scenery and sit outside the parking simulation.
  const [ox, oy, oz] = offset;
  const approachMaterials = {};
  for (const [key, material] of Object.entries(materials)) {
    if (!material) continue;
    const approach = material.clone();
    fadeAtDistance(approach, 42, 83);
    approachMaterials[key] = approach;
  }
  function strip(material, x1, z1, x2, z2, level) {
    if (!material) return;
    const geometry = new THREE.PlaneGeometry(x2 - x1, z2 - z1,
      Math.ceil((x2 - x1) / 4), Math.ceil((z2 - z1) / 4)).rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx;
      const z = pos.getZ(i) + cz;
      uv.setXY(i, x / 2.1, z / 2.1);
      pos.setY(i, terrainHeight(x + ox, z + oz) + 0.074);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(cx + ox, level + oy, cz + oz);
    mesh.receiveShadow = true;
    mesh.renderOrder = material === approachMaterials.asphalt ? 0 : 1;
    site.add(mesh);
  }

  for (const [start, end, level, shoulder] of [[-6.8, -0.05, -0.006, -5.64], [14.95, 21.8, -0.206, 20.59]]) {
    const z1 = -88, z2 = -5.2;
    strip(approachMaterials.asphalt, start, z1, end, z2, level);
    const stripe = start < 0 ? -3.9 : 18.55;
    for (let z = z1 + 1.4; z < z2 - 2.2; z += 4) {
      strip(approachMaterials.paint, stripe - 0.045, z, stripe + 0.045, z + 1.55, level + 0.011);
    }
    strip(approachMaterials.kerb, shoulder - 0.09, z1, shoulder + 0.09, z2, level + 0.10);
  }
  strip(approachMaterials.asphalt, -88, 16.67, -6.8, 22.4, -0.006);
  strip(approachMaterials.asphalt, 21.8, 16.67, 98, 22.4, -0.206);
  strip(approachMaterials.kerb, -88, 21.91, -6.8, 22.09, 0.14);
  strip(approachMaterials.kerb, 21.8, 21.91, 98, 22.09, -0.06);
}
