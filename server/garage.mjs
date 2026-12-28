import {garageId} from './ground-save.mjs'
import {findGarageSite,garageKinds,isGarage,validGarageSite} from '../src/garage.ts'
import {profiles,isRoad,roadSiteFree} from '../src/driving.ts'
import {gates} from '../src/course.ts'
import {moduleBlocked} from '../src/modules.ts'
import {track} from '../src/terrain-data.ts'
import {fort,local} from './fleet-pose.mjs'
import {roadField,roadExit} from './roads.mjs'

const values=Object.values
const check=(condition,message)=>{if(!condition)throw Error(message)}
const blocked='No clear parking spot. Walk onto open, level ground and call again.'
const occupied='Wait for the crew to step out and the vehicle to stop.'
const stored='Stored'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const reserved=(g,v)=>g.s.groundCalls?.[v.owner]?.kind===v.kind
function availability(g,v){
  if(!v)return stored
  if(v.driver||g.occupants(v).length)return 'Occupied'
  if(v.claimAt>g.s.tick||values(g.s.players).some(p=>p.seat===v.id))return 'Reserved'
  if(v.lock||v.task||v.inLock||v.docked||g.s.fleet[v.carrier]?.lunar)return 'In transit'
  if(v.carrier)return 'Aboard'
  const d=v.road
  if(d&&(!d.grounded||Math.hypot(d.vx,d.vy,d.vz)>.35))return 'Moving'
  return 'Parked'
}
export function garageList(g,id){
  const call=g.s.groundCalls?.[id]
  return garageKinds.map(kind=>{
    if(call?.kind===kind)return {kind,status:'Arriving',planet:call.planet,until:call.until}
    const target=garageId(id,kind),v=g.s.fleet[target]
    return {kind,target,status:availability(g,v),planet:v?.planet}
  })
}

// Never use Kestrel flight clearances to place a ground vehicle. Reserve
// the vehicle AND walking space on its own level, including other arrivals.
function parking(g,id,kind,planet,ship){
  const w=g.world(planet),{sample,trees}=roadField(g,planet)
  const {halfWidth,halfLength,height}=profiles[kind],radius=Math.hypot(halfWidth,halfLength)
  const callers=Object.entries(g.s.groundCalls??{})
  const fleet=values(g.s.fleet),people=values(g.s.players)
  function clear(x,y,z,yaw){
    const q={x,y,z,yaw:yaw-Math.PI,planet,kind}
    if(w.prospect.blocksHull(kind,x,y,z,yaw))return false
    if(!planet&&(gates.some(([a,b])=>Math.abs(x-a)<7&&Math.abs(z-b)<18)||
        track(x,z).d<radius+5||Math.abs(x)<64&&Math.abs(z)<64))return false
    if(w.p.modules?.length&&moduleBlocked(w.p.modules,x,y,z,radius+1,height))return false
    if(people.some(p=>!p.seat&&p.planet===planet&&Math.abs(p.y-y)<height&&distance(p,q)<radius+1.5))return false
    for(const [owner,c] of callers){
      if(owner===id||c.planet!==planet||Math.abs(c.site.y-y)>5)continue
      const cfg=profiles[c.kind]
      if(distance(q,c.site)<radius+Math.hypot(cfg.halfWidth,cfg.halfLength)+3)return false
    }
    for(const o of fleet){
      if(o.carrier||o===ship)continue
      for(const loc of [o,o.task?.to,o.task?.site]){
        if(!loc||loc.planet!==planet)continue
        if(fort(o.kind)){
          if(Math.abs(y-loc.y)>45)continue
          const p=local(loc,q)
          if(Math.abs(p.x)<55+radius&&p.z> -40-radius&&p.z<58+radius||
             Math.abs(p.x+21)<8+radius&&p.z>=55&&p.z<94+radius)return false
        }else if(Math.abs(loc.y-y)<(isRoad(o.kind)?5:16)){
          const r=isRoad(o.kind)?Math.hypot(profiles[o.kind].halfWidth,profiles[o.kind].halfLength):o.kind==='Kestrel'?19:10
          if(distance(loc,q)<r+radius+1.5)return false
        }
      }
    }
    return roadSiteFree(profiles[kind],x,y,z,yaw,trees,w.rockRise)&&!!roadExit(g,q,0)
  }
  return {sample,clear}
}
// The ship climbs clear before lowering cargo. Ignore its own reservation
// and use the same tyre, door and support checks as a personal rift.
export function garageDrop(g,ship,v){
  const {sample,clear}=parking(g,null,v.kind,ship.planet,ship)
  return q=>validGarageSite(v.kind,{...q,yaw:q.yaw+Math.PI},sample,clear)
}
const callable=(g,v)=>['Parked','Aboard'].includes(availability(g,v))
function rift(g,v,entering){
  const {x,y,z,yaw,planet,kind}=v
  g.events.push({x,y,z,yaw,planet,kind,vehicle:v.id,entering,type:'groundRift',tick:g.s.tick,id:g.s.nextId++})
}
function onFoot(g,p){
  if(p.seat||p.jet||p.swim||p.transit||p.stun>g.s.tick||Math.abs(p.vy||0)>=.1||p.y>=1500)return false
  const surface=roadField(g,p.planet).sample(p.x,p.y,p.z)
  return Math.abs(surface.floor-p.y)<.45&&!surface.lava&&!surface.unstable&&surface.water<=p.y+.1
}
export function callGround(g,p,m){
  const {kind}=m,s=g.s,id=p.id
  check(isGarage(kind)&&m.planet===p.planet,'Choose a vehicle on your current planet')
  const key=garageId(id,kind),v=s.fleet[key]
  check(!m.target||m.target===key,'Call your own vehicle')
  check(onFoot(g,p),'Step onto solid ground to open a vehicle rift')
  check(!s.groundCalls?.[id]&&!(p.nextCall>s.tick),'Wait for your current rift to close')
  check(!v||v.owner===id&&callable(g,v),occupied)
  // Bound failed parking searches as well as successful requests.
  const active=g.active.get(id)
  check(!(active.nextSearch>s.tick),'Wait a moment before calling again')
  active.nextSearch=s.tick+6
  const {sample,clear}=parking(g,id,kind,p.planet)
  const site=findGarageSite(kind,{x:p.x,y:p.y,z:p.z,yaw:p.yaw+Math.PI},sample,clear)
  check(site,blocked)
  s.groundCalls??={}
  s.groundCalls[id]={kind,planet:p.planet,site,until:s.tick+40,source:v?.epoch??null}
  p.nextCall=s.tick+12
}
export function cancelGround(g,p,message='Rift cancelled'){
  check(g.s.groundCalls?.[p.id],'No vehicle call in progress')
  delete g.s.groundCalls[p.id]
  p.groundNotice={id:g.s.nextId++,message}
}
export function finishCalls(g,make){
  let changed=false
  for(const [id,call] of Object.entries(g.s.groundCalls??{})){
    const {kind,planet,site,until,source}=call
    const key=garageId(id,kind),v=g.s.fleet[key],p=g.s.players[id]
    if(g.s.tick===until-20&&v&&!v.carrier)rift(g,v,false)
    if(g.s.tick<until)continue
    changed=true
    const {sample,clear}=parking(g,id,kind,planet)
    if((v?.epoch??null)!==source||v&&!callable(g,v)||p.planet!==planet||
      !validGarageSite(kind,site,sample,clear)){
      cancelGround(g,p,'Arrival blocked. Your vehicle stayed in place. '+blocked)
      continue
    }
    // A single committed change of location, never a second fleet member.
    const target={...site,planet,yaw:site.yaw-Math.PI}
    const vehicle=v??make(key,kind,target,id)
    Object.assign(vehicle,target,{carrier:null,epoch:vehicle.epoch+1,claimAt:0,last:null})
    delete vehicle.road
    g.s.fleet[key]=vehicle
    delete g.s.groundCalls[id]
    rift(g,vehicle,true)
    p.groundNotice={id:g.s.nextId++,message:kind+' ready · '+Math.round(distance(site,p))+' m · E to board'}
  }
  return changed
}
