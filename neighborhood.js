import * as THREE from 'three';
import { terrainHeight } from './environment.js?v=20261231v32';

// Screen measurements from the annotated satellite reference. A 20 m
// scale bar spans about 55 px. The near blocks and their heights remain
// schematic; no satellite image pixels are used by the interactive scene.
const ORIGIN = [218, 413];
const SCALE = .364;
const EAST = THREE.MathUtils.degToRad(-47);
const COS = Math.cos(EAST), SIN = Math.sin(EAST);
const v = p => new THREE.Vector3(...p);

function mapPoint(x,y,h=0) {
  const dx=(x-ORIGIN[0])*SCALE, dy=(y-ORIGIN[1])*SCALE;
  const east=dx*COS+dy*SIN, south=-dx*SIN+dy*COS;
  return [east,h+terrainHeight(east,south),south];
}

const BUILDINGS = [
  [152,204,30,35,11,3],[122,229,25,32,9,2],[177,232,29,34,14,0],[202,270,25,23,10,2],
  [226,247,24,24,8,0],[229,281,27,26,12,0],[257,270,26,27,10,2],[272,292,28,27,12,0],
  [305,311,29,41,14,2],[289,344,20,24,9,3],[255,328,22,23,12,0],[230,327,23,23,10,2],
  [213,301,25,29,12,0],[183,315,28,26,10,2],[152,329,32,35,10,1],[171,365,32,30,10,0],
  [199,377,28,25,8,2],[213,366,21,21,12,0],[253,371,19,20,10,2],[270,388,22,22,10,2],
  [102,289,33,28,9,2],[74,278,23,30,9,2],[50,314,26,25,10,0],[60,355,24,21,9,0],
  [84,372,21,23,10,2],[112,391,20,30,9,2],[139,407,24,25,8,2],[152,428,22,19,9,0],
  [78,421,22,24,8,0],[103,445,23,24,9,2],[130,459,24,25,8,0],[151,474,21,23,12,2],
  [176,456,29,29,9,2],[123,503,22,25,10,3],[48,481,29,29,7,3],[64,517,23,28,10,2],
  [271,451,27,30,9,1],[302,442,22,23,10,0],[324,464,21,29,12,2],[303,494,22,27,11,0],
  [277,503,26,38,8,1],[254,493,22,25,8,0],[269,532,18,22,8,0],[245,546,22,26,7,3],
  [225,540,20,21,7,2],[238,567,23,20,8,0],[278,562,19,20,8,2],[322,525,25,29,10,0],
  [331,415,23,23,12,0],[358,425,23,27,9,2],[370,455,22,24,11,0],[388,434,23,27,8,0],
  [365,394,24,24,12,3],[388,370,23,26,10,2],[413,386,24,29,9,0],[410,347,23,27,12,0],
  [428,319,22,26,11,0],[443,344,24,22,9,3],[444,381,26,31,12,2],
  [342,312,25,29,11,2],[370,290,23,27,10,3],[397,278,23,27,12,0],[418,251,28,27,11,0],
  [433,507,30,29,9,2],[416,549,31,27,11,0],[416,583,23,27,8,1],[441,601,24,28,8,1],
  [147,631,47,26,9,2],[119,672,46,31,9,0],[145,706,56,36,10,1],[191,683,34,26,8,0],
  [169,746,31,28,9,2],[230,725,37,24,9,2],[288,732,32,26,10,0],[317,704,32,26,9,2],
  [331,747,30,27,11,3],[357,720,29,27,9,0],[390,692,27,25,8,2],[419,730,31,38,12,0],
  [380,795,38,28,13,0],[308,796,26,30,10,2],[60,770,44,40,11,2],[36,686,24,35,10,3],
];

// Centre lines are picked between roof edges in the reference. The four
// endpoints on the house tile coincide with its modeled roadway openings.
const PORTALS = {
  westNorth: {x:-10.735,z:-12.895,grade:.194}, eastNorth: {x:11.09,z:-12.895,grade:-.006},
  westSouth: {x:-14.11,z:11.84,grade:.194}, eastSouth: {x:14.49,z:11.84,grade:-.006},
};
const STREETS = [
  {width:5.35, points:[[186,854],[189,809],[205,764],[226,725],[248,687],[265,639],
    [244,618],[217,595],[196,570],[190,545],[194,519],[204,487],'westSouth']},
  {width:4.4, points:['eastSouth',[282,387],[300,366],[319,339],[338,310],
    [354,283],[374,252],[396,225],[414,187],[423,143],[433,99],[448,39],[472,-35]]},
  {width:4.25, points:['eastSouth',[297,414],[326,405],[352,389],[382,376],[408,358],
    [433,337],[458,319],[489,305]]},
  {width:3.1, points:[[23,295],[50,318],[81,340],[114,361],[143,382],'westNorth']},
  {width:2.45, points:[[27,396],[55,420],[82,442],[108,465],[137,486],[161,496],[182,497],[204,487]]},
  {width:2.8, points:[[117,177],[146,194],[178,214],[208,234],[241,253],[272,271],
    [303,295],[326,327]]},
  {width:1.95, points:[[98,269],[126,293],[152,315],[179,337],[198,353],'eastNorth']},
  {width:1.7, points:[[114,361],[130,340],[145,322],[152,315],[172,295],[193,273],[216,241]]},
  {width:1.85, points:[[198,353],[216,330],[236,308],[260,280]]},
  {width:4.85, points:[[265,639],[281,606],[308,581],[335,558],[353,536],[375,515],
    [410,481],[440,449],[478,420]]},
  {width:2.6, points:[[214,590],[231,568],[258,548],[283,528],[308,513],[337,491],[368,464],[392,446]]},
  {width:4.4, points:[[29,623],[53,653],[82,687],[112,719],[142,749],[170,777],[189,809]]},
  {width:4.55, points:[[290,842],[315,805],[342,778],[372,748],[403,724],[434,701],[463,682],[495,653]]},
];
const TREES = [[89,98,36,18,9],[128,141,29,19,8],[314,204,42,31,10],[287,228,23,13,6],
 [138,545,53,39,15],[109,565,39,22,10],[149,520,36,22,9],[362,585,52,89,26],
 [335,620,32,45,15],[313,674,55,35,13],[365,687,49,22,10],[295,707,36,29,12],
 [404,527,26,29,8],[299,665,28,14,6],[247,682,27,24,8],[42,635,23,27,6],[31,437,25,27,7]];

function streetNetwork() {
  const paths=STREETS.map(({width,points})=>({width,points:points.map(p=>{
    if(typeof p==='string')return PORTALS[p];
    const [x,,z]=mapPoint(...p);
    return {x,z};
  })}));
  const segments=paths.flatMap(({width,points})=>points.slice(1).map((b,i)=>({a:points[i],b,width})));
  return {paths,segments};
}

function roadGrade(x,z) {
  // Blend to the fixed entrance grades at the four connections.
  let grade=terrainHeight(x,z)+.045;
  for(const p of Object.values(PORTALS)){
    const weight=1-THREE.MathUtils.smoothstep(Math.hypot(x-p.x,z-p.z),.35,2.7);
    grade=THREE.MathUtils.lerp(grade,p.grade-.023,weight);
  }
  return grade;
}

function closest(a,b,p){
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=THREE.MathUtils.clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),0,1);
  return {x:a.x+t*dx,z:a.z+t*dz};
}

function boxDistanceToSegment(box,segment){
  const {a,b}=segment;
  const hx=box.width/2,hz=box.depth/2;
  const local=p=>{
    const dx=p.x-box.x,dz=p.z-box.z;
    return {x:dx*box.c-dz*box.s,z:dx*box.s+dz*box.c};
  };
  const q=local(a),r=local(b);
  let hitA=0,hitB=1;
  for(const [coord,half] of [['x',hx],['z',hz]]){
    const d=r[coord]-q[coord];
    if(Math.abs(d)<1e-6){
      if(Math.abs(q[coord])>half){hitA=2;break;}
    } else {
      const t1=(-half-q[coord])/d,t2=(half-q[coord])/d;
      hitA=Math.max(hitA,Math.min(t1,t2));
      hitB=Math.min(hitB,Math.max(t1,t2));
    }
  }
  if(hitA<=hitB)return 0;
  const pointDist=p=>Math.hypot(Math.max(0,Math.abs(p.x)-hx),Math.max(0,Math.abs(p.z)-hz));
  let gap=Math.min(pointDist(q),pointDist(r));
  for(const x of [-hx,hx])for(const z of [-hz,hz]){
    const pt=closest(q,r,{x,z});
    gap=Math.min(gap,Math.hypot(pt.x-x,pt.z-z));
  }
  return gap;
}

function parcelIntersects(a,b,clearance=.25){
  const dx=b.x-a.x,dz=b.z-a.z;
  const axes=[[a.c,-a.s],[a.s,a.c],[b.c,-b.s],[b.s,b.c]];
  const projection=(r,x,z)=>Math.abs(r.c*x-r.s*z)*r.width/2+Math.abs(r.s*x+r.c*z)*r.depth/2;
  return axes.every(([x,z])=>Math.abs(dx*x+dz*z)<
    projection(a,x,z)+projection(b,x,z)+clearance);
}

function fitParcels(segments){
  const occupied=[{x:.2,z:.5,c:1,s:0,width:15.4,depth:17.0}];
  const fitted=[];
  const ordered=BUILDINGS.map((row,i)=>({row,i,d:Math.hypot(row[0]-ORIGIN[0],row[1]-ORIGIN[1])}))
    .sort((a,b)=>a.d-b.d);
  const offsets=[[0,0]];
  for(const radius of [.6,1.15,1.8,2.6,3.35]){
    for(let i=0;i<12;i++){
      const direction=i*Math.PI/6;
      offsets.push([Math.cos(direction)*radius,Math.sin(direction)*radius]);
    }
  }
  for(const {row:[px,py,w,d,height,style],i} of ordered){
    const [x,,z]=mapPoint(px,py);
    const rotation=Math.sin(i*2.71)*.033,c=Math.cos(rotation),s=Math.sin(rotation);
    const options=[];
    for(const scale of [1,.93,.85,.77]){
      for(const [dx,dz] of offsets)options.push({
        x:x+dx,z:z+dz,width:w*SCALE*scale,depth:d*SCALE*scale,
        height,style,rotation,c,s,score:dx*dx+dz*dz+(1-scale)*23,
      });
    }
    options.sort((a,b)=>a.score-b.score);
    const parcel=options.find(box=>{
      if(occupied.some(other=>parcelIntersects(box,other)))return false;
      return segments.every(segment=>boxDistanceToSegment(box,segment)>=segment.width/2+.33);
    });
    if(parcel){fitted.push(parcel);occupied.push(parcel);}
  }
  return fitted;
}

function drawStreetSurface(group,paths,segments,parcels){
  // Rasterize the plan onto one terrain surface. The road and its
  // shoulders then share elevation at junctions instead of overlapping
  // as separately triangulated ribbons.
  const extent=paths.flatMap(({points})=>points);
  const minX=Math.min(...extent.map(p=>p.x))-12,maxX=Math.max(...extent.map(p=>p.x))+12;
  const minZ=Math.min(...extent.map(p=>p.z))-12,maxZ=Math.max(...extent.map(p=>p.z))+12;
  const width=maxX-minX,depth=maxZ-minZ;
  const density=Math.min(11,2304/Math.max(width,depth));
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width*density);
  canvas.height=Math.ceil(depth*density);
  const paint=canvas.getContext('2d');
  paint.scale(canvas.width/width,canvas.height/depth);
  paint.translate(-minX,-minZ);
  paint.lineCap='round';paint.lineJoin='round';
  function line(points,width,color){
    paint.beginPath();
    paint.moveTo(points[0].x,points[0].z);
    for(const p of points.slice(1))paint.lineTo(p.x,p.z);
    paint.lineWidth=width;
    paint.strokeStyle=color;
    paint.stroke();
  }
  function outline(points,color){
    paint.beginPath();
    paint.moveTo(points[0].x,points[0].z);
    for(const p of points.slice(1))paint.lineTo(p.x,p.z);
    paint.closePath();paint.fillStyle=color;paint.fill();
  }
  const shades=['#958f83','#a19a8c','#918a7f','#a39c8e'];
  for(const [index,parcel] of parcels.entries()){
    const {x,z,width,depth,c,s}=parcel;
    const corners=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>{
      const dx=u*(width/2+.56),dz=v*(depth/2+.56);
      return {x:x+dx*c+dz*s,z:z-dx*s+dz*c};
    });
    outline(corners,shades[index%shades.length]);
    const nearby=segments.map(segment=>({segment,gap:boxDistanceToSegment(parcel,segment)-segment.width/2}))
      .sort((a,b)=>a.gap-b.gap)[0];
    if(!nearby || nearby.gap>3.8)continue;
    const {segment}=nearby,target=closest(segment.a,segment.b,parcel);
    const dx=target.x-x,dz=target.z-z,distance=Math.hypot(dx,dz);
    if(distance<.1)continue;
    const ux=dx/distance,uz=dz/distance;
    const wall=Math.min(width/2/Math.max(.001,Math.abs(ux*c-uz*s)),depth/2/Math.max(.001,Math.abs(ux*s+uz*c)));
    const curb=distance-segment.width/2+.08;
    if(curb<=wall+.12)continue;
    const a={x:x+ux*(wall-.08),z:z+uz*(wall-.08)},b={x:x+ux*curb,z:z+uz*curb};
    if(parcels.some(other=>other!==parcel&&boxDistanceToSegment(other,{a,b})<.85))continue;
    line([a,b],1.65,shades[index%shades.length]);
  }

  // Draw all shoulders first, then all road surfaces, so side-street
  // shoulder strokes cannot be left crossing a primary carriageway.
  for(const {width,points} of paths)line(points,width+.46,width<3.3?'#a39b8e':'#a49f95');
  for(const {width,points} of paths.filter(path=>path.width<3.3))line(points,width,'#8b867a');
  for(const {width,points} of paths.filter(path=>path.width>=3.3))line(points,width,'#575957');

  // Flare the approaches next to the existing house roadway to meet the
  // exact opening width, without replacing the parking simulation's mesh.
  for(const {width,points} of paths)for(const [index,p] of points.entries()){
    if(!Object.values(PORTALS).includes(p))continue;
    const q=points[index===0?1:index-1];
    const distance=Math.hypot(q.x-p.x,q.z-p.z);
    const ux=(q.x-p.x)/distance,uz=(q.z-p.z)/distance;
    const nx=-uz,nz=ux;
    const opening=p===PORTALS.westSouth||p===PORTALS.eastSouth?5.45:5.97;
    const extension=Math.min(distance*.56,2.8);
    const wide={x:p.x-ux*.19,z:p.z-uz*.19};
    const narrow={x:p.x+ux*extension,z:p.z+uz*extension};
    const offset=(at,amount)=>({x:at.x+nx*amount,z:at.z+nz*amount});
    outline([offset(wide,-opening/2),offset(wide,opening/2),offset(narrow,width/2),offset(narrow,-width/2)],
      '#52554c');
  }
  // The simulation tile remains authoritative inside its own boundary.
  paint.clearRect(-14.095,-12.882,28.57,27.571);

  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const geometry=new THREE.PlaneGeometry(width,depth,Math.ceil(width/1.65),Math.ceil(depth/1.65));
  geometry.rotateX(-Math.PI/2);
  const centerX=(minX+maxX)/2,centerZ=(minZ+maxZ)/2;
  const positions=geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++){
    positions.setY(i,roadGrade(positions.getX(i)+centerX,positions.getZ(i)+centerZ)+.029);
  }
  geometry.computeVertexNormals();
  const surface=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    map,roughness:.92,alphaTest:.36,polygonOffset:true,polygonOffsetFactor:-1,
  }));
  surface.position.set(centerX,0,centerZ);
  surface.receiveShadow=true;
  group.add(surface);
}

function addPitch(group) {
  const center=mapPoint(274,61,.018);
  center[1]=1.2;
  const court=new THREE.Group();
  court.position.set(...center);
  court.rotation.y=.24;
  group.add(court);
  const track=new THREE.MeshStandardMaterial({color:0x895e4e,roughness:.90});
  const grass=new THREE.MeshStandardMaterial({color:0x697c55,roughness:1});
  const paint=new THREE.MeshStandardMaterial({color:0xa99781,roughness:.89});
  const stadium=(w,h,mat,depth,y)=>{
    const shape=new THREE.Shape(), r=h/2,l=w/2-r;
    shape.moveTo(-l,-r);shape.lineTo(l,-r);shape.absarc(l,0,r,-Math.PI/2,Math.PI/2,false);
    shape.lineTo(-l,r);shape.absarc(-l,0,r,Math.PI/2,Math.PI*1.5,false);
    const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
    g.rotateX(-Math.PI/2);
    const m=new THREE.Mesh(g,mat);m.position.y=y;court.add(m);
  };
  stadium(73,37,track,.10,0);
  stadium(69.5,33.5,paint,.008,.103);
  stadium(68.8,32.8,track,.007,.115);
  stadium(65.5,29.7,paint,.008,.127);
  stadium(63.1,26.7,grass,.008,.139);
}

function label(group,text,p,color,width) {
  const c=document.createElement('canvas');c.width=600;c.height=128;
  const ctx=c.getContext('2d');
  ctx.beginPath();ctx.roundRect(47,13,506,101,27);ctx.fillStyle='#17232d';ctx.fill();
  ctx.lineWidth=4;ctx.strokeStyle=color;ctx.stroke();
  ctx.fillStyle='#f8f7ef';ctx.font='600 45px "Microsoft YaHei", sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,300,73,480);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false,toneMapped:false}));
  sprite.position.set(...p);sprite.scale.set(width,width*128/600,1);sprite.renderOrder=42;group.add(sprite);
}

export function createNeighborhood(scene) {
  const site=new THREE.Group(), roads=new THREE.Group(), context=new THREE.Group(), labels=new THREE.Group();
  site.name='红框地块周边 · 卫星图重建';
  site.add(roads,context,labels);scene.add(site);
  let seed=189834;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const {paths,segments}=streetNetwork();
  const parcels=fitParcels(segments);
  drawStreetSurface(roads,paths,segments,parcels);
  const facade=new THREE.MeshStandardMaterial({roughness:.85});
  const roof=new THREE.MeshStandardMaterial({roughness:.86});
  const dark=new THREE.MeshStandardMaterial({color:0x464c48,roughness:.55});
  const unit=new THREE.BoxGeometry(1,1,1);
  const styles=[
    [0x9c9b8f,0x686a64],[0xbaa18a,0x975a3e],
    [0xb1a89b,0x7d7769],[0x777d78,0x565c5b],
  ];
  const walls=new THREE.InstancedMesh(unit,facade,BUILDINGS.length);
  const flatRoofs=new THREE.InstancedMesh(unit,roof,BUILDINGS.length);
  const glazing=new THREE.InstancedMesh(unit,dark,2400);
  const rooftopUnits=new THREE.InstancedMesh(unit,facade,BUILDINGS.length*3);
  const gableShape=new THREE.Shape();
  gableShape.moveTo(-.5,0);gableShape.lineTo(.5,0);gableShape.lineTo(0,1);gableShape.closePath();
  const gableMesh=new THREE.InstancedMesh(
    new THREE.ExtrudeGeometry(gableShape,{depth:1,bevelEnabled:false}).translate(0,0,-.5),
    roof,BUILDINGS.length);
  let used=0, windows=0, equipment=0, gables=0;
  const transform=new THREE.Object3D();
  function set(mesh,i,p,size,rot,color){
    transform.position.set(...p);transform.rotation.set(0,rot,0);transform.scale.set(...size);
    transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
    if(color!==undefined)mesh.setColorAt(i,new THREE.Color(color));
  }
  for(const {x,z,width,depth,height:h,style:t,rotation:turn} of parcels) {
    const groundY=terrainHeight(x,z);
    const [tone,roofTone]=styles[t];
    set(walls,used,[x,groundY+h/2-.10,z],[width,h,depth],turn,tone);
    set(flatRoofs,used,[x,groundY+h-.04,z],[width+.30,.19,depth+.30],turn,roofTone);
    if(t===1)set(gableMesh,gables++,[x,groundY+h-.02,z],[width+.40,width*.22,depth+.40],turn,roofTone);
    for(let i=0;i<(t===1?0:2);i++)set(rooftopUnits,equipment++,[x+width*(random()-.5)*.57,groundY+h+.27,z+depth*(random()-.5)*.57],
      [width*.19,.48+random()*.24,depth*.21],turn,tone);
    const floors=Math.round(h/3.1);
    const sin=Math.sin(turn),cos=Math.cos(turn);
    for(const sign of [-1,1])for(let floor=0;floor<floors;floor++)for(let j=0;j<2;j++){
      const lx=(j-.5)*width*.49,lz=sign*(depth*.5+.026);
      const y=groundY+1.42+floor*2.82;
      set(glazing,windows++,[x+lx*cos+lz*sin,y,z-lx*sin+lz*cos],[width*.19,.97,.062],turn);
      const sx=sign*(width*.5+.026),sz=(j-.5)*depth*.49;
      set(glazing,windows++,[x+sx*cos+sz*sin,y,z-sx*sin+sz*cos],[.062,.94,depth*.18],turn);
    }
    used++;
  }
  walls.count=flatRoofs.count=used;glazing.count=windows;rooftopUnits.count=equipment;gableMesh.count=gables;
  walls.receiveShadow=flatRoofs.receiveShadow=true;
  context.add(walls,flatRoofs,glazing,rooftopUnits,gableMesh);
  const canopy=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),
    new THREE.MeshStandardMaterial({roughness:.94}),800);
  let foliage=0;
  const treeColors=[0x4c5940,0x536044,0x5b6946,0x64704d,0x697251];
  for(const [px,py,w,d,n] of TREES){
    for(let i=0;i<n;i++){
      const px2=px+(random()-.5)*w,py2=py+(random()-.5)*d;
      const [x,groundY,z]=mapPoint(px2,py2);
      if((Math.abs(x)<11&&Math.abs(z)<12)||segments.some(({a,b,width})=>{
        const p=closest(a,b,{x,z});return Math.hypot(x-p.x,z-p.z)<width/2+1.2;
      })||parcels.some(parcel=>parcelIntersects(parcel,{x,z,c:1,s:0,width:1.7,depth:1.7},.2)))continue;
      const radius=1.10+random()*1.55,height=2.2+random()*3.6;
      for(let j=0;j<3;j++)set(canopy,foliage++,[x+(random()-.5)*radius,groundY+height+(random()-.5)*1.03,z+(random()-.5)*radius],
        [radius*(.62+random()*.47),radius*(.79+random()*.48),radius*(.58+random()*.40)],random()*Math.PI,treeColors[(i+j)%treeColors.length]);
    }
  }
  canopy.count=foliage;context.add(canopy);
  addPitch(context);
  const lotOutline = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([[-7.5,.15,-7.9],[7.78,.15,-7.9],[7.78,.15,8.82],[-7.5,.15,8.82]].map(v)),
    new THREE.LineBasicMaterial({color:0xf76251,depthTest:false,transparent:true,opacity:.88,toneMapped:false})
  );
  lotOutline.renderOrder=44;
  labels.add(lotOutline);
  label(labels,'红框住宅',[0,21.2,0],'#ff7968',15.3);
  label(labels,'北侧操场',mapPoint(274,74,12),'#abd18b',14.5);
  label(labels,'南侧弯巷',mapPoint(208,550,8),'#a8c8d7',13.5);
  function show(mode){
    const isolate=['entry_section','entry_first'].includes(mode);
    site.visible=!isolate;
    context.visible=!['rain','wind_terrace'].includes(mode);
    labels.visible=mode==='site_context';
  }
  show('sw');
  return {show};
}
