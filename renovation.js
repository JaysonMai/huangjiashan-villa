import * as THREE from 'three';

const v = p => new THREE.Vector3(...p);
const F1 = 0.20, F2 = 4.04, F3 = 8.04;
const DOOR_X = 0.10;
const LIFT_X = 5.53;

function material(color, roughness = 0.82, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(parent, name, pos, size, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.name = name;
  mesh.position.set(...pos);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinderBetween(parent, start, end, radius, mat, name = '') {
  const a = v(start), b = v(end), axis = b.clone().sub(a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, axis.length(), 10), mat);
  mesh.name = name;
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  parent.add(mesh);
  return mesh;
}

function pipe(parent, points, radius, mat) {
  for (let i = 1; i < points.length; i++) {
    cylinderBetween(parent, points[i - 1], points[i], radius, mat);
    if (i === points.length - 1) continue;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
    elbow.position.set(...points[i]);
    parent.add(elbow);
  }
}

function label(parent, text, position, tone, width = 2.2, onTop = true) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 130;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 53px "Microsoft YaHei", "PingFang SC", sans-serif';
  const pixels = Math.min(620, ctx.measureText(text).width + 74);
  const left = (640 - pixels) / 2;
  ctx.beginPath();
  ctx.roundRect(left, 12, pixels, 106, 26);
  ctx.fillStyle = '#121a24';
  ctx.fill();
  ctx.strokeStyle = tone;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 320, 66, 570);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, depthWrite: false, depthTest: !onTop, toneMapped: false,
  }));
  sprite.position.set(...position);
  sprite.scale.set(width * 640 / pixels, width * 130 / pixels, 1);
  sprite.renderOrder = 35;
  parent.add(sprite);
  return sprite;
}

function editDoor(root, foyer) {
  const shell = root.getObjectByName('GRP_Exterior_Base');
  const source = shell?.children.find(m => m.material?.name === 'MAT_EXT_Shutter');
  const hardware = shell?.children.find(m => m.material?.name === 'MAT_EXT_MetalDark');
  if (!source || !hardware) return;
  // The exported metal mesh batches the two west door leaves with other
  // shutters, and batches the pulls with other exterior trim.
  const leaves = [
    { z: 6.02, min: 6.009, max: 6.85, turn: 2.22 },
    { z: 7.68, min: 6.85, max: 7.69, turn: -2.22 },
  ].map(({ z, min, max, turn }) => {
    const hinge = new THREE.Group();
    hinge.position.set(DOOR_X, 0, z);
    hinge.rotation.y = turn;
    foyer.add(hinge);
    return { hinge, min, max, z };
  });

  for (const [mesh, bounds] of [[source, [0.065, 0.134, 0.20, 2.38]], [hardware, [0.026, 0.086, 1.04, 1.52]]]) {
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index?.count ?? positions.count;
    const retained = [];
    const picked = [[], []];
    for (let i = 0; i < count; i += 3) {
      const tri = [i, i + 1, i + 2].map(n => index ? index.getX(n) : n);
      const bucket = leaves.findIndex(leaf => tri.every(n => {
        const [xmin, xmax, ymin, ymax] = bounds;
        const x = positions.getX(n), y = positions.getY(n), z = positions.getZ(n);
        return x > xmin && x < xmax && y > ymin && y < ymax && z > leaf.min && z < leaf.max;
      }));
      (bucket < 0 ? retained : picked[bucket]).push(...tri);
    }
    mesh.geometry.setIndex(retained);
    picked.forEach((faces, i) => {
      if (!faces.length) return;
      const leaf = leaves[i];
      const moved = geometry.clone();
      moved.setIndex(faces);
      moved.translate(-DOOR_X, 0, -leaf.z);
      const part = new THREE.Mesh(moved, mesh.material.clone());
      part.name = '西入户门 · 开启';
      part.castShadow = part.receiveShadow = true;
      leaf.hinge.add(part);
    });
  }
}

function carveStairVoid(root) {
  root.updateMatrixWorld(true);
  // Carve a reserved zone through the current F2 model. Planes are in
  // world coordinates with their negative sides facing into the shaft.
  const lo = root.localToWorld(v([0.23, 3.77, 1.55]));
  const hi = root.localToWorld(v([2.62, 8.17, 6.14]));
  const planes = [
    new THREE.Plane(v([-1, 0, 0]), lo.x), new THREE.Plane(v([1, 0, 0]), -hi.x),
    new THREE.Plane(v([0, -1, 0]), lo.y), new THREE.Plane(v([0, 1, 0]), -hi.y),
    new THREE.Plane(v([0, 0, -1]), lo.z), new THREE.Plane(v([0, 0, 1]), -hi.z),
  ];
  const groups = ['GRP_Exterior_Base', 'GRP_F2_Interior', 'GRP_F2_Ceilings', 'GRP_F3_Interior', 'GRP_F3_Exterior'];
  for (const name of groups) {
    root.getObjectByName(name)?.traverse(mesh => {
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      mesh.material = mesh.material.clone();
      mesh.material.clippingPlanes = planes;
      mesh.material.clipIntersection = true;
      mesh.material.clipShadows = true;
    });
  }
}

function createWestStair(stairs, main, stepsMaterial, nosing, steel) {
  const levels = [F1, F2, F3];
  const lanes = [0.83, 2.00];
  const south = 5.18, north = 2.48;
  const width = 1.06;
  const risers = 11;
  for (let storey = 0; storey < 2; storey++) {
    const base = levels[storey], top = levels[storey + 1];
    const mid = (base + top) / 2;
    for (let flight = 0; flight < 2; flight++) {
      const first = flight === 0;
      const x = lanes[flight];
      const fromZ = first ? south : north;
      const toZ = first ? north : south;
      const fromY = first ? base : mid;
      const toY = first ? mid : top;
      const deltaZ = (toZ - fromZ) / risers;
      for (let i = 0; i < risers; i++) {
        const z = fromZ + (i + .5) * deltaZ;
        const y = THREE.MathUtils.lerp(fromY, toY, (i + 1) / risers);
        box(stairs, '折返西梯踏步', [x,y-.11,z], [width,.22,Math.abs(deltaZ)+.018], stepsMaterial);
        box(stairs, '踏步前缘', [x,y+.004,z-deltaZ*.42], [width-.03,.009,.028], nosing);
      }
      const railX = x + (first ? .49 : -.49);
      cylinderBetween(stairs,[railX,fromY+1,fromZ],[railX,toY+1,toZ],.031,steel);
      for (const t of [.02,.34,.67,.98]) {
        const z = THREE.MathUtils.lerp(fromZ,toZ,t), y = THREE.MathUtils.lerp(fromY,toY,t);
        cylinderBetween(stairs,[railX,y+.09,z],[railX,y+1,z],.018,steel);
      }
      cylinderBetween(stairs,[x,fromY-.255,fromZ],[x,toY-.255,toZ],.055,steel);
    }
    box(stairs,'北端折返平台',[1.416,mid-.112,2.03],[2.25,.224,.93],stepsMaterial);
    box(stairs,storey === 0 ? '二楼标高封闭折返平台' : '三楼到达平台',
      [1.416,top-.112,5.65],[2.25,.224,.97],stepsMaterial);
  }
  box(main,'西墙边起步平台',[.83,F1-.09,5.67],[1.12,.18,1.03],stepsMaterial);
  box(stairs,'三楼梯口接入厅',[2.00,F3-.10,6.12],[1.16,.20,.46],stepsMaterial);
}

function leaveGarageDoorOpening(root) {
  const lo = root.localToWorld(v([1.21,.19,9.09]));
  const hi = root.localToWorld(v([2.39,2.45,9.96]));
  const planes = [
    new THREE.Plane(v([-1,0,0]),lo.x),new THREE.Plane(v([1,0,0]),-hi.x),
    new THREE.Plane(v([0,-1,0]),lo.y),new THREE.Plane(v([0,1,0]),-hi.y),
    new THREE.Plane(v([0,0,-1]),lo.z),new THREE.Plane(v([0,0,1]),-hi.z),
  ];
  // The existing garage cabinetry sits exactly at this wall. The local
  // opening is reserved through both cabinetry and partition in the concept.
  for (const key of ['GRP_F1_Garage','GRP_Exterior_Base']) {
    root.getObjectByName(key)?.traverse(mesh => {
      if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.clippingPlanes?.length) return;
      mesh.material = mesh.material.clone();
      mesh.material.clippingPlanes = planes;
      mesh.material.clipIntersection = true;
      mesh.material.clipShadows = true;
    });
  }
}

function createFoyer(root, main) {
  const trim = material(0x393e40, 0.47, 0.38);
  const plaster = material(0xe2d8c8);
  const tile = material(0xb2a38e, 0.72);
  const oak = material(0x986544, 0.68);
  const stair = material(0x9e9588);
  const steel = material(0x9a9180, 0.34, 0.63);
  const warehouse = material(0x8a928f);
  const light = new THREE.MeshStandardMaterial({
    color: 0xffdfac, emissive: 0xffbd78, emissiveIntensity: 1.8,
  });
  const stairs = new THREE.Group();
  const rooms = new THREE.Group();
  const sectionOnly = new THREE.Group();
  main.add(stairs, rooms, sectionOnly);

  box(rooms, '西入户厅地坪', [3.75, 0.115, 5.92], [7.28, 0.17, 6.12], tile);
  box(rooms, '西车库内通门西侧墙', [.71,1.75,9.27],[1.0,3.10,.17],plaster);
  box(rooms, '西车库内通门东侧墙', [4.98,1.75,9.27],[5.18,3.10,.17],plaster);
  box(rooms, '西车库内通门上墙', [1.80,2.84,9.27],[1.17,.91,.17],plaster);
  for (const x of [1.23,2.37]) box(rooms,'车库内通门框',[x,1.28,9.27],[.065,2.16,.25],trim);
  box(rooms,'车库内通门上框',[1.80,2.38,9.27],[1.19,.072,.25],trim);
  const linkLeaf = box(rooms,'西车库内通门 · 开启',[2.33,1.27,8.70],[.059,2.06,1.03],oak);
  linkLeaf.rotation.y = -.13;
  label(rooms,'通西车库',[1.80,2.60,9.05],'#edba77',1.36,false);
  box(rooms, '东仓库与入户厅隔墙', [7.46, 1.76, 5.91], [0.22, 3.11, 6.64], plaster);
  box(rooms, '电梯井东侧墙', [6.34, 1.76, 1.72], [0.14, 3.1, 2.95], plaster);
  box(rooms, '电梯井西侧墙', [4.72, 1.76, 1.72], [0.14, 3.1, 2.95], plaster);
  box(rooms, '电梯厅背景墙', [5.53, 1.76, 3.05], [2.12, 3.10, 0.15], oak);
  box(rooms, '一楼电梯门', [LIFT_X, 1.26, 3.161], [1.08, 2.09, 0.09], steel);
  box(rooms, '电梯门合缝', [LIFT_X, 1.26, 3.21], [0.016, 2.08, 0.008], trim);
  for (const x of [4.94, 6.12]) box(rooms, '门框', [x, 1.30, 3.218], [0.10, 2.20, 0.085], trim);
  box(rooms, '电梯上框', [LIFT_X, 2.42, 3.217], [1.29, 0.12, 0.08], trim);
  box(rooms, '电梯呼叫面板', [6.37, 1.22, 3.18], [0.13, 0.33, 0.065], trim);
  box(rooms, '电梯呼叫灯', [6.37, 1.24, 3.221], [0.049, 0.047, 0.014], light);
  box(rooms, '大厅灯带', [3.08, 3.49, 6.26], [4.16, 0.044, 0.065], light);
  const glow = new THREE.PointLight(0xffd6a0, 23, 10, 1.65);
  glow.position.set(3.0, 3.18, 6.13);
  rooms.add(glow);
  const elevatorGlow = new THREE.PointLight(0xffebd0, 19, 7, 1.7);
  elevatorGlow.position.set(5.35, 2.9, 4.31);
  rooms.add(elevatorGlow);
  label(rooms, '电梯厅 · 1F—5F', [LIFT_X + 0.08, 2.84, 3.42], '#80cce5', 1.42, false);

  createWestStair(stairs, rooms, stair, oak, trim);
  const stairBoundary = box(rooms,'西梯 2F 封闭 · 无出口',[1.42,5.94,6.16],[2.42,3.76,.13],plaster);
  const stairEastWall = box(rooms,'二楼西梯井东墙',[2.63,5.94,3.86],[.13,3.76,4.62],plaster);
  const stairNorthWall = box(rooms,'二楼西梯井北墙',[1.42,5.94,1.55],[2.42,3.76,.13],plaster);
  box(sectionOnly,'剖面中的二楼无门梯井边界',[1.42,F2+.11,6.16],[2.42,.25,.13],plaster);
  box(sectionOnly,'西车库 · 入户厅相通',[1.76,.10,12.51],[3.24,.19,6.04],material(0x7b8385));
  box(sectionOnly,'剖切车库西墙',[.14,.49,12.51],[.16,.65,6.04],plaster);
  box(sectionOnly,'剖切车库东墙',[3.38,.49,12.51],[.16,.65,6.04],plaster);
  label(sectionOnly,'入户厅 ⇄ 西车库',[1.70,1.80,11.14],'#edba77',2.48);

  box(sectionOnly, '东仓库独立地坪', [10.6, 0.103, 5.71], [6.05, 0.19, 6.67], warehouse);
  box(sectionOnly, '东仓库北界', [10.58, 0.56, 2.42], [6.08, 0.76, 0.14], warehouse);
  box(sectionOnly, '东仓库东界', [13.61, 0.56, 5.69], [0.14, 0.76, 6.63], warehouse);
  for (const x of [0.03, 0.22]) {
    for (const z of [5.94, 7.76]) box(sectionOnly, '西入户门框', [x, 1.61, z], [0.12, 2.82, 0.075], trim);
  }
  box(sectionOnly, '西侧雨篷', [-0.50, 3.217, 6.852], [1.25, 0.08, 2.48], steel);
  box(sectionOnly, '二层北侧入户平台', [6.95, F2 - 0.11, -0.24], [2.7, 0.22, 1.25], stair);
  box(sectionOnly, '二层公共梯厅', [6.76, F2 - 0.11, 2.07], [2.16, 0.22, 3.86], tile);
  box(sectionOnly, '三层到达楼板', [2.01, F3 - 0.10, 6.37], [1.16, 0.20, 0.47], tile);
  const levels = [F1, F2, F3, 11.43, 14.95];
  const shaft = material(0x33778b, 0.51, 0.31);
  for (const x of [4.75, 6.33]) {
    for (const z of [0.26, 3.02]) cylinderBetween(sectionOnly, [x, 0.23, z], [x, 16.65, z], 0.038, shaft, '贯通电梯井');
  }
  for (const [i, y] of levels.entries()) {
    box(sectionOnly, '电梯层站', [LIFT_X, y - 0.05, 1.55], [1.58, 0.10, 2.77], shaft);
    label(sectionOnly, `${i + 1}F`, [6.61, y + 0.48, 1.16], '#63d2ed', 0.70);
  }
  // The remote approach is indicated only at the known north 2F entrance;
  // the actual north stair geometry is outside this intervention.
  const approach = new THREE.MeshBasicMaterial({ color: 0x66c4e4 });
  cylinderBetween(sectionOnly, [6.95, F2 + 0.10, -2.1], [6.95, F2 + 0.10, -0.51], 0.035, approach);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 12), approach);
  arrow.position.set(6.95, F2 + 0.10, -0.38);
  arrow.rotation.x = Math.PI / 2;
  sectionOnly.add(arrow);

  label(sectionOnly, '西入户 · 门已打开', [-0.18, 0.90, 7.65], '#edba77', 2.35);
  label(sectionOnly, '东仓库 · 实墙分隔', [10.48, 1.03, 6.7], '#b8cbc4', 2.62);
  label(sectionOnly, '靠西墙起步', [0.56, 0.92, 5.60], '#edba77', 1.98);
  label(sectionOnly, '折返西梯 · 3F 出口', [2.0, F3 + 0.56, 6.37], '#edba77', 2.37);
  label(sectionOnly, '2F 西梯无出口', [1.65, F2 + 0.44, 4.52], '#edba77', 2.06);
  label(sectionOnly, '北侧楼梯来向 · 2F 入户', [7.49, F2 + 0.66, -1.15], '#63d2ed', 2.60);
  label(sectionOnly, '电梯 · 1F—5F', [5.66, 16.45, 1.56], '#63d2ed', 2.20);
  editDoor(root, main);
  leaveGarageDoorOpening(root);
  carveStairVoid(root);
  return { sectionOnly, stairBoundary, stairEastWall, stairNorthWall };
}

function createRain(root, main) {
  const dsOpt2 = [];
  root.traverse(mesh => { if (mesh.isMesh && /__MAT_DS_Opt2_/.test(mesh.name)) dsOpt2.push(mesh); });
  const physical = new THREE.Group();
  const highlight = new THREE.Group();
  const physicalMat = material(0x79776b, 0.65, 0.15);
  const diagramMain = new THREE.MeshBasicMaterial({ color: 0x61dbfa,
    depthTest: false, depthWrite: false, toneMapped: false });
  const diagramBranch = new THREE.MeshBasicMaterial({ color: 0xffb866,
    depthTest: false, depthWrite: false, toneMapped: false });
  const coverMat = material(0xb2a48f, 0.67, 0.29);
  // Measured outlet and spare route are unverified. The source side and
  // branch hierarchy represent the owner's account of the existing system.
  const concealed = [[0.42,16.24,8.72],[0.10,16.14,9.08],[-0.14,15.36,9.12]];
  const mainRoute = [[-0.14,15.36,9.12],[-0.14,8.22,9.12],[-0.14,4.11,9.12],
    [-0.14,4.03,9.25],[-0.14,3.89,11.92],[-0.14,3.76,11.98],
    [-0.14,0.31,11.98],[-0.39,0.17,11.98]];
  const branches = [
    [[1.14,11.53,9.64],[0.03,11.49,9.52],[-0.14,11.41,9.12]],
    [[1.04,4.30,9.82],[0.03,4.27,9.67],[-0.14,4.11,9.12]],
  ];
  pipe(physical,mainRoute,.055,physicalMat);
  pipe(highlight,mainRoute,.080,diagramMain);
  for (const route of branches) {
    pipe(physical,route,.027,physicalMat);
    pipe(highlight,route,.055,diagramBranch);
  }
  for (let i=1;i<concealed.length;i++) {
    const a=v(concealed[i-1]), b=v(concealed[i]);
    const pieces=Math.ceil(a.distanceTo(b)/.17);
    for(let step=0;step<pieces;step++) {
      cylinderBetween(highlight,a.clone().lerp(b,step/pieces).toArray(),
        a.clone().lerp(b,(step+.57)/pieces).toArray(),.061,diagramMain);
    }
  }
  highlight.traverse(o => { if (o.isMesh) o.renderOrder = 27; });
  box(physical,'西墙实墙带 · 主管可检修包罩',[-.154,1.98,11.98],[.29,3.60,.26],coverMat);
  box(physical,'西侧管底检修盖',[-.315,.72,11.98],[.020,.42,.20],material(0x877d6e));
  label(highlight,'楼顶子母墙内 · 虚线',[-.37,16.21,8.94],'#61dbfa',2.74);
  label(highlight,'4F 阳台细支管',[-.39,12.14,9.72],'#ffb866',2.34);
  label(highlight,'主管到 3F 阳台',[-.38,8.53,9.12],'#61dbfa',2.41);
  label(highlight,'2F 阳台细支管 · 门侧短移',[-.43,5.04,10.00],'#ffb866',3.02);
  label(highlight,'西墙落管 · 出水点待测',[-.39,.87,12.11],'#e5ecf0',2.89);
  main.add(physical, highlight);
  return { highlight, dsOpt2 };
}

function removeTrianglesInBox(mesh, lo, hi) {
  if (!mesh?.isMesh) return;
  const geometry = mesh.geometry;
  const positions = geometry.attributes.position;
  const indices = geometry.getIndex();
  const retained = [];
  for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
    const face = [i, i + 1, i + 2].map(j => indices ? indices.getX(j) : j);
    if (!face.every(j => {
      const x = positions.getX(j), y = positions.getY(j), z = positions.getZ(j);
      return x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2];
    })) retained.push(...face);
  }
  geometry.setIndex(retained);
}

function clearWestBalconyCabinet(root) {
  const cap = root.getObjectByName('GRP_Dollhouse_Cap');
  if (!cap) return;
  // Isolate the two stacked cabinet modules and their narrow exterior
  // grille faces within the otherwise shared materials.
  const parts = [
    ['MAT_INT_Ceramic', [2.48, 11.39, 10.16], [3.10, 13.16, 10.82]],
    ['MAT_EXT_WallStone', [2.56, 11.56, 10.13], [3.02, 12.90, 10.18]],
    ['MAT_INT_Graphite', [2.59, 11.60, 10.11], [2.98, 12.87, 10.16]],
  ];
  for (const [name, lo, hi] of parts) {
    removeTrianglesInBox(cap.children.find(mesh => mesh.material?.name === name), lo, hi);
  }
}

function furnishDividedTerrace(main) {
  const timber = material(0x987354, 0.78);
  const upholstery = material(0xc6b9a2, 0.90);
  const frame = material(0x4a4d46, 0.68, 0.25);
  const stone = material(0xa9a291, 0.82);
  // Both door approaches remain clear; each furniture group stays
  // entirely on its own side of the original split at X = 10.10.
  for (const { x, z, width, color } of [
    { x: 7.40, z: 13.27, width: 3.6, color: 0xa29178 },
    { x: 12.87, z: 13.33, width: 2.74, color: 0x8f9a92 },
  ]) {
    const decking = material(color, 0.91);
    box(main, '租户各自休闲区铺面', [x, F2 + 0.007, z], [width, 0.019, 2.47], decking);
    for (const sign of [-1, 1]) {
      const seatZ = z + sign * 0.84;
      box(main, '座凳底架', [x, F2 + 0.14, seatZ], [1.13, 0.24, 0.46], frame);
      box(main, '座垫', [x, F2 + 0.33, seatZ], [1.24, 0.13, 0.53], upholstery);
      box(main, '低靠背', [x, F2 + 0.47, seatZ + sign * 0.24], [1.24, 0.30, 0.11], timber);
    }
    box(main, '矮桌', [x, F2 + 0.28, z], [1.03, 0.073, 0.49], stone);
    for (const d of [-0.37, 0.37]) box(main, '矮桌支脚', [x + d, F2 + 0.122, z], [0.065, 0.238, 0.37], frame);
  }
}

function addDenseHedgeStrip(parent, { x, z0, z1, yBase, height, width, count, seed = 1, blossom = false }) {
  const len = z1 - z0;
  const cz = (z0 + z1) / 2;
  const coreMat = material(0x2a4422, 0.96);
  const core = box(parent, '绿篱密实内芯', [x, yBase + height * 0.44, cz], [width * 0.72, height * 0.76, Math.max(0.1, len - 0.06)], coreMat);
  core.castShadow = core.receiveShadow = true;

  const palette = [0x2c4a24, 0x385b2c, 0x476b36, 0x577b3f, 0x698c4a, 0x3d5e31];
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material(0xffffff, 0.93), count);
  puffs.castShadow = puffs.receiveShadow = true;
  const temp = new THREE.Object3D();
  const color = new THREE.Color();
  const halfW = width * 0.42;
  for (let i = 0; i < count; i++) {
    const k = i + seed * 97;
    const t = (i + 0.5) / count;
    const frac = (i % 7) / 6;
    const hLayer = (i % 5) / 4;
    const pz = z0 + 0.05 + t * (len - 0.10) + Math.sin(k * 7.3) * 0.06;
    const px = x + ((frac - 0.5) * 2.0) * halfW + Math.cos(k * 11.1) * 0.035;
    const dome = 1.0 - 0.16 * Math.pow((frac - 0.5) * 2.0, 2);
    const py = yBase + 0.10 + hLayer * (height - 0.16) * dome + Math.sin(k * 19.7) * 0.035;
    const sx = 0.105 + ((k * 37) % 10) * 0.0055;
    const sy = 0.100 + ((k * 53) % 10) * 0.0055;
    const sz = 0.115 + ((k * 29) % 10) * 0.0060;
    temp.position.set(px, py, pz);
    temp.scale.set(sx, sy, sz);
    temp.rotation.set(Math.sin(k * 3.1) * 0.5, k * 1.618, Math.cos(k * 2.7) * 0.5);
    temp.updateMatrix();
    puffs.setMatrixAt(i, temp.matrix);
    const shadeIdx = hLayer > 0.72 ? (4 + (i % 2)) : (i % 4);
    color.setHex(palette[shadeIdx]);
    puffs.setColorAt(i, color);
  }
  puffs.instanceMatrix.needsUpdate = true;
  if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
  parent.add(puffs);

  if (blossom) {
    const bCount = Math.max(12, Math.floor(count / 8));
    const buds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.036, 0), material(0xf6efe0, 0.85), bCount);
    const bColors = [0xf7f1e3, 0xf2d99d, 0xe8b878];
    for (let i = 0; i < bCount; i++) {
      const k = i * 13 + seed * 41;
      const pz = z0 + 0.12 + ((i + 0.5) / bCount) * (len - 0.24);
      const px = x + Math.sin(k * 4.3) * halfW * 0.95;
      const py = yBase + height * (0.58 + 0.36 * Math.abs(Math.cos(k * 2.9)));
      temp.position.set(px, py, pz);
      temp.scale.setScalar(0.85 + (i % 4) * 0.15);
      temp.rotation.set(0, k, 0);
      temp.updateMatrix();
      buds.setMatrixAt(i, temp.matrix);
      color.setHex(bColors[i % bColors.length]);
      buds.setColorAt(i, color);
    }
    buds.instanceMatrix.needsUpdate = true;
    if (buds.instanceColor) buds.instanceColor.needsUpdate = true;
    parent.add(buds);
  }
}

function addPerimeterTerraceFoliage(root, main) {
  // Keep and enrich existing 2F perimeter flowerbeds (outside X=9.75..10.45 divider)
  // by sampling the real 2F soil geometry directly so greenery sits 100% inside troughs.
  const soil = root.getObjectByName('GRP_Exterior_Base__MAT_EXT_Soil');
  if (!soil?.geometry) return;
  const pos = soil.geometry.attributes.position;
  const idx = soil.geometry.getIndex();
  const buckets = new Map();
  const count = idx?.count ?? pos.count;
  for (let i = 0; i < count; i += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) {
      const vi = idx ? idx.getX(i + k) : i + k;
      cx += pos.getX(vi); cy += pos.getY(vi); cz += pos.getZ(vi);
    }
    cx /= 3; cy /= 3; cz /= 3;
    if (cy < 4.05 || cy > 4.65 || cz < 9.5 || cz > 15.85) continue;
    if (cx > 9.70 && cx < 10.50) continue;
    const key = `${Math.round(cx * 3.2)}:${Math.round(cz * 3.2)}`;
    if (!buckets.has(key)) buckets.set(key, [cx, cy, cz]);
  }
  const pts = [...buckets.values()];
  if (!pts.length) return;
  const palette = [0x2f4d26, 0x3e6231, 0x4f743c, 0x628647, 0x466835];
  const perPt = 5;
  const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material(0xffffff, 0.94), pts.length * perPt);
  bush.castShadow = bush.receiveShadow = true;
  const temp = new THREE.Object3D();
  const col = new THREE.Color();
  pts.forEach(([x, y, z], pi) => {
    for (let j = 0; j < perPt; j++) {
      const k = pi * 17 + j * 7;
      temp.position.set(
        x + Math.sin(k * 2.1) * 0.09,
        y + 0.11 + j * 0.062 + Math.cos(k * 3.7) * 0.025,
        z + Math.cos(k * 2.9) * 0.09
      );
      temp.scale.set(0.115 + (j % 2) * 0.022, 0.105 + (j % 3) * 0.018, 0.115 + ((j + 1) % 2) * 0.022);
      temp.rotation.set(0.2 * Math.sin(k), k * 1.3, 0.2 * Math.cos(k));
      temp.updateMatrix();
      bush.setMatrixAt(pi * perPt + j, temp.matrix);
      col.setHex(palette[(pi + j) % palette.length]);
      bush.setColorAt(pi * perPt + j, col);
    }
  });
  bush.instanceMatrix.needsUpdate = true;
  if (bush.instanceColor) bush.instanceColor.needsUpdate = true;
  main.add(bush);
}

function createWestHedges(main) {
  // Lush manicured West-side hedges strictly inside the two 1F stone planters:
  // - North planter soil: X=-0.45..-0.01, Z=1.11..4.84, soil top Y=0.48
  // - Entrance + twin New Year kumquats: Z=4.95..8.75 (100% OPEN)
  // - South planter soil: X=-0.45..-0.01, Z=8.86..11.84, leaving Z=11.55..12.40 OPEN for rainwater cleanout
  const west = new THREE.Group();
  west.name = '西侧饱满绿篱';
  addDenseHedgeStrip(west, {
    x: -0.27, z0: 1.15, z1: 4.80, yBase: 0.49, height: 0.74, width: 0.44, count: 240, seed: 3, blossom: true,
  });
  addDenseHedgeStrip(west, {
    x: -0.27, z0: 8.90, z1: 11.52, yBase: 0.49, height: 0.72, width: 0.44, count: 175, seed: 7, blossom: true,
  });
  main.add(west);
  return west;
}

function createPlanters(root, main) {
  // Remove ONLY the old central 2F divider hedge (X=9.75..10.45), preserving 2F perimeter corner hedges.
  removeTrianglesInBox(root.getObjectByName('GRP_Exterior_Base__MAT_EXT_Hedge'),
    [9.72, 3.80, 9.40], [10.48, 5.80, 15.85]);
  const furniture = root.getObjectByName('GRP_F2_Terrace');
  if (furniture) furniture.visible = false;
  furnishDividedTerrace(main);
  addPerimeterTerraceFoliage(root, main);
  removeTrianglesInBox(root.getObjectByName('GRP_Exterior_Base__MAT_EXT_Soil'),
    [9.86, 3.99, 9.59], [10.34, 4.65, 15.66]);
  removeTrianglesInBox(root.getObjectByName('GRP_Exterior_Base__MAT_EXT_Trim'),
    [9.86, 3.99, 9.59], [10.34, 4.47, 15.66]);

  const shell = material(0x5e5d58, 0.85);
  const soil = material(0x36302a);
  const clip = material(0x353d3d, 0.56, 0.28);
  const steelTie = material(0x9ea7ab, 0.35, 0.65);
  const overlay = new THREE.Group();

  // Strict East/West tenant separation: 7 tightly-butted integrated molded planters
  // spanning full depth from 2F South wall (Z=9.56) to railing curb inner face (Z=15.692) — ZERO gaps!
  const modules = 7;
  const pitch = 0.876;
  const zStart = 9.56 + pitch / 2;
  const bottom = F2 + 0.02;
  for (let i = 0; i < modules; i++) {
    const x = 10.10, z = zStart + i * pitch;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.82, 0.44, 4, 1, false, Math.PI / 4), shell);
    body.scale.set(0.39, 1, 0.605);
    body.position.set(x, bottom + 0.26, z);
    body.castShadow = body.receiveShadow = true;
    body.name = '一体成型成品花槽 · 严格分户线';
    main.add(body);
    box(main, '花槽表土', [x, bottom + 0.47, z], [0.50, 0.032, 0.79], soil);
    box(main, '独立限位托盘 · 防滑抗风固定待复核', [x, bottom + 0.024, z], [0.62, 0.048, 0.870], clip);
    for (const side of [-1, 1]) {
      box(main, '限位托盘侧唇', [x + side * 0.275, bottom + 0.095, z], [0.030, 0.16, 0.83], clip);
      box(main, '限位托盘端唇', [x, bottom + 0.095, z + side * 0.415], [0.56, 0.16, 0.028], clip);
    }
    if (i < modules - 1) {
      for (const side of [-1, 1]) {
        box(main, '花槽模块防风联接扣', [x + side * 0.285, bottom + 0.08, z + pitch / 2], [0.035, 0.055, 0.14], steelTie);
      }
    }
  }
  // Full, dense, opaque continuous hedge wall from wall (Z=9.56) to railing (Z=15.69), total height ~1.40m above 2F deck
  addDenseHedgeStrip(main, {
    x: 10.10, z0: 9.57, z1: 15.69, yBase: bottom + 0.44, height: 0.96, width: 0.62, count: 760, seed: 11, blossom: false,
  });

  label(overlay, '西户 · 独立使用（63.6㎡）', [4.85, 5.18, 11.40], '#edba77', 2.38);
  label(overlay, '东户 · 独立使用（30.2㎡）', [13.20, 5.18, 11.95], '#a2cad6', 2.32);
  label(overlay, '墙至栏杆满排饱满绿篱 · 零串户缺口', [10.10, 5.98, 14.15], '#aacd90', 3.15);
  main.add(overlay);
  return overlay;
}

export function createRenovation(scene, root) {
  clearWestBalconyCabinet(root);
  const foyer = new THREE.Group(), rain = new THREE.Group(), terrace = new THREE.Group(), westHedges = new THREE.Group();
  for (const group of [foyer, rain, terrace, westHedges]) {
    group.position.copy(root.position);
    scene.add(group);
  }
  const { sectionOnly, stairBoundary, stairEastWall, stairNorthWall } = createFoyer(root, foyer);
  const { highlight: rainDiagram, dsOpt2 } = createRain(root, rain);
  const planterDiagram = createPlanters(root, terrace);
  createWestHedges(westHedges);
  function show(mode) {
    const cut = mode === 'entry_section';
    const showRain = mode === 'rain';
    root.visible = !cut;
    sectionOnly.visible = cut;
    stairBoundary.visible = stairEastWall.visible = stairNorthWall.visible = !cut;
    // Default keeps V3.3 concealed atrium downspout (clean West facade); 'rain' switches to West short-shift diagram
    dsOpt2.forEach(m => { m.visible = !showRain; });
    rain.visible = showRain && !cut;
    rainDiagram.visible = showRain;
    terrace.visible = !cut;
    westHedges.visible = !cut;
    planterDiagram.visible = mode === 'wind_terrace';
  }
  show('sw');
  return { show };
}
