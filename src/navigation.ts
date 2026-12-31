import * as THREE from 'three';

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type Solid = Bounds & { minY: number; maxY: number };
type Floor = Bounds & { y: number; yEnd?: number; axis?: 'x' | 'z' };

export const arrival = new THREE.Vector3(4, 4.2, 77);

export function addOverlook(scene: THREE.Scene) {
  const group = new THREE.Group();
  const slab = new THREE.MeshStandardMaterial({ color: '#48585b', roughness: 0.83 });
  const steel = new THREE.MeshStandardMaterial({ color: '#223b40', roughness: 0.61, metalness: 0.35 });
  const paint = new THREE.MeshStandardMaterial({ color: '#d4a45d', roughness: 0.85 });
  const marker = new THREE.MeshStandardMaterial({ color: '#a9f9d2', emissive: '#6df3bf', emissiveIntensity: 0.9 });
  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    part.position.set(x, y, z);
    part.receiveShadow = true;
    group.add(part);
    return part;
  }
  box(18, 0.48, 7, 4, 3.96, 77, slab);
  box(18.14, 0.15, 0.18, 4, 4.14, 80.4, paint);
  for (const x of [-4, 4, 12]) {
    box(0.85, 4.05, 0.85, x, 2.02, 77.5, steel);
    box(1.5, 0.35, 1.35, x, 0.18, 77.5, slab);
  }
  const rise = 4.2;
  const length = 12;
  const deck = box(5.5, 0.26, Math.hypot(length, rise), 4, 2.01, 67.5, slab);
  const slope = -Math.atan2(rise, length);
  deck.rotation.x = slope;
  for (let i = 0; i <= 8; i++) {
    const z = 61.55 + i * 1.47;
    const y = (z - 61.5) * rise / length;
    box(5.44, 0.045, 0.09, 4, y + 0.025, z, paint).rotation.x = slope;
  }
  for (const x of [1.14, 6.86]) {
    for (let i = 0; i < 5; i++) {
      const z = 61.8 + i * 2.91;
      const y = (z - 61.5) * rise / length;
      box(0.11, 1, 0.11, x, y + 0.5, z, steel);
    }
    box(0.13, 0.13, Math.hypot(length, rise), x, 3.1, 67.5, steel).rotation.x = slope;
  }
  for (const x of [-3.8, 0.2, 7.8, 11.8]) {
    box(0.12, 1.05, 0.12, x, 4.72, 73.55, steel);
    box(0.23, 0.1, 0.21, x, 5.23, 73.55, marker);
  }
  box(5, 0.12, 0.1, -1.8, 5.1, 73.55, steel);
  box(5, 0.12, 0.1, 9.8, 5.1, 73.55, steel);
  scene.add(group);
  return {
    floors: [
      { minX: -5, maxX: 13, minZ: 73.5, maxZ: 80.5, y: 4.2 },
      { minX: 1.23, maxX: 6.77, minZ: 61.5, maxZ: 73.5, y: 0, yEnd: 4.2, axis: 'z' as const }
    ],
    solids: [
      { minX: -5, maxX: 1.15, minZ: 73.42, maxZ: 73.67, minY: 4.2, maxY: 5.3 },
      { minX: 6.85, maxX: 13, minZ: 73.42, maxZ: 73.67, minY: 4.2, maxY: 5.3 }
    ]
  };
}

export function createNavigation(
  groundHeight: (x: number, z: number,y:number) => number,
  placedHeight: (x: number, z: number, y: number) => number,
  floors: Floor[],
  solids: Solid[],
  movingBlocked: (x:number,y:number,z:number,width:number,height:number)=>boolean = () => false
) {
  const player = arrival.clone();
  let modular=(x:number,y:number,z:number,w:number,h:number,road=false)=>false
  let ceiling=(x:number,y:number,z:number)=>Infinity
  let away=false;
  let awaySurface=(x:number,y:number,z:number)=>-Infinity
  let awaySolid=(x:number,y:number,z:number,width:number,height:number)=>false
  let verticalVelocity = 0;
  type SpaceWalk=(x:number,z:number,vy:number,yaw:number,forward:number,right:number,fast:boolean,dt:number,jump:boolean)=>
    {x:number,y:number,z:number,vy:number,bootSurface?:unknown}|undefined
  let spaceWalk:SpaceWalk|undefined
  let grounded = true;
  let support = -Infinity;
  const radius = 0.34;

  function surface(x: number, z: number, y: number) {
    if(away)return Math.max(groundHeight(x,z,y),awaySurface(x,y,z));
    let level = Math.max(groundHeight(x,z,y), placedHeight(x, z, y));
    for (const floor of floors) {
      if (x < floor.minX - 0.05 || x > floor.maxX + 0.05 || z < floor.minZ - 0.05 || z > floor.maxZ + 0.05) continue;
      const progress = floor.axis === 'x'
        ? (x - floor.minX) / (floor.maxX - floor.minX)
        : (z - floor.minZ) / (floor.maxZ - floor.minZ);
      const height = floor.yEnd === undefined ? floor.y : THREE.MathUtils.lerp(floor.y, floor.yEnd, THREE.MathUtils.clamp(progress, 0, 1));
      if (height <= y + 0.56) level = Math.max(level, height);
    }
    return level;
  }

  function blocked(x: number, y: number, z: number, width: number, height: number, road=false) {
    if(modular(x,y,z,width,height,road))return true
    if(y+height>ceiling(x,y,z))return true
    if(away)return awaySolid(x,y,z,width,height);
    return movingBlocked(x,y,z,width,height) || solids.some(solid => x + width > solid.minX && x - width < solid.maxX
      && z + width > solid.minZ && z - width < solid.maxZ
      && y + height > solid.minY + 0.02 && y + 0.27 < solid.maxY);
  }

  let footX=0,footZ=0
  function walk(dt: number, yaw: number, forward: number, right: number, fast: boolean,grip=1) {
    const distance = dt * (fast ? 10.5 : 6.4) / Math.max(1, Math.hypot(forward, right));
    const settle=grip===1?1:1-Math.exp(-dt*12*grip)
    const step=distance/Math.max(dt,1e-6)
    footX+=settle*(step*(right*Math.cos(yaw)-forward*Math.sin(yaw))-footX)
    footZ+=settle*(-step*(right*Math.sin(yaw)+forward*Math.cos(yaw))-footZ)
    const x=player.x+dt*footX,z=player.z+dt*footZ
    // A magnetic step follows the local surface normal, so neither the
    // world-up floor snap nor the independent X/Z wall tests apply to it.
    const orbital=spaceWalk?.(x,z,verticalVelocity-21*dt,yaw,forward,right,fast,dt,verticalVelocity>0)
    if(orbital){
      player.set(orbital.x,orbital.y,orbital.z)
      grounded=!!orbital.bootSurface
      verticalVelocity=orbital.vy
      support=grounded?player.y:-Infinity
      return
    }
    if (!blocked(x, player.y, player.z, radius, 1.7) && surface(x, player.z, player.y) <= player.y + 0.7) player.x = x;
    if (!blocked(player.x, player.y, z, radius, 1.7) && surface(player.x, z, player.y) <= player.y + 0.7) player.z = z;
    const floor = surface(player.x, player.z, player.y);
    support=floor
    if (verticalVelocity <= 0 && (player.y <= floor + 0.04 || (grounded && player.y - floor < 0.52))) {
      player.y = floor;
      grounded = true;
      verticalVelocity = 0;
    } else {
      grounded = false;
      verticalVelocity -= 21 * dt;
      const nextY = player.y + verticalVelocity * dt;
      if (verticalVelocity > 0 && blocked(player.x, nextY, player.z, radius, 1.7)) {
        verticalVelocity = 0;
      } else {
        player.y = Math.max(floor, nextY);
      }
    }
  }

  function moveTo(location: THREE.Vector3) {
    footX=footZ=0
    player.copy(location);
    verticalVelocity = 0;
    grounded = true;
  }

  return {
    get grounded(){return grounded},
    // The descending position clamps to the floor one update before
    // another jump is allowed. Show and sound that first point of contact.
    get touching(){return grounded||verticalVelocity<0&&player.y<=support},
    get verticalSpeed(){return verticalVelocity},
    setSpaceWalk(fn:SpaceWalk){spaceWalk=fn},
    roaming(surface:typeof awaySurface,solid:typeof awaySolid){awaySurface=surface;awaySolid=solid},
    setModular(fn:typeof modular){modular=fn},setCeiling(fn:typeof ceiling){ceiling=fn},setAway(v:boolean){away=v},player, surface, blocked, walk, moveTo,
    jump(onDeck=false) {
      if (grounded) {
        grounded = false;
        verticalVelocity = onDeck?10.4:6.4;
      }
    }
  };
}
