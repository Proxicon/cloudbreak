import {sound} from './audio'
import * as T from 'three';
import { riverX, X, Z, track, clamp } from './terrain-data';
const V = T.Vector3;
export type Pair = [number, number];
export const nodes = Z.flatMap((z) => X.map((x) => [x, z] as Pair));
export const names = ['NW', 'North', 'NE', 'West', 'Base', 'East', 'SW', 'South', 'SE'];
const nearest = (v: number, grid: number[]) =>
  grid.reduce((a, b) => (Math.abs(a - v) < Math.abs(b - v) ? a : b));
export function snap(x: number, z: number): Pair {
  const a = nearest(x, X),
    b = nearest(z, Z);
  return Math.abs(x - a) < Math.abs(z - b) ? [a, clamp(z, Z[0], Z[2])] : [clamp(x, X[0], X[2]), b];
}
export const freshRail = () => ({
  x: -108,
  z: 148,
  dx: 1,
  dz: 0,
  speed: 0,
  turn: 0,
  goal: null as Pair | null,
  calling: false,
});
type Rail = ReturnType<typeof freshRail>;
function choices(r: Rail) {
  const list: Pair[] = [];
  if (Z.includes(r.z)) for (const x of X) if (x !== r.x) list.push([x, r.z]);
  if (X.includes(r.x)) for (const z of Z) if (z !== r.z) list.push([r.x, z]);
  return list.filter(
    ([x, z]) =>
      !nodes.some(
        ([a, b]) =>
          ((a - r.x) * (a - x) < 0 && b === z && z === r.z) ||
          ((b - r.z) * (b - z) < 0 && a === x && x === r.x),
      ),
  );
}
const cost = (x: number, z: number, [a, b]: Pair) => {
  if ((x === a && X.includes(x)) || (z === b && Z.includes(z))) return Math.abs(a - x) + Math.abs(b - z);
  return Math.min(
    ...nodes.map(([i, j]) =>
      (i === x && X.includes(x)) || (j === z && Z.includes(z))
        ? Math.abs(i - x) + Math.abs(j - z) + Math.abs(a - i) + Math.abs(b - j)
        : Infinity,
    ),
  );
};
export function motion(r: Rail, dt: number, throttle: number, brake: boolean, notify: (s: string) => void, water?:(x:number,z:number)=>number) {
  if (brake || throttle) {
    r.goal = null;
    r.calling = false;
  }
  if (brake) {
    r.speed = 0;
    return;
  }
  if (r.goal)
    r.speed = r.calling
      ? Math.min(2800, 50 + cost(r.x, r.z, r.goal) * 0.65)
      : Math.min(240, 20 + cost(r.x, r.z, r.goal) * 0.8);
  else r.speed = clamp(r.speed + throttle * dt * 76, -120, 240);
  let left = Math.abs(r.speed) * dt;
  const sign = Math.sign(r.speed);
  while (left > 0) {
    const options = choices(r),
      goal = r.goal;
    if (goal) {
      if (Math.hypot(goal[0] - r.x, goal[1] - r.z) < 0.01) {
        // Outgoing branches use exact grid coordinates.
        r.x=goal[0];r.z=goal[1]
        r.speed = 0;
        r.goal = null;
        r.calling = false;
        sound.play('menu','interface',.54,1.16);notify('Arrived!');
        break;
      }
      if ((goal[0] === r.x && X.includes(r.x)) || (goal[1] === r.z && Z.includes(r.z))) options.unshift(goal);
      const score = ([x, z]: Pair) => Math.hypot(x - r.x, z - r.z) + cost(x, z, goal);
      options.sort((a, b) => score(a) - score(b));
    } else if (options.length > 2 || nodes.some(([x, z]) => x === r.x && z === r.z)) {
      const rank = ([x, z]: Pair) => {
        const a = Math.sign(x - r.x) * sign,
          b = Math.sign(z - r.z) * sign;
        return a * r.dx + b * r.dz + 2 * r.turn * (b * r.dx - a * r.dz);
      };
      options.sort((a, b) => rank(b) - rank(a));
      r.turn = 0;
    } else options.sort(([x, z], [a, b]) => ((a - x) * r.dx + (b - z) * r.dz) * sign);
    const [x, z] = options[0],
      d = Math.hypot(x - r.x, z - r.z);
    r.dx = Math.sign(x - r.x) * sign;
    r.dz = Math.sign(z - r.z) * sign;
    if(water){
      const immersed=water(r.x,r.z)-track(r.x,r.z).y>7
      for(let n=0;n<=Math.min(d,left+24);n+=2){
        const u=r.x+n*r.dx*sign,v=r.z+n*r.dz*sign, depth=water(u,v)-track(u,v).y;
        if(depth>7 && (!immersed || r.goal)){
          if(r.speed){sound.play('scan','interface',.6,.66,undefined,100,1,true);notify('Tunnel flooded • reverse or press Y');}
          r.speed=0;r.goal=null;r.calling=false;return
        }
        if(depth>.08){left=Math.min(left,dt*11);r.speed=sign*Math.min(11,Math.abs(r.speed))}
      }
    }
    if (left >= d) {
      r.x = x;
      r.z = z;
      left -= d;
    } else {
      r.x += r.dx * sign * left;
      r.z += r.dz * sign * left;
      break;
    }
  }
}
// The ride and boarding point still use the continuous track function. The
// visible rail is made of straight spans, so sample those spans for contact.
export const railGaugeHalf = 2.45, railTop = .355;
function span(x:number,z:number,vertical:boolean){
  const u=vertical?z:x, start=Math.floor(u/16)*16;
  const height=(v:number)=>vertical?track(x,v).y:track(v,z).y;
  const y=height(start), rise=(height(start+16)-y)/16;
  return {y:y+(u-start)*rise,rise};
}
export function followGrade(r:Rail,body:T.Group,axles:T.Group[]){
  const sample=(z:number)=>span(r.x-r.dx*z,r.z-r.dz*z,!!r.dz);
  const mid=sample(0),front=sample(-9),back=sample(9);
  const origin=track(r.x,r.z).y;
  body.rotation.x=Math.atan((front.y-back.y)/18);
  body.position.y=mid.y-origin;
  for(const axle of axles){
    const section=sample(axle.position.z);
    // The wheel has unit radius. Its centre sits one normal radius above the rail.
    axle.position.y=section.y-origin+railTop+Math.hypot(1,section.rise);
  }
}
export function railway(root: T.Group, height: (x: number, z: number) => number) {
  const unit = new T.BoxGeometry(),
    sets = [0x303748, 0xb8c3cc, 0xe2b873, 0x73faff, 0x76634e].map((color, i) => {
      const m = new T.InstancedMesh(
        unit,
        i === 3 ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color, metalness: 0.22 }),
        5000,
      );
      root.add(m);
      m.receiveShadow = true; m.castShadow=i!==3; m.userData.trackSpan=true;
      return m;
    });
  const ridge = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshStandardMaterial({ color: 0x85674e, flatShading: true }),
    1200,
  );
  root.add(ridge);
  const part = new T.Object3D();
  let last = '';
  return (p: T.Vector3, seed: number) => {
    const id = [Math.floor(p.x / 128), Math.floor(p.z / 128), seed].join();
    if (id === last) return;
    last = id;
    ridge.castShadow=true;ridge.count = 0;
    sets.forEach((m) => (m.count = 0));
    for (const vertical of [true, false])
      for (const axis of vertical ? X : Z) {
        if (Math.abs(axis - (vertical ? p.x : p.z)) > 1100) continue;
        const grid = vertical ? Z : X,
          center = Math.floor((vertical ? p.z : p.x) / 16) * 16;
        for (let u = Math.max(grid[0], center - 1104); u < Math.min(grid[2], center + 1104); u += 16) {
          const pt = (a: number, b = 0) => new V(vertical ? axis + b : a, 0, vertical ? a : axis + b);
          const base = pt(u + 8), {y,rise}=span(base.x,base.z,vertical);
          const pitch = Math.atan(rise);
          function box(i: number, b: number, h: number, w: number, t: number, l = 16.1, angle = 0) {
            const m = sets[i];
            part.position.copy(pt(u + 8, b));
            part.position.y = y + h;
            part.rotation.set(vertical ? -pitch : pitch, vertical ? 0 : -Math.PI / 2, angle, 'YXZ');
            part.scale.set(w, t, l*Math.hypot(1,rise));
            part.updateMatrix();
            m.setMatrixAt(m.count++, part.matrix);
          }
          box(0, 0, -0.6, 12, 1.2);
          if(Math.abs(base.x-p.x)<135&&Math.abs(base.z-p.z)<135){
            for(const k of [-1,1])box(1,k*railGaugeHalf,railTop-.045,.72,.09)
            box(2,0,.052,7,.091,.39)
          }
          for (const side of [-1, 1]) {
            box(1, side * railGaugeHalf, 0.14, 0.44, 0.28);
            box(2, side * 5.85, 0.03, 0.22, 0.08);
            const q = pt(u + 8, side * 29),
              opp = pt(u + 8, -side * 29);
            const pier=pt(u+8,side*4)
            if (u % 32 === 0 && (vertical||Math.abs(pier.x-riverX(pier.z))>48)) {
              const span=Math.max(19,y-height(pier.x,pier.z)+1)
              box(0,side*4,-span/2-.6,1.2,span,2)
            }
            const tunnel =
              !grid.some((n) => Math.abs(n - u) < 55) &&
              (y < 2 ||
                Math.max(height(q.x, q.z), height(opp.x, opp.z)) > 27 ||
                (vertical && axis === X[1] && u < -480 && u > -800));
            if (tunnel) {
              box(4, side * 19, 5, 21, 28);
              box(0, side * 8, 6, 0.8, 12);
              const mass = 15 + 6 * Math.sin(u / 76) + 4 * Math.cos(u / 43);
              part.position.copy(pt(u + 8, side * 18));
              part.position.y = y + 18 + mass;
              part.rotation.set(0, u * 0.02, 0);
              part.scale.set(25, mass, 16);
              part.updateMatrix();
              ridge.setMatrixAt(ridge.count++, part.matrix);
              part.position.copy(pt(u + 8, side * 35));
              part.position.y = y + 3;
              part.scale.set(19, 25, 15);
              part.updateMatrix();
              ridge.setMatrixAt(ridge.count++, part.matrix);
              if (side === 1) box(4, 0, 19, 22, 9);
              box(0, side * 4.5, 13, 10, 1, 16.2, -side * 0.26);
              box(3, side * 7.4, 5, 0.2, 0.2);
              box(2, side * 7.5, 4, 0.3, 8, 0.6);
            } else if (u % 64 === 0) box(3, side * 5.5, 0.42, 0.34, 0.65, 1);
          }
        }
      }
    [...sets, ridge].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    });
  };
}
