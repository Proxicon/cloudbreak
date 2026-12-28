import {profiles} from './driving'
import {stations,stationEye} from './bore-stations.js'
import {lithicForms} from './outcrop-data.js'
import type {Formation} from './outcrops'

// Min and max heights are measured from the vehicle's simulation origin.
// The low central gear can land with both wings above the same ledge.
type Section=[width:number,length:number,low:number,high:number,x:number,z:number]
const fortress:Section[]=[[47.04,46,.1,16,-3.36,10]]
for(const {x,z} of stations)fortress.push([3.7,3.7,stationEye-3.6,stationEye+3.6,x,z])
const titan:Section[]=[[4.4,4.4,.27,12.2,0,0]]
const sections:Record<string,Section[]>={
  Pilot:[[.4,.4,.27,1.7,0,0]],
  Kestrel:[[6,9,1.8,8,0,0],[18,3,1.8,6,0,0],[1.5,1.5,.02,1.8,0,0]],
  Sol:titan,Nova:titan,Titan:titan,
  Fortress:fortress,Alpha:fortress,Bravo:fortress,Delta:fortress,
  Anchor:[[3.5,9,-.77,5,0,0]],Bubble:[[3.75,7,-2.37,2,0,0]]
}
for(const [kind,p] of Object.entries(profiles))
  sections[kind]=[[p.halfWidth,p.halfLength,.19,p.height,0,0]]
export const hulls=new Map(Object.entries(sections).map(([kind,parts])=>[kind,{
  parts,reach:Math.max(...parts.map(([u,v,,,x,z])=>Math.hypot(u+Math.abs(x),v+Math.abs(z))))
}]))
export type Previous={x:number,y:number,z:number,yaw?:number}
type Hull=NonNullable<ReturnType<typeof hulls.get>>

// Continuous separating-axis test. Intersect the time intervals during
// which the two horizontal rectangles and their vertical spans overlap.
// Testing just the endpoints can skip a whole arch during cruise.
function contact(a:number,b:number,y:number,da:number,db:number,dy:number,
                 c:number,s:number,part:Section,box:number[],scale:number,pad:number){
  const [w,l,lo,hi,u,v]=part
  const x=a+c*u+s*v-box[0]*scale,z=b+c*v-s*u-box[2]*scale
  const rx=box[3]*scale,rz=box[5]*scale,cos=Math.abs(c),sin=Math.abs(s)
  let start=0,end=1,depth=Infinity,outward=false
  function axis(d:number,delta:number,r:number){
    const gap=r-Math.abs(d)
    if(gap<depth){depth=gap;outward=d*delta>0}
    if(Math.abs(delta)<1e-8)return gap>0
    const t=-d/delta,span=r/Math.abs(delta)
    start=Math.max(start,t-span)
    end=Math.min(end,t+span)
    return start<end
  }
  if(!axis(y+(lo+hi)*.5-box[1]*scale,dy,box[4]*scale+(hi-lo)*.5)||
     !axis(x,da,rx+cos*w+sin*l+pad)||!axis(z,db,rz+sin*w+cos*l+pad)||
     !axis(c*x-s*z,c*da-s*db,w+cos*rx+sin*rz+pad)||
     !axis(s*x+c*z,s*da+c*db,l+sin*rx+cos*rz+pad))return false
  // Older saves could leave a wing embedded. Allow withdrawal from this
  // prism alone. A different pier or an overhead slab still stops motion.
  if(depth>pad&&(outward||dy>0&&Math.hypot(da,db)<1e-6))return false
  return true
}

export function hullHit(hull:Hull,f:Formation,x:number,y:number,z:number,yaw:number,from?:Previous){
  const first=from??{x,y,z},angle=from?.yaw??yaw
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw)
  const a=(first.x-f.x)*c-(first.z-f.z)*s,b=(first.z-f.z)*c+(first.x-f.x)*s
  const turn=Math.atan2(Math.sin(yaw-angle),Math.cos(yaw-angle))
  // Freeze orientation at the midpoint of each short arc. The additional
  // half-arc bounds the travel of its furthest corner, even in a pivot.
  const steps=Math.max(1,Math.ceil(Math.abs(turn)*hull.reach/.16))
  const pad=Math.abs(turn)*hull.reach/(2*steps)
  const da=((x-first.x)*c-(z-first.z)*s)/steps,db=((z-first.z)*c+(x-first.x)*s)/steps,dy=(y-first.y)/steps
  for(let j=0;j<steps;j++){
    const d=angle+(j+.5)*turn/steps-f.yaw,cos=Math.cos(d),sin=Math.sin(d)
    for(const part of hull.parts)for(const box of lithicForms[f.form].boxes){
      if(contact(a+j*da,b+j*db,first.y+j*dy-f.y,da,db,dy,cos,sin,part,box,f.scale,pad))return true
    }
  }
  return false
}
