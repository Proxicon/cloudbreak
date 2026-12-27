import { X,Z,track,clamp } from './terrain-data'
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
export type Rail = ReturnType<typeof freshRail>;
// Query exactly the 16 m span drawn by railway(), including portals in
// daylight above sea level and the gaps left for track switches.
export function tunnelSpan(vertical:boolean,axis:number,u:number,y:number,height:(x:number,z:number)=>number){
  if((vertical?Z:X).some(n=>Math.abs(n-u)<55))return false
  if(y<2||vertical&&axis===X[1]&&u< -480&&u> -800)return true
  return vertical?Math.max(height(axis-29,u+8),height(axis+29,u+8))>27:
    Math.max(height(u+8,axis-29),height(u+8,axis+29))>27
}
export function railCovered(r:Rail,height:(x:number,z:number)=>number){
  const vertical=!!r.dz,u=16*Math.floor((vertical?r.z:r.x)/16),axis=vertical?r.x:r.z
  const sample=(v:number)=>vertical?track(axis,v).y:track(v,axis).y
  const y=.5*(sample(u)+sample(u+16))
  return tunnelSpan(vertical,axis,u,y,height)
}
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
        notify('Arrived!');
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
          if(r.speed){notify('Tunnel flooded • reverse or press Y');}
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
