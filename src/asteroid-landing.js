import {distance,fields,lerpPoint,nearby,slot} from './asteroids.js'
import {clearance,fieldAltitude,hullBlocked,landingDeck,orbitCeiling} from './orbital-flight.js'
import {rockSweep} from './asteroid-contact.js'
import {clearings,giantHeights} from './giant-rock.js'

const capture=900
export const orbitalPickupAltitude=18000
// Survey displays the distance to the outside of a rock, not its centre.
// A missing or stale explicit selection must never become a planet landing.
export function asteroidApproach(planet,p,state,requestedId){
  const selected=requestedId!==undefined
  if(p.y>=fieldAltitude){
    const local=nearby(planet,p,capture,state)
    let best
    for(const rock of local){
      if(rock.size!=='giant'||selected&&rock.id!==requestedId)continue
      const d=Math.max(0,distance(rock,p)-rock.r)
      if(d<=capture&&(!best||d<best.distance))best={rock,distance:d}
    }
    if(best)return best
    // A gap between the small rocks isn't clearance to dive through a
    // field. Keep the ship here, even if the shelf is mined or out of range.
    if(!selected&&(clearance(p,fields(planet))<=300||local.some(b=>distance(b,p)-b.r<=capture)))
      return {reason:'Clear the approach · move within 900 m of a giant shelf or leave the field'}
  }
  if(selected)return {reason:'Selected landing shelf unavailable · move within 900 m'}
}

const hover=16
// Each straight leg starts and ends at rest, so no corner cuts through the
// rim. Limit peak speed to 105 m/s and use a slower flare for the last 16 m.
function route(id,from,points,to){
  const legs=[]
  let at=from,seconds=0
  function add(p,dt){
    seconds+=dt
    legs.push({to:p,end:seconds})
    at=p
  }
  for(const p of points){
    const d=distance(at,p)
    if(d>.001)add(p,Math.max(.7,d/70,Math.sqrt(d/20)))
  }
  if(legs.length)add(at,.35)
  add(to,Math.max(.05,1.8*Math.sqrt(distance(at,to)/hover)))
  return {id,from,to,seconds,legs}
}

export function sampleAsteroidLanding(route,elapsedSeconds){
  if(elapsedSeconds<=0)return {...route.from}
  let start=0,a=route.from
  for(const leg of route.legs){
    if(elapsedSeconds<leg.end){
      const t=(elapsedSeconds-start)/(leg.end-start)
      return {...lerpPoint(a,leg.to,t*t*(3-2*t)),yaw:a.yaw,planet:a.planet}
    }
    a=leg.to
    start=leg.end
  }
  return {...route.to}
}

// These are candidate centres only. Each ship must fit on the actual
// triangles, clear of the cave, mined cells and any reserved berths.
export function planAsteroidLanding(planet,p,state,occupied=(_point)=>false,requestedId){
  const target=asteroidApproach(planet,p,state,requestedId)
  if(!target?.rock)return target
  const b=target.rock,top=b.y+b.r*slot.top,yaw=p.yaw??0
  const from={x:p.x,y:p.y,z:p.z,yaw,planet}
  const dx=p.x-b.x,dz=p.z-b.z,r=Math.hypot(dx,dz)
  const heading=r>1?Math.atan2(dz,dx):Math.atan2(-Math.cos(yaw),-Math.sin(yaw))
  const point=(angle,radius,y)=>({x:b.x+radius*Math.cos(angle),z:b.z+radius*Math.sin(angle),y,yaw,planet})
  // Subdivide long legs before calling the ordinary hull sweep. Manual
  // flight treats a horizontal jump over 512 m as a chart seam crossing.
  let traffic=false
  function clear(a,c){
    const length=distance(a,c),pieces=Math.ceil(length/200)
    let prior=a
    for(let i=1;i<=pieces;i++){
      const next=i===pieces?c:lerpPoint(a,c,i/pieces)
      if(hullBlocked(planet,prior,next,yaw,yaw,state))return false
      prior=next
    }
    const samples=Math.ceil(length/12)
    for(let i=1;i<=samples;i++){
      if(occupied(i===samples?c:{...lerpPoint(a,c,i/samples),planet,yaw})){
        traffic=true
        return false
      }
    }
    return true
  }
  if(hullBlocked(planet,from,from,yaw,yaw,state))return {reason:'Clear the hull before approaching the shelf'}
  const pads=[]
  function pad(to){
    if(landingDeck(planet,to,state)!==top)return
    if(occupied(to)){traffic=true;return}
    const over={...to,y:top+hover}
    if(clear(over,to))pads.push({to,over})
  }
  // Keep an unobstructed vertical descent exactly under the pilot.
  if(p.y>=top){
    pad({...from,y:top})
    if(pads.length&&clear(from,pads[0].to)){
      const {to,over}=pads[0]
      return route(b.id,from,p.y>over.y?[over]:[],to)
    }
  }
  // Keep the closest reachable clearing. From underneath, approach the
  // near side of the rim before crossing the rock.
  const approach=p.y<top?point(heading,b.r,top):from
  for(const [u,v] of clearings)pad({x:b.x+b.r*u,z:b.z+b.r*v,y:top,yaw,planet})
  pads.sort((a,b)=>distance(approach,a.to)-distance(approach,b.to))
  if(!pads.length)return {reason:traffic?'Landing shelf occupied':'No level shelf for this ship'}
  for(const {to,over} of pads){
    if(clear(from,over))return route(b.id,from,[over],to)
  }
  // Only climb above the broken skyline if a ridge obstructs the short
  // glide. Keep the final flare vertical over the selected clearing.
  const high=b.y+1.13*b.r+12
  function cross(at,path){
    const above={...at,y:Math.max(at.y,high)}
    if(above.y!==at.y&&!clear(at,above))return
    for(const {to,over} of pads){
      const gate={...over,y:above.y}
      if(clear(above,gate)&&clear(gate,over))return route(b.id,from,[...path,above,gate,over],to)
    }
  }
  if(p.y>=top){
    const up=cross(from,[])
    if(up)return up
  }
  // From underneath, head out beyond the wingspan, climb outside the
  // rim and glide inward. Probe alternate bearings around nearby rocks.
  for(let i=0;i<16;i++){
    const angle=heading+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/8
    const gate=point(angle,b.r+56,top+42)
    const path=[gate]
    if(!clear(from,gate)){
      const side={...gate,y:p.y}
      if(!clear(from,side)||!clear(side,gate))continue
      path.unshift(side)
    }
    for(const {to,over} of pads){
      if(clear(gate,over))return route(b.id,from,[...path,over],to)
    }
    const up=cross(gate,path)
    if(up)return up
  }
  return {reason:traffic?'Traffic blocks the shelf approach':'Approach blocked · move clear of the surrounding rocks'}
}

// A nearby ship can be above or below an EVA pilot. A straight boarding
// transfer still needs a clear path from the helmet to the ship's hatch.
export function canBoardInOrbit(planet,p,ship,state){
  const d=distance(p,ship)
  if(d>=27)return false
  const n=p.bootSurface??{x:0,y:1,z:0}
  const a={x:p.x+n.x*1.65,y:p.y+n.y*1.65,z:p.z+n.z*1.65}
  const hatch={x:ship.x,y:ship.y+2,z:ship.z}
  return !nearby(planet,p,d+4,state).some(b=>rockSweep(b,a,hatch,state))
}

// A pilot on a ridge can still board from a neighbouring clearing if
// there is a clear path. Otherwise the ship hovers outside the rock.
export function planAsteroidRecall(planet,p,state,occupied=(_point)=>false){
  if(p.y<orbitalPickupAltitude)return
  const yaw=p.yaw??0,n=p.bootSurface
  const shelf=!p.jet&&nearby(planet,p,1,state).find(b=>b.size==='giant'&&
    Math.abs(p.y-b.y-b.r*giantHeights(b,(p.x-b.x)/b.r,(p.z-b.z)/b.r)[1])<.65)
  const open=(a,b)=>!occupied(a)&&!occupied(b)&&!hullBlocked(planet,a,b,a.yaw,b.yaw,state)
  if(shelf){
    const y=shelf.y+shelf.r*slot.top
    for(const radius of [25,19])for(let i=0;i<16;i++){
      const angle=yaw+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/8
      const to={x:p.x-radius*Math.sin(angle),y,z:p.z-radius*Math.cos(angle),planet,yaw:angle}
      if(landingDeck(planet,to,state)!==y||!canBoardInOrbit(planet,p,to,state))continue
      const from={...to,y:y+40},over={...to,y:y+hover}
      if(open(from,to))return {...route(shelf.id,from,[over],to),hover:false}
    }
  }
  const heading=n&&Math.hypot(n.x,n.z)>.01?Math.atan2(-n.x,-n.z):yaw
  // Keep the narrower nose/tail axis in line with the caller. Try the
  // outward normal first on the underside, then lanes to either side.
  const heights=n?[n.y,0,.7,-.7]:[0,.7,-.7,1]
  for(const lift of heights)for(let i=0;i<12;i++){
    const angle=heading+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/6
    const radial=Math.sqrt(Math.max(0,1-lift*lift))
    const point=d=>({x:p.x-d*Math.sin(angle)*radial,y:p.y+d*lift,
      z:p.z-d*Math.cos(angle)*radial,planet,yaw:angle})
    const to=point(25),from=point(55)
    if(from.y>orbitCeiling||from.y<orbitalPickupAltitude||!canBoardInOrbit(planet,p,to,state)||!open(from,to))continue
    return {...route(n?.id,from,[to],to),hover:true}
  }
  return {reason:'No room for pickup · move clear of the rock and hail again'}
}
