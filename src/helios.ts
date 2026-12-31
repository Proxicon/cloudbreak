type Point={x:number,y:number,z:number}
export type Helios=Point&{nx:number,ny:number,nz:number,planet:number,owner?:string}
export type LightOp='mountLight'|'recoverLight'
type Solid=(x:number,y:number,z:number)=>boolean
export const lightReach=24
export const lensDepth=.6
export function lens(l:Helios,d=lensDepth){
  return {x:l.x+d*l.nx,y:l.y+d*l.ny,z:l.z+d*l.nz}
}
export function supported(l:Helios,rock:Solid){
  const a=lens(l,-.12),b=lens(l)
  return rock(a.x,a.y,a.z)&&!rock(b.x,b.y,b.z)
}

// Trace the pilot's line of sight again on the server. Only the view angles
// travel over the wire. A crate, another gallery or a passing ore body
// must never become a remote mounting point.
export function lightTarget(p:Point,planet:number,yaw:number,pitch:number,lights:Helios[],solid:Solid,rock:Solid){
  if(!Number.isFinite(yaw)||!Number.isFinite(pitch)||Math.abs(pitch)>Math.PI/2)return
  const eye={x:p.x,y:p.y+1.73,z:p.z}
  const dx=-Math.sin(yaw)*Math.cos(pitch),dy=Math.sin(pitch),dz=-Math.cos(yaw)*Math.cos(pitch)
  const at=(t:number)=>solid(eye.x+t*dx,eye.y+t*dy,eye.z+t*dz)
  if(at(0))return
  let hit=Infinity
  for(let t=.25;t<=lightReach;t+=.25){
    if(!at(t))continue
    let lo=t-.25,hi=t
    for(let i=0;i<12;i++){
      const mid=(lo+hi)/2
      if(at(mid))hi=mid
      else lo=mid
    }
    hit=hi
    break
  }
  let selected:Helios|undefined,range=Math.min(lightReach,hit)
  for(const l of lights){
    if(l.planet!==planet)continue
    const b=lens(l,.43),x=b.x-eye.x,y=b.y-eye.y,z=b.z-eye.z,t=x*dx+y*dy+z*dz
    if(t<=0||t>range||x*x+y*y+z*z-t*t>.72**2)continue
    selected=l;range=t
  }
  if(selected)return {light:selected,eye,op:'recoverLight' as const}
  if(hit<1.4||!Number.isFinite(hit))return
  const x=eye.x+hit*dx,y=eye.y+hit*dy,z=eye.z+hit*dz
  if(!rock(x,y,z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>300000)return
  // Estimate the face normal over the shoe's footprint. An axial gradient
  // alone would also return vertical for a shallow graded floor.
  let nx=0,ny=0,nz=0
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(rock(x+i*.18,y+j*.18,z+k*.18)){nx-=i;ny-=j;nz-=k}
  }
  const n=Math.hypot(nx,ny,nz)
  if(!n||nx*dx+ny*dy+nz*dz>=0)return
  const light={x,y,z,nx:nx/n,ny:ny/n,nz:nz/n,planet}
  if(!supported(light,rock))return
  return {light,eye,op:'mountLight' as const}
}
