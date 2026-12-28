import {local,relative,fort,mech,hangar,approach,openPad} from './operations.mjs'
import {profiles,isRoad} from '../src/driving.ts'
import {deckFloor,rampFit} from '../src/deck.ts'
import {berth} from '../src/deck-berths.js'
import {motion,snap,nodes,freshRail} from '../src/tracks.ts'
import {track,damX,damZ,shore} from '../src/terrain-data.ts'
import {breach,reach,reservoir,wave} from '../src/tides.ts'
import {gates} from '../src/course.ts'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const all=Object.values
const near=(q,o,r)=>o&&q.planet===o.planet&&Math.hypot(q.x-o.x,q.y-o.y,q.z-o.z)<=r
const nearbyDam=q=>!q.planet&&Math.hypot(q.x-damX,q.y-12,q.z-damZ)<155
const lockable=v=>['Anchor','Bubble'].includes(v?.kind)&&Math.abs(v.x-damX)<100&&Math.abs(v.z-damZ)<155
export function damAccess(p,v,w){
  if(!nearbyDam(p)||v&&v.driver!==p.id)return
  const h=w.p.hydro
  return {gate:h.gate,lock:lockable(v),phase:h.lock.phase,repair:Math.ceil(h.repair)}
}
export function rampStation(g,p){
  if(p.seat)return
  return all(g.s.fleet).find(v=>{
    if(!fort(v.kind)||v.planet!==p.planet)return false
    const {x,z}=local(v,p)
    return Math.abs(x+21)<7&&z>=47&&z<=90&&Math.abs(p.y-v.y-3)<7
  })?.id
}
function rampExtent(v,w){
  const start=relative(v,-21,3,55)
  return v.docked?{reach:21,incline:-3/21}:rampFit(start.x,start.y,start.z,v.yaw,(a,b)=>w.floor(a,b))
}
export function rampOccupied(g,f){
  const {reach}=rampExtent(f,g.world(f.planet))
  return [...all(g.s.players),...all(g.s.fleet)].some(o=>{
    if(o.seat||o.carrier||o.planet!==f.planet||Math.abs(o.y-f.y)>10)return false
    const {x,z}=local(f,o)
    const cfg=isRoad(o.kind)&&profiles[o.kind]
    const c=Math.abs(Math.cos(o.yaw-f.yaw)),s=Math.abs(Math.sin(o.yaw-f.yaw))
    const width=cfg?cfg.halfWidth*c+cfg.halfLength*s:0
    const length=cfg?cfg.halfWidth*s+cfg.halfLength*c:0
    return Math.abs(x+21)<5.1+width&&z>55-length&&z<55+reach+length
  })
}
export function deckAt(v,q,w,cache){
  const {x,z}=local(v,q),y=q.y-v.y
  if(z>=55&&x>-26.04&&x<-15.96){
    if(!v.ramp&&z>55.9)return -Infinity
    const fit=cache?.get(v)??rampExtent(v,w)
    cache?.set(v,fit)
    return z<=55+fit.reach?3+fit.incline*(z-55):-Infinity
  }
  return deckFloor(x/.84,z,y)
}
export function moveDeck(g,before,after,carried){
  const w=g.world(before.planet)
  // Move nested craft and then their occupants. Loose walkers are moved
  // exactly once even when the parent fortress is inside Meridian.
  for(const o of [...all(g.s.fleet),...all(g.s.players)]){
    if(carried?.includes(o)||o===after||o.id===after.id||o.planet!==before.planet||o.seat||o.carrier||o.task||o.lock||
      o.kind&&!isRoad(o.kind)&&!['Kestrel','Sol','Nova','Anchor','Bubble'].includes(o.kind))continue
    const ship=o.kind==='Kestrel',pad=ship?berth(before,o):undefined
    if(ship&&!pad)continue
    const {x,z}=pad??local(before,o),y=pad?.y??o.y-before.y
    if(!ship&&Math.abs(deckAt(before,o,w)-y)>.85)continue
    Object.assign(o,relative(after,x,y,z),{yaw:o.yaw+after.yaw-before.yaw})
    if(o.kind)g.carry(o)
    else if(!o.visits.includes(o.planet))o.visits.push(o.planet)
  }
}
export function stationAction(g,p,v,m,w,a){
  const s=g.s,driver=v&&v.driver===p.id
  if(['gate','breach','pump','lockPass'].includes(m.op)){
    const panel=damAccess(p,v,w)
    check(panel,'Move closer to Beacon Dam')
    const h=w.p.hydro
    if(m.op==='lockPass'){
      check(panel.lock&&!h.lock.phase&&!h.repair,'Move the boat to a free lock')
      Object.assign(h.lock,{phase:1,elapsed:0,sign:v.z<damZ?1:-1,vessel:v.id})
      v.inLock=true
    }else if(m.op==='gate'){
      check(!h.repair,'Spillway under repair')
      h.gate=(h.gate+1)%4;h.gateTime=30
    }else if(m.op==='breach')breach(h)
    else{
      h.pump=reach(p.z)
      w.pumpEpoch=(w.pumpEpoch??0)+1
    }
    w.p.revision++
  }else if(m.op==='ramp'){
    const f=v||s.fleet[rampStation(g,p)]
    check(f&&fort(f.kind)&&(!v||driver)&&!f.air&&!f.task,'Stand beside the rear ramp')
    check(!(f.movingUntil>s.tick||f.rampUntil>s.tick),'Wait for the tracks and ramp to stop')
    check(!rampOccupied(g,f),'Clear the ramp before moving it')
    f.ramp=!f.ramp;f.rampUntil=s.tick+16
  }else if(m.op==='trainCall'){
    const train=s.fleet.train
    check(!p.planet&&!v&&g.parked(train)&&!train.claimAt&&!train.route?.calling,'Train unavailable')
    const r=train.route??=freshRail()
    r.goal=snap(p.x,p.z);r.calling=true
  }else if(m.op==='station'){
    check(driver&&v.kind==='Rail'&&Number.isInteger(m.index)&&nodes[m.index],'Choose a station')
    v.route.goal=nodes[m.index];v.route.calling=false
  }else if(m.op==='horn'){
    check(driver&&v.kind==='Rail'&&!(v.horn>s.tick-24),'Wait for the train horn')
    v.horn=s.tick
  }else if(m.op==='brake'){
    check(driver&&v.kind==='Rail','Rail driver only')
    Object.assign(v.route,{goal:null,calling:false,speed:0})
  }else if(m.op==='lights'){
    check(driver&&v.kind==='Bubble','Bubble pilot only')
    v.lamps=v.lamps===false
  }else if(m.op==='scan'){
    check(driver&&v.kind==='Bubble'&&Number.isInteger(m.species)&&m.species>=0&&m.species<=3,'Scan from Bubble')
    const depth=w.water(v.x,v.z)-v.y,salt=v.planet===6||v.z>shore(v.x)-5
    check(depth>-.8&&v.y>w.terrain.height(v.x,v.z)&&
      (!salt?m.species===0:m.species===2?depth>18:m.species!==0&&depth<=90),'Scan in the right habitat')
    const log=p.journal??=[]
    if(!log.includes(m.species))log.push(m.species)
  }else if(m.op==='salvage'){
    check(driver&&v.kind==='Bubble'&&p.planet===6&&!v.held,'Approach a wreck in Bubble')
    const item=g.items(6).find(q=>near(v,q,13)),ship=s.fleet[p.id+'-Kestrel']
    check(item&&ship.planet===6&&ship.items.length<3,'Move closer with space in the hold')
    ship.items.push(item.id);p.discoveries.push(item.id)
  }else if(m.op==='rampLoad'){
    check(driver&&v.kind==='ATV','Drive the ATV up the ramp')
    const ship=s.fleet[p.id+'-Kestrel'],q=local(ship,v)
    check(v.owner===p.id&&near(v,ship,18)&&!ship.air&&!ship.task&&!ship.lock&&Math.abs(q.x)<4&&q.z>=4&&
      !all(s.fleet).some(o=>o.carrier===ship.id&&o.kind==='ATV'),'Line up behind your landed ship with an empty ATV bay')
    check(g.occupants(v).length===1&&!ship.driver&&g.occupants(ship).length<5&&
      (!ship.claimAt||ship.last===p.id||ship.claimAt<=s.tick),'Clear the ATV and reserve the helm')
    check(!g.bayBlocked(ship,v),'Clear the rear ramp')
    g.exit(p,v);v.carrier=ship.id
    Object.assign(p,relative(ship,0,1,6));g.board(p,ship);g.carry(ship)
  }else if(m.op==='returnFort'){
    const ark=s.fleet.meridian,f=s.fleet[m.target]
    check(driver&&v===ark&&f&&fort(f.kind)&&f.planet===v.planet&&!f.docked&&g.parked(f)&&
      !all(s.players).some(q=>!q.seat&&near(q,f,93)),'Select an empty fortress below')
    check(!all(s.fleet).some(o=>o!==f&&!o.carrier&&near(o,f,75)),'Clear the deck first')
    const pad=relative(ark,-300,20,308)
    check(openPad(g,f,pad),'Fortress bay occupied')
    approach(g,f,pad,'dock',18,{dock:ark.id,entry:relative(ark,-300,66,800)})
  }else if(m.op==='berth'){
    const ark=s.fleet.meridian
    check(driver&&(fort(v.kind)||v.kind==='Kestrel')&&!v.docked&&hangar(ark,v),'Fly into the Meridian hangar first')
    const q=local(ark,v)
    check(q.z>105&&q.z<396&&Math.abs(q.x)<393&&
      openPad(g,v,v),'Move onto a clear hangar pad')
    const to=relative(ark,q.x,20,q.z)
    approach(g,v,{...to,yaw:v.yaw},'land',1.6,{dock:ark.id})
  }else return false
  return true
}

export function railStep(g,v,a){
  const r=v.route??=freshRail()
  const d=a&&!a.held&&a.until>=g.s.tick?a.input:null
  if(d?.strafe)r.turn=Math.sign(d.strafe)
  if(!v.driver&&!r.calling||a?.held){r.speed=0;return}
  const w=g.world(0)
  motion(r,.05,d?.move||0,d?.lift>0,msg=>{v.notice=msg;v.messageAt=g.s.tick},(x,z)=>w.water(x,z))
  Object.assign(v,{x:r.x,z:r.z,y:track(r.x,r.z).y,yaw:Math.atan2(-r.dx,-r.dz)})
  v.aim=d?.yaw??v.aim;v.elevation=d?.pitch??v.elevation
  g.carry(v)
}
export function fordRun(g,v,q){
  const p=g.s.players[v.driver]
  if(!p||v.planet)return
  const i=p.gate||0,[x,z]=gates[i]
  if(v.x<x&&q.x>=x&&Math.abs(v.z+(q.z-v.z)*(x-v.x)/(q.x-v.x)-z)<=12){
    if(!i)p.start=g.s.tick
    p.gate=(i+1)%gates.length
    if(!p.gate){p.time=(g.s.tick-p.start)/20;p.best=Math.min(p.best??Infinity,p.time)}
  }
}
export function lockStep(g){
  const h=g.s.planets[0].hydro,l=h.lock
  if(!l.phase)return
  const v=g.s.fleet[l.vessel],high=reservoir(h),low=.6+wave(h,damZ+33)
  const start=l.sign===1?high:low,end=l.sign===1?low:high
  const toward=(x,target,rate)=>x+Math.max(-rate/20,Math.min(rate/20,target-x))
  const next=()=>{l.phase++;l.elapsed=0}
  l.elapsed+=.05
  if(!v){l.phase=0;return}
  if(h.repair){Object.assign(v,{z:damZ-l.sign*70,x:damX,y:start});l.phase=0}
  else if(l.phase===1){l.height=toward(l.height,start,9);if(Math.abs(l.height-start)<.1)next()}
  else if(l.phase===2&&l.elapsed>.9){
    v.x=toward(v.x,damX,16);v.y=start;v.yaw=l.sign===1?Math.PI:0
    if(Math.abs(v.x-damX)<2)v.z=toward(v.z,damZ,18)
    if(Math.abs(v.z-damZ)<1)next()
  }else if(l.phase===3&&l.elapsed>1)next()
  else if(l.phase===4){v.y=l.height=toward(l.height,end,5);if(Math.abs(l.height-end)<.1)next()}
  else if(l.phase===5&&l.elapsed>.95){
    v.z=toward(v.z,damZ+l.sign*68,17);v.y=end
    if(Math.abs(v.z-damZ)>66)l.phase=0
  }
  if(!l.phase){delete v.inLock;delete l.vessel;g.s.planets[0].revision++}
  g.carry(v)
}
