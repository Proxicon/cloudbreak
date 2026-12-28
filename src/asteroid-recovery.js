import {asteroidSolid,distance,findRock,nearby,slot} from './asteroids.js'
import {rockContact,rockSweep} from './asteroid-contact.js'
import {cellSize} from './asteroid-cuts.js'
import {planAsteroidLanding} from './asteroid-landing.js'
import {fieldAltitude,hullBlocked,landingDeck} from './orbital-flight.js'

const xyz=({x,y,z})=>({x,y,z})
const shift=(p,n,d)=>({x:p.x+d*n.x,y:p.y+d*n.y,z:p.z+d*n.z})
const up={x:0,y:1,z:0}
const axes=[up,{x:1,y:0,z:0},{x:0,y:0,z:1}]
const oldDeck=(b,p)=>Math.abs(p.y-b.y-slot.top*b.r)<.15&&Math.hypot(p.x-b.x,p.z-b.z)<=.701*b.r
const giant=(planet,p,state)=>nearby(planet,p,22,state).find(b=>b.size==='giant')

// The old flat cap was replaced with natural rock. Keep the same location
// on a surviving tunnel wall before considering the new outer shell.
function project(b,p,n,state){
  for(const axis of n?[n]:axes){
    const local=rockSweep(b,shift(p,axis,.12),shift(p,axis,-.12),state)
    if(local)return local
  }
  const origin=oldDeck(b,p)?{x:p.x,y:b.y,z:p.z}:b
  const radial={x:p.x-origin.x,y:p.y-origin.y,z:p.z-origin.z}
  const outer=shift(origin,radial,1.2*b.r/(distance(p,origin)||1))
  return rockSweep(b,outer,origin,state)??rockContact(b,p,state)
}

function repairFaces(state){
  // Centres, seeds and the 4 m excavation grid are unchanged. Preserve
  // cuts and receipts, including the drifting pieces of a spent parent.
  for(const [id,m] of Object.entries(state.sites)){
    if(!m.face||m.until||id.includes('/'))continue
    const planet=id.startsWith('test')?state.extra.find(o=>o.id===id).planet:+id[0]
    const b=findRock(planet,id,state)
    if(b.size!=='giant')continue
    const hit=project(b,m.face,null,state)
    if(hit)m.face=xyz(hit)
  }
  state.shape=1
}

function walker(planet,p,n,jet,state){
  const b=giant(planet,p,state)
  if(!b||n&&n.id!==b.id)return
  const attached=n||!jet&&oldDeck(b,p)
  if(!attached&&![.05,1.75].some(h=>asteroidSolid(planet,p.x,p.y+h,p.z,state)))return
  const hit=project(b,p,n??up,state)
  if(!hit)return
  if(!attached)return {...shift(hit,hit.normal,3),jet:true,bootSurface:undefined,vy:0}
  const flat=oldDeck(b,hit)&&hit.normal.y>.99999
  const bootSurface=flat?undefined:{...n,id:b.id,...hit.normal}
  return {...xyz(hit),jet:false,bootSurface,vy:0}
}

// A missing wall check could leave an old suit inside an excavated
// asteroid. Confirm that both rays leave solid rock at torso height.
// Inside a valid tunnel or cavern the first crossings face the other way.
function recoverTunnel(planet,p,n,state){
  if(p.y<fieldAltitude)return
  const b=nearby(planet,p,2,state).find(b=>state.sites[b.id]?.cuts?.length)
  if(!b)return
  const torso=shift(p,n??up,.9)
  for(const sign of [-1,1]){
    const end=shift(torso,up,sign*3*b.r)
    const hit=rockSweep(b,torso,end,state)
    if(!hit||hit.normal.y*sign<=0||distance(torso,hit)<.04)return
  }
  // Every saved cut is a 4 m cube of free space. Return to the nearest
  // open cell with room for a world-up suit, preserving ore and cuts.
  let at,best=Infinity
  for(const [i,j,k] of state.sites[b.id].cuts){
    const q={x:b.x+(i+.5)*cellSize,y:b.y+(j+.5)*cellSize-.9,z:b.z+(k+.5)*cellSize}
    const d=distance(p,q)
    if(d<best){best=d;at=q}
  }
  return {...at,jet:true,bootSurface:undefined,vy:0}
}

function vessel(planet,p,yaw,parked,state,occupied){
  const b=giant(planet,p,state)
  if(!b)return
  const blocked=q=>hullBlocked(planet,q,q,yaw,yaw,state)
  if(!blocked(p)&&(!parked||landingDeck(planet,p,state)===p.y))return
  // Start above the rough cap, since planning from an embedded wing
  // would reject every destination. A full shelf still permits a hover.
  const d=distance(p,b)
  const outward=parked||!d||oldDeck(b,p)?up:{x:(p.x-b.x)/d,y:(p.y-b.y)/d,z:(p.z-b.z)/d}
  for(let gap=24;gap<800;gap+=16){
    const q={...shift(p,outward,gap),planet,yaw}
    if(blocked(q)||occupied(q))continue
    if(parked){
      const route=planAsteroidLanding(planet,q,state,occupied,b.id)
      if(route?.to)return {...xyz(route.to),air:false}
    }
    return {...xyz(q),air:true}
  }
}

const close=(p,q,r)=>p&&p.planet===q.planet&&Math.abs(p.y-q.y)<12&&Math.hypot(p.x-q.x,p.z-q.z)<r
export function recoverFamilyAsteroids(g){
  const state=g.s.asteroids
  if(state.shape!==undefined){
    for(const p of Object.values(g.s.players))if(!p.seat)
      Object.assign(p,recoverTunnel(p.planet,p,p.bootSurface,state))
    return
  }
  repairFaces(state)
  const fleet=Object.values(g.s.fleet),walkers=Object.values(g.s.players).filter(p=>!p.seat)
  for(const p of walkers)Object.assign(p,walker(p.planet,p,p.bootSurface,p.jet,state))
  for(const v of fleet){
    if(v.kind!=='Kestrel'||v.carrier||v.docked)continue
    const t=v.task,to=t?.to
    const orbital=t&&(t.kind==='land'||t.kind==='recall')&&to.y>=fieldAltitude
    // Valid saved routes keep their original schedule. advance() checks
    // each remaining leg. Never cross a rift toward an obsolete berth.
    if(orbital&&(hullBlocked(to.planet,to,to,to.yaw,to.yaw,state)||
      !t.route?.hover&&landingDeck(to.planet,to,state)!==to.y)){
      if(!t.jump||g.s.tick>=t.crossAt)v.air=true
      delete v.task
    }
    const occupied=q=>fleet.some(o=>o!==v&&!o.carrier&&(close(o,q,43)||close(o.task?.to,q,43)))||
      walkers.some(p=>close(p,q,24))
    const next=vessel(v.planet,v,v.yaw,!v.air&&!v.task,state,occupied)
    if(!next)continue
    if(orbital)delete v.task
    Object.assign(v,next)
    g.carry(v)
  }
}

export function recoverSoloAsteroids(s,planet,p,ship){
  const state=s.sky.asteroids
  if(!state)return
  const legacy=state.shape===undefined
  if(legacy)repairFaces(state)
  const walking=!s.ride&&(s.sea.pilot===-1||s.sea.pilot===4)
  if(walking){
    const next=legacy?walker(planet,p,s.sea.bootSurface,s.sea.pilot===4,state):
      recoverTunnel(planet,p,s.sea.bootSurface,state)
    if(next){
      p.copy(next)
      s.sea.bootSurface=next.bootSurface
      s.sea.pilot=next.jet?4:-1
    }
  }
  if(!legacy)return
  function restore(place,position,flight){
    const next=vessel(place,position,flight.yaw,flight.flight==='park',state,
      q=>walking&&planet===place&&distance(p,q)<24)
    if(!next)return
    flight.flight=next.air?'hover':'park'
    flight.velocity=0
    return [next.x,next.y,next.z]
  }
  const next=restore(s.sky.shipPlace,ship,s)
  if(next){
    s.ship=next
    ship.fromArray(next)
    if(s.ride==='ship')p.copy(ship)
  }
  const d=s.sky.dispatch
  if(d){
    const [x,y,z]=d.position
    d.position=restore(d.planet,{x,y,z},d)??d.position
  }
}
