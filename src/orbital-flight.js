import {fields,asteroidHit,asteroidRoof,asteroidSolid,nearby,slot,distance} from './asteroids.js'
import {cellSize} from './asteroid-cuts.js'
import {giantSupport} from './giant-rock.js'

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

// A circular footprint protects the skids, wing tips, ramp and dismount.
// A tunnel below intact support can pass underneath the landing area.
const padRadius=22
export function cutsPad(b,cell,p){
  if(b.size!=='giant'||p.planet!==undefined&&p.planet!==b.planet)return false
  const top=b.y+b.r*slot.top,low=b.y+cell[1]*cellSize
  if(Math.abs(p.y-top)>.2||low>=top||low+cellSize<top)return false
  const gap=(x,i)=>Math.max(0,Math.abs(x-(i+.5)*cellSize)-cellSize*.5)
  return Math.hypot(gap(p.x-b.x,cell[0]),gap(p.z-b.z,cell[2]))<=padRadius
}
export function landingDeck(planet,p,state){
  if(p.y<fieldAltitude)return -Infinity
  for(const b of nearby(planet,p,800,state)){
    if(b.size!=='giant')continue
    const x=p.x-b.x,z=p.z-b.z,top=b.y+b.r*slot.top
    if(p.y<top-.1||p.y-top>800)continue
    // Distance to the rectangular ramp opening, including its corners.
    if(Math.hypot(Math.max(0,slot.lip*b.r-x,x-slot.entry*b.r),Math.max(0,Math.abs(z)-slot.half*b.r))<=padRadius)continue
    // A level centre can straddle a ridge or a drop. Check every triangle
    // beneath the full footprint before reserving this clearing.
    if(!giantSupport(b,x/b.r,z/b.r,padRadius/b.r))continue
    const pad={x:p.x,y:top,z:p.z}
    if(state?.sites?.[b.id]?.cuts?.some(cell=>cutsPad(b,cell,pad)))continue
    const centre={...pad,y:top+6}
    if(nearby(planet,centre,24,state).some(o=>o.id!==b.id&&distance(o,centre)<24+o.r*1.2))continue
    return top
  }
  return -Infinity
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
