import {fields,asteroidHit,asteroidFloor,asteroidRoof,asteroidSolid} from './asteroids.js'

export const orbitCeiling=45000
export const fieldAltitude=22000
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}

// Flight, radar and the actual hulls share the field's local metre grid.
// Measure to the whole clump. No reticle or scan state enters the limiter.
export function clearance(p,clusters){
  let gap=Infinity
  for(const f of clusters){
    gap=Math.min(gap,Math.hypot(f.x-p.x,f.y-p.y,f.z-p.z)-f.r)
  }
  return gap
}

// Apply the same approach limit to manually combined lift, strafe and
// forward thrust. Otherwise holding Q or Space would bypass field braking.
function fieldLane(planet,p){
  return p.y<=20000?1:smooth((clearance(p,fields(planet))-300)/2300)
}
export function manualScale(planet,p,speed){
  if(p.y<=20000||speed<=105)return 1
  return Math.min(1,(105+2045*fieldLane(planet,p))/speed)
}

// Base thrust still owns steering, spool and reverse. Add only the missing
// speed along the flight vector, so vertical and level boost cannot stack.
// An approach takes ~2 km. The extra 300 m of manoeuvring room prevents
// repeated ignition on a tangent or between two adjacent clumps.
export function transit(planet,p,dt,speed,pitch,previous,deck,boost,brake){
  if(p.y<=1000||speed<=0)return {speed,amount:0}
  const lane=fieldLane(planet,p)
  const ascent=smooth((Math.sin(pitch)-.24)/.56)
  const outward=smooth((p.y-19000)/2400)
  const gain=Math.max(ascent,outward)*smooth((p.y-1000)/1700)*
    smooth((Math.abs(p.y-deck)-85)/1250)*smooth(speed/140)
  const amount=Math.min(gain*lane,(previous||0)+dt*.4)
  const limit=105+lane*2045
  const target=(boost?2150:2035)*(brake?.18:1)
  return {amount,speed:Math.min(limit,speed+Math.max(0,target-speed)*amount)}
}

// Sample the landing skids, both wing tips, ramp and dismount point on
// one level surface. Reject a position over the lip of an open fissure.
export function landingDeck(planet,p,state){
  if(p.y<fieldAltitude)return -Infinity
  const top=asteroidFloor(planet,p.x,p.y+.1,p.z,state)
  if(!Number.isFinite(top)||p.y-top>800)return -Infinity
  for(let i=0;i<16;i++){
    const x=p.x+22*Math.cos(i*Math.PI/8),z=p.z+22*Math.sin(i*Math.PI/8)
    if(Math.abs(asteroidFloor(planet,x,top+.1,z,state)-top)>.1||
        asteroidRoof(planet,x,top+.2,z,state)<top+12)return -Infinity
  }
  return top
}

// Hull points are in the unbanked flight frame. Sweep overlapping volumes
// along the whole displacement, including the ends of the wings and tail.
const hull=[[0,-7],[0,0],[0,7],[-6,6],[6,6],[-7,-5],[7,-5],
  [-6,0],[6,0],[-12,0],[12,0],[-17,1],[17,1]]
function point(p,yaw,x,z){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  return {x:p.x+x*c+z*s,y:p.y+4.15,z:p.z-x*s+z*c}
}
export function hullBlocked(planet,a,b,fromYaw,toYaw,state){
  if(Math.max(a.y,b.y)<fieldAltitude)return false
  // All fields have a margin from chart seams. A wrapped position jumps
  // across the map, but the ship has not flown through its centre.
  if(Math.hypot(b.x-a.x,b.z-a.z)>512)a=b
  if(!state?.extra?.length&&clearance(b,fields(planet))>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)+40)return false
  for(const [x,z] of hull){
    if(asteroidHit(planet,point(a,fromYaw,x,z),point(b,toYaw,x,z),4,state))return true
  }
  return false
}

// A walker can step up a shallow ramp. The roof and side wall probes
// remain separate from that allowance so a jetpack cannot cross a roof.
export function walkerBlocked(planet,x,y,z,w,h,state){
  if(y<fieldAltitude)return false
  for(const [u,v] of [[x,z],[x-w,z],[x+w,z],[x,z-w],[x,z+w]]){
    if(asteroidSolid(planet,u,y+.65,v,state)||asteroidSolid(planet,u,y+h,v,state)||
        asteroidRoof(planet,u,y+.65,v,state)<y+h)return true
  }
  return false
}
