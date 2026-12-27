import {outline} from './swell'

type Point={x:number,y:number,z:number}
type Blocked=(x:number,y:number,z:number,r:number,h:number)=>boolean

// Check the entire vertical opening, including the pods. A single open
// column at the periscope is not sufficient for a tractor lift.
export function liftOpening(at:Point,yaw:number,clear:(x:number,z:number)=>boolean){
  if(!outline(1,at.x,at.z,yaw,clear))return false
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const u of [-2,0,2])for(const v of [-4,-2,0,2,4])
    if(!clear(at.x+u*c+v*s,at.z+v*c-u*s))return false
  return true
}

// At the surface, prefer a dry step on either side of the hatch. Check the
// walk from the hatch too, so a ledge behind a closed door isn't an exit.
export function dryLedge(at:Point,yaw:number,
  floor:(x:number,z:number,y:number)=>number,water:(x:number,y:number,z:number)=>number,blocked:Blocked){
  if(water(at.x,at.y,at.z)>at.y+1.2)return
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const r of [5,6,7,8,9])for(const side of [-r,r])for(const aft of [0,-2,2,-4,4]){
    const dx=side*c+aft*s,dz=aft*c-side*s
    const x=at.x+dx,z=at.z+dz,y=floor(x,z,at.y+1.45)
    if(!Number.isFinite(y)||Math.abs(y-at.y)>1.4||water(x,y+.1,z)>y+.05)continue
    if([[-.4,0],[.4,0],[0,-.4],[0,.4]].some(([u,v])=>Math.abs(floor(x+u,z+v,y+.1)-y)>.4))continue
    const steps=Math.ceil(Math.hypot(dx,dz)*2)
    let ok=true
    for(let i=1;i<=steps;i++){
      const t=i/steps
      if(blocked(at.x+t*dx,Math.max(at.y,y)+.04,at.z+t*dz,.42,1.8)){
        ok=false;break
      }
    }
    if(ok&&!blocked(x,y+.04,z,.42,1.8))return {x,y,z}
  }
}
