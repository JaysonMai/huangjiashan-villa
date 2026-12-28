import * as THREE from 'three';

const SIM_URL = './assets/models/accord_sim.json';
const { lerp, clamp } = THREE.MathUtils;

/**
 * Procedural 1:1 11th-Gen Honda Accord (4.980m x 1.862m body, 2.130m mirrors, 1.449m H, 2.830m WB)
 * Local frame:
 *   origin (0, 0, 0) = Rear axle center at ground contact patch
 *   +X = Forward (front axle = +2.830, front bumper = +3.880, rear bumper = -1.100)
 *   +Y = Up (roof crown = +1.449)
 *   -Z = Left (LHD driver side), +Z = Right
 */
function buildAccordMesh(envMap) {
  const root = new THREE.Group();
  root.name = 'Accord_11G_Root';
  root.rotation.order = 'YZX'; // World Y yaw -> local Z pitch (nose up) -> local X roll

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: 0xf0f3f7,
    roughness: 0.22,
    metalness: 0.34,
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

  // 1) Sculpted lower sedan body profile with REAL semicircular wheel-arch cutouts at rear (x=0) & front (x=2.83)!
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-1.02, 0.25);
  lowerShape.lineTo(-0.42, 0.23);
  lowerShape.absarc(0.00, 0.34, 0.42, Math.PI, 0, true);       // Rear wheel arch cutout
  lowerShape.lineTo(2.41, 0.22);
  lowerShape.absarc(2.83, 0.34, 0.42, Math.PI, 0, true);       // Front wheel arch cutout
  lowerShape.lineTo(3.78, 0.22);
  lowerShape.lineTo(3.86, 0.36);
  lowerShape.lineTo(3.84, 0.66);
  lowerShape.lineTo(3.66, 0.79);
  lowerShape.lineTo(2.42, 0.90); // hood cowl
  lowerShape.lineTo(0.15, 0.96); // beltline rising subtly aft
  lowerShape.lineTo(-0.88, 0.96); // sleek Accord trunk deck
  lowerShape.lineTo(-1.07, 0.86);
  lowerShape.lineTo(-1.08, 0.44);
  lowerShape.closePath();

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 2,
  });
  lowerGeo.translate(0, 0, -0.88);
  const lowerMesh = new THREE.Mesh(lowerGeo, bodyPaint);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  root.add(lowerMesh);

  // Mid rocker skirts strictly between wheel arches + dark front/rear aero lips
  const midSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.09, 1.82), lowerTrim);
  midSkirt.position.set(1.415, 0.21, 0);
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 1.78), lowerTrim);
  rearDiffuser.position.set(-0.78, 0.26, 0);
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 1.78), lowerTrim);
  frontLip.position.set(3.58, 0.22, 0);
  root.add(midSkirt, rearDiffuser, frontLip);

  // 2) Sleek fastback cabin greenhouse (hidden cleanly when in driver-eye interior view!)
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'Accord_Cabin_Shell';

  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.56, 0.93);
  cabinShape.lineTo(2.46, 0.88);
  cabinShape.lineTo(1.88, 1.38);  // swept A-pillar
  cabinShape.lineTo(1.25, 1.445); // roof crown
  cabinShape.lineTo(0.46, 1.41);  // sleek fastback drop
  cabinShape.lineTo(-0.48, 0.97); // fastback rear glass
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.40,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  cabinGeo.translate(0, 0, -0.70);
  const glassCabin = new THREE.Mesh(cabinGeo, glassMat);
  glassCabin.castShadow = true;
  cabinGroup.add(glassCabin);

  // Flush pearl-white roof panel
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.025, 1.32), bodyPaint);
  roofCap.position.set(0.96, 1.446, 0);
  cabinGroup.add(roofCap);

  // Subtle dark B-pillar
  const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 1.49), lowerTrim);
  bPillar.position.set(1.12, 1.18, 0);
  cabinGroup.add(bPillar);
  root.add(cabinGroup);

  // Low-profile interior dash + steering wheel visible cleanly at bottom edge of driver-seat view
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.42), interiorMat);
  dash.position.set(2.22, 0.84, 0);
  root.add(dash);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.016, 10, 24), lowerTrim);
  wheelRim.position.set(1.92, 0.95, -0.42);
  wheelRim.rotation.y = Math.PI / 2;
  wheelRim.rotation.x = 0.25;
  root.add(wheelRim);

  // 3) 11th-Gen Accord signature face: hexagonal grille, slim LED headlights, full-width tail bar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.92), grilleMat);
  grille.position.set(3.855, 0.56, 0);
  root.add(grille);

  const badgeF = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.11), chromeMat);
  badgeF.position.set(3.875, 0.60, 0);
  root.add(badgeF);

  for (const side of [-1, 1]) {
    // Slim wrap-around LED headlight blade
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.42), headlightMat);
    hl.position.set(3.75, 0.67, side * 0.66);
    root.add(hl);

    // Side wing mirrors spanning exact 2.130m (z = ±1.065m!)
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.14), lowerTrim);
    stalk.position.set(2.02, 0.93, side * 0.89);
    root.add(stalk);
    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.17), bodyPaint);
    mirrorHousing.position.set(1.98, 0.96, side * 0.98);
    mirrorHousing.castShadow = true;
    root.add(mirrorHousing);

    // Reverse lamps inside tail cluster (illuminate bright white when gear < 0!)
    const revL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.22), reverseMat);
    revL.position.set(-1.085, 0.79, side * 0.54);
    root.add(revL);
  }

  // Full-width 11th-Gen Accord crimson LED rear light bar
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 1.66), taillightMat);
  tailBar.position.set(-1.082, 0.85, 0);
  root.add(tailBar);

  // License plates (front & rear)
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x1d4fa8, roughness: 0.4 });
  const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.44), plateMat);
  plateF.position.set(3.882, 0.41, 0);
  const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.44), plateMat);
  plateR.position.set(-1.095, 0.60, 0);
  root.add(plateF, plateR);

  // 4) Four 1:1 Wheels (R = 0.345m, W = 0.235m) with rotating spokes + Ackermann front steer pivots
  const wheelR = 0.345;
  const wheelW = 0.235;
  const wheelSpecs = [
    { x: 2.830, z: -0.825, front: true },  // FL
    { x: 2.830, z:  0.825, front: true },  // FR
    { x: 0.000, z: -0.825, front: false }, // RL
    { x: 0.000, z:  0.825, front: false }, // RR
  ];
  const frontPivots = [];
  const spinWheels = [];

  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24);
  tireGeo.rotateX(Math.PI / 2); // cylinder axis along local Z (axle)
  const rimGeo = new THREE.CylinderGeometry(wheelR * 0.66, wheelR * 0.66, wheelW + 0.012, 18);
  rimGeo.rotateX(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelR * 1.18, 0.045, wheelW + 0.018);

  for (const ws of wheelSpecs) {
    // Dark recessed wheel well arch
    const well = new THREE.Mesh(new THREE.CylinderGeometry(wheelR + 0.05, wheelR + 0.05, 0.26, 16), lowerTrim);
    well.rotation.x = Math.PI / 2;
    well.position.set(ws.x, wheelR + 0.02, ws.z * 0.94);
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
    if (ws.front) frontPivots.push(pivot);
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
    new THREE.PlaneGeometry(5.35, 2.28),
    new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(1.39, 0.022, 0);
  root.add(shadowPlane);

  return {
    root,
    cabinGroup,
    frontPivots,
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
 * Interactive 6-mode 1:1 Honda Accord Driving Simulator controller.
 */
export function createAccordSimulator({ scene, camera, controls, envMap, onStatus, schedule }) {
  let simData = null;
  let loadPromise = null;
  let active = false;
  let playing = true;
  let speed = 1.0;
  let camMode = 'overhead'; // 'overhead' | 'follow' | 'driver' | 'doorway'
  let curMode = null;
  let simTime = 0;
  let wheelAngle = 0;
  let prevCarPos = null;
  let lastEmitMs = 0;

  const simGroup = new THREE.Group();
  simGroup.name = 'GRP_Accord_Simulator';
  simGroup.visible = false;
  scene.add(simGroup);

  const car = buildAccordMesh(envMap);
  simGroup.add(car.root);

  const trailGroup = new THREE.Group();
  simGroup.add(trailGroup);

  const followPos = new THREE.Vector3();
  const followLook = new THREE.Vector3();
  let followInitialized = false;

  async function ensureLoaded() {
    if (simData) return simData;
    if (!loadPromise) {
      loadPromise = fetch(SIM_URL)
        .then(r => {
          if (!r.ok) throw new Error('雅阁仿真轨迹数据加载失败');
          return r.json();
        })
        .then(data => {
          simData = data;
          return data;
        });
    }
    return loadPromise;
  }

  function clearTrails() {
    while (trailGroup.children.length) {
      const ch = trailGroup.children.pop();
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
    return [
      t,
      lerp(a[1], b[1], u),
      lerp(a[2], b[2], u),
      lerp(a[3], b[3], u),
      a[4] + dyaw * u,
      lerp(a[5], b[5], u),
      lerp(a[6], b[6], u),
      b[7],
      lerp(a[8], b[8], u),
      u < 0.5 ? a[9] : b[9],
      u < 0.5 ? a[10] : b[10],
    ];
  }

  function applyPose(f, dt = 0) {
    if (!f || !curMode) return;
    const [, x, y, z, yaw, pitch, steer, gear, clearCm, obsIdx, phaseIdx] = f;
    car.root.position.set(x, y, z);
    car.root.rotation.set(0, yaw, pitch);

    // Update wheel spin from actual travel displacement
    if (prevCarPos) {
      const dx = x - prevCarPos.x;
      const dz = z - prevCarPos.z;
      const ds = Math.hypot(dx, dz);
      if (ds > 1e-4 && ds < 2.0) {
        const fwdX = Math.cos(yaw), fwdZ = -Math.sin(yaw);
        const dir = (dx * fwdX + dz * fwdZ) >= 0 ? 1 : -1;
        wheelAngle -= (dir * ds) / car.wheelR;
      }
    }
    prevCarPos = new THREE.Vector3(x, y, z);

    for (const p of car.frontPivots) p.rotation.y = steer;
    for (const w of car.spinWheels) w.rotation.z = wheelAngle;

    // Reverse lamps & brake tail intensity
    car.reverseMat.emissiveIntensity = gear < 0 ? 3.2 : 0.0;
    car.taillightMat.emissiveIntensity = gear === 0 ? 2.4 : 1.35;

    // Hide cabin roof/glass shell in driver-seat view so sightlines out windshield & West window are crystal clear!
    car.cabinGroup.visible = camMode !== 'driver';

    // Update simulator camera when follow or driver mode is active
    if (camMode === 'follow' || camMode === 'driver') {
      car.root.updateMatrixWorld(true);
      if (camMode === 'driver') {
        // LHD driver eye inside 11th-Gen Accord with wide panoramic view over hood & out West sightline window
        const eyeLocal = new THREE.Vector3(1.56, 1.26, -0.42);
        const lookLocal = gear < 0
          ? new THREE.Vector3(-5.0, 1.05, -0.25)
          : new THREE.Vector3(8.5, 1.22, -0.42);
        const eyeW = eyeLocal.applyMatrix4(car.root.matrixWorld);
        const lookW = lookLocal.applyMatrix4(car.root.matrixWorld);
        camera.position.copy(eyeW);
        if (Math.abs(camera.fov - 72) > 0.2) {
          camera.fov = 72;
          camera.updateProjectionMatrix();
        }
        camera.lookAt(lookW);
      } else {
        // Smooth chase cam behind & above the Accord
        const behindLocal = new THREE.Vector3(gear < 0 ? 7.6 : -6.2, 3.6, 0.6);
        const targetLocal = new THREE.Vector3(1.5, 0.85, 0);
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
      modes: simData.modes.map(m => ({
        id: m.id,
        title: m.title,
        badge: m.badge,
        minClearCm: m.min_clear_cm,
        shifts: m.shifts,
      })),
    });
  }

  function positionStaticCamera(mode) {
    controls.autoRotate = false;
    const isPortrait = camera.aspect < 0.78;
    if (mode === 'overhead') {
      // Crisp elevated SW oblique view showing 4.65m road, R=0.60m curved right step, 3.12m doorway & trails!
      camera.fov = isPortrait ? 44 : 38;
      camera.updateProjectionMatrix();
      if (isPortrait) {
        camera.position.set(-16.8, 22.0, 27.6);
        controls.target.set(-4.6, 0.6, 9.8);
      } else {
        camera.position.set(-14.2, 16.5, 22.8);
        controls.target.set(-4.6, 0.8, 9.6);
      }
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
    await ensureLoaded();
    active = true;
    simGroup.visible = true;
    setMode(modeId, true);
    setCamMode(camMode);
    schedule?.();
  }

  function close() {
    if (!active) return;
    active = false;
    playing = false;
    simGroup.visible = false;
    car.cabinGroup.visible = true;
    onStatus?.({ active: false });
    schedule?.();
  }

  function setMode(modeId, autoPlay = true) {
    if (!simData) return;
    const found = simData.modes.find(m => m.id === modeId) || simData.modes[0];
    curMode = found;
    simTime = 0;
    wheelAngle = 0;
    prevCarPos = null;
    followInitialized = false;
    playing = autoPlay;

    clearTrails();
    if (found.trail_l?.length) trailGroup.add(buildTrailLine(found.trail_l, 0xf2c179));
    if (found.trail_r?.length) trailGroup.add(buildTrailLine(found.trail_r, 0x73c2ff));

    applyPose(sampleFrame(curMode, 0), 0);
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
    clearTrails();
    car.dispose();
  }

  return {
    open,
    close,
    setMode,
    setCamMode,
    togglePlay,
    setProgress,
    setSpeed,
    update,
    getCarPosition,
    isActive: () => active,
    isOrbitAllowed: () => active && (camMode === 'overhead' || camMode === 'doorway'),
    dispose,
  };
}
