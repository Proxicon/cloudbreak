import * as THREE from 'three';
import {fitRoadLights} from './road-lights'
import {completeAssembly} from './vehicle-assembly'

type Solid = { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };
import {type Floor,upperDeck,stairs,bridge,tower} from './deck'

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

function finish(color: number, roughness = 0.8, metalness = 0, map?: THREE.Texture) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, map: map ?? null });
}

function glow(color: number, amount = 1) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: amount, roughness: 0.35 });
}

/** Keep repeated architecture and small fittings batched by material and shadow settings. */
class BoxBatch {
  private parts = new Map<THREE.Material, { matrices: THREE.Matrix4[]; shadows: boolean }[]>();
  private marker = new THREE.Object3D();

  constructor(private parent: THREE.Object3D) {}

  box(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number,
      rx = 0, ry = 0, rz = 0, shadows = true) {
    let sets = this.parts.get(material);
    if (!sets) {
      sets = [{ matrices: [], shadows: true }, { matrices: [], shadows: false }];
      this.parts.set(material, sets);
    }
    this.marker.position.set(x, y, z);
    this.marker.rotation.set(rx, ry, rz);
    this.marker.scale.set(w, h, d);
    this.marker.updateMatrix();
    sets[shadows ? 0 : 1].matrices.push(this.marker.matrix.clone());
  }

  beam(material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, width: number, depth = width, shadows = true) {
    const normal = b.clone().sub(a);
    const length = normal.length();
    if (length < 0.001) return;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const orientation = new THREE.Quaternion().setFromUnitVectors(p(0, 1, 0), normal.normalize());
    const rotation = new THREE.Euler().setFromQuaternion(orientation);
    this.box(material, mid.x, mid.y, mid.z, width, length, depth, rotation.x, rotation.y, rotation.z, shadows);
  }

  finish() {
    for (const [material, sets] of this.parts) {
      for (const { matrices, shadows } of sets) {
        if (!matrices.length) continue;
        const mesh = new THREE.InstancedMesh(unitBox, material, matrices.length);
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = shadows;
        mesh.receiveShadow = true;
        this.parent.add(mesh);
      }
    }
    this.parts.clear();
  }
}

const surfaces = new Map<string,THREE.CanvasTexture>();
function surface(kind: 'concrete' | 'steel' | 'tread') {
  const cached=surfaces.get(kind);
  if(cached)return cached;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = kind === 'steel' ? '#d0d9da' : kind === 'tread' ? '#b8baba' : '#d9d3c8';
  ctx.fillRect(0, 0, size, size);
  let state = 1351;
  const roll = () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
  for (let i = 0; i < 3800; i++) {
    const light = roll() > 0.55;
    ctx.fillStyle = light ? 'rgba(255,255,255,.06)' : 'rgba(25,27,25,.12)';
    ctx.fillRect(roll() * size, roll() * size, roll() * 3 + 0.7, roll() * 1.8 + 0.25);
  }
  if (kind === 'tread') {
    for (let y = 4; y < size; y += 12) {
      for (let x = 3; x < size; x += 12) {
        ctx.fillStyle = '#757878';
        ctx.fillRect(x, y, 7, 2);
        ctx.fillStyle = '#e0e0de';
        ctx.fillRect(x + 1, y, 6, 1);
      }
    }
  }
  if (kind === 'steel') {
    for (let x = 8; x < size; x += 30) {
      ctx.fillStyle = 'rgba(13,26,39,.16)';
      ctx.fillRect(x, 0, 2, size);
      ctx.fillStyle = 'rgba(246,252,244,.26)';
      ctx.fillRect(x + 2, 0, 1, size);
    }
  }
  // Baked seam shading, edge wear and formwork ties. No extra shader passes.
  if(kind!=='tread'){
    const wash=ctx.createLinearGradient(0,0,0,size);
    wash.addColorStop(0,'rgba(255,248,218,.13)');
    wash.addColorStop(.72,'rgba(47,40,28,0)');
    wash.addColorStop(1,'rgba(33,32,29,.21)');
    ctx.fillStyle=wash;ctx.fillRect(0,0,size,size);
    for(const y of [0,64]){
      ctx.fillStyle='rgba(29,32,31,.32)';ctx.fillRect(0,y,size,1);
      ctx.fillStyle='rgba(255,255,244,.4)';ctx.fillRect(0,y+1,size,1);
      for(const x of [6,57,70,121])for(const dy of [7,57]){
        ctx.fillStyle='rgba(31,36,34,.36)';ctx.fillRect(x,y+dy,2,2);
        ctx.fillStyle='rgba(255,250,212,.48)';ctx.fillRect(x,y+dy+2,2,1);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  surfaces.set(kind,texture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function label(parent: THREE.Object3D, title: string, sub: string, x: number, y: number, z: number,
    width: number, height: number, paint = '#e8f0d8', bg = '#19383b', rotateY = 0, transparent = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = width / height > 3.8 ? 112 : 192;
  const ctx = canvas.getContext('2d')!;
  if (!transparent) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, 11, canvas.height);
    ctx.fillStyle = 'rgba(232,240,216,.18)';
    ctx.fillRect(17, canvas.height - 10, canvas.width - 33, 2);
  }
  const fontSize = title.length > 13 ? 47 : title.length > 9 ? 58 : title.length > 5 ? 70 : 98;
  ctx.fillStyle = paint;
  ctx.font = '900 ' + fontSize + 'px "Arial Narrow", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, transparent ? 4 : 30, sub ? canvas.height * 0.39 : canvas.height * 0.5, canvas.width - 44);
  if (sub) {
    ctx.font = '700 23px Consolas, monospace';
    ctx.fillText(sub, 32, canvas.height * 0.8, canvas.width - 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent, toneMapped: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  panel.position.set(x, y, z);
  panel.rotation.y = rotateY;
  parent.add(panel);
  return panel;
}

function boltBadge(parent: THREE.Object3D, x: number, y: number, z: number, width: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(0.06, 0.5);
  shape.lineTo(-0.47, -0.04);
  shape.lineTo(-0.07, -0.04);
  shape.lineTo(-0.16, -0.5);
  shape.lineTo(0.48, 0.1);
  shape.lineTo(0.10, 0.10);
  shape.lineTo(0.21, 0.5);
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffd087 }));
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, 1);
  parent.add(mesh);
}

function cylinder(parent: THREE.Object3D, material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3,
    rA: number, rB = rA, facets = 12, shadows = true) {
  const delta = b.clone().sub(a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, delta.length(), facets), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(p(0, 1, 0), delta.normalize());
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

import {metal,Ti,Au,carbon,nickel,joint,loft,layer,range,batch as fuse,line,ring,panel} from './forge'

export function createVehicle(parent: THREE.Object3D, x: number, z: number, paint: number, trimColor: number) {
  return completeAssembly(roverAssembly(parent,x,z,paint,trimColor))
}
export function* roverAssembly(parent: THREE.Object3D, x: number, z: number, paint: number, trimColor: number) {
  const root = new THREE.Group();
  const start = p(x, 0.08, z);
  const heading = 0;
  root.position.copy(start);
  parent.add(root);
  const boxes = new BoxBatch(root);
  const shell = metal(nickel);
  const trim = metal(Au);
  const chassis = finish(0x272d32, 0.5, 0.55);
  const rubber = finish(0x20252a, 0.95);
  const tread = finish(0x424848, 0.86);
  const alloy = finish(0xb0b9b4, 0.42, 0.7);
  fitRoadLights(root,'ATV')
  boxes.box(chassis, 0, 0.91, 0, 1.92, 0.55, 3.1);
  boxes.box(shell, 0, 1.29, 0.53, 1.5, 0.73, 2.18, -0.09);
  boxes.box(shell, 0, 1.18, -1.11, 2.48, 0.26, 0.93);
  boxes.box(trim, 0, 1.45, 1.49, 1.37, 0.26, 0.36, -0.37);
  boxes.box(chassis, 0, 1.72, -0.31, 0.82, 0.22, 1.43, -0.08);
  boxes.box(rubber, 0, 1.83, -0.33, 0.83, 0.16, 1.38);
  boxes.box(chassis, 0, 1.18, 1.71, 1.5, 0.24, 0.14);
  for (const side of [-1, 1]) {
    boxes.box(shell, side * 0.94, 1.16, 1.07, 0.62, 0.31, 0.85, -0.25, side * -0.06);
    boxes.box(shell, side * 0.94, 1.16, -1.09, 0.66, 0.28, 0.88, 0.22);
    boxes.box(chassis, side * 0.91, 0.64, -0.26, 0.42, 0.16, 1.26);
    boxes.box(trim, side * 0.79, 1.41, 0.83, 0.10, 0.16, 1.12, -0.12);
    boxes.beam(chassis, p(side * 0.42, 0.66, 1.08), p(side * 1.14, 0.68, 1.14), 0.13);
    boxes.beam(alloy, p(side * 0.43, 1.21, 1.0), p(side * 1.06, 0.69, 1.15), 0.10);
    boxes.beam(chassis, p(side * 0.42, 0.68, -1.08), p(side * 1.16, 0.66, -1.17), 0.14);
  }
  boxes.beam(alloy, p(0, 1.46, 0.52), p(0, 2.22, 0.21), 0.13);
  boxes.beam(chassis, p(-0.8, 2.24, 0.31), p(0.8, 2.24, 0.31), 0.12);
  boxes.box(chassis, -0.73, 2.24, 0.31, 0.32, 0.145, 0.145);
  boxes.box(chassis, 0.73, 2.24, 0.31, 0.32, 0.145, 0.145);
  boxes.box(chassis, 0, 2.08, 0.56, 0.43, 0.14, 0.34);
  boxes.box(glow(0x65e6c9, 0.6), 0, 2.154, 0.56, 0.30, 0.027, 0.23, 0, 0, 0, false);
  for (let i = 0; i < 4; i++) {
    boxes.box(chassis, 0, 1.48, -1.02 - i * 0.14, 1.75, 0.10, 0.085);
  }
  boxes.finish();

  const fairing=layer(root,'Rover fairing')
  loft(fairing,carbon,[[-1.64,1.19,.59,.138],[-1.4,1.28,.82,.16],[-.99,1.32,.8,.18],[-.6,1.39,.48,.184]],.55,18)
  for(const s of [-1,1]){
    yield
    panel(fairing,joint,s*.56,1.41,1.703,.47,.223,.15,.035)
    panel(fairing,joint,s*.544,1.22,-1.602,.505,.194,.154,.03)
    line(fairing,nickel,[[s*.69,.84,-1.66],[s*.91,1.32,-1.64],[s*.85,1.55,-1.56],[s*.69,1.59,-.96]],.06)
    line(fairing,Au,[[s*.62,1.22,1.76],[s*.85,1.05,1.61],[s*.91,.91,1.52],[s*.51,.65,1.34]],.052)
    panel(fairing,Ti,s*.81,.796,-.08,.61,.143,.94,.06)
    for(let j=0;j<4;j++)panel(fairing,joint,s*.91,.867,-.35+j*.177,.31,.044,.042,.01)
  }
  for(let j=0;j<5;j++)panel(fairing,carbon,0,1.2+j*.054,1.801,.74,.028,.049,.012)
  line(fairing,joint,[[-.86,.92,1.47],[-.65,1.06,1.73],[.65,1.06,1.73],[.86,.92,1.47]],.085)
  loft(fairing,Ti,[[.43,1.56,.5,.14],[.79,1.52,.82,.33],[1.29,1.49,.86,.34],[1.73,1.34,.71,.17],[1.81,1.29,.4,.09]],.56,18)
  for(const s of [-1,1]){
    panel(fairing,paint,s*.47,1.789,1.04,.31,.088,.91).rotation.x=.1
    line(fairing,trimColor,[[s*.7,1.59,.57],[s*.81,1.71,.98],[s*.78,1.6,1.43],[s*.61,1.49,1.74]],.036)
    for(const end of [-1,1]){
      const v=end*1.12
      line(fairing,carbon,[[s*1.12,1.06,v-.63],[s*1.13,1.39,v-.32],[s*1.13,1.44,v],[s*1.13,1.39,v+.32],[s*1.12,1.06,v+.63]],.115)
      line(fairing,Au,[[s*1.21,1.03,v-.61],[s*1.22,1.44,v],[s*1.21,1.03,v+.61]],.042)
      line(fairing,joint,[[s*.55,.71,v],[s*.78,1.24,v]],.081)
      for(let j=0;j<5;j++) ring(fairing,Ti,s*(.56+.044*j),.75+.097*j,v,.096,.32).rotation.set(Math.PI/2,.39*s,0)
    }
  }
  fuse(fairing)
  yield
  const wheels: THREE.Object3D[] = [];
  const tireShape = new THREE.CylinderGeometry(0.62, 0.62, 0.40, 28);
  const rimShape = new THREE.CylinderGeometry(0.32, 0.32, 0.45, 18);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.17, 0.62, end * 1.12);
      root.add(pivot);
      const wheel = new THREE.Mesh(tireShape, rubber);
      const hub = new THREE.Mesh(rimShape, alloy);
      wheel.rotation.z = hub.rotation.z = Math.PI * 0.5;
      wheel.castShadow = wheel.receiveShadow = true;
      pivot.add(wheel, hub);
      const blocks = new BoxBatch(pivot);
      for (let i = 0; i < 16; i++) {
        const angle = i / 16 * Math.PI * 2;
        blocks.box(tread, 0.02, Math.cos(angle) * 0.625, Math.sin(angle) * 0.625, 0.33, 0.07, 0.13, angle, 0.18 * (i % 2 ? 1 : -1), 0, false);
      }
      blocks.finish();
      const rim=layer(pivot)
      range(rim,62,19)
      ring(rim,Ti,.21*side,0,0,.468,.83).rotation.y=Math.PI/2
      ring(rim,joint,.177*side,0,0,.547,1.81).rotation.y=Math.PI/2
      ring(rim,Au,.227*side,0,0,.34,.51).rotation.y=Math.PI/2
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3
        panel(rim,Ti,.239*side,Math.sin(a)*.314,Math.cos(a)*.314,.044,.043,.084,.012).rotation.x=-a
        panel(rim,carbon,.232*side,Math.sin(a)*.18,Math.cos(a)*.18,.044,.059,.258,0).rotation.x=-a
      }
      fuse(rim,false)
      wheels.push(pivot);
      yield
    }
  }
  return { root, wheels, start, heading };
}

export function createComplex(scene: THREE.Object3D, mobile = false) {
  return completeAssembly(complexAssembly(scene,mobile))
}

// The replicated fleet supplies every parked vehicle. Only standalone
// complexes need the three decorative ATVs inside their garage.
export function* complexAssembly(scene: THREE.Object3D, mobile = false, garage = true) {
  const architecture = new THREE.Group();
  architecture.name = 'Cloudbreak Works · original modular complex';
  scene.add(architecture);
  const batch = new BoxBatch(architecture);
  const solids: Solid[] = [];
  const floors: Floor[] = [];

  const concreteGrain = surface('concrete');
  yield
  const steelGrain = surface('steel');
  yield
  const treadGrain = surface('tread');
  yield
  const concrete = finish(0xb4aa94, 0.89, 0, concreteGrain);
  const paleConcrete = finish(0xcec3a8, 0.86, 0, concreteGrain);
  const baseConcrete = finish(0x5f6662, 0.94, 0, concreteGrain);
  const dirt = finish(0x716f63, 0.98, 0, concreteGrain);
  const navy=metal(nickel),deepNavy=metal(carbon),teal=finish(0x536171,.43,.51,steelGrain),edging=metal(Ti);
  const track = finish(0x464d4d, 0.84, 0.19, treadGrain);
  const brass = metal(Au);
  const yellow = finish(0xf1b75a, 0.69, 0.1);
  const paintWhite = finish(0xe7d8b6, 0.91);
  const inset = finish(0x111f24, 0.93);
  const glass = finish(0x326274, 0.22, 0.24);
  glass.emissive.setHex(0x102c39);
  const field = finish(0x6b867b, 0.57, 0.36, steelGrain);
  const lamp = glow(0xffcd8b, 1.35);
  const cool = glow(0x8ee4c8, 0.85);
  const redMark = glow(0xfb7251, 0.85);

  const box = batch.box.bind(batch);
  const beam = batch.beam.bind(batch);
  const collide = (x: number, z: number, w: number, d: number, minY: number, maxY: number) => {
    solids.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY, maxY });
  };
  const wall = (material: THREE.Material, x: number, base: number, z: number, w: number, h: number, d: number) => {
    box(material, x, base + h / 2, z, w, h, d);
    collide(x, z, w, d, base, base + h);
  };
  const nightLights: Array<{ light: THREE.PointLight; day: number; night: number }> = [];
  function light(x: number, y: number, z: number, color: number, day: number, night: number, distance: number) {
    const fixture = new THREE.PointLight(color, day, distance, 2);
    fixture.position.set(x, y, z);
    architecture.add(fixture);
    nightLights.push({ light: fixture, day, night });
  }
  function edgeMark(x: number, y: number, z: number, length: number, across = false) {
    box(yellow, x, y, z, across ? length : 0.21, 0.018, across ? 0.21 : length, 0, 0, 0, false);
  }
  function rail(a: THREE.Vector3, b: THREE.Vector3, collision = false) {
    const length = a.distanceTo(b);
    const sections = Math.ceil(length / 3.2);
    const height = p(0, 1.03, 0);
    beam(brass, a.clone().add(height), b.clone().add(height), 0.12);
    beam(edging, a.clone().add(p(0, 0.50, 0)), b.clone().add(p(0, 0.50, 0)), 0.07);
    for (let i = 0; i <= sections; i++) {
      const at = a.clone().lerp(b, i / sections);
      box(navy, at.x, at.y + 0.52, at.z, 0.14, 1.10, 0.14);
    }
    if (collision) {
      for (let i = 0; i < sections; i++) {
        const start = a.clone().lerp(b, i / sections);
        const end = a.clone().lerp(b, (i + 1) / sections);
        collide((start.x + end.x) / 2, (start.z + end.z) / 2, Math.max(0.2, Math.abs(start.x - end.x)), Math.max(0.2, Math.abs(start.z - end.z)), Math.min(start.y, end.y), Math.max(start.y, end.y) + 1.04);
      }
    }
  }

  // The front apron and roads frame the composition with stripes and warm guide lights.
  if (!mobile) {
  box(dirt, -2, -0.07, 10, 105, 0.18, 52, 0, 0, 0, false);
  box(baseConcrete, -21, 0.044, 10, 61, 0.07, 20, 0, 0, 0, false);
  box(baseConcrete, 26, 0.047, 10, 37, 0.07, 16, 0, 0, 0, false);
  box(track, -1, 0.046, 24, 101, 0.07, 8.3, 0, 0, 0, false);
  for (let x = -50; x <= 50; x += 5.5) {
    box(paintWhite, x, 0.093, 24, 2.65, 0.02, 0.13, 0, 0, 0, false);
    for (const laneZ of [19.9, 28.1]) {
      box(inset, x, 0.075, laneZ, 0.8, 0.12, 0.5);
      box(lamp, x, 0.144, laneZ, 0.62, 0.04, 0.26, 0, 0, 0, false);
    }
  }
  for (const z of [19.6, 28.4]) edgeMark(0, 0.093, z, 102, true);
  // Storytelling props at the front of the building.
  for (const x of [-50, -5.4, 16.5, 46]) {
    box(deepNavy, x, 0.56, 15.5, 0.4, 1.12, 0.4);
    box(yellow, x, 1.18, 15.5, 0.47, 0.21, 0.47);
    box(edging, x, 0.08, 15.5, 0.7, 0.16, 0.7);
  }
  for (let i = 0; i < 6; i++) {
    box(navy, 8 + 1.4 * i, 0.39, 31.4, 0.51, 0.78, 0.46);
    box(yellow, 8 + 1.4 * i, 0.70, 31.4, 0.56, 0.15, 0.53);
  }
  label(architecture, 'BUILD YARD', 'MATERIALS STATION', 19, 1.2, 32.055, 5.6, 1.45);
  box(deepNavy, 19, 0.63, 31.9, 5.5, 1.3, 0.26);
  }
  wall(concrete, -47.4, 0, -0.5, 1.2, 7.48, 30);
  wall(concrete, -25.5, 0, -15.6, 45.0, 7.48, 1.15);
  wall(baseConcrete, -1.5, 0, -9.7, 1.2, 7.5, 12.3);
  box(deepNavy, -24.1, 0.09, -1.7, 46.5, 0.15, 28.2, 0, 0, 0, false);
  box(concrete, -23.8, 7.03, -1.75, 48.8, 0.94, 29.4);
  box(teal, -23.8, 7.39, 13.12, 49.0, 0.37, 0.54);
  box(navy, -23.8, 6.61, 12.90, 49.0, 0.38, 0.58);
  box(lamp, -23.8, 6.32, 12.86, 46.8, 0.075, 0.13, 0, 0, 0, false);
  floors.push(upperDeck);
  box(concrete, 3.3, 7.03, -1.75, 9.8, 0.94, 29.4);
  box(navy, 3.0, 7.28, 13.1, 9.8, 0.28, 0.31);
  rail(p(-48, 7.50, 12.7), p(-1.65, 7.50, 12.7), true);
  rail(p(4.65, 7.50, 12.7), p(7.9, 7.50, 12.7), true);
  rail(p(-48, 7.50, -16.4), p(-48, 7.50, 12.7), true);
  rail(p(-48, 7.50, -16.38), p(8.0, 7.50, -16.38), true);
  rail(p(7.95, 7.50, -16.4), p(7.95, 7.50, -11.0), true);
  rail(p(7.95, 7.50, -5.0), p(7.95, 7.50, 12.7), true);

  // Outboard garage wall with paired intake grilles and a high clerestory.
  for(let j=0;j<5;j++){
    const z=-12.1+j*5.73;
    box(deepNavy,-48.05,3.84,z,.16,6.32,5.36);
    box(teal,-48.18,2.58,z,.15,3.52,5.06);
    for(let k=0;k<4;k++)box(inset,-48.29,1.76+k*.51,z,.11,.19,4.25);
    box(glass,-48.18,5.63,z,.2,1.72,4.86);
    box(edging,-48.32,5.61,z,.17,1.83,.13);
    box(cool,-48.3,6.48,z,.12,.073,4.66,0,0,0,false);
  }
  // Three recognizable garage bays, each with overhead fixtures and tool walls.
  for (const [index, x] of [-39, -25.2, -11.4].entries()) {
    const bay = '0' + (index + 1);
    for (const colX of [x - 6.75, x + 6.5]) {
      wall(navy, colX, 0, 12.4, 0.72, 6.8, 1.19);
      box(edging, colX, 4.12, 13.05, 0.66, 4.25, 0.12);
      box(yellow, colX, 1.07, 13.17, 0.78, 1.46, 0.15);
      for (let j = 0; j < 4; j++) box(deepNavy, colX, 0.63 + j * 0.29, 13.26, 0.68, 0.13, 0.045, 0, 0, 0.24, false);
      box(concrete, colX, 0.33, 12.39, 1.23, 0.66, 1.52);
    }
    for(const side of [-1,1]){
      beam(navy,p(x+side*6.5,4.41,12.88),p(x+side*4.66,6.1,12.88),.3,.4);
      box(mobile?cool:lamp,x+side*6.52,3.55,13.15,.18,2.4,.08,0,0,0,false);
    }
    box(teal, x, 6.14, 12.3, 12.5, 0.47, 0.94);
    box(edging, x, 6.42, -1.4, 0.34, 0.51, 27.9);
    for (const z of [-11, -2, 8.0]) {
      box(deepNavy, x, 6.36, z, 5.5, 0.31, 0.74);
      box(lamp, x, 6.19, z, 5.1, 0.13, 0.54, 0, 0, 0, false);
      for (const offset of [-4.1, 4.1]) box(teal, x + offset, 6.48, z, 0.24, 0.48, 4.25);
    }
    label(architecture, 'BAY ' + bay, 'ATV / DEPLOY', x, 6.99, 13.42, 6.0, 1.31, '#ecd5a7', '#1a3537');
    label(architecture, 'ATV ' + bay, 'SERVICE AND CHARGE', x, 3.55, -14.97, 6.4, 1.4);
    box(baseConcrete, x, 0.17, 1.5, 7.6, 0.05, 17.6, 0, 0, 0, false);
    for (const offset of [-3.76, 3.76]) edgeMark(x + offset, 0.205, 1.5, 17.4);
    for (const offset of [-2.5, 2.5]) {
      box(deepNavy, x + offset, 0.78, -13.55, 2.15, 1.56, 1.95);
      box(brass, x + offset, 1.62, -13.55, 2.23, 0.12, 2.05);
      for (let j = 0; j < 3; j++) {
        box(teal, x + offset, 0.5 + j * 0.36, -12.54, 2, 0.29, 0.055);
        box(edging, x + offset, 0.54 + j * 0.36, -12.50, 0.65, 0.045, 0.050);
      }
    }
    light(x, 5.15, 6.1, 0xffd9a5, 135, 182, 17);
  }

  yield
  // Lower utility shutters and front stair from the apron onto the upper deck.
  wall(navy, 8.45, 0, -1.9, 12.2, 7.35, 6.8);
  box(inset, 8.45, 3.32, 1.58, 8.6, 6.31, 0.22);
  for (let i = 0; i < 12; i++) {
    const y = 0.38 + i * 0.51;
    box(i % 3 === 0 ? edging : teal, 8.45, y, 1.73, 8.03, 0.42, 0.24);
  }
  for (const x of [4.3, 12.61]) {
    box(paleConcrete, x, 3.2, 1.97, 0.54, 6.53, 0.51);
    box(yellow, x, 0.89, 2.24, 0.38, 1.67, 0.09);
  }
  box(concrete, 8.48, 6.68, 1.98, 8.83, 0.53, 0.70);
  label(architecture, 'SERVICE', 'CENTRAL SHUTTER', 8.4, 6.77, 2.34, 5.4, 1.11);
  const stairMinZ = stairs.minZ;
  const stairMaxZ = stairs.maxZ;
  const stepWidth = 5.45;
  for (let i = 0; i < 25; i++) {
    const progress = i / 25;
    const z = THREE.MathUtils.lerp(stairMaxZ, stairMinZ, progress);
    const y = (i + 1) * 7.5 / 25;
    box(navy, 1.48, y - 0.13, z - 0.24, stepWidth, 0.26, 0.57);
    box(edging, 1.48, y, z + 0.012, stepWidth, 0.045, 0.075);
    if (i % 4 === 0) box(lamp, -0.91, y + 0.015, z + 0.055, 0.28, 0.07, 0.10, 0, 0, 0, false);
  }
  floors.push(stairs);
  for (const x of [-1.3, 4.25]) {
    beam(navy, p(x, -0.06, stairMaxZ), p(x, 7.18, stairMinZ), 0.37, 0.4);
    rail(p(x, 7.50, stairMinZ), p(x, 0.0, stairMaxZ), true);
  }
  label(architecture, 'UPPER DECK', 'STAIRS TO THE CONSOLE', 9.4, 2.4, 15.65, 5.4, 1.2);
  box(deepNavy, 9.4, 1.35, 15.6, 0.24, 2.73, 0.24);

  // The upper level is open at the front and dressed as a workshop and lookout.
  box(navy, -28, 8.3, 12.6, 13.8, 2.78, 0.12);
  label(architecture, mobile?'CARRIER 02':'CLOUDBREAK', mobile?'MOBILE TERRAIN WORKS':'HIGH VALLEY TERRAIN WORKS', -28, 8.52, 12.684, 13.4, 2.52, '#f5d59f', '#204045');
  wall(navy, -30.0, 7.5, -12.4, 33.5, 4.12, 6.8);
  box(edging, -30, 11.75, -12.4, 35.4, 0.47, 7.75);
  box(yellow, -30, 11.91, -8.33, 34.0, 0.13, 0.18);
  for (let i = 0; i < 9; i++) {
    const x = -44.9 + i * 3.70;
    box(inset, x, 9.78, -8.94, 3.55, 2.48, 0.16);
    box(glass, x, 9.83, -8.84, 3.29, 2.22, 0.07);
    box(teal, x, 9.85, -8.76, 0.06, 2.27, 0.06);
    box(edging, x, 8.72, -8.77, 3.28, 0.11, 0.08);
    if (i % 3 === 0) box(cool, x, 9.0, -8.73, 2.8, 0.06, 0.04, 0, 0, 0, false);
  }
  // Braces, roof fittings and painted set dressing sell the scale without blocking the route.
  for (const x of [-43, -35, -23, -12]) {
    box(teal, x, 12.19, -12.36, 2.65, 0.72, 3.06);
    for (let i = 0; i < 5; i++) box(inset, x - 1.0 + i * 0.5, 12.59, -12.36, 0.24, 0.13, 2.21, 0, 0, 0, false);
    beam(edging, p(x, 7.50, 11.86), p(x, 6.08, 9.8), 0.16);
  }
  for (const x of [-41.8, -10.1]) {
    box(navy, x, 8.12, 5.3, 2.27, 1.24, 0.94);
    box(brass, x, 8.77, 5.3, 2.36, 0.11, 1.07);
    box(yellow, x, 8.33, 5.79, 0.88, 0.14, 0.07);
  }
  for (let i = 0; i < 4; i++) {
    box(track, -41.3, 8.0 + i * 0.6, -16.4, 0.96, 0.14, 0.18);
  }

  // The truss deliberately rises from the center of the sketch to the right tower.
  const bridgeStart = bridge.minX;
  const bridgeEnd = bridge.maxX;
  const bridgeY = (x: number) => THREE.MathUtils.lerp(7.50, 10.0, (x - bridgeStart) / (bridgeEnd - bridgeStart));
  const bridgeZ = -8;
  const bridgeSpan = 6.0;
  const slope = Math.atan2(2.5, bridgeEnd - bridgeStart);
  box(track, 16, 8.50, bridgeZ, 16.20, 0.49, bridgeSpan, 0, 0, slope);
  floors.push(bridge);
  for (const z of [-11, -5]) {
    rail(p(bridgeStart, bridgeY(bridgeStart), z), p(bridgeEnd, bridgeY(bridgeEnd), z), true);
    beam(navy, p(bridgeStart, 6.1, z), p(bridgeEnd, 8.5, z), 0.28);
    beam(edging, p(bridgeStart, 7.30, z), p(bridgeEnd, 9.80, z), 0.29);
    for (let i = 0; i < 5; i++) {
      const a = bridgeStart + 3.2 * i;
      const b = a + 3.2;
      beam(teal, p(a, bridgeY(a) - 1.44, z), p(b, bridgeY(b) + 0.01, z), 0.16);
      beam(teal, p(a, bridgeY(a), z), p(b, bridgeY(b) - 1.42, z), 0.16);
      box(lamp, a + 0.25, bridgeY(a) + 0.1, z + (z < -8 ? 0.17 : -0.17), 0.25, 0.11, 0.11, 0, 0, 0, false);
    }
  }
  for (const [x, z] of [[10.0, -10.1], [22.6, -5.9]]) {
    const top = bridgeY(x) - 0.58;
    wall(teal, x, 0, z, 1.35, top, 1.35);
    box(concrete, x, 0.24, z, 2.24, 0.48, 2.24);
    beam(teal, p(x, 3.5, z), p(x + 4.0, bridgeY(x + 4) - 1.0, z), 0.24);
  }

  yield
  // Right tower tiers. An accessible apron wraps in front of the enclosed pedestal.
  wall(concrete, 31.75, 0, -10.43, 28, 5.4, 23.6);
  box(baseConcrete, 31.75, 1.18, -10.43, 29.9, 0.47, 25.45);
  box(navy, 31.75, 5.28, -10.43, 29.25, 0.69, 24.9);
  wall(concrete, 33.65, 5.4, -11.02, 19.7, 4.4, 20.3);
  box(teal, 32, 8.38, -0.78, 22.4, 1.0, 0.2);
  box(concrete, 34, 9.75, -10, 20.2, 0.50, 20);
  floors.push(tower);
  wall(navy, 34.5, 10, -13.4, 14.6, 3.07, 11.00);
  box(teal, 34.5, 13.08, -13.4, 15.8, 0.42, 11.7);
  box(yellow, 34.5, 13.31, -7.49, 15.95, 0.17, 0.17);
  rail(p(24, 10, 0.04), p(44.04, 10, 0.04), true);
  rail(p(44.02, 10, 0.04), p(44.02, 10, -13), true);
  rail(p(24.06, 10, -4.96), p(24.06, 10, 0.03), true);
  for (const x of [21.8, 30.9, 40.1]) {
    box(inset, x, 2.76, 1.47, 7.35, 4.12, 0.30);
    box(deepNavy, x, 2.69, 1.65, 6.9, 3.83, 0.14);
    box(edging, x, 4.61, 1.75, 6.8, 0.17, 0.14);
    box(brass, x + 2.56, 2.52, 1.77, 0.16, 1.1, 0.16);
    for (let j = 0; j < 4; j++) {
      box(teal, x - 2.52, 1.39 + j * 0.42, 1.77, 1.32, 0.16, 0.071);
      box(cool, x + 2.2, 3.39 + j * 0.156, 1.76, 0.35, 0.055, 0.05, 0, 0, 0, false);
    }
  }
  boltBadge(architecture, 21.8, 2.75, 1.76, 2.3, 2.45);
  boltBadge(architecture, 40.1, 2.75, 1.76, 2.3, 2.45);
  label(architecture, 'POWER', 'TERRAIN ARRAY', 30.9, 2.81, 1.754, 5.5, 1.55, '#f2c384', '#142b31');
  label(architecture, mobile?'CLOUDBREAK MOBILE':'CLOUDBREAK STATION', mobile?'BRIDGE / 02':'TOWER / 01', 32.2, 8.38, -0.643, 16.6, 1.18, '#eec48e', '#294a4d');
  for (const x of [18.7, 44.4]) {
    beam(navy, p(x, 1.7, 1.64), p(x + (x < 30 ? 7 : -7), 12.15, -2.2), 0.43);
    beam(edging, p(x, 1.7, -0.03), p(x + (x < 30 ? 7 : -7), 12.15, -4.0), 0.39);
    for (let j = 1; j <= 6; j++) {
      const t = j / 7;
      const xCross = x + (x < 30 ? 7 : -7) * t;
      beam(teal, p(xCross, 1.7 + t * 10.45, 1.63 - t * 3.81), p(xCross + (x < 30 ? 1.2 : -1.2), 2.95 + t * 10.45, 0.03 - t * 3.97), 0.20);
    }
    box(lamp, x + (x < 30 ? 4 : -4), 9.65, -0.25, 0.66, 0.19, 0.22, 0, 0, 0, false);
  }
  for (const x of [25.6, 38.9]) {
    light(x, 6.1, 3.4, 0xffb75e, 25, 140, 17);
    box(deepNavy, x, 5.12, 2.12, 1.3, 0.40, 0.6);
    box(lamp, x, 5.12, 2.44, 0.98, 0.19, 0.12, 0, 0, 0, false);
  }

  // Wraparound bridge glazing and a cantilevered sunshade.
  for(let i=0;i<6;i++){
    const x=28.65+i*2.34;
    box(inset,x,11.67,-7.83,2.31,1.98,.17);
    box(glass,x,11.67,-7.71,2.09,1.71,.1);
    box(cool,x,12.35,-7.64,1.93,.055,.05,0,0,0,false);
    box(edging,x,10.72,-7.58,2.24,.11,.39);
  }
  for(const side of [-1,1])for(let i=0;i<4;i++){
    const x=34.5+side*7.36,z=-17.22+i*2.56;
    box(inset,x,11.67,z,.16,1.97,2.48);
    box(glass,x+side*.11,11.68,z,.09,1.72,2.24);
    box(edging,x+side*.21,10.73,z,.42,.13,2.42);
  }
  box(deepNavy,34.5,12.86,-7.13,15.6,.22,1.86);
  box(mobile?cool:lamp,34.5,12.82,-6.17,15.1,.065,.09,0,0,0,false);
  // Rooftop relay mast with contrasting day marks and a night beacon.
  const mast=mobile?-43:-29;
  box(deepNavy,mast,12.36,-14,1.95,.8,1.86);
  for(let i=0;i<6;i++)box(i%2?paintWhite:brass,mast,13.36+i*1.26,-14,.29,1.26,.29);
  for(const side of [-1,1]){
    beam(edging,p(mast+side*3,12,-14),p(mast,16,-14),.105);
    box(teal,mast+side*.89,17.2,-14,1.8,.13,.17);
    box(paintWhite,mast+side*1.76,17.6,-14,.16,1.48,.19);
  }
  box(redMark,mast,20.47,-14,.39,.44,.39,0,0,0,false);
  // Console screens and antenna visually mark the interaction.
  const consolePoint = p(26.4, 10, -6.15);
  const consoleCamera = p(33, 17.8, 3.5);
  box(deepNavy, consolePoint.x, 10.33, -7.72, 2.01, 0.66, 1.12);
  box(teal, consolePoint.x, 10.85, -7.72, 2.20, 0.43, 1.18, -0.28);
  box(inset, consolePoint.x - 0.22, 11.01, -7.62, 1.56, 0.12, 0.75, -0.28);
  box(cool, consolePoint.x - 0.22, 11.084, -7.62, 1.46, 0.027, 0.67, -0.28, 0, 0, false);
  box(lamp, consolePoint.x + 0.72, 11.04, -7.44, 0.18, 0.11, 0.22, 0, 0, 0, false);
  box(deepNavy, consolePoint.x - 2.0, 11.16, -7.78, 0.12, 2.3, 0.12);
  box(cool, consolePoint.x - 2.0, 12.34, -7.78, 0.21, 0.27, 0.21, 0, 0, 0, false);
  label(architecture, 'CONSOLE', 'TERRAIN ARRAY CONTROL', consolePoint.x - 0.12, 12.14, -7.74, 2.92, 0.83);
  light(27.0, 12.50, -4.0, 0x99eada, 18, 48, 9);
  // Small navigation lanterns on the approach and long sightlines.
  for (const [x, z] of [[-34, 31], [mobile?-13:4, 35], [mobile?48:38, 25], [mobile?-55:-45, 35]]) {
    box(baseConcrete, x, 0.19, z, 1.15, 0.38, 1.15);
    box(navy, x, 3.67, z, 0.21, 7.0, 0.24);
    box(edging, x + 0.91, 7.04, z, 2.2, 0.14, 0.17);
    box(deepNavy, x + 1.65, 6.97, z, 0.68, 0.24, 0.49);
    box(lamp, x + 1.65, 6.83, z, 0.49, 0.05, 0.31, 0, 0, 0, false);
  }
  batch.finish();

  yield
  // Fictional terrain shaping array. Broad rings, faceted nose and an unmistakably luminous core.
  const yaw = new THREE.Group();
  yaw.position.set(33.4, 13.22, -12.25);
  yaw.rotation.y = 1.37;
  architecture.add(yaw);
  const pitch = new THREE.Group();
  pitch.position.y = 3.15;
  pitch.scale.z = 1.62;
  pitch.rotation.x = 0.035;
  yaw.add(pitch);
  cylinder(architecture, deepNavy, p(33.4, 12.82, -12.25), p(33.4, 13.46, -12.25), 7.08, 6.8, 24);
  cylinder(yaw, brass, p(0, 0.05, 0), p(0, 0.35, 0), 6.77, 6.65, 24);
  cylinder(yaw, navy, p(0, 0.35, 0), p(0, 1.18, 0), 6.68, 5.2, 16);
  cylinder(yaw, deepNavy, p(0, 1.18, 0), p(0, 2.56, 1.0), 4.45, 3.32, 12);
  const supports = new BoxBatch(yaw);
  for (const side of [-1, 1]) {
    supports.box(navy, side * 2.68, 2.42, 0.51, 1.8, 3.83, 5.85, -0.13);
    supports.box(teal, side * 3.61, 2.77, 0.50, 0.18, 1.99, 4.54, -0.13);
    supports.box(yellow, side * 3.72, 3.42, -0.74, 0.085, 0.25, 1.87, -0.13);
    cylinder(yaw, edging, p(side * 2.88, 3.2, 0.45), p(side * 3.8, 3.2, 0.45), 1.14, 1.06, 12);
    cylinder(yaw, brass, p(side * 3.80, 3.2, 0.45), p(side * 3.85, 3.2, 0.45), 0.71, 0.70, 10);
    supports.box(cool, side * 4.15, 1.56, -1.6, 0.22, 0.15, 1.22, 0, 0, 0, false);
  }
  supports.finish();

  const coil = glow(0x6cf2ce, 0.45);
  const focal = glow(0xa5ffdd, 1.65);
  const plating = finish(0x527079, 0.54, 0.33, steelGrain);
  const flank = finish(0xa4aaa1, 0.42, 0.52);
  const cannonParts = new BoxBatch(pitch);
  const barrel = (material: THREE.Material, z1: number, z2: number, a: number, b = a, n = 12, x = 0, y = 0) => {
    return cylinder(pitch, material, p(x, y, z1), p(x, y, z2), a, b, n);
  };
  barrel(navy, 5.05, 1.9, 1.75, 2.74, 10);
  barrel(plating, 1.92, -5.2, 2.73, 2.25, 10);
  barrel(teal, -5.18, -9.0, 2.28, 1.63, 10);
  barrel(plating, -8.98, -34.6, 1.61, 1.12, 10);
  barrel(deepNavy, -34.43, -37.1, 1.14, 2.24, 8);
  barrel(edging, -36.92, -38.16, 2.27, 2.64, 8);
  barrel(inset, -38.17, -38.23, 2.53, 2.52, 8);
  barrel(focal, -38.23, -38.28, 0.72, 0.62, 10);
  for (const z of [-12.15, -26.75]) {
    const ringR = z > -15 ? 1.91 : 1.59;
    barrel(edging, z + 0.75, z - 0.77, ringR - 0.2, ringR - 0.2, 12);
    barrel(yellow, z + 0.49, z - 0.51, ringR, ringR, 12);
    barrel(coil, z + 0.13, z - 0.12, ringR + 0.033, ringR + 0.033, 12);
    for (let j = 0; j < 8; j++) {
      const angle = j * Math.PI / 4;
      cannonParts.box(navy, Math.sin(angle) * ringR, Math.cos(angle) * ringR, z,
        0.29, 0.17, 0.66, 0, 0, -angle);
    }
  }
  for (const side of [-1, 1]) {
    barrel(deepNavy, 2.57, -7.69, 0.49, 0.39, 8, side * 2.05, 0.80);
    barrel(flank, 0.95, -6.74, 0.17, 0.15, 8, side * 2.47, 0.72);
    barrel(teal, -7.64, -24.93, 0.19, 0.13, 8, side * 1.36, -0.27);
    cannonParts.box(yellow, side * 2.36, 0.12, -1.1, 0.14, 0.41, 4.31);
    cannonParts.box(edging, side * 1.69, 1.10, -5.4, 0.22, 0.21, 4.89);
    for (let j = 0; j < 5; j++) {
      cannonParts.box(coil, side * 2.56, -0.09, 0.62 - 0.59 * j, 0.075, 0.12, 0.20, 0, 0, 0, false);
    }
    for (let i = 0; i < 7; i++) {
      cannonParts.box(inset, side * 2.01, 1.22, -0.98 + i * 0.49, 0.16, 0.48, 0.18, 0.37);
    }
  }
  for (let j = 0; j < 8; j++) {
    const angle = j * Math.PI / 4;
    const x = Math.sin(angle);
    const y = Math.cos(angle);
    cannonParts.box(coil, x * 1.9, y * 1.9, -38.245, 0.54, 0.12, 0.04, 0, 0, -angle, false);
    cannonParts.box(deepNavy, x * 2.42, y * 2.42, -37.76, 0.56, 0.18, 0.72, 0, 0, -angle);
  }
  cannonParts.box(redMark, 0, 2.8, -2.3, 0.22, 0.22, 0.22, 0, 0, 0, false);
  cannonParts.finish();
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -38.52);
  pitch.add(muzzle);

  const vehicles = garage ? [
    createVehicle(architecture, -39, 4.0, 0xce6137, 0xf1aa55),
    createVehicle(architecture, -25.2, 4.0, 0x388d7b, 0x9bcf9b),
    createVehicle(architecture, -11.4, 4.0, 0x758ea0, 0xd9c35f),
  ] : [];

  function setCharge(amount: number) {
    const level = clamp(amount, 0, 1);
    coil.emissiveIntensity = 0.40 + level * 2.8;
    focal.emissiveIntensity = 1.45 + level * 5.0;
  }

  function setNight(amount: number) {
    const level = clamp(amount, 0, 1);
    lamp.emissiveIntensity = 1.28 + level * 1.1;
    cool.emissiveIntensity = 0.89 + level * 0.7;
    for (const { light: fixture, day, night } of nightLights) fixture.intensity = THREE.MathUtils.lerp(day, night, level);
  }
  return { architecture, solids, floors, vehicles, consolePoint, consoleCamera, yaw, pitch, muzzle, setCharge, setNight };
}
