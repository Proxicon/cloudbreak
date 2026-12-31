import {deliveryTicks,garageId} from './ground-save.mjs'
import {recallWater} from './oasis-fleet.mjs'
import {findGarageSite,garageKinds,isGarage,validGarageSite} from '../src/garage.ts'
import {profiles,isRoad,roadSiteFree} from '../src/driving.ts'
import {gates} from '../src/course.ts'
import {moduleBlocked} from '../src/modules.ts'
import {track} from '../src/terrain-data.ts'
import {approach,fort,local,pose,relative} from './fleet-pose.mjs'
import {clearPath} from './clearance.mjs'
import {MOON} from '../src/lunar.js'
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
    if(call?.kind===kind)return {kind,status:'Arriving',planet:call.planet,until:call.until,stage:call.stage}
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
      if(distance(q,c.site)<(c.ship&&id?32:radius+Math.hypot(cfg.halfWidth,cfg.halfLength)+3))return false
    }
    for(const o of fleet){
      if(o.carrier||o===ship)continue
      for(const loc of [o,o.task?.to,o.task?.site]){
        if(!loc||loc.planet!==planet)continue
        if(id&&o.kind==='Kestrel'&&Math.abs(loc.y-y-23)<12&&distance(loc,q)<32)return false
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
// and use the same tyre, door and support checks as the original request.
export function garageDrop(g,ship,v){
  const {sample,clear}=parking(g,ship.task?.delivery?ship.owner:null,v.kind,ship.planet,ship)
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
const hover=site=>({...site,y:site.y+23})
function flight(g,ship,call,stage,jump){
  const site={...call.site,yaw:call.site.yaw-Math.PI,planet:call.planet}
  const fetch=stage==='fetch'
  const to=fetch?relative(site,56,110,-145):hover(site)
  if(fetch)to.yaw-=Math.atan2(56,145)
  const extra={stage,site,delivery:true}
  if(jump){
    // A remote Kestrel crosses with its entire hold, just like a ship recall.
    extra.jump=fetch?relative(site,0,64,-16):relative(site,56,110,-145)
    if(!fetch)extra.jump.yaw=to.yaw+Math.PI
    extra.crossAt=g.s.tick+14
    if(ship.docked||ship.carrier)extra.berth={docked:ship.docked,carrier:ship.carrier,dockPilot:ship.dockPilot}
    g.events.push({...pose(ship),type:'recallRift',entering:false,ship:ship.id,id:g.s.nextId++,tick:g.s.tick})
  }
  ship.carrier=null;ship.last=null;ship.claimAt=0
  call.stage=stage
  approach(g,ship,to,'delivery',deliveryTicks[stage]/20,extra)
  g.carry(ship)
}
export function callGround(g,p,m){
  const {kind}=m,s=g.s,id=p.id
  check(isGarage(kind)&&m.planet===p.planet,'Choose a vehicle on your current planet')
  const key=garageId(id,kind),v=s.fleet[key]
  check(m.target===undefined||m.target===key,'Call your own vehicle')
  check(onFoot(g,p),'Step onto solid ground to call a vehicle')
  check(!s.groundCalls?.[id]&&!(p.nextCall>s.tick),'Wait for your current delivery to finish')
  check(!v||v.owner===id&&callable(g,v),occupied)
  const ship=s.fleet[id+'-Kestrel']
  check(ship?.owner===id&&!ship.miner&&ship.kind==='Kestrel'&&!ship.driver&&!ship.task&&!ship.lock&&!ship.inLock&&
    !ship.lunar&&(!ship.carrier||ship.carrier===s.fleet.meridian.id)&&(!v?.carrier||v.carrier===ship.id)&&
    (!ship.claimAt||ship.last===id||ship.claimAt<=s.tick)&&!values(s.players).some(q=>q.seat===ship.id),
    'Your Kestrel must be empty and available for delivery')
  check(ship.planet===p.planet||ship.planet!==MOON&&p.planet!==MOON,'Bring your Kestrel across the lunar route first')
  recallWater(g,ship,p.planet)
  // Bound failed parking searches as well as successful requests.
  const active=g.active.get(id)
  check(!(active.nextSearch>s.tick),'Wait a moment before calling again')
  active.nextSearch=s.tick+6
  const {sample,clear}=parking(g,id,kind,p.planet,ship)
  const w=g.world(p.planet)
  const site=findGarageSite(kind,{x:p.x,y:p.y,z:p.z,yaw:p.yaw+Math.PI},sample,(x,y,z,yaw)=>{
    if(!clear(x,y,z,yaw)||sample(x,y,z).roof<Infinity)return false
    const top={x,y:y+23,z,yaw:yaw-Math.PI}
    return !w.prospect.blocksHull(kind,x,top.y,z,top.yaw,{x,y,z,yaw:top.yaw})&&
      clearPath(w,{...top,y:y+64},top,0,0)
  })
  check(site,blocked)
  const jump=ship.docked||ship.carrier||ship.planet!==p.planet||distance(ship,site)>220||Math.abs(ship.y-site.y)>155||
    ship.y<w.floor(ship.x,ship.z)-.15||w.passage(ship.x,ship.y,ship.z)?.top<Infinity
  const aboard=v?.carrier===ship.id
  s.groundCalls??={}
  const until=s.tick+deliveryTicks.approach+deliveryTicks.deploy+(aboard?0:deliveryTicks.fetch)
  const call=s.groundCalls[id]={kind,planet:p.planet,site,until,source:v?.epoch??null,ship:ship.id}
  flight(g,ship,call,aboard?'approach':'fetch',jump)
  p.nextCall=s.tick+12
}
export function cancelGround(g,p,message='Delivery cancelled'){
  const call=g.s.groundCalls?.[p.id]
  check(call,'No vehicle call in progress')
  const ship=g.s.fleet[call.ship],vehicle=g.s.fleet[garageId(p.id,call.kind)]
  if(ship?.task?.delivery){
    if(vehicle?.lock===ship.id)delete vehicle.lock
    const {berth,from}=ship.task
    if(berth&&ship.x===from.x&&ship.z===from.z&&ship.y===from.y&&ship.planet===g.s.fleet.meridian.planet){
      ship.docked=berth.docked
      ship.carrier=berth.carrier
      ship.dockPilot=berth.dockPilot
      if(ship.carrier)Object.assign(ship,pose(g.s.fleet.meridian))
      g.carry(ship)
    }
    delete ship.task
  }
  if(ship&&vehicle?.carrier===ship.id)message+=' · '+call.kind+' aboard Kestrel'
  delete g.s.groundCalls[p.id]
  p.groundNotice={id:g.s.nextId++,message}
}

import {repel} from './aegis.mjs'
function fly(g,ship){
  const {start,duration,from,to,jump,crossAt}=ship.task
  const tick=g.s.tick
  if(jump&&tick<crossAt)return true
  const origin=jump??from
  const u=(tick-(crossAt??start))/(duration-((crossAt??start)-start))
  const ease=n=>n<=0?0:n>=1?1:n*n*(3-2*n)
  // Clear the landing gear vertically before traversing the terrain and
  // descend only after the bay is directly over the selected parking spot.
  const k=ease((u-.24)/.59),lerp=(a,b,t)=>a+(b-a)*t
  const peak=Math.max(origin.y,to.y)+25
  const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
  const heading=distance(origin,to)<1?to.yaw:Math.atan2(origin.x-to.x,origin.z-to.z)
  const next={planet:to.planet,x:lerp(origin.x,to.x,k),z:lerp(origin.z,to.z,k),
    y:lerp(lerp(origin.y,peak,ease(u/.35)),to.y,ease((u-.56)/.44)),
    yaw:origin.yaw+turn(origin.yaw,heading)*ease(u/.32)+turn(heading,to.yaw)*ease((u-.66)/.34)}
  const w=g.world(to.planet),prior=tick===crossAt?origin:ship
  if(repel(g,ship,next,tick===crossAt)||next.y<w.floor(next.x,next.z)-.15||
     w.prospect.blocksHull(ship.kind,next.x,next.y,next.z,next.yaw,prior)||
     w.p.modules?.length&&moduleBlocked(w.p.modules,next.x,next.y,next.z,9,9))return false
  Object.assign(ship,u>=1?to:next,{air:true,afloat:false})
  g.carry(ship)
  if(tick===crossAt)g.events.push({...next,type:'recallRift',entering:true,ship:ship.id,id:g.s.nextId++,tick})
  return true
}

function deliver(g,p,call,vehicle,make){
  const {kind,planet,site,stage,until}=call
  const ship=g.s.fleet[call.ship],t=ship.task
  const fail=()=>{
    cancelGround(g,p,'Delivery blocked. '+blocked)
    return true
  }
  if(planet!==p.planet||(vehicle?.epoch??null)!==call.source)return fail()
  if(stage==='deploy'){
    // The ordinary deploy task owns the beam and the final clearance check.
    if(t&&g.s.tick<until)return false
    if(t||vehicle.carrier||g.s.tick!==until)return fail()
    vehicle.epoch++
    delete g.s.groundCalls[p.id]
    p.groundNotice={id:g.s.nextId++,message:kind+' ready · '+Math.round(distance(site,p))+' m · E to board'}
    return true
  }
  if(!t?.delivery||!fly(g,ship))return fail()
  const end=t.start+t.duration
  if(stage==='fetch'&&vehicle&&g.s.tick===end-14)rift(g,vehicle,false)
  if(g.s.tick<end)return false
  if(vehicle&&!callable(g,vehicle)||!garageDrop(g,ship,{kind})(t.site))return fail()
  delete ship.task
  if(stage==='fetch'){
    // The ground model is never cloned. The same ID and locker move into
    // the bay at the far end of the flight, even after a server restart.
    const key=garageId(p.id,kind),cargo=vehicle??make(key,kind,pose(ship),p.id)
    delete cargo.road
    Object.assign(cargo,pose(ship),{carrier:ship.id,claimAt:0,last:null})
    g.s.fleet[key]=cargo
    call.source=cargo.epoch
    rift(g,cargo,true)
    flight(g,ship,call,'approach',false)
  }else{
    if(vehicle?.carrier!==ship.id)return fail()
    call.stage='deploy'
    vehicle.lock=ship.id
    approach(g,ship,t.to,'deploy',deliveryTicks.deploy/20,{stage:'deploy',delivery:true,site:t.site,cargo:vehicle.id})
  }
  return true
}
export function finishCalls(g,make){
  let changed=false
  for(const [id,call] of Object.entries(g.s.groundCalls??{})){
    const {kind,planet,site,until,source}=call
    const key=garageId(id,kind),v=g.s.fleet[key],p=g.s.players[id]
    if(call.ship){
      if(deliver(g,p,call,v,make))changed=true
      continue
    }
    // A checkpoint from before Kestrel deliveries may still contain a
    // two-second rift. Complete that specific outstanding order once.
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
