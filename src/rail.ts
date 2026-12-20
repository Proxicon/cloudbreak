import {sound} from './audio'
import * as T from 'three';
import { riverX, X, Z, track, clamp } from './terrain-data';
const V = T.Vector3;
import {motion as runTrain,type Rail,nodes} from './tracks'
export {snap,freshRail,nodes,names,type Pair} from './tracks'
export function motion(r:Rail, dt:number, throttle:number, brake:boolean, notify:(s:string)=>void, water?:(x:number,z:number)=>number){
  runTrain(r,dt,throttle,brake,msg=>{
    if(msg==='Arrived!')sound.play('menu','interface',.54,1.16)
    else sound.play('scan','interface',.6,.66,undefined,100,1,true)
    notify(msg)
  },water)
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
