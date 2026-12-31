// Timed manoeuvres are part of the saved world. One ship owns a transfer
// until the final tick. Cargo stays attached until touchdown.
import {isRoad} from '../src/driving.ts'
import {parked,tankerBlocked} from './tanker-fit.mjs'
import {water} from './oasis-water.mjs'
import {hullBlocked,landingDeck,fieldAltitude} from '../src/orbital-flight.js'
import {planAsteroidLanding,planAsteroidRecall,sampleAsteroidLanding} from '../src/asteroid-landing.js'
import {nearMeridianHull,onMeridianRoof} from '../src/meridian-roof.js'
import {descentHeight} from '../src/orbit-approach.ts'
import {MOON} from '../src/lunar.js'
import {alignLanding,lunarObstruction,padApproach,padPose,padOffset,padRange,samePad} from '../src/lunar-pad.ts'
import {flightSite} from './lunar-flight.mjs'
import {liftOpening} from '../src/bubble.ts'
import {moduleBlocked} from '../src/modules.ts'
import {heavyBays,isGarage} from '../src/garage.ts'
import {garageDrop,reserved} from './garage.mjs'
const values=Object.values
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>clamp(x)**2*(3-2*clamp(x))
const lerp=(a,b,t)=>a+(b-a)*t
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const range=(a,b)=>a.planet===b.planet?Math.hypot(a.x-b.x,a.z-b.z):Infinity
const pickupRise=(a,b)=>Math.min(36,range(a,b)*.3)
import {approach,pose,heavy,mech,fort,relative,local,hangar} from './fleet-pose.mjs'
export {approach,heavy,mech,fort,relative,local,hangar}
// Heavy craft share the hold. Each road model has its own slot.
function freeBay(g,v,o){
  const cargo=values(g.s.fleet).filter(c=>c.carrier===v.id)
  if(heavy(o.kind))return cargo.filter(c=>heavy(c.kind)).length<heavyBays
  return isRoad(o.kind)&&!cargo.some(c=>c.kind===o.kind)
}
function personal(g,v,o,id){
  return v.owner===id&&o.owner===id&&!reserved(g,o)&&!o.inLock&&!o.docked
}
export function pickup(g,v,o,id){
  if(!o||o===v||v.task||o.lock||o.task||!g.parked(o)||o.owner&&o.owner!==id||
    range(v,o)>25||v.y-o.y>145||o.y-v.y>5)return false
  if(o.claimAt>g.s.tick&&o.last!==id)return false
  if(isGarage(o.kind)&&(!personal(g,v,o,id)||g.riders(o).length||
    o.road&&(!o.road.grounded||Math.hypot(o.road.vx,o.road.vy,o.road.vz)>.35)))return false
  return freeBay(g,v,o)
}
function vacant(g,v,o,q){
  return !values(g.s.fleet).some(r=>r!==v&&r!==o&&!r.carrier&&range(q,r)<(fort(r.kind)?60:11)&&Math.abs(r.y-q.y)<16)
}
export function startBeam(g,p,v,o,load,enter){
  check(!v.task&&!v.docked&&!v.cruise,'Hover clear of the hangar')
  check(o&&!o.lock,'Vehicle unavailable')
  if(isGarage(o.kind))check(personal(g,v,o,p.id),'Personal vehicle unavailable')
  const w=g.world(v.planet)
  let target
  if(load){
    check(pickup(g,v,o,p.id),'Hover over an empty vehicle with a free bay')
    target=pose(o)
  }else{
    check(o.carrier===v.id,'Bay empty')
    check(!enter||!o.owner||o.owner===p.id,'Owner only')
    // Prefer directly below. On a shore or ice edge look for a clear,
    // level patch in the requested medium within tractor range.
    const wet=['Bubble','Anchor'].includes(o.kind)
    const parking=isGarage(o.kind)&&garageDrop(g,v,o)
    const sites=[pose(v)]
    for(const r of [19,30,45,65])for(let i=0;i<16;i++){
      const a=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8
      sites.push(relative(v,Math.sin(a)*r,0,-Math.cos(a)*r))
    }
    for(const q of sites){
      const floor=w.floor(q.x,q.z),water=w.water(q.x,q.z)
      if(wet?water-floor<3:floor<water-.1)continue
      q.y=wet?water:floor
      if(v.y-q.y>(wet?145:180)||q.y-v.y>12||!vacant(g,v,o,q))continue
      if(parking&&!parking(q))continue
      if([[-3,0],[3,0],[0,-4],[0,4]].some(([x,z])=>{
        const h=w.floor(q.x+x,q.z+z)
        return wet?h>water-1.5:Math.abs(h-floor)>2.8
      }))continue
      // A flat pad may be underneath a stone arch. Test the descent
      // from the actual bay, including the offset of an alternate site.
      const from={...pose(v),y:Math.max(v.y,q.y+23)}
      if(w.prospect.blocksHull(o.kind,q.x,q.y,q.z,q.yaw,from))continue
      target=q;break
    }
    check(target,wet?'Hover lower over open water or break through the ice first':'Hover lower over level ground or solid ice')
  }
  const top={...pose(v),y:Math.max(v.y,target.y+23)}
  check(!w.prospect.blocksHull(v.kind,top.x,top.y,top.z,top.yaw,v)&&
    (!load||!w.prospect.blocksHull(o.kind,top.x,top.y,top.z,o.yaw,target)),'Move clear of the rock before transfer')
  approach(g,v,top,load?'load':'deploy',3.4,{cargo:o.id,site:target,enter:enter?p.id:null})
  delete o.road
  o.lock=v.id
}
// Let a driver bring an occupied vehicle back to the owning Kestrel.
// Freeze the target during the approach. Only change seat and bay ownership
// together at the end, and abort in place if the operator disconnects.
export function retrieve(g,p,o){
  const ship=g.s.fleet[p.id+'-Kestrel']
  check(ship&&g.parked(ship)&&!ship.docked&&ship.planet===o.planet,'Your Kestrel must be free on this planet')
  check(!o.lock&&(!o.owner||o.owner===p.id)&&g.riders(o).length===1,'Park or disembark other riders first')
  if(isGarage(o.kind))check(personal(g,ship,o,p.id)&&(!o.road||o.road.grounded),'Park on solid ground first')
  check(!ship.claimAt||ship.last===p.id||ship.claimAt<=g.s.tick,'Ship reserved')
  check(freeBay(g,ship,o),'Bay full')
  const w=g.world(o.planet)
  let lip=Math.max(o.y,w.water(o.x,o.z))
  if(o.kind==='Bubble'){
    check(liftOpening(o,o.yaw,(x,z)=>{
      lip=Math.max(lip,w.floor(x,z))
      return openColumn(w,o.y,x,z)
    }),'Move clear of ice or an overhang')
  }else check(w.floor(o.x,o.z)<=o.y+2,'Move clear of ice or an overhang')
  const q={...pose(o),y:lip+26},rise=pickupRise(ship,q)
  check(!w.prospect.blocksHull(o.kind,q.x,q.y,q.z,o.yaw,o)&&
    !w.prospect.blocksHull(ship.kind,ship.x,ship.y+rise,ship.z,ship.yaw,ship)&&
    !w.prospect.blocksHull(ship.kind,q.x,q.y,q.z,q.yaw,{...q,y:q.y+rise}),'Move clear of the rock before retrieval')
  approach(g,ship,q,'retrieve',3+Math.min(range(ship,o)/110,7),{cargo:o.id,site:pose(o),operator:p.id})
  delete o.road
  o.lock=ship.id
}
function openColumn(w,y,x,z){
  const room=w.passage(x,y,z)
  if((room?room.top<Infinity||room.bottom>y:w.floor(x,z)>y)||w.ice(x,z)>y)return false
  return !w.p.modules?.length||!moduleBlocked(w.p.modules,x,y,z,.25,Math.max(w.floor(x,z)-y,0)+26)
}
export function cancel(g,v){
  const o=g.s.fleet[v.task.cargo]
  if(v.task.kind!=='deploy'){Object.assign(o,v.task.site);g.carry(o)}
  delete o.lock;delete v.task
}
export function landingBusy(g,v,to){
  return values(g.s.fleet).some(o=>o!==v&&!o.carrier&&!fort(o.kind)&&
    range(o,to)<12&&Math.abs(o.y-to.y)<10)
}
// Reserve a full wingspan on the shelf from the first tick. Also check
// parked craft, traffic along the approach and pilots walking on the rock.
function shelfBusy(g,v,q,caller){
  if(nearMeridianHull(g.s.fleet.meridian,q))return true
  const near=(o,r)=>o&&Math.abs(o.y-q.y)<12&&range(o,q)<r
  for(const o of values(g.s.fleet)){
    if(o!==v&&!o.carrier&&(near(o,43)||near(o.task?.to,43)))return true
  }
  for(const id of g.active.keys()){
    const p=g.s.players[id]
    if(!p.seat&&near(p,id===caller?14:24))return true
  }
  return false
}
export function approachShelf(g,v,id){
  const route=planAsteroidLanding(v.planet,v,g.s.asteroids,q=>shelfBusy(g,v,q),id)
  if(!route)return false
  check(!route.reason,route.reason)
  approach(g,v,route.to,'land',route.seconds,{soft:true,route})
  return true
}
export function recallInOrbit(g,p,v){
  const route=planAsteroidRecall(p.planet,p,g.s.asteroids,q=>shelfBusy(g,v,q,p.id))
  check(!route.reason,route.reason)
  v.last=null;v.claimAt=0;v.carrier=null
  g.events.push({...pose(v),type:'recallRift',entering:false,ship:v.id,id:g.s.nextId++,tick:g.s.tick})
  approach(g,v,route.to,'recall',.7+route.seconds,{jump:route.from,crossAt:g.s.tick+14,route,caller:p.id})
  g.carry(v)
}
// A pad reservation lives on the authoritative landing task. Once the
// task ends the parked hull itself occupies that space until it leaves.
function lunarTraffic(g,v,q,pad){
  for(const t of g.s.tankers)if(parked(t)&&t.planet===MOON&&Math.abs(t.y-q.y)<10&&
    Math.abs(padOffset(t.x-q.x))<23&&Math.abs(t.z-q.z)<23)return true
  for(const o of values(g.s.fleet)){
    if(o===v||o.carrier)continue
    if(pad&&o.task?.pad===pad)return true
    for(const at of [o,o.task?.to]){
      if(!at||at.planet!==MOON||Math.abs(at.y-q.y)>=12)continue
      if(padRange(at,q)>=(o.kind==='Kestrel'?40:25))continue
      // Simultaneous beacon arrivals can share a high holding point. Let
      // the first ship separate from it rather than deadlocking both.
      const origin=v.task?.from
      if(origin&&q.y>v.task.to.y+200&&Math.abs(at.y-origin.y)<1&&range(origin,at)<1)continue
      return true
    }
  }
  for(const id of g.active.keys()){
    const p=g.s.players[id]
    if(!p.seat&&p.planet===MOON&&Math.abs(p.y-q.y)<10&&
      Math.abs(padOffset(p.x-q.x))<23&&Math.abs(p.z-q.z)<23)return true
  }
  return false
}

// Normal landings and recalls already test the local tunnel floor and
// hull clearance. Only a beacon approach needs the open surface below it.
export function lunarBusy(g,v,q,pad){
  return lunarTraffic(g,v,q,pad)||lunarObstruction(g.world(MOON).p.modules,q,pad)
}
function blockedApproach(g,v,q,pad){
  const w=g.world(MOON)
  return lunarBusy(g,v,q,pad)||q.y<w.floor(q.x,q.z)-.05||
    water.level(g,MOON,q.x,q.z)>q.y+.02||
    w.prospect.blocksHull(v.kind,q.x,q.y,q.z,q.yaw)
}

export function approachBeacon(g,v,hover){
  const site=flightSite(g,v)
  if(!site||padRange(v,site)>750)return false
  const w=g.world(MOON)
  check(v.air&&!Number.isFinite(w.passage(v.x,v.y,v.z)?.top),'Fly clear of the cavern before landing')
  const from=pose(v)
  let plan=padApproach(site,from,(to,pad)=>blockedApproach(g,v,to,pad))
  // A beacon occupies the column directly below arrival. With no pads,
  // choose nearby open terrain, never the beacon roof or another yard.
  if(plan===undefined){
    for(let i=0;i<65;i++){
      const radius=i?32+Math.floor((i-1)/16)*22:0
      const x=v.x+radius*Math.sin(i*Math.PI/8),z=v.z+radius*Math.cos(i*Math.PI/8)
      const y=w.floor(x,z),q={x,y,z,yaw:v.yaw}
      if(blockedApproach(g,v,q)||[0,1,2,3].some(j=>Math.abs(w.floor(x+Math.sin(j*Math.PI/2)*15,z+Math.cos(j*Math.PI/2)*15)-y)>1.5))continue
      plan={...alignLanding(from,q),beacon:site.id}
      break
    }
  }
  if(!plan){
    hover(v)
    g.s.players[v.driver].groundNotice={id:g.s.nextId++,postAlert:true,message:site.pads.length?
      'All pads occupied or obstructed · hovering':'No clear ground near the beacon · hovering'}
    return true
  }
  approach(g,v,{...plan.to,planet:MOON},'land',plan.seconds,
    {beacon:site.id,pad:plan.pad,soft:true})
  return true
}

function abortApproach(g,v,message){
  const p=g.s.players[v.driver??v.task.caller]
  if(p&&(v.task.route||v.task.beacon||v.planet===MOON))p.groundNotice={id:g.s.nextId++,message,postAlert:!!v.task.beacon}
  delete v.task
  v.air=true
  return true
}
// Manual approaches, recalls and automatic docking reserve the same space
// from the first tick of a manoeuvre until departure.
export function openPad(g,v,q){
  const a=g.s.fleet.meridian
  return !values(g.s.fleet).some(o=>o!==v&&(o.docked===a.id||o.task?.dock===a.id)&&
    range(o.task?.to||o,q)<(fort(o.kind)||fort(v.kind)?70:55))
}
export function dock(g,v){
  const a=g.s.fleet.meridian
  check(a.planet===v.planet,'Summon Meridian to this planet first')
  check(!a.task,'Meridian busy')
  if(v.docked===a.id){
    approach(g,v,relative(a,0,88,860),'depart',5)
    v.task.to.yaw=a.yaw+Math.PI
    return
  }
  check(v.y>=1500,'Climb to 1,500 m to dock')
  for(const x of fort(v.kind)?[-300]:[0,-75,75,-150,150,-225,225]){
    const q=relative(a,x,20,fort(v.kind)?308:174)
    if(!openPad(g,v,q))continue
    const entry=relative(a,x,66,800)
    if(v.kind==='Kestrel'&&v.y>=fieldAltitude){
      // Match solo's rift to the hangar mouth. A direct line from orbit
      // can pass through the landing shelf or a second asteroid field.
      approach(g,v,q,'dock',5,{dock:a.id,entry,jump:entry,crossAt:g.s.tick+14})
      g.events.push({...pose(v),type:'recallRift',entering:false,ship:v.id,id:g.s.nextId++,tick:g.s.tick})
    }else approach(g,v,q,'dock',9,{dock:a.id,entry})
    return
  }
  throw Error('Hangar full')
}
export function transport(g,a,before){
  // Include walking pilots and all the passengers and cargo of berthed craft.
  const objects=[...values(g.s.players).filter(p=>!p.seat&&(hangar(before,p)||onMeridianRoof(before,p))),...values(g.s.fleet).filter(o=>o.docked===a.id||isRoad(o.kind)&&!o.carrier&&hangar(before,o))]
  for(const o of objects){
    const {x,z}=local(before,o),yaw=o.yaw+a.yaw-before.yaw
    const prior={...pose(o),kind:o.kind}
    Object.assign(o,relative(a,x,o.y-before.y,z),{yaw})
    if(fort(o.kind))g.moveDeck(prior,o,objects)
    if(o.seat===undefined)g.carry(o)
    else if(!o.visits.includes(o.planet))o.visits.push(o.planet)
  }
}
import {machinery,repel} from './aegis.mjs'
export function advance(g,v){
  const t=v.task,u=clamp((g.s.tick-t.start)/t.duration)
  const {kind,from,to}=t
  // Keep one authoritative ship and cargo tree on the departure world
  // until the transfer tick. A saved approach resumes on either side.
  if(t.jump&&g.s.tick<t.crossAt)return false
  if(t.cargo){
    const o=g.s.fleet[t.cargo]
    const returning=kind==='retrieve',gate=returning?.62:.27
    const w=g.world(v.planet),next=pose(v)
    if(returning){
      if(o.driver!==t.operator){cancel(g,v);return true}
      // Long pickups used to sweep a wing through the nearest pier while
      // the ship was still climbing. Keep both end legs vertical.
      const phase=clamp(u/gate),k=ease((phase-.24)/.52)
      for(const axis of ['x','z','yaw'])next[axis]=lerp(from[axis],to[axis],k)
      // A nearby pickup needs only a short correction to beam height.
      const rise=pickupRise(from,to),peak=Math.max(from.y,to.y)+rise
      next.y=lerp(lerp(from.y,peak,ease(phase/.24)),to.y,ease((phase-.76)/.24))
      if(k>0&&k<1)next.y=Math.max(next.y,w.floor(next.x,next.z)+Math.min(36,26+rise))
    }else next.y=lerp(from.y,to.y,ease(u/.27))
    // Also protect transfers resumed from a checkpoint made before
    // hull checks. Cancel before changing seats or detaching cargo.
    if(repel(g,v,next)||returning&&o.kind==='Bubble'&&!liftOpening(t.site,t.site.yaw,(x,z)=>openColumn(w,t.site.y,x,z))||
      w.prospect.blocksHull(v.kind,next.x,next.y,next.z,next.yaw,v)||
      u>=gate&&w.prospect.blocksHull(o.kind,to.x,to.y,to.z,t.site.yaw,t.site)){
      cancel(g,v)
      return true
    }
    Object.assign(v,next)
    if(kind!=='deploy'&&u>=gate){
      const k=ease((u-gate)/(1-gate))
      for(const key of ['x','y','z'])o[key]=lerp(t.site[key],v[key],k)
      if(returning)g.carry(o)
    }
    if(u===1){
      v.air=true;v.shield=false;v.afloat=false
      delete o.lock
      if(kind!=='deploy'){
        o.carrier=v.id;o.air=false
        if(returning){
          const p=g.s.players[t.operator]
          o.driver=null;o.last=null;o.epoch++;o.claimAt=0
          delete p.chair;delete p.seatUntil
          v.claimAt=0;g.take(p,v);p.seat=v.id
        }
      }
      else if(vacant(g,v,o,t.site)&&(!isGarage(o.kind)||garageDrop(g,v,o)(t.site))){
        Object.assign(o,t.site,{carrier:null,air:false,last:null,claimAt:0})
        if(t.enter&&v.driver===t.enter){
          const p=g.s.players[t.enter]
          v.driver=null;v.last=null;v.epoch++;v.claimAt=0
          p.seat=null;g.take(p,o);p.seat=o.id;g.carry(o)
        }
      }
    }
  }else{
    const next=pose(v),crossing=t.jump&&g.s.tick===t.crossAt,recall=kind==='recall'
    // Finish the approach above the pad, hover for eight simulation
    // ticks and settle vertically. A low cave or hangar can cap the rise.
    const hover=Math.round(t.duration*.65),elapsed=g.s.tick-t.start
    const height=to.y+Math.min(15,t.jump?t.jump.y-to.y:15)
    if(t.beacon){
      const site=flightSite(g,v,t.beacon)
      if(!site||t.pad&&!samePad(site,t.pad,to))
        return abortApproach(g,v,'Beacon or pad unavailable · hovering')
      Object.assign(next,padPose(alignLanding(from,to),elapsed/20))
      if(blockedApproach(g,v,to,t.pad)||blockedApproach(g,v,next,t.pad))
        return abortApproach(g,v,'Approach occupied or obstructed · hovering')
    }else if(t.route){
      Object.assign(next,sampleAsteroidLanding(t.route,(g.s.tick-(t.crossAt??t.start))/20))
      if(shelfBusy(g,v,next,t.caller)||shelfBusy(g,v,to,t.caller))
        return abortApproach(g,v,'Approach occupied · hovering')
    }else if(kind==='land'&&t.soft){
      // One fixed clock for pilot, observers and a resumed checkpoint.
      // Landings saved before this profile keep their original timeline.
      next.y=to.y+descentHeight(from.y-to.y,elapsed/20)
      // Traffic can arrive in the time it takes to descend from orbit.
      if(next.y<to.y+25&&landingBusy(g,v,to))return abortApproach(g,v,'Landing area occupied')
    }else if(t.jump&&kind==='dock'){
      const blend=ease((g.s.tick-t.crossAt)/(t.start+t.duration-t.crossAt))
      for(const axis of ['x','y','z','yaw'])next[axis]=lerp(t.entry[axis],to[axis],blend)
    }else if(t.jump){
      if(crossing)Object.assign(next,t.jump)
      const leave=t.crossAt-t.start+10
      next.y=lerp(t.jump.y,height,ease((elapsed-leave)/(hover-leave)))
    }else{
      const dock=kind==='dock',arrival=elapsed/hover
      const end=dock&&u<.64?t.entry:to,start=dock&&u>=.64?t.entry:from
      const k=dock?ease(u<.64?u/.64:(u-.64)/.36):recall?ease((arrival-.2)/.8):ease(u)
      for(const key of ['x','z'])next[key]=lerp(start[key],end[key],k)
      next.yaw=lerp(from.yaw,to.yaw,ease(recall?arrival:u))
      const peak=Math.max(from.y,to.y)+33
      next.y=recall?lerp(lerp(from.y,peak,ease(u/.24)),height,ease((arrival-.6)/.4)):
        dock?lerp(start.y,end.y,k):lerp(from.y,to.y,1-(1-u)**2)
      if(recall&&arrival<1){
        const w=g.world(v.planet)
        next.y=Math.max(next.y,Math.max(w.floor(next.x,next.z),w.water(next.x,next.z))+12*Math.sin(Math.PI*arrival))
      }
    }
    if(recall&&!t.route&&elapsed>=hover)Object.assign(next,to,{y:lerp(height,to.y,ease((elapsed-hover-8)/(t.duration-hover-8)))})
    if(u===1)Object.assign(next,to)
    // Check the actual changing yaw and altitude, including approaches
    // restored from a checkpoint. A rift only touches its destination.
    if(machinery(g.s.planets[next.planet],next,18))return abortApproach(g,v,'Defence equipment in approach')
    if(repel(g,v,next,crossing))return abortApproach(g,v,'Shield access denied')
    if(v.kind==='Kestrel'&&tankerBlocked(g,v,next,crossing?next:v))
      return abortApproach(g,v,'Tanker clearance blocked · hovering')
    if(v.kind==='Kestrel'&&(!crossing||t.route)&&(
      hullBlocked(next.planet,crossing?next:v,next,crossing?next.yaw:v.yaw,next.yaw,g.s.asteroids)||
      (kind==='land'||recall&&t.route&&!t.route.hover)&&to.y>=fieldAltitude&&landingDeck(to.planet,to,g.s.asteroids)!==to.y)){
      return abortApproach(g,v,'Shelf approach blocked · hovering')
    }
    if(next.planet===MOON&&!t.beacon&&(kind==='land'||recall)){
      const parts=g.world(MOON).p.modules
      // A nearby recall rises vertically from a parked deck. It can leave
      // its own pad even after Visit is revoked, never land on another one.
      const departing=recall&&!t.jump&&next.x===from.x&&next.z===from.z&&next.y>from.y
        ?parts?.find(m=>m.k===14&&m.x===from.x&&m.z===from.z&&Math.abs(m.y+.18-from.y)<.001)?.uid
        :undefined
      if(lunarObstruction(parts,next,departing)||lunarTraffic(g,v,to))
        return abortApproach(g,v,'Lunar landing area blocked · hovering')
    }
    if((kind==='land'||kind==='recall')&&g.world(next.planet).prospect.blocksHull(
      v.kind,next.x,next.y,next.z,next.yaw,crossing?undefined:v)){
      delete v.task
      v.air=true
      return true
    }
    Object.assign(v,next)
    if(crossing){
      Object.assign(v,{air:true,shield:false,afloat:false})
      g.events.push({...t.jump,type:'recallRift',entering:true,ship:v.id,id:g.s.nextId++,tick:g.s.tick})
    }
    if(u===1){
      Object.assign(v,{air:kind==='depart'||!!t.route?.hover,lifting:false,shield:false,afloat:false})
      if(kind==='recall')v.recalled=g.s.nextId++
      if(t.pad)v.pad=t.pad
      if(t.dock){
        v.docked=t.dock
        if(t.dockPilot)v.dockPilot=t.dockPilot
      }
      if(!v.planet&&!t.dock&&v.y<100&&Math.hypot(v.x-42,v.z-62)<140)g.s.gallery.push(...v.items.splice(0))
    }
  }
  if(u===1)delete v.task
  g.carry(v)
  return u===1
}
