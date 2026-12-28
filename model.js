import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAccordSimulator } from './accord_sim.js';

const MODEL_URL = './assets/models/huangjiashan_walkthrough.glb?v=20261228v7';
const COORDS_URL = './assets/models/walkthrough_coords.json?v=20261228v7';
const DRACO_PATH = './vendor/three/addons/libs/draco/gltf/';
const { degToRad, radToDeg, lerp, clamp } = THREE.MathUtils;

// Exterior orbit presets: heading from +Z (south), elevation above horizon, distance & aim in building heights.
const EXTERIOR_VIEWS = {
  sw:      { heading: -35, elevation: 14, distance: 2.95, aim: [0, .36, 0] },
  aerial:  { heading: -25, elevation: 48, distance: 3.30, aim: [0, .40, 0] },
  se:      { heading:  42, elevation: 14, distance: 3.00, aim: [.04, .36, 0] },
  terrace: { heading:  12, elevation: 22, distance: 1.65, aim: [.05, .24, .32] },
};

const PANO_STATIONS = ['3f_living', '3f_bar', '3f_dining'];

function paintedMap(w, h, paint, repeat = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
  }
  return map;
}

function buildRuntimeTextures(onTexLoaded = null) {
  const reflections = paintedMap(512, 256, ctx => {
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    for (const [p, color] of [[0, '#5a7aa0'], [.47, '#eef6ff'], [.51, '#84745d'], [1, '#181a20']]) {
      sky.addColorStop(p, color);
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#38414c';
    for (let i = 0; i < 42; i++) ctx.fillRect(i * 13, 105 + (i * 19 % 26), 11, 40);
    ctx.fillStyle = '#fff5e7';
    for (const x of [24, 40, 56, 199, 215, 295, 410, 426]) ctx.fillRect(x, 56, 12, 80);
  }, false);
  reflections.mapping = THREE.EquirectangularReflectionMapping;

  const texLoader = new THREE.TextureLoader();
  const loadTileTex = (url, isColor = true) => {
    const t = texLoader.load(url, () => {
      t.needsUpdate = true;
      onTexLoaded?.();
    });
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  // Exact 1:1 38V00 300x600mm warm sesame-beige ceramic tile (2 cols x 4 rows = 1.20m x 1.20m staggered running bond)
  const wallStone = loadTileTex('./assets/textures/tile_38v00_600x300.jpg?v=38v00', true);
  const wallStoneBump = loadTileTex('./assets/textures/tile_38v00_bump.png?v=38v00', false);
  const wallStoneRough = loadTileTex('./assets/textures/tile_38v00_rough.png?v=38v00', false);

  const roofTile = paintedMap(128, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 4; i++) {
      g.addColorStop(clamp(i / 4, 0, 1), i % 2 === 0 ? '#873d1d' : '#c76430');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(65,24,10,.30)';
    for (let y = 0; y < h; y += 32) ctx.fillRect(0, y, w, 3);
  });

  const ivoryTile = paintedMap(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eae1d4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const grad = ctx.createRadialGradient((i * 59) % w, (i * 97) % h, 8, (i * 59) % w, (i * 97) % h, 95);
      grad.addColorStop(0, 'rgba(218,205,187,.22)');
      grad.addColorStop(1, 'rgba(234,225,212,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.strokeStyle = 'rgba(182,169,151,.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  });

  const calacatta = paintedMap(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f2efe9';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 14; k++) {
      ctx.beginPath();
      let x = (k * 71) % w, y = 0;
      ctx.moveTo(x, y);
      for (let s = 1; s <= 12; s++) {
        x += Math.sin(k * 1.7 + s * .9) * 34 + 14;
        y = (h / 12) * s;
        ctx.lineTo(x % w, y);
      }
      ctx.strokeStyle = k % 3 === 0 ? 'rgba(115,109,102,.28)' : 'rgba(168,160,150,.22)';
      ctx.lineWidth = k % 4 === 0 ? 5 : 2;
      ctx.stroke();
    }
  });

  const neroMarble = paintedMap(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b1c20';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) {
      ctx.beginPath();
      ctx.moveTo((k * 43) % w, 0);
      ctx.bezierCurveTo((k * 67) % w, h * .33, (k * 29 + 80) % w, h * .66, (k * 53 + 120) % w, h);
      ctx.strokeStyle = k % 2 === 0 ? 'rgba(238,233,225,.38)' : 'rgba(175,166,154,.18)';
      ctx.lineWidth = k % 3 === 0 ? 1.8 : 0.9;
      ctx.stroke();
    }
  });

  const riftOak = paintedMap(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c5a887';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) {
      const shade = Math.sin(x * .23) * 10 + Math.cos(x * .71) * 6;
      ctx.fillStyle = shade > 0 ? 'rgba(244,225,200,.18)' : 'rgba(118,88,60,.22)';
      ctx.fillRect(x, 0, 2, h);
    }
  });

  const travertine = paintedMap(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e3d8c7';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      const a = .06 + .09 * Math.abs(Math.sin(y * .13));
      ctx.fillStyle = y % 6 === 0 ? `rgba(176,161,140,${a})` : `rgba(248,243,234,${a})`;
      ctx.fillRect(0, y, w, 2.5);
    }
  });

  const asphaltTex = paintedMap(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2c2f34';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
      const x = (i * 89 + (i >> 3) * 17) % w;
      const y = (i * 53 + (i >> 2) * 31) % h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,.07)' : (i % 2 === 0 ? 'rgba(0,0,0,.16)' : 'rgba(130,136,144,.08)');
      ctx.fillRect(x, y, 2, 2);
    }
  });

  return { reflections, wallStone, wallStoneBump, wallStoneRough, roofTile, ivoryTile, calacatta, neroMarble, riftOak, travertine, asphaltTex };
}

// World-space box projection UVs for procedural maps so joints stay true-to-scale with zero seams.
function applyBoxUVs(geometry, scaleU = 1, scaleV = 1) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  if (!pos || !nor) return;
  const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) {
      u = pos.getX(i); v = pos.getZ(i);
    } else if (nx >= nz) {
      u = pos.getZ(i); v = pos.getY(i);
    } else {
      u = pos.getX(i); v = pos.getY(i);
    }
    uv.setXY(i, u / scaleU, v / scaleV);
  }
  geometry.setAttribute('uv', uv);
}

function addTurntable(scene, radius) {
  const grid = paintedMap(1024, 1024, ctx => {
    ctx.translate(512, 512);
    const ink = ctx.createRadialGradient(0, 0, 100, 0, 0, 512);
    ink.addColorStop(0, '#17191f');
    ink.addColorStop(.9, '#32353c');
    ink.addColorStop(1, '#1a1c23');
    ctx.fillStyle = ink;
    ctx.fillRect(-512, -512, 1024, 1024);
    for (const r of [220, 290, 360, 430, 475, 507]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = r < 475 ? '#57534d' : '#b2926c';
      ctx.lineWidth = r < 475 ? 1.3 : 2;
      ctx.stroke();
    }
    ctx.fillStyle = '#cfa977';
    for (let i = 0; i < 120; i++) {
      ctx.fillRect(-1, 478, 2, i % 5 ? 7 : 19);
      ctx.rotate(Math.PI / 60);
    }
  }, false);
  grid.anisotropy = 4;
  const grp = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 128),
    new THREE.MeshStandardMaterial({ map: grid, roughness: .64, metalness: .14 }),
  );
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  grp.add(top);
  const band = (scale, y, height, color) => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * scale, radius * scale, height, 128, 1, true),
      new THREE.MeshBasicMaterial({ color }),
    );
    m.position.y = y;
    grp.add(m);
  };
  band(1, -.17, .34, 0x15171c);
  band(.995, -.36, .04, 0xc79c65);
  band(.978, -.54, .32, 0x101115);
  scene.add(grp);
  return grp;
}

// Compute camera yaw & pitch from an eye -> look vector (yaw=0 looks along -Z North; +yaw turns West/left).
function lookToYawPitch(eye, look) {
  const dir = look.clone().sub(eye).normalize();
  const yaw = Math.atan2(-dir.x, -dir.z);
  const pitch = Math.asin(clamp(dir.y, -0.96, 0.96));
  return { yaw, pitch };
}

function yawPitchToDir(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

// Short angular delta in [-PI, PI]
function angleDiff(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

export function createModel({
  container, onLoad, onReady, onError, onOrientation, onOrbitChange,
  onPresetChange, onViewModeChange, onStationChange, onTourStatus,
  onHotspotCinema, onAccordStatus, reducedMotion,
}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '黄家山五层自建宅 3D 内外漫游模型');
  const pinLayer = document.createElement('div');
  pinLayer.className = 'pins';
  container.append(canvas, pinLayer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.08, 600);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.095;
  controls.enablePan = false;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI * 0.493;
  controls.autoRotateSpeed = 0.9;
  controls.rotateSpeed = 0.68;
  controls.enabled = false;

  const texLib = buildRuntimeTextures(() => schedule());
  const manager = new THREE.LoadingManager();
  const gltfLoader = new GLTFLoader(manager);
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(DRACO_PATH);
  gltfLoader.setDRACOLoader(dracoLoader);
  const texLoader = new THREE.TextureLoader();

  // Runtime scene state
  let active = false, disposed = false, failed = false, loaded = false, firstFrame = true;
  let width = 0, height = 0, fit = 1, unit = 19.95;
  let frame = 0, lastTime = 0, lastHeading = null;
  let preset = 'sw', night = false;
  let viewMode = 'exterior'; // 'exterior' | 'interior_3d' | 'vr_pano' | 'dollhouse'
  let dollhouseFloor = '3f'; // '2f' | '3f'
  let currentStation = null;
  let tourPlaying = false;

  let coords = null;
  let rootGroup = null, turntable = null;
  let groups = {};
  let entryGlass = { atrium: null, dining: null };
  let allGlassMats = [];
  let ledMats = [];
  let illuminate = null;
  let accordSim = null;

  // GSAP tweens
  let flight = null, lightingTween = null, vrFadeTween = null, tourTl = null;
  const lightState = { mix: 0, indoor: 0 };

  // First-person damped look + mobile two-finger pinch state
  const fp = {
    eye: new THREE.Vector3(),
    yaw: 0, pitch: 0,
    targetYaw: 0, targetPitch: 0,
    fov: 58, targetFov: 58,
    dragging: false, lastX: 0, lastY: 0, moved: false,
  };
  const activePointers = new Map();
  let lastPinchDist = 0;
  const keys = new Set();

  // Floor navigation rings & raycasting
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const ringGroup = new THREE.Group();
  ringGroup.visible = false;
  scene.add(ringGroup);
  const floorRings = [];
  let hoveredRing = null;

  // 360 VR Panorama sphere (compass-locked: Blender North +Y -> Three.js -Z via rotation.y = -PI/2)
  const vrGeo = new THREE.SphereGeometry(42, 64, 32);
  vrGeo.scale(-1, 1, 1);
  const vrMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const vrMesh = new THREE.Mesh(vrGeo, vrMat);
  vrMesh.rotation.y = -Math.PI / 2;
  vrMesh.renderOrder = 999;
  vrMesh.visible = false;
  scene.add(vrMesh);
  const panoCache = new Map();
  let vrRequestId = 0;

  // Projected DOM pins (exterior direct-entry hotspots & in-VR station arrows)
  let extPins = [];
  let vrPins = [];
  let ringTooltip = null;

  const visible = () => active && !document.hidden && !disposed && !failed;
  const isFirstPerson = () => viewMode === 'interior_3d' || viewMode === 'vr_pano';

  function schedule() {
    if (visible() && loaded && !frame) frame = requestAnimationFrame(render);
  }

  function setGlassDissolve(which, amount) {
    const mat = entryGlass[which];
    if (!mat) return;
    const baseOp = mat.userData.baseOpacity ?? 0.28;
    const op = lerp(baseOp, 0.0, clamp(amount, 0, 1));
    mat.opacity = op;
    mat.visible = op > 0.015;
  }

  function updateAutoGlassProximity() {
    if (!coords) return;
    const camPos = camera.position;
    // Atrium glass center in Three.js ~ (-0.98, 11.75, 4.16)
    const dAtrium = Math.hypot(camPos.x - (-0.98), camPos.z - 4.16) + Math.abs(camPos.y - 11.5) * 0.25;
    const aAmt = clamp(1 - (dAtrium - 1.2) / 2.6, 0, 1);
    setGlassDissolve('atrium', aAmt);

    // Dining corner glass center in Three.js ~ (5.56, 9.60, 3.58)
    const dDining = Math.hypot(camPos.x - 5.56, camPos.z - 3.58) + Math.abs(camPos.y - 9.6) * 0.35;
    const dAmt = clamp(1 - (dDining - 1.0) / 2.4, 0, 1);
    setGlassDissolve('dining', dAmt);

    // Smoothly roll UP the 1F SW motorized shutter into its header hood when entering, inside, or running Accord sim!
    const shutterGrp = groups.GRP_EntryShutter_SW;
    const garSt = coords.stations['1f_garage'];
    if (shutterGrp && garSt?.shutter_door) {
      const sd = garSt.shutter_door;
      const dGar = Math.hypot(camPos.x - sd[0], camPos.z - sd[2]) + Math.abs(camPos.y - sd[1]) * 0.65;
      const openAmt = (currentStation === '1f_garage' || accordSim?.isActive())
        ? 1.0
        : clamp(1 - (dGar - 1.8) / 4.2, 0, 1);
      const sy = lerp(1.0, 0.02, openAmt);
      const topY = 3.48; // exact local Blender Z=3.48 -> Three.js Y=3.48 inside rootGroup
      shutterGrp.scale.set(1, sy, 1);
      shutterGrp.position.set(0, topY * (1 - sy), 0);
      shutterGrp.visible = openAmt < 0.96;
    }
  }

  function clampWalkPosition(nextX, nextZ, curX, curZ) {
    if (!coords) return [curX, curZ];
    if (currentStation === '1f_garage' || (coords.eye_heights['1F'] && Math.abs(fp.eye.y - coords.eye_heights['1F']) < 1.0)) {
      const wz = coords.walk_zone_1f;
      if (wz) {
        const cx = clamp(nextX, wz.minX, wz.maxX);
        const cz = clamp(nextZ, wz.minZ, wz.maxZ);
        // Smoothly adjust eye elevation as user walks up/down the 1.40m indoor transition ramp
        const t = clamp((wz.rampStartZ - cz) / Math.max(0.01, wz.rampStartZ - wz.rampEndZ), 0, 1);
        fp.eye.y = lerp(wz.lowEyeY, wz.flatEyeY, t);
        return [cx, cz];
      }
    }
    if (currentStation === '2f_terrace' || ['2f_west', '2f_east', '2f_lobby'].includes(currentStation) || Math.abs(fp.eye.y - coords.eye_heights['2F']) < 1.2) {
      if (currentStation === '2f_terrace') {
        const cx = clamp(nextX, -7.25, 6.75);
        const cz = clamp(nextZ, 2.55, 7.90);
        return [cx, cz];
      }
      // 2F interior twin apartments + elevator lobby (Three.js X: -7.20..6.85, Z: -7.25..1.45)
      const cx = clamp(nextX, -7.20, 6.85);
      const cz = clamp(nextZ, -7.25, 1.45);
      return [cx, cz];
    }
    if (Math.abs(fp.eye.y - coords.eye_heights['4F']) < 1.2) {
      // 4F North mezzanine gallery corridor
      const cx = clamp(nextX, -3.50, 1.50);
      const cz = clamp(nextZ, -6.80, -3.95);
      return [cx, cz];
    }

    const insideZone = (x, z) =>
      coords.walk_zones_3f.some(b => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);

    const hitsObstacle = (x, z) => {
      for (const ob of coords.obstacles_3f) {
        if (ob.type === 'circle') {
          if (Math.hypot(x - ob.x, z - ob.z) < ob.r) return true;
        } else if (x >= ob.minX && x <= ob.maxX && z >= ob.minZ && z <= ob.maxZ) {
          return true;
        }
      }
      return false;
    };

    const ok = (x, z) => insideZone(x, z) && !hitsObstacle(x, z);
    if (ok(nextX, nextZ)) return [nextX, nextZ];
    if (ok(nextX, curZ)) return [nextX, curZ];
    if (ok(curX, nextZ)) return [curX, nextZ];
    return [curX, curZ];
  }

  function updateWASD(dt) {
    if (viewMode !== 'interior_3d' || flight || tourPlaying || keys.size === 0) return false;
    let fwd = 0, strafe = 0;
    if (keys.has('w') || keys.has('arrowup')) fwd += 1;
    if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
    if (keys.has('d') || keys.has('arrowright')) strafe += 1;
    if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;
    if (!fwd && !strafe) return false;

    const len = Math.hypot(fwd, strafe);
    fwd /= len; strafe /= len;
    const speed = 2.65 * dt;
    const fx = -Math.sin(fp.yaw), fz = -Math.cos(fp.yaw);
    const rx = Math.cos(fp.yaw), rz = -Math.sin(fp.yaw);
    const nx = fp.eye.x + (fx * fwd + rx * strafe) * speed;
    const nz = fp.eye.z + (fz * fwd + rz * strafe) * speed;
    const [cx, cz] = clampWalkPosition(nx, nz, fp.eye.x, fp.eye.z);
    if (Math.abs(cx - fp.eye.x) > 1e-5 || Math.abs(cz - fp.eye.z) > 1e-5) {
      fp.eye.x = cx;
      fp.eye.z = cz;
      // Track nearest named station silently for smart 360 VR button context
      const nearest = nearestPanoStation(fp.eye);
      if (nearest && nearest !== currentStation && Math.abs(fp.eye.y - coords.eye_heights['3F']) < 1.2) {
        currentStation = nearest;
        onStationChange?.(currentStation);
      }
      return true;
    }
    return false;
  }

  function nearestPanoStation(pos) {
    if (!coords) return '3f_living';
    let best = '3f_living', bestD = Infinity;
    for (const id of PANO_STATIONS) {
      const e = coords.stations[id].eye;
      const d = Math.hypot(pos.x - e[0], pos.z - e[2]);
      if (d < bestD) { bestD = d; best = id; }
    }
    return best;
  }

  function projectScreenPins() {
    const showExt = viewMode === 'exterior' && !tourPlaying && !flight && !accordSim?.isActive();
    for (const p of extPins) {
      if (!showExt) { p.button.hidden = true; continue; }
      p.point.copy(p.anchor).project(camera);
      const x = (1 + p.point.x) * width / 2;
      const y = (1 - p.point.y) * height / 2;
      p.button.hidden = p.point.z < -1 || p.point.z > 1 || x < 18 || x > width - 18 || y < 56 || y > height - 86;
      if (p.button.hidden) continue;
      p.button.classList.toggle('pin-left', x > width * 0.62);
      p.button.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    }

    const showVr = viewMode === 'vr_pano' && vrMat.opacity > 0.7 && !flight;
    for (const p of vrPins) {
      if (!showVr || p.id === currentStation) { p.button.hidden = true; continue; }
      // Place pin along true 3D vector from current station eye to target station eye
      const curEye = new THREE.Vector3(...coords.stations[currentStation].eye);
      const tgtEye = new THREE.Vector3(...coords.stations[p.id].eye);
      const dir = tgtEye.sub(curEye).normalize();
      const worldPt = camera.position.clone().addScaledVector(dir, 8).add(new THREE.Vector3(0, -0.35, 0));
      p.point.copy(worldPt).project(camera);
      const x = (1 + p.point.x) * width / 2;
      const y = (1 - p.point.y) * height / 2;
      p.button.hidden = p.point.z < -1 || p.point.z > 1 || x < 40 || x > width - 40 || y < 80 || y > height - 120;
      if (p.button.hidden) continue;
      p.button.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    }

    if (ringTooltip) {
      if (hoveredRing && (viewMode === 'interior_3d' || viewMode === 'dollhouse') && !tourPlaying) {
        const pt = hoveredRing.pos.clone().add(new THREE.Vector3(0, 0.35, 0)).project(camera);
        const x = (1 + pt.x) * width / 2;
        const y = (1 - pt.y) * height / 2;
        ringTooltip.hidden = pt.z < -1 || pt.z > 1;
        ringTooltip.textContent = '前往 · ' + hoveredRing.label;
        ringTooltip.style.transform = `translate3d(${x.toFixed(1)}px,${(y - 16).toFixed(1)}px,0)`;
      } else {
        ringTooltip.hidden = true;
      }
    }
  }

  function render(time) {
    frame = 0;
    if (!visible()) return;
    try {
      const dt = Math.min(0.05, lastTime ? (time - lastTime) / 1000 : 0.016);
      lastTime = time;
      let keepAlive = false;

      const simRunning = accordSim?.update(dt);
      if (simRunning) keepAlive = true;

      if (isFirstPerson()) {
        if (!flight && !tourPlaying) {
          const moved = updateWASD(dt);
          if (moved) keepAlive = true;
          const k = 1 - Math.exp(-14 * dt);
          const dy = angleDiff(fp.yaw, fp.targetYaw);
          const dp = fp.targetPitch - fp.pitch;
          const df = fp.targetFov - fp.fov;
          fp.yaw += dy * k;
          fp.pitch = clamp(fp.pitch + dp * k, degToRad(-72), degToRad(72));
          fp.fov += df * k;
          if (Math.abs(dy) > 0.0005 || Math.abs(dp) > 0.0005 || Math.abs(df) > 0.03) keepAlive = true;
          camera.position.copy(fp.eye);
          if (Math.abs(camera.fov - fp.fov) > 0.02) {
            camera.fov = fp.fov;
            camera.updateProjectionMatrix();
          }
          const dir = yawPitchToDir(fp.yaw, fp.pitch);
          camera.lookAt(fp.eye.x + dir.x, fp.eye.y + dir.y, fp.eye.z + dir.z);
        }
        vrMesh.position.copy(camera.position);
      } else {
        if (!flight && !tourPlaying && (!accordSim?.isActive() || accordSim.isOrbitAllowed())) {
          const changed = controls.update(dt);
          if (changed || controls.autoRotate) keepAlive = true;
        }
      }

      // Update floor ring visual hover/selection state without forcing idle 60fps redraws
      if (ringGroup.visible) {
        for (const r of floorRings) {
          const isCur = r.id === currentStation && viewMode === 'interior_3d';
          const s = (r === hoveredRing ? 1.24 : 1.0) * (isCur ? 0.85 : 1.0);
          r.mesh.scale.setScalar(s);
          r.outer.material.opacity = isCur ? 0.25 : (r === hoveredRing ? 0.96 : 0.78);
        }
      }

      updateAutoGlassProximity();
      renderer.render(scene, camera);
      projectScreenPins();

      // Update compass needle from actual camera horizontal look direction
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      // North = -Z -> 0 deg, East = +X -> 90 deg
      const heading = Math.round(radToDeg(Math.atan2(lookDir.x, -lookDir.z)) * 10) / 10;
      if (heading !== lastHeading) onOrientation(lastHeading = heading);

      if (firstFrame) {
        firstFrame = false;
        onLoad(1);
      }
      if (keepAlive || flight || tourPlaying || keys.size > 0) schedule();
    } catch (error) {
      fail(error);
    }
  }

  function syncActivity() {
    controls.enabled = visible() && loaded && !isFirstPerson() && !flight && !tourPlaying && (!accordSim?.isActive() || accordSim.isOrbitAllowed());
    flight?.paused(!visible());
    tourTl?.paused(!visible());
    lightingTween?.paused(!visible());
    vrFadeTween?.paused(!visible());
    if (visible()) {
      schedule();
    } else {
      cancelAnimationFrame(frame);
      frame = lastTime = 0;
    }
  }

  function fail(error) {
    if (disposed || failed) return;
    failed = true;
    syncActivity();
    onError(error);
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const newFit = Math.max(1, 0.82 / camera.aspect);
    if (loaded && !isFirstPerson() && !flight && !tourPlaying) {
      camera.position.sub(controls.target).multiplyScalar(newFit / fit).add(controls.target);
    }
    fit = newFit;
    controls.maxDistance = 130 * fit;
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(2800000 / (width * height)));
    renderer.setDrawingBufferSize(width, height, ratio);
    canvas.style.width = canvas.style.height = '100%';
    schedule();
  }

  function syncDollhouseCaps() {
    const isDh = viewMode === 'dollhouse';
    const is2fCut = isDh && dollhouseFloor === '2f';
    if (groups.GRP_Dollhouse_Cap) groups.GRP_Dollhouse_Cap.visible = !isDh;
    if (groups.GRP_F3_Exterior) groups.GRP_F3_Exterior.visible = !is2fCut;
    if (groups.GRP_F3_Interior) groups.GRP_F3_Interior.visible = !is2fCut;
    if (groups.GRP_EntryGlass_Atrium) groups.GRP_EntryGlass_Atrium.visible = !is2fCut;
    if (groups.GRP_EntryGlass_Dining) groups.GRP_EntryGlass_Dining.visible = !is2fCut;
    if (groups.GRP_F2_Ceilings) groups.GRP_F2_Ceilings.visible = !is2fCut;
    for (const r of floorRings) {
      const fl = coords?.stations?.[r.id]?.floor;
      if (is2fCut) r.mesh.visible = (fl === '2F' || fl === '1F');
      else if (isDh) r.mesh.visible = (fl === '3F' || fl === '4F' || r.id === '2f_terrace');
      else r.mesh.visible = true;
    }
  }

  function setViewModeInternal(nextMode) {
    if (viewMode === nextMode) {
      syncDollhouseCaps();
      return;
    }
    viewMode = nextMode;
    const indoorBoost = (nextMode === 'interior_3d' || nextMode === 'dollhouse') ? 1 : 0;
    window.gsap.to(lightState, {
      indoor: indoorBoost, duration: 0.6, ease: 'sine.inOut',
      onUpdate() { illuminate?.(lightState.mix, lightState.indoor); schedule(); },
    });
    ringGroup.visible = (nextMode === 'interior_3d' || nextMode === 'dollhouse');
    syncDollhouseCaps();
    if (nextMode !== 'vr_pano') {
      vrRequestId++;
      vrFadeTween?.kill();
      if (vrMesh.visible) {
        if (rootGroup) rootGroup.visible = true;
        if (turntable) turntable.visible = true;
        vrFadeTween = window.gsap.to(vrMat, {
          opacity: 0, duration: reducedMotion() ? 0 : 0.42, ease: 'power2.out',
          onUpdate: schedule,
          onComplete() { vrMesh.visible = false; vrFadeTween = null; },
        });
      }
    }
    if (nextMode === 'exterior' || nextMode === 'dollhouse') {
      controls.enabled = visible() && loaded && !flight && !tourPlaying;
    } else {
      controls.autoRotate = false;
      controls.enabled = false;
      onOrbitChange?.(false);
    }
    onViewModeChange?.(viewMode);
    schedule();
  }

  function killFlights() {
    flight?.kill();
    flight = null;
    if (tourPlaying) stopFlyTour(true);
    if (accordSim?.isActive()) accordSim.close();
  }

  function openAccordSim(modeId = 'rev_in_west') {
    if (!loaded || !accordSim) return;
    killFlights();
    if (rootGroup) rootGroup.visible = true;
    if (turntable) turntable.visible = true;
    setViewModeInternal('exterior');
    currentStation = null;
    onStationChange?.(null);
    onPresetChange?.(preset = null);
    accordSim.open(modeId).catch(err => console.error('Accord sim open failed:', err));
  }

  function closeAccordSim(silent = false) {
    if (!accordSim?.isActive()) return;
    accordSim.close();
    if (!silent) flyOutside('sw');
  }

  function stopFlyTour(silent = false) {
    tourTl?.kill();
    tourTl = null;
    if (!tourPlaying) return;
    tourPlaying = false;
    // Hand over smoothly at the exact current camera pose!
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    if (isFirstPerson()) {
      fp.eye.copy(camera.position);
      const yp = lookToYawPitch(camera.position, camera.position.clone().add(dir));
      fp.yaw = fp.targetYaw = yp.yaw;
      fp.pitch = fp.targetPitch = yp.pitch;
      fp.fov = fp.targetFov = camera.fov;
    } else {
      controls.target.copy(camera.position).addScaledVector(dir, 14);
      controls.enabled = visible();
    }
    if (!silent) onTourStatus?.({ active: false, label: '', progress: 0 });
    schedule();
  }

  // Smoothly fly along a CatmullRomCurve3 (or 2-point arc) with continuous look-target & FOV interpolation
  function flyCurve({ points, lookPoints, duration = 2.0, endFov = 58, onDone }) {
    flight?.kill();
    controls.enabled = false;
    controls.autoRotate = false;
    onOrbitChange?.(false);

    const startPos = camera.position.clone();
    const startDir = new THREE.Vector3();
    camera.getWorldDirection(startDir);
    const startLook = startPos.clone().addScaledVector(startDir, 6.0);
    const startFov = camera.fov;

    const posCurve = new THREE.CatmullRomCurve3([startPos, ...points], false, 'centripetal', 0.45);
    const lookCurve = new THREE.CatmullRomCurve3([startLook, ...lookPoints], false, 'centripetal', 0.45);
    const state = { t: 0 };

    if (reducedMotion() || !visible()) {
      const endPos = points[points.length - 1];
      const endLook = lookPoints[lookPoints.length - 1];
      camera.position.copy(endPos);
      camera.fov = endFov;
      camera.updateProjectionMatrix();
      camera.lookAt(endLook);
      onDone?.(endPos, endLook);
      schedule();
      return;
    }

    flight = window.gsap.to(state, {
      t: 1, duration, ease: 'power2.inOut',
      onUpdate() {
        const p = posCurve.getPoint(state.t);
        const l = lookCurve.getPoint(state.t);
        camera.position.copy(p);
        camera.fov = lerp(startFov, endFov, state.t);
        camera.updateProjectionMatrix();
        camera.lookAt(l);
        schedule();
      },
      onComplete() {
        flight = null;
        onDone?.(points[points.length - 1], lookPoints[lookPoints.length - 1]);
        schedule();
      },
    });
    schedule();
  }

  // Fly smoothly from ANY state into a named interior/terrace station!
  function flyToStation(stationId, { autoVr = false } = {}) {
    if (!loaded || !coords?.stations[stationId]) return;
    killFlights();
    const st = coords.stations[stationId];
    const targetEye = new THREE.Vector3(...st.eye);
    const targetLook = new THREE.Vector3(...st.look);
    const wasOutside = (viewMode === 'exterior' || viewMode === 'dollhouse');

    // Restore dollhouse cap cleanly if diving from dollhouse cutaway
    if (viewMode === 'dollhouse' && groups.GRP_Dollhouse_Cap) {
      groups.GRP_Dollhouse_Cap.visible = true;
    }
    if (viewMode === 'vr_pano') {
      // Fade VR out cleanly first before flying in 3D
      setViewModeInternal('interior_3d');
    }
    onPresetChange?.(preset = null);

    let points, lookPoints, dur;
    if (stationId === '1f_garage') {
      points = coords.fly_paths.garage_entry.map(p => new THREE.Vector3(...p));
      lookPoints = [
        new THREE.Vector3(...coords.fly_paths.garage_entry[2]),
        targetEye.clone(),
        targetLook.clone(),
        targetLook.clone(),
      ];
      dur = wasOutside ? 2.4 : 2.6;
    } else if (wasOutside && stationId === '3f_living') {
      points = coords.fly_paths.atrium_entry.map(p => new THREE.Vector3(...p));
      lookPoints = [
        new THREE.Vector3(...coords.fly_paths.atrium_entry[2]),
        targetEye.clone(),
        targetLook.clone(),
        targetLook.clone(),
      ];
      dur = 2.6;
    } else if (wasOutside && stationId === '3f_dining') {
      points = coords.fly_paths.dining_entry.map(p => new THREE.Vector3(...p));
      lookPoints = [
        new THREE.Vector3(...coords.fly_paths.dining_entry[2]),
        targetEye.clone(),
        targetLook.clone(),
        targetLook.clone(),
      ];
      dur = 2.5;
    } else if (wasOutside && ['2f_west', '2f_east', '2f_lobby'].includes(stationId)) {
      const gateX = stationId === '2f_east' ? 4.8 : -2.2;
      points = [
        new THREE.Vector3(gateX, 5.8, 5.2),
        targetEye.clone(),
      ];
      lookPoints = [targetEye.clone(), targetLook.clone()];
      dur = 1.8;
    } else if (wasOutside && stationId === '2f_terrace') {
      points = coords.fly_paths.terrace_entry.map(p => new THREE.Vector3(...p));
      lookPoints = [targetEye.clone(), targetLook.clone(), targetLook.clone()];
      dur = 2.1;
    } else if (wasOutside && stationId === '4f_mezzanine') {
      points = [
        new THREE.Vector3(...coords.fly_paths.atrium_entry[1]),
        new THREE.Vector3(...coords.fly_paths.atrium_entry[2]),
        targetEye.clone(),
      ];
      lookPoints = [
        new THREE.Vector3(...coords.stations['3f_living'].eye),
        targetLook.clone(),
        targetLook.clone(),
      ];
      dur = 2.7;
    } else if (wasOutside && stationId === '3f_bar') {
      points = [
        new THREE.Vector3(...coords.fly_paths.atrium_entry[1]),
        new THREE.Vector3(...coords.fly_paths.atrium_entry[2]),
        new THREE.Vector3(...coords.stations['3f_living'].eye),
        targetEye.clone(),
      ];
      lookPoints = [
        new THREE.Vector3(...coords.stations['3f_living'].eye),
        targetEye.clone(),
        targetLook.clone(),
        targetLook.clone(),
      ];
      dur = 2.8;
    } else {
      // Smooth indoor-to-indoor glide (or cross exterior when transitioning between 1F/2F/3F!)
      const needsGlassPass =
        (currentStation === '2f_terrace' && stationId !== '2f_terrace') ||
        (currentStation !== '2f_terrace' && stationId === '2f_terrace') ||
        currentStation === '1f_garage';
      if (needsGlassPass) {
        const glassMid = new THREE.Vector3(...coords.fly_paths.atrium_entry[1]);
        const glassGate = new THREE.Vector3(...coords.fly_paths.atrium_entry[2]);
        if (currentStation === '1f_garage') {
          const outGar = new THREE.Vector3(...coords.fly_paths.garage_entry[0]);
          points = stationId === '2f_terrace'
            ? [outGar, new THREE.Vector3(...coords.fly_paths.terrace_entry[1]), targetEye]
            : [outGar, glassMid, glassGate, targetEye];
          lookPoints = points.map((_, idx) => idx === 0 ? targetEye : targetLook);
          dur = 2.6;
        } else {
          points = stationId === '2f_terrace' ? [glassGate, glassMid, targetEye] : [glassMid, glassGate, targetEye];
          lookPoints = [glassGate, targetLook, targetLook];
          dur = 2.2;
        }
      } else {
        points = [targetEye];
        lookPoints = [targetLook];
        dur = 1.25;
      }
    }

    setViewModeInternal('interior_3d');
    currentStation = stationId;
    onStationChange?.(currentStation);

    flyCurve({
      points, lookPoints, duration: dur, endFov: 58,
      onDone(endPos, endLook) {
        fp.eye.copy(endPos);
        const yp = lookToYawPitch(endPos, endLook);
        fp.yaw = fp.targetYaw = yp.yaw;
        fp.pitch = fp.targetPitch = yp.pitch;
        fp.fov = fp.targetFov = 58;
        if (autoVr && st.pano) enterVRPano(stationId);
      },
    });
  }

  function loadPanoTexture(url) {
    const resolved = url.startsWith('/') ? '.' + url : url;
    if (panoCache.has(resolved)) return panoCache.get(resolved);
    const p = new Promise((resolve, reject) => {
      texLoader.load(resolved, tex => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        resolve(tex);
      }, undefined, reject);
    });
    panoCache.set(resolved, p);
    return p;
  }

  function enterVRPano(requestedStation) {
    if (!loaded || !coords) return;
    killFlights();
    const targetId = PANO_STATIONS.includes(requestedStation)
      ? requestedStation
      : (PANO_STATIONS.includes(currentStation) ? currentStation : nearestPanoStation(fp.eye));

    // If we are still outside, smoothly fly inside FIRST and crossfade into VR upon arrival!
    if (viewMode === 'exterior' || viewMode === 'dollhouse') {
      flyToStation(targetId, { autoVr: true });
      return;
    }

    const st = coords.stations[targetId];
    const req = ++vrRequestId;
    const eyeVec = new THREE.Vector3(...st.eye);
    const lookVec = new THREE.Vector3(...st.look);
    const samePanoSpot = PANO_STATIONS.includes(currentStation) && currentStation === targetId && viewMode === 'interior_3d';
    const alreadyThere = fp.eye.distanceTo(eyeVec) < 0.25 && viewMode === 'vr_pano';

    // Preload other panos silently in background for instant jumps
    for (const other of PANO_STATIONS) {
      if (other !== targetId) loadPanoTexture(coords.stations[other].pano).catch(() => {});
    }

    const applySphere = tex => {
      if (disposed || req !== vrRequestId) return;
      // Preserve exact horizontal yaw when toggling 3D<->VR at the same 3F spot (clamping extreme pitch);
      // otherwise aim cleanly at the station's hero architectural vista!
      const heroYP = lookToYawPitch(eyeVec, lookVec);
      const nextYaw = samePanoSpot ? fp.targetYaw : heroYP.yaw;
      const nextPitch = samePanoSpot ? clamp(fp.targetPitch, degToRad(-18), degToRad(18)) : heroYP.pitch;
      fp.eye.copy(eyeVec);
      fp.yaw = fp.targetYaw = nextYaw;
      fp.pitch = fp.targetPitch = nextPitch;
      fp.fov = fp.targetFov = 62;
      camera.fov = 62;
      camera.updateProjectionMatrix();
      camera.position.copy(eyeVec);
      const d = yawPitchToDir(nextYaw, nextPitch);
      camera.lookAt(eyeVec.x + d.x, eyeVec.y + d.y, eyeVec.z + d.z);
      vrMesh.position.copy(eyeVec);
      currentStation = targetId;
      onStationChange?.(currentStation);

      if (viewMode === 'vr_pano' && vrMat.map && vrMat.opacity > 0.5) {
        // Swap target panorama immediately on Frame 1 with a crisp subtle zoom-in settle (zero stale-frame lag)
        vrFadeTween?.kill();
        vrMat.map = tex;
        vrMat.opacity = 1;
        vrMat.needsUpdate = true;
        fp.fov = 68;
        fp.targetFov = 62;
        camera.fov = 68;
        camera.updateProjectionMatrix();
        vrFadeTween = window.gsap.to(fp, {
          fov: 62, duration: reducedMotion() ? 0 : 0.45, ease: 'power2.out',
          onUpdate() {
            camera.fov = fp.fov;
            camera.updateProjectionMatrix();
            schedule();
          },
          onComplete() { vrFadeTween = null; schedule(); },
        });
      } else {
        vrMat.map = tex;
        vrMat.needsUpdate = true;
        vrMesh.visible = true;
        setViewModeInternal('vr_pano');
        vrFadeTween?.kill();
        vrFadeTween = window.gsap.to(vrMat, {
          opacity: 1, duration: reducedMotion() ? 0 : 0.55, ease: 'power2.inOut',
          onUpdate: schedule,
          onComplete() {
            if (viewMode === 'vr_pano') {
              if (rootGroup) rootGroup.visible = false;
              if (turntable) turntable.visible = false;
            }
            vrFadeTween = null;
          },
        });
      }
      schedule();
    };

    const startTransition = tex => {
      if (disposed || req !== vrRequestId) return;
      if (!alreadyThere && fp.eye.distanceTo(eyeVec) > 0.25 && viewMode === 'interior_3d') {
        // Glide eye smoothly to exact pano station center preserving look direction!
        const keepDir = yawPitchToDir(fp.targetYaw, fp.targetPitch);
        const startLook = fp.eye.clone().addScaledVector(keepDir, 6);
        const endLook = eyeVec.clone().addScaledVector(keepDir, 6);
        flyCurve({
          points: [eyeVec], lookPoints: [endLook], duration: 0.65, endFov: fp.targetFov,
          onDone() { applySphere(tex); },
        });
      } else {
        applySphere(tex);
      }
    };

    loadPanoTexture(st.pano).then(startTransition).catch(err => {
      console.error('VR pano load failed:', err);
    });
  }

  function exitVRTo3D() {
    if (viewMode !== 'vr_pano') return;
    if (rootGroup) rootGroup.visible = true;
    if (turntable) turntable.visible = true;
    setViewModeInternal('interior_3d');
  }

  function toggleDollhouse(force, floor = null) {
    if (!loaded || !coords) return;
    killFlights();
    const enable = typeof force === 'boolean' ? force : viewMode !== 'dollhouse';
    if (!enable) {
      flyOutside('sw');
      return;
    }
    if (floor === '2f' || floor === '3f') dollhouseFloor = floor;
    if (rootGroup) rootGroup.visible = true;
    if (turntable) turntable.visible = true;
    setViewModeInternal('dollhouse');
    onPresetChange?.(preset = null);

    const viewSpec = (dollhouseFloor === '2f' && coords.dollhouse_2f_view)
      ? coords.dollhouse_2f_view
      : coords.dollhouse_view;
    const dhPos = new THREE.Vector3(...viewSpec.pos);
    const dhTarget = new THREE.Vector3(...viewSpec.target);
    flyCurve({
      points: [dhPos], lookPoints: [dhTarget], duration: 1.2, endFov: 38,
      onDone() {
        controls.target.copy(dhTarget);
        camera.position.copy(dhPos);
        controls.minDistance = 0.42 * unit;
        controls.enabled = visible();
        controls.update();
      },
    });
  }

  function flyOutside(targetPreset = 'sw') {
    if (!loaded || !coords) return;
    killFlights();
    const wasIndoor = isFirstPerson();
    const prevStation = currentStation;
    const view = EXTERIOR_VIEWS[targetPreset] || EXTERIOR_VIEWS.sw;
    const extTarget = new THREE.Vector3(...view.aim).multiplyScalar(unit);
    const extPos = new THREE.Vector3()
      .setFromSphericalCoords(view.distance * unit * fit, degToRad(90 - view.elevation), degToRad(view.heading))
      .add(extTarget);

    if (rootGroup) rootGroup.visible = true;
    if (turntable) turntable.visible = true;
    setViewModeInternal('exterior');
    onPresetChange?.(preset = targetPreset);
    currentStation = null;
    onStationChange?.(null);

    let pts = [extPos];
    let looks = [extTarget];
    if (wasIndoor && prevStation === '1f_garage') {
      pts = [
        new THREE.Vector3(...coords.fly_paths.garage_entry[1]),
        new THREE.Vector3(...coords.fly_paths.garage_entry[0]),
        extPos,
      ];
      looks = [new THREE.Vector3(...coords.stations['1f_garage'].eye), extTarget, extTarget];
    } else if (wasIndoor && prevStation === '3f_dining') {
      pts = [
        new THREE.Vector3(...coords.fly_paths.dining_entry[2]),
        new THREE.Vector3(...coords.fly_paths.dining_entry[1]),
        extPos,
      ];
      looks = [new THREE.Vector3(...coords.stations['3f_dining'].eye), extTarget, extTarget];
    } else if (wasIndoor && prevStation !== '2f_terrace') {
      pts = [
        new THREE.Vector3(...coords.fly_paths.atrium_entry[2]),
        new THREE.Vector3(...coords.fly_paths.atrium_entry[1]),
        extPos,
      ];
      looks = [new THREE.Vector3(...coords.stations['3f_living'].eye), extTarget, extTarget];
    }

    flyCurve({
      points: pts, lookPoints: looks, duration: wasIndoor && prevStation !== '2f_terrace' ? 2.1 : 1.25, endFov: 34,
      onDone() {
        controls.minDistance = (targetPreset === 'terrace' ? 0.95 : 0.58) * unit;
        controls.target.copy(extTarget);
        camera.position.copy(extPos);
        controls.enabled = visible();
        controls.update();
      },
    });
  }

  // One-Take Auto Fly-In Tour: Exterior -> 2F Terrace -> Dissolve Atrium Glass -> Living -> Bar -> Dining -> 4F Mezzanine -> Exit Outside
  function startFlyTour() {
    if (!loaded || !coords) return;
    killFlights();
    if (rootGroup) rootGroup.visible = true;
    if (turntable) turntable.visible = true;
    if (groups.GRP_Dollhouse_Cap) groups.GRP_Dollhouse_Cap.visible = true;
    vrMesh.visible = false;
    vrMat.opacity = 0;

    const steps = coords.fly_paths.one_take_tour;
    tourPlaying = true;
    controls.enabled = false;
    controls.autoRotate = false;
    onOrbitChange?.(false);
    onPresetChange?.(preset = null);

    const tl = window.gsap.timeline({
      onComplete() {
        tourPlaying = false;
        tourTl = null;
        setViewModeInternal('exterior');
        onPresetChange?.(preset = 'sw');
        const last = steps[steps.length - 1];
        controls.target.set(...last.look);
        camera.position.set(...last.pos);
        controls.minDistance = 0.58 * unit;
        controls.enabled = visible();
        controls.update();
        onTourStatus?.({ active: false, label: '导览完成 · 可自由拖动或点击进入室内', progress: 1 });
        schedule();
      },
    });

    const cur = {
      px: camera.position.x, py: camera.position.y, pz: camera.position.z,
      lx: 0, ly: 8.5, lz: 0,
      fov: camera.fov,
    };
    const initDir = new THREE.Vector3();
    camera.getWorldDirection(initDir);
    const initLook = camera.position.clone().addScaledVector(initDir, 8);
    cur.lx = initLook.x; cur.ly = initLook.y; cur.lz = initLook.z;

    const totalDur = steps.reduce((acc, s) => acc + s.duration, 0);
    let elapsed = 0;

    steps.forEach((step, idx) => {
      const segStart = elapsed;
      elapsed += step.duration;
      const isIn = ['cross_glass', 'living_inside', 'bar_glide', 'dining_inside', 'mezzanine_rise'].includes(step.phase);
      const targetFov = isIn ? 58 : (step.phase === 'terrace_glide' ? 50 : 34);

      tl.to(cur, {
        px: step.pos[0], py: step.pos[1], pz: step.pos[2],
        lx: step.look[0], ly: step.look[1], lz: step.look[2],
        fov: targetFov,
        duration: reducedMotion() ? 0.2 : step.duration,
        ease: idx === 0 ? 'power2.inOut' : 'sine.inOut',
        onStart() {
          if (isIn) setViewModeInternal('interior_3d');
          else if (step.phase === 'exit_outside' || step.phase === 'hero_finish') setViewModeInternal('exterior');
          if (step.station) {
            currentStation = step.station;
            onStationChange?.(currentStation);
          }
          onTourStatus?.({ active: true, label: step.label, progress: segStart / totalDur, station: step.station || null });
        },
        onUpdate() {
          camera.position.set(cur.px, cur.py, cur.pz);
          camera.fov = cur.fov;
          camera.updateProjectionMatrix();
          camera.lookAt(cur.lx, cur.ly, cur.lz);
          const p = (segStart + this.progress() * step.duration) / totalDur;
          onTourStatus?.({ active: true, label: step.label, progress: p, station: step.station || null });
          schedule();
        },
      });
    });

    tourTl = tl;
    onTourStatus?.({ active: true, label: steps[0].label, progress: 0 });
    schedule();
  }

  function toggleFlyTour() {
    if (tourPlaying) stopFlyTour();
    else startFlyTour();
  }

  function setOrbit(enabled) {
    if (isFirstPerson()) return;
    if (enabled && (flight || tourPlaying)) killFlights();
    controls.autoRotate = enabled;
    if (enabled && loaded) onPresetChange?.(preset = null);
    onOrbitChange?.(enabled);
    schedule();
  }

  function setPreset(id) {
    if (!EXTERIOR_VIEWS[id]) return;
    if (!loaded) { preset = id; return; }
    flyOutside(id);
  }

  function resetNorth() {
    if (!loaded) return;
    if (isFirstPerson()) {
      fp.targetYaw = 0;
      fp.targetPitch = 0;
      schedule();
      return;
    }
    killFlights();
    const offset = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta = 0;
    const to = new THREE.Vector3().setFromSpherical(sph).add(controls.target);
    flyCurve({
      points: [to], lookPoints: [controls.target.clone()], duration: 0.9, endFov: camera.fov,
      onDone() {
        camera.position.copy(to);
        controls.enabled = visible();
        controls.update();
      },
    });
  }

  function setNight(enabled) {
    night = enabled;
    lightingTween?.kill();
    if (!illuminate) return;
    lightingTween = window.gsap.to(lightState, {
      mix: Number(night), duration: reducedMotion() || !visible() ? 0 : 0.85, ease: 'sine.inOut',
      onUpdate() { illuminate(lightState.mix, lightState.indoor); schedule(); },
      onComplete() { lightingTween = null; },
    });
  }

  function setActive(enabled) {
    if (disposed) return;
    active = enabled;
    if (active) resize();
    if (!active && tourPlaying) stopFlyTour(true);
    syncActivity();
  }

  // First-person drag-to-look, mobile 2-finger pinch FOV zoom, wheel zoom, and floor-ring clicking
  function onPointerDown(e) {
    if (!visible() || !loaded) return;
    if (tourPlaying) stopFlyTour();
    if (flight) { flight.kill(); flight = null; }
    if (!isFirstPerson()) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      const [a, b] = [...activePointers.values()];
      lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      fp.dragging = false;
      fp.moved = true;
    } else {
      fp.dragging = true;
      fp.moved = false;
      fp.lastX = e.clientX;
      fp.lastY = e.clientY;
    }
    canvas.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!visible() || !loaded) return;
    const rect = canvas.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (isFirstPerson() && activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const [a, b] = [...activePointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastPinchDist > 0) {
          fp.targetFov = clamp(fp.targetFov - (dist - lastPinchDist) * 0.12, 40, 76);
          schedule();
        }
        lastPinchDist = dist;
        return;
      }
    }

    if (fp.dragging && isFirstPerson()) {
      const dx = e.clientX - fp.lastX;
      const dy = e.clientY - fp.lastY;
      if (Math.hypot(dx, dy) > 2) fp.moved = true;
      fp.lastX = e.clientX;
      fp.lastY = e.clientY;
      // Natural Matterport drag direction
      fp.targetYaw += dx * 0.0044;
      fp.targetPitch = clamp(fp.targetPitch + dy * 0.0038, degToRad(-70), degToRad(70));
      schedule();
      return;
    }

    // Hover test on floor rings in interior_3d or dollhouse mode
    if (ringGroup.visible && !tourPlaying) {
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(floorRings.map(r => r.hit), false);
      const found = hits.length ? floorRings.find(r => r.hit === hits[0].object) : null;
      if (found !== hoveredRing) {
        hoveredRing = found;
        canvas.style.cursor = hoveredRing ? 'pointer' : 'grab';
        schedule();
      }
    } else if (hoveredRing) {
      hoveredRing = null;
      canvas.style.cursor = 'grab';
    }
  }

  function onPointerUp(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (fp.dragging) {
      fp.dragging = false;
      canvas.releasePointerCapture?.(e.pointerId);
    }
    if (!visible() || !loaded || fp.moved) return;
    if (ringGroup.visible && !tourPlaying) {
      const rect = canvas.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(floorRings.map(r => r.hit), false);
      if (hits.length) {
        const chosen = floorRings.find(r => r.hit === hits[0].object);
        if (chosen) flyToStation(chosen.id);
      }
    }
  }

  function onWheel(e) {
    if (!visible() || !loaded) return;
    if (tourPlaying) stopFlyTour();
    if (!isFirstPerson()) return;
    e.preventDefault();
    fp.targetFov = clamp(fp.targetFov + Math.sign(e.deltaY) * 3.2, 42, 74);
    schedule();
  }

  function onKeyDown(e) {
    if (!visible() || !loaded) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      if (viewMode === 'vr_pano') {
        exitVRTo3D();
      }
      if (viewMode === 'interior_3d') {
        if (tourPlaying) stopFlyTour();
        keys.add(k);
        schedule();
        e.preventDefault();
      }
    }
  }

  function onKeyUp(e) {
    keys.delete(e.key.toLowerCase());
  }

  function buildFloorRings() {
    for (const [id, st] of Object.entries(coords.stations)) {
      const holder = new THREE.Group();
      holder.position.set(st.ring[0], st.ring[1], st.ring[2]);

      const outer = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.36, 36),
        new THREE.MeshBasicMaterial({ color: 0xffd39c, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
      );
      outer.rotation.x = -Math.PI / 2;

      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(0.14, 24),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
      );
      inner.rotation.x = -Math.PI / 2;

      const hit = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 20),
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
      );
      hit.rotation.x = -Math.PI / 2;

      holder.add(outer, inner, hit);
      ringGroup.add(holder);
      floorRings.push({ id, label: st.label, mesh: holder, outer, hit, pos: holder.position.clone() });
    }

    ringTooltip = document.createElement('div');
    ringTooltip.className = 'ringTip glass';
    ringTooltip.hidden = true;
    pinLayer.append(ringTooltip);
  }

  function buildInteractivePins(bounds) {
    const size = bounds.getSize(new THREE.Vector3());
    const exteriorSpecs = [
      { label: '1F 西南车库', pos: new THREE.Vector3(...coords.stations['1f_garage'].shutter_door), action: () => flyToStation('1f_garage'), primary: true },
      { label: '3F 挑空客厅', pos: new THREE.Vector3(...coords.fly_paths.atrium_entry[2]), action: () => flyToStation('3f_living'), primary: true },
      { label: '3F 全景餐厅', pos: new THREE.Vector3(...coords.fly_paths.dining_entry[2]), action: () => flyToStation('3f_dining'), primary: true },
      { label: '2F 94㎡ 露台', pos: new THREE.Vector3(...coords.stations['2f_terrace'].ring).add(new THREE.Vector3(0, 0.9, 0)), action: () => flyToStation('2f_terrace') },
      { label: '4F 玻璃回廊', pos: new THREE.Vector3(coords.stations['4f_mezzanine'].eye[0], coords.stations['4f_mezzanine'].eye[1] + 0.2, 4.1), action: () => flyToStation('4f_mezzanine') },
      { label: '高空俯瞰屋顶', pos: new THREE.Vector3(bounds.min.x + size.x * 0.71, bounds.min.y + size.y * 0.96, bounds.min.z + size.z * 0.56), action: () => setPreset('aerial') },
    ];
    extPins = exteriorSpecs.map(sp => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = sp.primary ? 'pin pin-entry' : 'pin';
      btn.setAttribute('aria-label', sp.label);
      btn.innerHTML = '<span class="pin-dot"></span><span class="pin-label"></span>';
      btn.lastElementChild.textContent = sp.label;
      btn.onclick = sp.action;
      pinLayer.append(btn);
      return { button: btn, anchor: sp.pos, point: new THREE.Vector3() };
    });

    vrPins = PANO_STATIONS.map(id => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vrJump glass';
      btn.hidden = true;
      btn.innerHTML = '<span class="vrDot"></span><span>前往 ' + coords.stations[id].label + '</span>';
      btn.onclick = () => enterVRPano(id);
      pinLayer.append(btn);
      return { id, button: btn, point: new THREE.Vector3() };
    });
  }

  function enhanceMaterials(root) {
    root.traverse(obj => {
      if (!obj.isMesh) return;
      const mat = obj.material;
      const mname = mat?.name || '';
      const isGlass = /Glass/i.test(mname);
      const isDrape = /Drape/i.test(mname);

      obj.castShadow = !isGlass && !isDrape && !/LED/i.test(mname);
      obj.receiveShadow = !isGlass && !/LED/i.test(mname);

      if (mname === 'MAT_EXT_WallStone') {
        // 1024x1024 map = 1.20m x 1.20m = 2 cols x 4 staggered rows -> EXACT 600mm wide x 300mm tall per tile!
        applyBoxUVs(obj.geometry, 1.20, 1.20);
        mat.map = texLib.wallStone;
        mat.bumpMap = texLib.wallStoneBump;
        mat.bumpScale = 0.008;
        mat.roughnessMap = texLib.wallStoneRough;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.96; // multiplied by roughnessMap: 0.28..0.38 glossy ceramic tile face, 0.88 matte grout!
        mat.metalness = 0.04;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.46;
        mat.side = THREE.DoubleSide;
      } else if (mname === 'MAT_EXT_RoofTile') {
        applyBoxUVs(obj.geometry, 0.45, 0.45);
        mat.map = texLib.roofTile;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.42;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.42;
        mat.side = THREE.DoubleSide;
      } else if (mname === 'MAT_INT_IvoryTile') {
        applyBoxUVs(obj.geometry, 1.2, 1.2);
        mat.map = texLib.ivoryTile;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.25;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.35;
      } else if (mname === 'MAT_INT_Calacatta') {
        applyBoxUVs(obj.geometry, 2.8, 2.8);
        mat.map = texLib.calacatta;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.24;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.45;
      } else if (mname === 'MAT_INT_NeroMarble') {
        applyBoxUVs(obj.geometry, 1.6, 1.6);
        mat.map = texLib.neroMarble;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.22;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.65;
      } else if (mname === 'MAT_INT_RiftOak') {
        applyBoxUVs(obj.geometry, 0.85, 1.8);
        mat.map = texLib.riftOak;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.54;
      } else if (mname === 'MAT_INT_Travertine') {
        applyBoxUVs(obj.geometry, 1.8, 1.4);
        mat.map = texLib.travertine;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.72;
        mat.side = THREE.DoubleSide;
      } else if (mname === 'MAT_INT_LED_3000K') {
        mat.color.setHex(0xffe7c4);
        mat.emissive = new THREE.Color(0xffca82);
        mat.emissiveIntensity = 1.6;
        ledMats.push(mat);
      } else if (mname === 'MAT_F2I_LED_3500K') {
        mat.color.setHex(0xfff0d6);
        mat.emissive = new THREE.Color(0xffebc7);
        mat.emissiveIntensity = 2.0;
        ledMats.push(mat);
      } else if (mname === 'MAT_GAR_LED_4000K') {
        mat.color.setHex(0xf6fbff);
        mat.emissive = new THREE.Color(0xeef6ff);
        mat.emissiveIntensity = 2.2;
        ledMats.push(mat);
      } else if (mname === 'MAT_GAR_EV_LED') {
        mat.color.setHex(0x2ce874);
        mat.emissive = new THREE.Color(0x20e66a);
        mat.emissiveIntensity = 2.4;
      } else if (mname === 'MAT_SITE_Asphalt') {
        applyBoxUVs(obj.geometry, 2.2, 2.2);
        mat.map = texLib.asphaltTex;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.90;
      } else if (mname === 'MAT_GAR_Epoxy') {
        mat.roughness = 0.28;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.35;
      } else if (isGlass) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 1.15;
        mat.roughness = 0.08;
        mat.metalness = 0.14;
        mat.emissive = new THREE.Color(0xffbe76);
        mat.emissiveIntensity = 0;
        if (mname === 'MAT_ENTRY_GlassAtrium') {
          mat.opacity = 0.28;
          mat.userData.baseOpacity = 0.28;
          entryGlass.atrium = mat;
        } else if (mname === 'MAT_ENTRY_GlassDining') {
          mat.opacity = 0.28;
          mat.userData.baseOpacity = 0.28;
          entryGlass.dining = mat;
        } else if (mname === 'MAT_INT_GlassBalustrade') {
          mat.opacity = 0.20;
        } else if (mname.includes('Smoke')) {
          mat.opacity = 0.44;
        } else {
          mat.opacity = 0.34;
        }
        allGlassMats.push(mat);
      } else if (isDrape) {
        mat.side = THREE.DoubleSide;
        if (mname === 'MAT_INT_DrapeVoile') {
          mat.transparent = true;
          mat.opacity = 0.42;
          mat.depthWrite = false;
        }
      } else if (/Metal|Brass|Steel|Graphite|RoofRidge/i.test(mname)) {
        mat.envMap = texLib.reflections;
        mat.envMapIntensity = 0.68;
      }
      mat.needsUpdate = true;
    });
  }

  function setupLighting() {
    const sky = new THREE.HemisphereLight(0xe4f0ff, 0xaba091, 2.0);
    const key = new THREE.DirectionalLight(0xfff4e3, 3.0);
    const rim = new THREE.DirectionalLight(0xd2e4ff, 0.95);
    key.target.position.set(0, 9, 0);
    key.position.set(16, 38, 32);
    rim.position.set(-18, 12, -22);
    key.castShadow = true;
    const res = window.innerWidth < 800 ? 1024 : 2048;
    key.shadow.mapSize.set(res, res);
    Object.assign(key.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 85 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.025;
    key.shadow.bias = -0.00015;
    scene.add(sky, key, key.target, rim);

    // Warm interior lights + crisp neutral-white 1F SW garage ceiling light
    const garLightPos = coords?.stations?.['1f_garage']?.light_pos || [-5.85, 3.6, 5.1];
    const indoorLights = [
      { pos: [-1.1, 13.4, 0.2], color: 0xfff1dc, base: 20, boost: 44, dist: 18 }, // 3F Living Atrium + 4F Mezzanine
      { pos: [4.2,  10.6, -0.4], color: 0xffecd2, base: 18, boost: 40, dist: 16 }, // 3F Bar + Dining + Kitchen
      { pos: [-2.4,  6.7, -1.2], color: 0xfff4e6, base: 7, boost: 15, dist: 14 }, // 2F West Unit + Stair/Lift Lobby
      { pos: [4.4,   6.7, -1.5], color: 0xfff4e6, base: 7, boost: 15, dist: 14 }, // 2F East Unit (Swapped Living & Bed)
      { pos: garLightPos, color: 0xf6faff, base: 10, boost: 28, dist: 12 },       // 1F SW Garage interior LED bay
    ].map(spec => {
      const l = new THREE.PointLight(spec.color, spec.base, spec.dist, 1.4);
      l.position.set(...spec.pos);
      scene.add(l);
      return { light: l, ...spec };
    });

    const exteriorAccents = [[-8.4, 3.3, -0.6], [-5.7, 14.0, 3.0], [4.5, 14.0, 3.0]].map(pos => {
      const l = new THREE.PointLight(0xffba70, 0, 4.8);
      l.position.set(...pos);
      scene.add(l);
      return l;
    });

    const duskColor = new THREE.Color(0x759bff);
    const amber = new THREE.Color(0xffbd73);

    return (nightMix, indoorMix) => {
      sky.color.setHex(0xe4f0ff).lerp(duskColor, nightMix * (1 - indoorMix * 0.6));
      key.color.setHex(0xfff4e3).lerp(duskColor, nightMix * (1 - indoorMix * 0.5));
      rim.color.setHex(0xd2e4ff).lerp(duskColor, nightMix);
      sky.intensity = lerp(lerp(2.05, 0.78, nightMix), 1.65, indoorMix);
      key.intensity = lerp(3.05, 0.95, nightMix);
      rim.intensity = lerp(0.95, 0.85, nightMix);

      for (const item of indoorLights) {
        const targetInt = lerp(item.base, item.boost, Math.max(indoorMix, nightMix * 0.85));
        item.light.intensity = targetInt;
      }
      for (const l of exteriorAccents) l.intensity = 2.8 * nightMix;
      for (const m of ledMats) m.emissiveIntensity = lerp(1.5, 2.8, Math.max(nightMix, indoorMix * 0.6));
      for (const gm of allGlassMats) {
        if (gm === entryGlass.atrium || gm === entryGlass.dining) {
          gm.emissiveIntensity = nightMix * (1 - indoorMix) * 0.45;
        } else {
          gm.color.setHex(0x9cb8cc).lerp(amber, nightMix * 0.7);
          gm.emissiveIntensity = nightMix * 0.65;
        }
      }
    };
  }

  function contextLost() {
    fail(new Error('WebGL 图形上下文已丢失，请重新载入模型'));
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  document.addEventListener('visibilitychange', syncActivity);
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  controls.addEventListener('start', () => {
    if (tourPlaying) stopFlyTour();
    if (flight) { flight.kill(); flight = null; }
    if (controls.autoRotate) setOrbit(false);
    if (preset) onPresetChange?.(preset = null);
  });
  controls.addEventListener('change', schedule);
  resize();

  Promise.all([
    fetch(COORDS_URL).then(r => { if (!r.ok) throw new Error('坐标数据加载失败'); return r.json(); }),
    gltfLoader.loadAsync(MODEL_URL, ev => {
      if (!disposed && !failed && ev.total) onLoad(0.92 * ev.loaded / ev.total);
    }),
  ]).then(([coordData, gltf]) => {
    if (disposed || failed) return;
    coords = coordData;
    rootGroup = gltf.scene;
    rootGroup.position.set(coords.three_offset[0], coords.three_offset[1], coords.three_offset[2]);
    rootGroup.updateMatrixWorld(true);

    for (const name of [
      'GRP_Exterior_Base', 'GRP_F3_Exterior', 'GRP_Dollhouse_Cap', 'GRP_EntryGlass_Atrium',
      'GRP_EntryGlass_Dining', 'GRP_EntryShutter_SW', 'GRP_F1_Garage',
      'GRP_F2_Terrace', 'GRP_F2_Interior', 'GRP_F2_Ceilings', 'GRP_F3_Interior', 'GRP_Site_Road',
    ]) {
      groups[name] = rootGroup.getObjectByName(name) || null;
    }

    enhanceMaterials(rootGroup);
    scene.add(rootGroup);

    const bounds = new THREE.Box3().setFromObject(groups.GRP_Exterior_Base || rootGroup);
    if (groups.GRP_F3_Exterior) bounds.expandByObject(groups.GRP_F3_Exterior);
    if (groups.GRP_Dollhouse_Cap) bounds.expandByObject(groups.GRP_Dollhouse_Cap);
    const size = bounds.getSize(new THREE.Vector3());
    unit = size.y;
    turntable = addTurntable(scene, Math.hypot(size.x, size.z) * 0.72);
    turntable.position.y = -0.28;
    illuminate = setupLighting();
    illuminate(lightState.mix = Number(night), 0);

    buildFloorRings();
    buildInteractivePins(bounds);
    accordSim = createAccordSimulator({
      scene,
      camera,
      controls,
      envMap: texLib.reflections,
      onStatus: onAccordStatus,
      schedule,
    });

    loaded = true;
    renderer.shadowMap.needsUpdate = true;

    // Place initial hero exterior camera immediately without animation lag
    const view = EXTERIOR_VIEWS[preset] || EXTERIOR_VIEWS.sw;
    const extTarget = new THREE.Vector3(...view.aim).multiplyScalar(unit);
    const extPos = new THREE.Vector3()
      .setFromSphericalCoords(view.distance * unit * fit, degToRad(90 - view.elevation), degToRad(view.heading))
      .add(extTarget);
    controls.minDistance = 0.58 * unit;
    controls.target.copy(extTarget);
    camera.position.copy(extPos);
    camera.lookAt(extTarget);
    controls.update();

    onViewModeChange?.(viewMode);
    onReady?.();
    syncActivity();
  }).catch(fail);

  function dispose() {
    disposed = true;
    manager.abort();
    dracoLoader.dispose();
    cancelAnimationFrame(frame);
    flight?.kill();
    tourTl?.kill();
    lightingTween?.kill();
    vrFadeTween?.kill();
    observer.disconnect();
    document.removeEventListener('visibilitychange', syncActivity);
    canvas.removeEventListener('webglcontextlost', contextLost);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    controls.dispose();
    accordSim?.dispose();
    for (const tex of Object.values(texLib)) tex.dispose();
    panoCache.forEach(p => p.then(t => t.dispose()).catch(() => {}));
    scene.traverse(node => {
      node.shadow?.dispose();
      node.geometry?.dispose();
      if (Array.isArray(node.material)) node.material.forEach(m => m.dispose());
      else node.material?.dispose();
    });
    renderer.dispose();
    canvas.remove();
    pinLayer.remove();
  }

  return {
    setActive, setNight, setOrbit, setPreset, resetNorth, dispose,
    flyToStation, enterVRPano, exitVRTo3D, toggleDollhouse, flyOutside,
    startFlyTour, stopFlyTour, toggleFlyTour,
    openAccordSim, closeAccordSim,
    setAccordMode: id => accordSim?.setMode(id),
    setAccordCam: c => accordSim?.setCamMode(c),
    toggleAccordPlay: () => accordSim?.togglePlay(),
    setAccordProgress: f => accordSim?.setProgress(f),
    setAccordSpeed: r => accordSim?.setSpeed(r),
    getState: () => ({ loaded, viewMode, currentStation, tourPlaying, accordActive: !!accordSim?.isActive() }),
  };
}
