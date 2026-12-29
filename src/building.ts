import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {metal,carbon,Ti,Au,nickel} from './forge'
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Piece = 'ramp' | 'lookout' | 'lamp';
type Footprint = { x: number; z: number };
type Placement = {
  piece: Piece;
  x: number;
  y: number;
  z: number;
  quarter: number;
  view: THREE.Group;
};
type Edit = { item: Placement; addition: boolean };

const size: Record<Piece, Footprint> = {
  ramp: { x: 1.65, z: 2.45 },
  lookout: { x: 2.2, z: 2.78 },
  lamp: { x: .63, z: .63 },
};
const yards = [
  { minX: 35, maxX: 63, minZ: 20, maxZ: 45 },
  { minX: -60, maxX: -38, minZ: 25, maxZ: 45 },
];
const limit = 24;
const maxDistance = 45;
const deckHeight = 1.36;
const rampHeight = 1.36;
const nominalHalfRamp = 2.22;

function buildModels() {
  const slate=metal(nickel),dark=metal(carbon),mint=metal(Ti);
  const rubber = new THREE.MeshStandardMaterial({ color: '#171e23', roughness: .91 });
  const brass=metal(Au);
  const warm = new THREE.MeshStandardMaterial({
    color: '#ffdc9d', emissive: '#ffad52', emissiveIntensity: 1.2, roughness: .25,
  });

  function box(group: THREE.Group, material: THREE.Material, w: number, h: number, l: number, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w,h,l,1,Math.min(.048,w*.22,h*.22,l*.22)), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  function bevel(group: THREE.Group, material: THREE.Material, radius1: number, radius2: number, h: number, y: number) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius1, radius2, h, 24), material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  }

  // Bake procedural details into one mesh per material to bound draw calls as pieces accumulate.
  function batched(source: THREE.Group) {
    const output = new THREE.Group();
    const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const child of source.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const material = child.material as THREE.Material;
      const original = child.geometry as THREE.BufferGeometry;
      const geometry = original.index ? original.toNonIndexed() : original.clone();
      child.updateMatrix();
      geometry.applyMatrix4(child.matrix);
      let bin = bins.get(material);
      if (!bin) {
        bin = [];
        bins.set(material, bin);
      }
      bin.push(geometry);
      original.dispose();
    }
    for (const [material, geometries] of bins) {
      const geometry = mergeGeometries(geometries);
      geometries.forEach(detail => detail.dispose());
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = material !== warm;
      mesh.receiveShadow = true;
      output.add(mesh);
    }
    return output;
  }

  const ramp = new THREE.Group();
  const rampAngle = -Math.atan2(rampHeight, nominalHalfRamp * 2);
  const rampSlant = Math.hypot(rampHeight, nominalHalfRamp * 2);
  box(ramp, slate, 3.05, .14, rampSlant, 0, rampHeight / 2 - .06, 0).rotation.x = rampAngle;
  for (const x of [-1.44, 1.44]) {
    box(ramp, mint, .15, .19, rampSlant, x, rampHeight / 2 + .02, 0).rotation.x = rampAngle;
    box(ramp, dark, .17, 1.21, .17, x, .61, 1.98);
    box(ramp, dark, .15, .59, .15, x, .3, -.04);
    box(ramp, rubber, .3, .08, .47, x, .044, 1.98);
    box(ramp, rubber, .32, .07, .42, x, .039, -2.06);
    box(ramp, brass, .17, .19, .27, x, 1.27, 2.08);
  }
  for (let index = 0; index < 13; index++) {
    const z = -2.06 + index * .321;
    const y = rampHeight * (z + nominalHalfRamp) / (nominalHalfRamp * 2);
    box(ramp, index % 6 === 0 ? brass : dark, index % 6 === 0 ? 2.75 : 2.55, .025, .064, 0, y + .029, z);
  }
  box(ramp, mint, 2.75, .1, .25, 0, 1.304, 2.12);

  const lookout = new THREE.Group();
  box(lookout, slate, 4.14, .21, 3.07, 0, deckHeight - .105, -.28);
  for (const x of [-1.88, 1.88]) {
    for (const z of [-1.69, 1.05]) {
      box(lookout, dark, .21, 1.29, .21, x, .65, z);
      box(lookout, mint, .31, .16, .31, x, 1.11, z);
      box(lookout, rubber, .39, .06, .4, x, .04, z);
      box(lookout, mint, .12, .94, .12, x, deckHeight + .45, z);
      box(lookout, brass, .17, .07, .17, x, deckHeight + .94, z);
    }
    box(lookout, mint, .12, .11, 2.9, x, 2.2, -.31);
    box(lookout, slate, .08, .06, 2.9, x, 1.82, -.31);
  }
  box(lookout, mint, 4, .11, .12, 0, 2.2, -1.69);
  box(lookout, slate, 4, .06, .09, 0, 1.82, -1.69);
  for (let index = 0; index < 4; index++) {
    const y = (4 - index) * deckHeight / 5;
    const z = 1.35 + index * .346;
    box(lookout, slate, 1.53, y, .36, 0, y / 2, z);
    box(lookout, brass, 1.53, .03, .065, 0, y + .015, z + .13);
  }
  for (let slat = 0; slat < 10; slat++) {
    box(lookout, dark, 3.34, .018, .025, 0, deckHeight + .01, -1.42 + slat * .235);
  }
  box(lookout, brass, 2.65, .05, .12, 0, deckHeight, -1.64);

  for(const side of [-1,1]){
    box(lookout,dark,.11,.12,2.84,side*1.88,.61,-.32).rotation.x=side*.31;
    box(ramp,dark,.105,.12,2.29,side*1.44,.53,.95).rotation.x=.43;
    box(lookout,brass,.58,.045,.11,side*1.32,deckHeight+.018,1.07);
  }
  const lamp = new THREE.Group();
  bevel(lamp, dark, .49, .58, .17, .085);
  bevel(lamp, slate, .27, .34, .28, .26);
  bevel(lamp, mint, .095, .14, 2.19, 1.37);
  bevel(lamp, brass, .175, .175, .12, .58);
  bevel(lamp, dark, .31, .2, .13, 2.49);
  bevel(lamp, warm, .38, .29, .23, 2.65);
  bevel(lamp, mint, .25, .52, .24, 2.88);
  bevel(lamp, brass, .19, .28, .11, 3.01);
  for(let i=0;i<4;i++){
    const angle=i*Math.PI/2;
    box(lamp,dark,.048,.34,.048,.34*Math.cos(angle),2.66,.34*Math.sin(angle));
  }
  return { ramp: batched(ramp), lookout: batched(lookout), lamp: batched(lamp) };
}

function footprint(piece: Piece, rotation: number) {
  const area = size[piece];
  return rotation % 2 === 0 ? area : { x: area.z, z: area.x };
}

export function createBuilding(scene: THREE.Scene, heightAt: (x: number, z: number) => number) {
  const root = new THREE.Group();
  root.name = 'Builder yard props';
  scene.add(root);
  const ghosts = new THREE.Group();
  ghosts.name = 'Build preview';
  root.add(ghosts);

  const models = buildModels();
  const previewMaterial = new THREE.MeshBasicMaterial({
    color: '#7df2bf', transparent: true, opacity: .44, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false,
  });
  const previewOutline = new THREE.LineBasicMaterial({ color: '#b6ffdd', transparent: true, opacity: .84 });
  const previews = {} as Record<Piece, THREE.Group>;
  for (const piece of ['ramp', 'lookout', 'lamp'] as const) {
    const model = models[piece].clone(true);
    model.traverse(object => {
      if (object instanceof THREE.Mesh) object.material = previewMaterial;
      object.castShadow = false;
      object.receiveShadow = false;
    });
    const { x, z } = size[piece];
    const outline = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-x, .053, -z), new THREE.Vector3(-x, .053, z),
      new THREE.Vector3(x, .053, z), new THREE.Vector3(x, .053, -z),
    ]);
    // The Gelatin line-list pass and both Three paths share the four edges.
    outline.setIndex([0, 1, 1, 2, 2, 3, 3, 0]);
    model.add(new THREE.LineSegments(outline, previewOutline));
    model.visible = false;
    ghosts.add(model);
    previews[piece] = model;
  }

  const ray = new THREE.Raycaster();
  ray.far = maxDistance;
  const center = new THREE.Vector2(0, 0);
  const hit = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const placed: Placement[] = [];
  const history: Edit[] = [];
  let piece: Piece = 'ramp';
  let quarter = 0;
  let candidate: { x: number; y: number; z: number } | undefined;
  let selectedTarget: Placement | undefined;
  let enabled = false;
  let camera: THREE.Camera | undefined;
  let player: THREE.Vector3 | undefined;

  function groundTarget() {
    if (ray.ray.direction.y >= -.025) return null;
    let below = .48;
    let above = ray.far;
    for (let distance = .48; distance <= ray.far; distance += .66) {
      ray.ray.at(distance, probe);
      if (probe.y <= heightAt(probe.x, probe.z)) {
        above = distance;
        break;
      }
      below = distance;
    }
    if (above === ray.far) return null;
    for (let step = 0; step < 8; step++) {
      const d = (above + below) / 2;
      ray.ray.at(d, probe);
      if (probe.y <= heightAt(probe.x, probe.z)) above = d;
      else below = d;
    }
    return ray.ray.at(above, hit);
  }

  function aimAtPlaced(point: THREE.Vector3 | null) {
    if (placed.length === 0) return undefined;
    const maxHit = point ? ray.ray.origin.distanceTo(point) + .35 : ray.far;
    const intersections = ray.intersectObjects(placed.map(item => item.view), true);
    for (const intersection of intersections) {
      if (intersection.distance > maxHit) break;
      let parent: THREE.Object3D | null = intersection.object;
      while (parent && parent.parent !== root) parent = parent.parent;
      const found = placed.find(item => item.view === parent);
      if (found) return found;
    }
    return undefined;
  }

  function update(activeCamera: THREE.Camera, buildEnabled: boolean, playerPosition: THREE.Vector3) {
    camera = activeCamera;
    player = playerPosition;
    enabled = buildEnabled;
    for (const preview of Object.values(previews)) preview.visible = false;
    candidate = undefined;
    selectedTarget = undefined;
    if (!enabled) return '';

    camera.updateMatrixWorld();
    ray.setFromCamera(center, camera);
    const point = groundTarget();
    selectedTarget = aimAtPlaced(point);
    if (!point) return selectedTarget ? 'Piece in view · remove to reclaim it' : 'Aim down at the ground in a build yard';

    const x = Math.round(point.x / 2) * 2;
    const z = Math.round(point.z / 2) * 2;
    const f = footprint(piece, quarter);
    const heights = [
      heightAt(x, z), heightAt(x - f.x, z - f.z), heightAt(x + f.x, z - f.z),
      heightAt(x - f.x, z + f.z), heightAt(x + f.x, z + f.z),
    ];
    const y = Math.max(...heights) + .016;
    const inYard = yards.some(yard => x - f.x >= yard.minX && x + f.x <= yard.maxX &&
      z - f.z >= yard.minZ && z + f.z <= yard.maxZ);
    const overlap = placed.some(item => {
      const used = footprint(item.piece, item.quarter);
      return Math.abs(item.x - x) < used.x + f.x + .08 && Math.abs(item.z - z) < used.z + f.z + .08;
    });
    const overlapsPlayer = Math.abs(player.x - x) < f.x + .6 && Math.abs(player.z - z) < f.z + .6;
    let message = '';
    if (selectedTarget) message = 'Piece in view · remove to reclaim it';
    else if (!inYard) message = 'Place pieces on the open ground in a build yard';
    else if (overlap) message = 'That spot is occupied';
    else if (overlapsPlayer) message = 'Step away from the placement square';
    else if (y - Math.min(...heights) > .55) message = 'Find a flatter spot';
    else if (placed.length >= limit) message = 'The build kit is full · remove a piece to continue';
    else candidate = { x, y, z };

    const preview = previews[piece];
    preview.visible = true;
    preview.position.set(x, y + .035, z);
    preview.rotation.y = quarter * Math.PI / 2;
    previewMaterial.color.set(candidate ? '#71e4bb' : '#ed7761');
    previewOutline.color.set(candidate ? '#ceffe3' : '#ff9987');
    return message || 'Ready to place';
  }

  function refresh() {
    if (camera && player) update(camera, enabled, player);
  }

  function remember(edit: Edit) {
    history.push(edit);
    if (history.length > 60) { const old=history.shift()!; if(!placed.includes(old.item)&&!history.some(e=>e.item===old.item))old.item.view.traverse(o=>o.dispose()); }
  }

  function place() {
    refresh();
    if (!enabled || !candidate) return false;
    const view = models[piece].clone(true);
    const item: Placement = { ...candidate, piece, quarter, view };
    view.position.set(item.x, item.y, item.z);
    view.rotation.y = item.quarter * Math.PI / 2;
    root.add(view);
    view.updateMatrixWorld(true);
    placed.push(item);
    remember({ item, addition: true });
    refresh();
    return true;
  }

  function remove() {
    refresh();
    if (!enabled || !selectedTarget) return false;
    const item = selectedTarget;
    root.remove(item.view);
    placed.splice(placed.indexOf(item), 1);
    remember({ item, addition: false });
    refresh();
    return true;
  }

  function undo() {
    if (!enabled) return false;
    const edit = history.pop();
    if (!edit) return false;
    if (edit.addition) {
      root.remove(edit.item.view);
      placed.splice(placed.indexOf(edit.item), 1);
    } else {
      root.add(edit.item.view);
      edit.item.view.updateMatrixWorld(true);
      placed.push(edit.item);
    }
    refresh();
    return true;
  }

  function floorAt(x: number, z: number, currentY: number) {
    // Navigation already resolves the ground at the actor's elevation.
    // Adding the uncut hillside here would eject walkers from tunnels.
    let surface = -Infinity;
    for (const item of placed) {
      const heading = item.quarter * Math.PI / 2;
      const sin = Math.sin(heading);
      const cos = Math.cos(heading);
      const dx = x - item.x;
      const dz = z - item.z;
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      let top = -Infinity;
      if (item.piece === 'ramp' && Math.abs(localX) < 1.48 && Math.abs(localZ) <= 2.28) {
        top = item.y + rampHeight * THREE.MathUtils.clamp((localZ + nominalHalfRamp) / (nominalHalfRamp * 2), 0, 1);
      }
      if (item.piece === 'lookout' && Math.abs(localX) < 2.07 && localZ >= -1.82 && localZ <= 1.25) {
        top = item.y + deckHeight;
      }
      if (item.piece === 'lookout' && Math.abs(localX) < .765 && localZ > 1.25 && localZ <= 2.574) {
        const stair = Math.max(0, Math.min(3, Math.ceil((localZ - 1.53) / .345)));
        top = item.y + (4 - stair) * deckHeight / 5;
      }
      if (top <= currentY + .43) surface = Math.max(surface, top);
    }
    return surface;
  }

  return {
    update, place, undo, remove, floorAt,
    intersects(x:number,z:number,r:number){
      return placed.some(o=>{
        const bounds=footprint(o.piece,o.quarter)
        return Math.abs(x-o.x)<=bounds.x+r&&Math.abs(z-o.z)<=bounds.z+r
      })
    },
    snapshot: () => placed.map(({piece,x,y,z,quarter}) => ({piece,x,y,z,quarter})),
    restore(items: Array<{piece:Piece;x:number;y:number;z:number;quarter:number}>) {
      for(const item of new Set([...placed,...history.map(e=>e.item)]))item.view.traverse(o=>o.dispose());
      for (const old of placed) root.remove(old.view);
      placed.length=0; history.length=0;
      for (const item of items.slice(0,limit)) {
        if (!(item.piece in models) || ![item.x,item.y,item.z,item.quarter].every(Number.isFinite)) continue;
        const view=models[item.piece].clone(true);view.position.set(item.x,item.y,item.z);view.rotation.y=item.quarter*Math.PI/2;
        root.add(view);placed.push({...item,view});
      }
    },
    count: () => placed.length,
    selected: () => piece,
    select(next: Piece) {
      piece = next;
      refresh();
    },
    rotate() {
      quarter = (quarter + 1) % 4;
      refresh();
    },
    clear() {
      for(const item of new Set([...placed,...history.map(e=>e.item)]))item.view.traverse(o=>o.dispose());
      for (const item of placed) root.remove(item.view);
      placed.length = 0;
      history.length = 0;
      candidate = undefined;
      selectedTarget = undefined;
      enabled = false;
      quarter = 0;
      for (const preview of Object.values(previews)) preview.visible = false;
    },
  };
}
