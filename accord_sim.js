import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js?v=20261231v32';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js?v=20261231v32';

const SIM_URL = './assets/models/accord_sim.json?v=20261231v32';
const MAYBACH_URL = './assets/models/maybach_s680.glb?v=20261231v32';
const DRACO_PATH = './vendor/three/addons/libs/draco/gltf/';
const { lerp, clamp } = THREE.MathUtils;

function makeContactShadow(length, width, front, rear) {
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 64;
  const sctx = shCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(64, 32, 8, 64, 32, 58);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 64);
  const shTex = new THREE.CanvasTexture(shCanvas);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(length + 0.36, width + 0.38),
    new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set((front + rear) / 2, 0.022, 0);
  shadowPlane.name = 'ContactShadow';
  return { shadowPlane, shTex };
}

function buildMaybachFromGLB(templateScene, envMap, spec) {
  const root = new THREE.Group();
  root.name = spec.name || '迈巴赫 S680';
  root.rotation.order = 'YZX';

  const model = templateScene.clone(true);
  const clonedMaterials = new Set();
  const reverseMats = [];
  let revGroup = null;

  model.traverse(o => {
    if (o.name === 'Maybach_ReverseLights') revGroup = o;
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const nextMats = mats.map(m => {
        if (!m) return m;
        const c = m.clone();
        clonedMaterials.add(c);
        if (envMap && 'envMap' in c) {
          c.envMap = envMap;
          c.envMapIntensity = (c.metalness || 0) > 0.7 ? 1.35 : 1.05;
        }
        if (/RevLED|MB_ReverseLED/i.test(o.name) || /MB_ReverseLED/i.test(c.name || '')) {
          c.emissive = new THREE.Color(0xffffff);
          c.emissiveIntensity = 0.0;
          reverseMats.push(c);
        }
        return c;
      });
      o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
    }
  });
  root.add(model);

  const pivots = [];
  const spinWheels = [];
  for (const [pName, sName, front] of [
    ['Wheel_FL', 'Spin_FL', true],
    ['Wheel_FR', 'Spin_FR', true],
    ['Wheel_RL', 'Spin_RL', false],
    ['Wheel_RR', 'Spin_RR', false],
  ]) {
    const pivot = model.getObjectByName(pName);
    const spinner = model.getObjectByName(sName);
    if (pivot && spinner) {
      pivots.push({ pivot, x: pivot.position.x, z: pivot.position.z, front });
      spinWheels.push(spinner);
    }
  }

  const rear = -spec.rear_overhang;
  const front = spec.wheelbase + spec.front_overhang;
  const { shadowPlane, shTex } = makeContactShadow(spec.length, spec.width_body, front, rear);
  root.add(shadowPlane);

  const dummyMat = { emissiveIntensity: 0 };
  const reverseMat = {
    get emissiveIntensity() { return reverseMats[0]?.emissiveIntensity ?? 0; },
    set emissiveIntensity(v) {
      if (revGroup) revGroup.visible = v > 0.1;
      for (const m of reverseMats) m.emissiveIntensity = v;
    },
  };
  reverseMat.emissiveIntensity = 0;

  return {
    root,
    isGLBMaybach: true,
    cabinGroup: { visible: true },
    pivots,
    spec,
    spinWheels,
    reverseMat,
    taillightMat: dummyMat,
    wheelR: 0.355,
    dispose() {
      for (const m of clonedMaterials) m.dispose();
      shadowPlane.geometry?.dispose();
      shadowPlane.material?.dispose();
      shTex.dispose();
    },
  };
}

// +X forward, +Y up, -Z driver side. Origin at the rear contact line.
function buildSedan(envMap, spec, folded) {
  const flagship = spec.color === 'obsidian';
  const root = new THREE.Group();
  root.name = spec.name;
  root.rotation.order = 'YZX'; // World Y yaw -> local Z pitch (nose up) -> local X roll

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: flagship ? 0x11161e : 0xf0f3f7,
    roughness: 0.22,
    metalness: flagship ? 0.62 : 0.34,
    envMap: envMap || null,
    envMapIntensity: 0.95,
  });
  const lowerTrim = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.56,
    metalness: 0.22,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.42,
    metalness: 0.48,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x182330,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.74,
    envMap: envMap || null,
    envMapIntensity: 1.25,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd4dae2,
    roughness: 0.20,
    metalness: 0.88,
    envMap: envMap || null,
    envMapIntensity: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.86, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2ad,
    roughness: 0.28,
    metalness: 0.82,
    envMap: envMap || null,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    emissive: new THREE.Color(0xdcf0ff),
    emissiveIntensity: 1.5,
    roughness: 0.12,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xbf1720,
    emissive: new THREE.Color(0xe61c28),
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });
  const reverseMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce2,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.0,
    roughness: 0.16,
  });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x20232a, roughness: 0.78 });

  // All dimensions are in metres about the rear axle. Keep the arch centres
  // fixed at 0 and wb, including when the wheelbase changes.
  const { wheelbase: wb, width_body: width, height, rear_overhang: overhang } = spec;
  const rear = -overhang, front = wb + spec.front_overhang, hw = width / 2;
  const wheelR = spec.wheel_radius, wheelW = 0.235;
  const sill = 0.92 * height / 1.449;
  const box = (parent, material, x, y, z, dx, dy, dz) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(dx, dy, dz), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const body = new THREE.Shape();
  body.moveTo(rear + 0.06, 0.24);
  for (const axle of [0, wb]) {
    body.lineTo(axle - 0.405, 0.215);
    body.absarc(axle, wheelR, 0.405, Math.PI, 0, true);
    body.lineTo(axle + 0.405, 0.215);
  }
  body.lineTo(front - 0.07, 0.215);
  body.lineTo(front, 0.30);
  body.lineTo(front, 0.64);
  body.quadraticCurveTo(front - 0.03, 0.79, front - 0.26, 0.81);
  body.lineTo(wb - 0.4, sill);
  body.lineTo(rear + 0.18, sill + 0.04);
  body.quadraticCurveTo(rear, sill + 0.03, rear, 0.83);
  body.lineTo(rear, 0.36);
  body.closePath();
  const shell = new THREE.ExtrudeGeometry(body, { depth: width, bevelEnabled: false, curveSegments: 24 });
  shell.translate(0, 0, -hw);
  const pos = shell.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const inset = Math.max(0, rear + 0.42 - x, x - front + 0.42);
    pos.setZ(i, Math.sign(pos.getZ(i)) * (hw - 0.55 * inset ** 2));
  }
  shell.computeVertexNormals();
  const skin = new THREE.Mesh(shell, bodyPaint);
  skin.castShadow = skin.receiveShadow = true;
  root.add(skin);
  box(root, lowerTrim, wb/2, 0.21, 0, wb - 0.84, 0.09, width - 0.02);
  box(root, lowerTrim, rear + 0.31, 0.245, 0, 0.47, 0.105, width - 0.25);
  box(root, lowerTrim, front - 0.28, 0.22, 0, 0.45, 0.09, width - 0.25);

  // Tapered side glass, sloped screens and crown share a single roofline.
  const cabinGroup = new THREE.Group();
  root.add(cabinGroup);
  const profile = [
    [-0.61, sill + 0.015, hw - 0.105], [0.34, height - 0.065, hw - 0.22],
    [0.66, height - 0.023, hw - 0.235], [wb - 1.35, height - 0.023, hw - 0.235],
    [wb - 1.03, height - 0.075, hw - 0.22], [wb - 0.36, sill - 0.01, hw - 0.105],
  ];
  const sidePts = side => profile.map(([x,y,z]) => new THREE.Vector3(x, y, z * side));
  const l = sidePts(-1), r = sidePts(1);
  function panel(points, mat) {
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const indices = [];
    for (let i = 2; i < points.length; i++) indices.push(0, i-1, i);
    geo.setIndex(indices);
    geo.computeVertexNormals();
    cabinGroup.add(new THREE.Mesh(geo, mat));
  }
  glassMat.side = bodyPaint.side = THREE.DoubleSide;
  for (let i = 1; i < profile.length; i++) {
    panel([l[i-1], l[i], r[i], r[i-1]], i === 1 || i === 5 ? glassMat : bodyPaint);
  }
  const trim = (points, mat, radius) => {
    for (let i = 1; i < points.length; i++) {
      const edge = new THREE.LineCurve3(points[i-1], points[i]);
      cabinGroup.add(new THREE.Mesh(new THREE.TubeGeometry(edge, 1, radius, 8), mat));
    }
  };
  for (const pts of [l, r]) {
    panel(pts, glassMat);
    trim([...pts, pts[0]], flagship ? chromeMat : lowerTrim, flagship ? 0.013 : 0.009);
    const side = Math.sign(pts[0].z);
    trim([new THREE.Vector3(wb * 0.44, sill + 0.01, side * (hw - 0.105)),
          new THREE.Vector3(wb * 0.42, height - 0.028, side * (hw - 0.235))], lowerTrim, 0.037);
  }
  box(cabinGroup, bodyPaint, (0.66 + wb - 1.35)/2, height - 0.012, 0,
      wb - 2.01, 0.024, width - 0.47);
  box(root, interiorMat, wb - 0.61, sill - 0.06, 0, 0.44, 0.14, width - 0.42);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.016, 10, 24), lowerTrim);
  wheelRim.position.set(wb - 0.91, sill + 0.03, -0.42);
  wheelRim.rotation.y = Math.PI / 2;
  root.add(wheelRim);

  box(root, grilleMat, front - 0.024, 0.53, 0, 0.048, 0.33, 1.01);
  if (flagship) {
    for (let i = -8; i <= 8; i++) box(root, chromeMat, front - 0.003, 0.54, i * 0.055, 0.006, 0.30, 0.009);
  }
  const mirrorEdge = (folded ? spec.width_mirrors_folded : spec.width_mirrors) / 2;
  const mirrors = new THREE.Group();
  mirrors.name = folded ? 'Mirrors_folded' : 'Mirrors_unfolded';
  root.add(mirrors);
  for (const side of [-1, 1]) {
    box(root, headlightMat, front - 0.11, 0.68, side * (hw - 0.29), 0.22, 0.068, 0.35);
    box(root, reverseMat, rear + 0.015, 0.76, side * 0.54, 0.03, 0.055, 0.22);
    for (const x of [0.58, wb/2 + 0.14]) {
      box(root, chromeMat, x, sill - 0.13, side * (hw - 0.004), 0.16, 0.028, 0.008);
    }
    const inner = hw - (folded ? 0.09 : 0.025);
    box(mirrors, lowerTrim, spec.mirror_x, sill + 0.048, side * (hw - 0.08), 0.09, 0.04, 0.16);
    box(mirrors, bodyPaint, spec.mirror_x, sill + 0.076, side * (mirrorEdge + inner)/2,
        spec.mirror_length, 0.105, mirrorEdge - inner);
    box(mirrors, chromeMat, spec.mirror_x - 0.098, sill + 0.076, side * (mirrorEdge + inner)/2,
        0.004, 0.072, mirrorEdge - inner - 0.018);
  }
  box(root, taillightMat, rear + 0.015, 0.85, 0, 0.03, 0.065, width - 0.23);
  const plate = new THREE.MeshStandardMaterial({ color: 0x1d4fa8, roughness: 0.4 });
  box(root, plate, front - 0.01, 0.39, 0, 0.02, 0.13, 0.44);
  box(root, plate, rear + 0.01, 0.58, 0, 0.02, 0.13, 0.44);

  const wheelSpecs = [wb, 0].flatMap(x => [-1, 1].map(sign => ({
    x, z: sign * spec.track / 2, front: x === wb,
  })));
  const pivots = [];
  const spinWheels = [];

  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24);
  tireGeo.rotateX(Math.PI / 2); // cylinder axis along local Z (axle)
  const rimGeo = new THREE.CylinderGeometry(wheelR * 0.66, wheelR * 0.66, wheelW + 0.012, 18);
  rimGeo.rotateX(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelR * 1.18, 0.045, wheelW + 0.018);

  for (const ws of wheelSpecs) {
    // Dark recessed wheel well arch
    const well = new THREE.Mesh(new THREE.CylinderGeometry(wheelR + 0.04, wheelR + 0.04, 0.24, 16), lowerTrim);
    well.rotation.x = Math.PI / 2;
    well.position.set(ws.x, wheelR + 0.04, ws.z * 0.94);
    root.add(well);

    const pivot = new THREE.Group();
    pivot.position.set(ws.x, wheelR, ws.z);

    const spinner = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    spinner.add(tire, rim);
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, lowerTrim);
      sp.rotation.z = (s * Math.PI) / 3;
      spinner.add(sp);
    }
    pivot.add(spinner);
    root.add(pivot);
    pivots.push({ pivot, ...ws });
    spinWheels.push(spinner);
  }

  // Soft ground shadow oval under the car for realism
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 64;
  const sctx = shCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(64, 32, 8, 64, 32, 58);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 64);
  const shTex = new THREE.CanvasTexture(shCanvas);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.length + 0.36, width + 0.38),
    new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set((front + rear)/2, 0.022, 0);
  shadowPlane.name = 'ContactShadow';
  root.add(shadowPlane);

  return {
    root,
    cabinGroup,
    pivots,
    spec,
    mirrors,
    spinWheels,
    reverseMat,
    taillightMat,
    wheelR,
    dispose() {
      root.traverse(o => {
        if (o.isMesh) {
          o.geometry?.dispose();
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material?.dispose();
        }
      });
      shTex.dispose();
    },
  };
}

function buildTrailLine(pts, colorHex) {
  const arr = [];
  for (const p of pts) arr.push(p[0], p[1] + 0.02, p[2]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  return new THREE.Line(geo, mat);
}

/**
 * Multi-vehicle garage simulator. Keep the legacy public entry point.
 */
export function createAccordSimulator({ scene, camera, controls, envMap, onStatus, schedule }) {
  let simData = null;
  let maybachTemplate = null;
  let loadPromise = null;
  let openRequest = 0;
  let active = false;
  let playing = true;
  let speed = 1.0;
  let camMode = 'overhead'; // 'overhead' | 'follow' | 'driver' | 'doorway'
  let curMode = null;
  let simTime = 0;
  let prevCarPos = null;
  let travelDirection = 1;
  let lastEmitMs = 0;

  const simGroup = new THREE.Group();
  simGroup.name = 'GRP_Accord_Simulator';
  simGroup.visible = false;
  scene.add(simGroup);

  let vehicleId = 'long_no_rws';
  let car = null;
  let carKey = '';
  function ensureCar(folded) {
    const isMaybach = vehicleId === 'long_no_rws' || vehicleId === 'long_rws';
    const key = vehicleId + '/' + folded + '/' + (isMaybach && maybachTemplate ? 'glb' : 'proc');
    if (carKey === key) return;
    const spec = simData.vehicles[vehicleId].vehicle;
    // S680 mirrors are part of its single sculpted shell. Use the exact
    // folded-width geometry when a future manoeuvre requires folded mirrors.
    const next = (isMaybach && maybachTemplate && !folded)
      ? buildMaybachFromGLB(maybachTemplate, envMap, spec)
      : buildSedan(envMap, spec, folded);
    if (car) {
      simGroup.remove(car.root);
      car.dispose();
    }
    car = next;
    carKey = key;
    simGroup.add(car.root);
  }

  const trailGroup = new THREE.Group();
  simGroup.add(trailGroup);

  const followPos = new THREE.Vector3();
  const followLook = new THREE.Vector3();
  let followInitialized = false;

  async function loadMaybachGLB() {
    if (maybachTemplate) return maybachTemplate;
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => url.startsWith(DRACO_PATH) ? url + '?v=20261231v32' : url);
    const draco = new DRACOLoader(manager).setDecoderPath(DRACO_PATH).setWorkerLimit(2);
    try {
      const gltf = await new GLTFLoader(manager).setDRACOLoader(draco).loadAsync(MAYBACH_URL);
      for (const axle of ['FL','FR','RL','RR']) {
        if (!gltf.scene.getObjectByName('Wheel_' + axle) || !gltf.scene.getObjectByName('Spin_' + axle))
          throw new Error('迈巴赫轮组缺失 · ' + axle);
      }
      maybachTemplate = gltf.scene;
      return maybachTemplate;
    } finally {
      draco.dispose();
    }
  }

  async function ensureLoaded() {
    if (simData) return simData;
    if (!loadPromise) {
      loadPromise = Promise.all([
        fetch(SIM_URL).then(r => {
          if (!r.ok) throw new Error('试驾轨迹数据加载失败');
          return r.json();
        }),
        loadMaybachGLB(),
      ]).then(([data]) => {
        simData = data;
        return data;
      }).catch(error => {
        loadPromise = null;
        throw error;
      });
    }
    return loadPromise;
  }

  function clearTrails() {
    while (trailGroup.children.length) {
      const ch = trailGroup.children[0];
      trailGroup.remove(ch);
      ch.geometry?.dispose();
      ch.material?.dispose();
    }
  }

  function sampleFrame(mode, t) {
    const frames = mode.frames;
    if (!frames.length) return null;
    if (t <= frames[0][0]) return frames[0];
    const last = frames[frames.length - 1];
    if (t >= last[0]) return last;

    // Binary search for frame interval
    let lo = 0, hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid][0] <= t) lo = mid;
      else hi = mid;
    }
    const a = frames[lo], b = frames[hi];
    const span = Math.max(1e-5, b[0] - a[0]);
    const u = clamp((t - a[0]) / span, 0, 1);

    // Shortest-angle interpolation for yaw
    const dyaw = Math.atan2(Math.sin(b[4] - a[4]), Math.cos(b[4] - a[4]));
    // Interpolate on the verified circular arc in the X/-Z plane.
    const half = dyaw / 2, angle = (u - 1) * half;
    const scale = Math.abs(half) < 1e-9 ? u : Math.sin(u * half) / Math.sin(half);
    const dx = b[1] - a[1], dz = b[3] - a[3];
    return [
      t,
      a[1] + scale * (dx * Math.cos(angle) + dz * Math.sin(angle)),
      lerp(a[2], b[2], u),
      a[3] + scale * (dz * Math.cos(angle) - dx * Math.sin(angle)),
      a[4] + dyaw * u,
      lerp(a[5], b[5], u),
      lerp(a[6], b[6], u),
      b[7],
      lerp(a[8], b[8], u),
      u < 0.5 ? a[9] : b[9],
      b[10],
    ];
  }

  function applyPose(f, dt = 0) {
    if (!f || !curMode) return;
    const [, x, y, z, yaw, pitch, steer, gear, clearCm, obsIdx, phaseIdx] = f;
    car.root.position.set(x, y, z);
    car.root.rotation.set(0, yaw, pitch);

    // All four contact velocities share one instantaneous turning centre.
    // A positive local Z is on the right, outside a left-hand turn.
    const spec = car.spec;
    const rear = -steer * spec.rear_steer_deg / spec.max_steer_deg;
    const k = (Math.tan(steer) - Math.tan(rear)) / spec.wheelbase;
    const travel = prevCarPos ? Math.hypot(x - prevCarPos.x, z - prevCarPos.z) : 0;
    car.pivots.forEach(({ pivot, z: side, front }, i) => {
      const longitudinal = 1 + k * side;
      const lateral = Math.tan(front ? steer : rear);
      pivot.rotation.y = Math.atan2(lateral, longitudinal);
      if (travel < 1 && gear) {
        const ds = gear * travel * Math.cos(rear);
        car.spinWheels[i].rotation.z -= ds * Math.hypot(longitudinal, lateral) / car.wheelR;
      }
    });
    prevCarPos = car.root.position.clone();

    // Reverse lamps & brake tail intensity
    car.reverseMat.emissiveIntensity = gear < 0 ? 3.2 : 0.0;
    car.taillightMat.emissiveIntensity = gear === 0 ? 2.4 : 1.35;

    // Hide cabin roof/glass shell in driver-seat view so sightlines out windshield & West window are crystal clear!
    car.cabinGroup.visible = camMode !== 'driver';

    // Keep the camera on the same side while steering at rest.
    if (gear) travelDirection = gear;
    // Update simulator camera when follow or driver mode is active
    if (camMode === 'follow' || camMode === 'driver') {
      car.root.updateMatrixWorld(true);
      if (camMode === 'driver') {
        // For rigged Maybach GLB, place driver eye cleanly above hood cowling looking straight over the standing 3-pointed star (or over rear deck when reversing)!
        const eyeLocal = car.isGLBMaybach
          ? (travelDirection < 0
            ? new THREE.Vector3(0.45, 1.62, -0.34)
            : new THREE.Vector3(2.42, 1.44, -0.36))
          : new THREE.Vector3(spec.wheelbase - 1.27, spec.height - 0.19, -0.42);
        const lookLocal = travelDirection < 0
          ? new THREE.Vector3(-6.2, 0.92, -0.22)
          : new THREE.Vector3(9.2, 1.16, -0.32);
        const eyeW = eyeLocal.applyMatrix4(car.root.matrixWorld);
        const lookW = lookLocal.applyMatrix4(car.root.matrixWorld);
        camera.position.copy(eyeW);
        if (Math.abs(camera.fov - 68) > 0.2) {
          camera.fov = 68;
          camera.updateProjectionMatrix();
        }
        camera.lookAt(lookW);
      } else {
        // Smooth chase cam behind & above the car
        const behindLocal = new THREE.Vector3(travelDirection < 0 ? spec.length + 2.6 : -6.2, 3.6, 0.6);
        const targetLocal = new THREE.Vector3(spec.wheelbase/2, 0.85, 0);
        const desiredPos = behindLocal.applyMatrix4(car.root.matrixWorld);
        const desiredLook = targetLocal.applyMatrix4(car.root.matrixWorld);
        if (!followInitialized || dt <= 0) {
          followPos.copy(desiredPos);
          followLook.copy(desiredLook);
          followInitialized = true;
        } else {
          const k = 1 - Math.exp(-4.5 * dt);
          followPos.lerp(desiredPos, k);
          followLook.lerp(desiredLook, k);
        }
        camera.position.copy(followPos);
        if (Math.abs(camera.fov - 42) > 0.2) {
          camera.fov = 42;
          camera.updateProjectionMatrix();
        }
        camera.lookAt(followLook);
      }
    }

    const now = performance.now();
    if (now - lastEmitMs > 45 || dt === 0) {
      lastEmitMs = now;
      emitStatus(f);
    }
  }

  function emitStatus(f) {
    if (!curMode || !simData) return;
    const frame = f || sampleFrame(curMode, simTime);
    onStatus?.({
      active,
      playing,
      speed,
      camMode,
      vehicleId,
      mirrorsFolded: curMode.mirrors_folded,
      foldRecommended: curMode.mirrors_fold_recommended,
      mirrorCm: curMode.min_mirror_clearance_cm,
      modeId: curMode.id,
      title: curMode.title,
      badge: curMode.badge,
      time: simTime,
      duration: curMode.duration,
      progress: curMode.duration > 0 ? clamp(simTime / curMode.duration, 0, 1) : 0,
      gear: frame ? frame[7] : 0,
      clearCm: frame ? frame[8] : curMode.min_clear_cm,
      minClearCm: curMode.min_clear_cm,
      stepRoundedCm: curMode.step_rounded_cm,
      stepSharpCm: curMode.step_sharp_cm,
      shifts: curMode.shifts,
      obstacle: frame ? simData.obstacles[frame[9]] : curMode.worst_obstacle,
      phase: frame ? curMode.phases[frame[10]] : '',
      modes: simData.vehicles[vehicleId].modes.map(m => ({
        id: m.id,
        title: m.title,
        badge: m.badge,
        minClearCm: m.min_clear_cm,
        shifts: m.shifts,
      })),
    });
  }

  // Fit all three cars' swept bounds to the visible area above the dock.
  // Use one framing per manoeuvre so switching models keeps the same view.
  function frameRoute() {
    const normal = new THREE.Vector3(-0.38, 1, 0.75).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right);
    const h = globalThis.innerHeight || 900;
    const dock = document.querySelector?.('.dockWrap')?.getBoundingClientRect();
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const top = tan * (1 - Math.min(0.35, 150/h));
    const bottom = tan * (1 - 2 * Math.min(0.62, dock ? 1 - (dock.top-10)/h : 0.30));
    const side = tan * camera.aspect * 0.94;
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    const point = new THREE.Vector3();
    for (const { vehicle: v, modes } of Object.values(simData.vehicles)) {
      const route = modes.find(m => m.id === curMode.id);
      for (const [, x, y, z, yaw] of route.frames) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        for (const a of [-v.rear_overhang, v.wheelbase + v.front_overhang]) {
          for (const b of [-v.width_mirrors/2, v.width_mirrors/2]) {
            for (const elevation of [-0.15, v.height+0.20]) {
              point.set(x + a*c + b*s, y + elevation, z - a*s + b*c);
              const rx = point.dot(right), ry = point.dot(up), depth = point.dot(normal);
              xMin = Math.min(xMin, rx - depth * side);
              xMax = Math.max(xMax, rx + depth * side);
              yMin = Math.min(yMin, ry - depth * bottom);
              yMax = Math.max(yMax, ry + depth * top);
            }
          }
        }
      }
    }
    const depth = Math.max((xMax - xMin)/(2*side), (yMax - yMin)/(top + bottom));
    camera.position.copy(right).multiplyScalar((xMin + xMax)/2)
      .addScaledVector(up, (yMin + yMax + depth*(bottom - top))/2)
      .addScaledVector(normal, depth);
    controls.target.copy(camera.position).addScaledVector(normal, (0.8 - camera.position.y)/normal.y);
  }

  function positionStaticCamera(mode) {
    controls.autoRotate = false;
    const isPortrait = camera.aspect < 0.78;
    if (mode === 'overhead') {
      // Crisp elevated SW oblique view showing 5.46m south road, R=0.60m curved right step, 3.12m doorway & trails!
      camera.fov = isPortrait ? 44 : 38;
      camera.updateProjectionMatrix();
      frameRoute();
      controls.minDistance = 4.0;
      controls.enabled = true;
      controls.update();
    } else if (mode === 'doorway') {
      // Low close-up directly outside South doorway & R=0.60m curved concrete step corner!
      camera.fov = isPortrait ? 52 : 44;
      camera.updateProjectionMatrix();
      camera.position.set(-1.6, 2.75, 16.4);
      controls.target.set(-5.2, 0.85, 8.2);
      controls.minDistance = 2.5;
      controls.enabled = true;
      controls.update();
    } else {
      controls.enabled = false;
      followInitialized = false;
    }
  }

  async function open(modeId = 'rev_in_west') {
    const request = ++openRequest;
    try { await ensureLoaded(); }
    catch (error) { if (request === openRequest) throw error; }
    if (request !== openRequest) return;
    active = true;
    simGroup.visible = true;
    setMode(modeId, true);
    setCamMode(camMode);
    schedule?.();
  }

  function close() {
    openRequest++;
    if (!active) return;
    active = false;
    playing = false;
    simGroup.visible = false;
    car.cabinGroup.visible = true;
    onStatus?.({ active: false });
    schedule?.();
  }

  function setVehicle(id) {
    if (!active || !simData.vehicle_order.includes(id) || id === vehicleId) return;
    const progress = clamp(simTime / curMode.duration, 0, 1);
    vehicleId = id;
    setMode(curMode.id, playing, progress);
  }

  function setMode(modeId, autoPlay = true, progress = 0) {
    if (!simData) return;
    const modes = simData.vehicles[vehicleId].modes;
    const found = modes.find(m => m.id === modeId) || modes[0];
    ensureCar(found.mirrors_folded);
    const reframe = curMode && found.id !== curMode.id;
    curMode = found;
    simTime = found.duration * progress;
    travelDirection = found.frames.find(f => f[7] && f[0] >= simTime)?.[7] || found.frames.at(-2)[7];
    for (const wheel of car.spinWheels) wheel.rotation.z = 0;
    prevCarPos = null;
    followInitialized = false;
    playing = autoPlay;

    clearTrails();
    if (found.trail_l?.length) trailGroup.add(buildTrailLine(found.trail_l, 0xf2c179));
    if (found.trail_r?.length) trailGroup.add(buildTrailLine(found.trail_r, 0x73c2ff));

    applyPose(sampleFrame(curMode, simTime), 0);
    if (reframe && camMode === 'overhead') positionStaticCamera(camMode);
    schedule?.();
  }

  function setCamMode(nextCam) {
    if (!['overhead', 'follow', 'driver', 'doorway'].includes(nextCam)) return;
    camMode = nextCam;
    if (active) {
      positionStaticCamera(camMode);
      applyPose(sampleFrame(curMode, simTime), 0);
      schedule?.();
    }
  }

  function togglePlay() {
    if (!active || !curMode) return;
    if (!playing && simTime >= curMode.duration - 0.05) simTime = 0;
    playing = !playing;
    emitStatus();
    schedule?.();
  }

  function setProgress(frac) {
    if (!active || !curMode) return;
    prevCarPos = null;
    simTime = clamp(frac, 0, 1) * curMode.duration;
    applyPose(sampleFrame(curMode, simTime), 0);
    schedule?.();
  }

  function setSpeed(nextSpeed) {
    speed = clamp(Number(nextSpeed) || 1.0, 0.4, 2.5);
    emitStatus();
  }

  function update(dt) {
    if (!active || !curMode) return false;
    if (playing) {
      simTime += dt * speed;
      if (simTime >= curMode.duration) {
        // Brief pause at end then smoothly loop!
        if (simTime >= curMode.duration + 1.4) {
          simTime = 0;
          prevCarPos = null;
        }
      }
      applyPose(sampleFrame(curMode, Math.min(simTime, curMode.duration)), dt);
      return true;
    }
    return false;
  }

  function getCarPosition() {
    return active ? car.root.position : null;
  }

  function dispose() {
    close();
    clearTrails();
    car?.dispose();
    const reusable = new Set();
    maybachTemplate?.traverse(node => {
      if (!node.isMesh) return;
      reusable.add(node.geometry);
      for (const mat of [node.material].flat()) {
        reusable.add(mat);
        for (const value of Object.values(mat)) if (value?.isTexture) reusable.add(value);
      }
    });
    for (const resource of reusable) resource.dispose();
    scene.remove(simGroup);
  }

  return {
    open,
    close,
    setVehicle,
    setMode,
    setCamMode,
    togglePlay,
    setProgress,
    setSpeed,
    update,
    getCarPosition,
    resize() { if (active) setCamMode(camMode); },
    isActive: () => active,
    isOrbitAllowed: () => active && (camMode === 'overhead' || camMode === 'doorway'),
    dispose,
  };
}
