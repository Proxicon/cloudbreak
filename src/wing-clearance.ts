type Pose={x:number,y:number,z:number,yaw:number}
type Solid=(x:number,y:number,z:number)=>boolean
export type WingContact={x:number,y:number,z:number,nx:number,ny:number,nz:number}

// Metres above the skids. The outboard pods extend behind the wing and the
// nose blister reaches almost 17 m ahead of the gear. Keep the 18 m wing
// safety margin used for landing in older galleries.
export const hullStations:[number,number,number,number][]=[]
for(let side=-18;side<=18;side+=3){
  const body=Math.abs(side)<=6
  const length=body?9:3
  for(let aft=-length;aft<=length;aft+=3)
    hullStations.push([side,aft,side||aft?1.8:0,body?8.4:6])
  if(Math.abs(side)<=3)for(const aft of [-11.5,-14,-16.8])
    hullStations.push([side,aft,2.6,7])
  if(Math.abs(side)===15)hullStations.push([side,3.8,1.8,4.1])
}

// Sample intermediate rotations even while hovering. A quarter turn can
// sweep a wingtip through a pillar with both endpoints in open space.
export function wingContact(solid:Solid,from:Pose,to:Pose):WingContact|undefined{
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z
  const turn=Math.atan2(Math.sin(to.yaw-from.yaw),Math.cos(to.yaw-from.yaw))
  const n=Math.max(1,Math.ceil((Math.hypot(dx,dy,dz)+20*Math.abs(turn))/1.35))
  const c0=Math.cos(from.yaw),s0=Math.sin(from.yaw)
  for(let i=1;i<=n;i++){
    const f=i/n,a=from.yaw+f*turn,c=Math.cos(a),s=Math.sin(a)
    for(const [side,aft,low,high] of hullStations){
      const x=from.x+dx*f+side*c+aft*s,z=from.z+dz*f+aft*c-side*s
      for(let h=0;h<=2;h++){
        const start=from.y+low+.02+h*.5*(high-low),y=start+dy*f
        if(!solid(x,y,z))continue
        const ox=from.x+side*c0+aft*s0,oz=from.z+aft*c0-side*s0
        // A saved or newly exposed overlap may retreat along the same
        // contact. Never excuse a clear station, a turn, or a new cell.
        if(!turn&&(side||aft)&&solid(ox,start,oz)){
          const lateral=dx*c0-dz*s0,longitudinal=dx*s0+dz*c0
          const retreat=Math.abs(side)>Math.abs(aft)?side*lateral<0:aft*longitudinal<0
          if((retreat||dy>0&&!dx&&!dz)&&
            (i===1||solid(x-dx/n,y-dy/n,z-dz/n)))continue
        }
        // A boosted sweep may sample 1.35 m into the rock. Refine only
        // the hit, following the wing's arc to within 22 mm of the face.
        // A saved overlap has no known clear endpoint to bisect from.
        const at=(t:number)=>{
          const angle=from.yaw+t*turn,c=Math.cos(angle),s=Math.sin(angle)
          return {x:from.x+dx*t+side*c+aft*s,y:start+dy*t,z:from.z+dz*t+aft*c-side*s}
        }
        let left=(i-1)/n,right=f,hit={x,y,z}
        const previous=at(left)
        if(!solid(previous.x,previous.y,previous.z))for(let k=0;k<6;k++){
          const mid=(left+right)/2,p=at(mid)
          if(solid(p.x,p.y,p.z)){right=mid;hit=p}
          else left=mid
        }
        const {x:u,y:v,z:w}=hit
        let nx=+solid(u+.18,v,w)-+solid(u-.18,v,w)
        let ny=+solid(u,v+.18,w)-+solid(u,v-.18,w)
        let nz=+solid(u,v,w+.18)-+solid(u,v,w-.18)
        if(!(nx||ny||nz)){nx=x-previous.x;ny=y-previous.y;nz=z-previous.z}
        const k=-1/(Math.hypot(nx,ny,nz)||1)
        return {...hit,nx:nx*k,ny:ny*k,nz:nz*k}
      }
    }
  }
}

// Test every alternative from the accepted pose. A blocked yaw must not
// lock out translation and a blocked strafe must leave thrust along the
// wall and vertical escape available. Never snap to the far side of rock.
export function steerGallery(solid:Solid,from:Pose,to:Pose){
  const hit=wingContact(solid,from,to)
  if(!hit)return
  const {x,y,z,yaw}=from
  const straight={x:to.x,y:to.y,z:to.z,yaw}
  if(yaw!==to.yaw&&!wingContact(solid,from,straight))return {pose:straight,hit}
  const alternatives=[
    {...straight,x},{...straight,z},{...straight,y},
    {...straight,x,y},{...straight,z,y},{...straight,x,z}
  ]
  const travel=(p:Pose)=>(p.x-x)**2+(p.y-y)**2+(p.z-z)**2
  alternatives.sort((a,b)=>travel(b)-travel(a))
  for(const pose of alternatives){
    if(!travel(pose)||travel(pose)===travel(straight))continue
    if(!wingContact(solid,from,pose))return {pose,hit}
  }
  return {pose:{x,y,z,yaw},hit}
}
