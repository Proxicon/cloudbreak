import {MOON,beginLunar,lunarAim,lunarSight,lunarStep} from '../src/lunar.js'
import {hullBlocked} from '../src/orbital-flight.js'
import {nearMeridianHull} from '../src/meridian-roof.js'
import {clearPath} from './clearance.mjs'
import {tankerBlocked} from './tanker-fit.mjs'
import {destination} from '../src/outpost.ts'
import {lunarObstruction} from '../src/lunar-pad.ts'

export function flightSite(g,v,id,viewer=v.driver){
  if(!viewer)return
  return destination(g.s.industry?.outposts,g.s.planets[MOON]?.modules,viewer,id)
}

function notice(g,v,message,postAlert=true){
  const p=g.s.players[v.driver??v.owner]
  if(p)p.groundNotice={id:g.s.nextId++,message,postAlert}
}

const dt=1/20
const height=g=>(id,x,z)=>g.world(id).terrain.height(x,z)
const mining=(g,v,a)=>a.lockInput||a.input.cut||a.press?.tick===g.s.tick+1||
  g.extractors.pulling(v.driver)||g.extractors.auto.has(v.driver)

// Only the server selects the body under the reticle. A command carries a
// helm direction, never a point in space, travel time or pilot location.
function sight(g,v,input,center){
  if(!v.air||v.docked||v.task||v.carrier||v.lock||v.inLock||
    input.planet!==v.planet||![input.yaw,input.pitch].every(Number.isFinite)||
    Math.abs(input.pitch)>Math.PI/2)return
  const at={x:v.x,y:v.y+4,z:v.z}
  const aim=to=>lunarAim(v.planet,at,input.yaw,input.pitch,v.lunar,to)
  let target=aim()
  if(!target?.on&&v.lunar?.leg==='cross')target=aim(v.lunar.to===MOON?0:MOON)
  if(!target?.on||center&&!target.centered)return
  const w=g.world(v.planet)
  if(w.passage(v.x,at.y,v.z)?.top<Infinity||!lunarSight(v.planet,at,target,height(g),g.s.asteroids))return
  return target
}

function launch(g,v,to){
  const site=to===MOON?flightSite(g,v):undefined
  if(to===MOON&&!v.lunar&&!site&&g.s.industry?.outposts?.selected[v.driver])
    notice(g,v,'Beacon unavailable · flying to the usual Moon arrival point')
  v.lunar=beginLunar(v.planet,v,to,v.lunar,site)
  delete v.pad
  Object.assign(v,{cruise:true,air:true,afloat:false,shield:false,spool:1,side:0,vertical:0,
    bank:0,rollStart:null,pole:false})
  delete v.lunarLock
  g.s.schema=Math.max(7,g.s.schema)
}

// Hovering during the crossing preserves the common position and the two
// bearings. Near a surface, hovering just returns the ordinary controls.
export function pauseLunar(v){
  // A held or disconnected helm relinquishes its pad immediately. A saved
  // landing is likewise interrupted when the host starts with no drivers.
  if(v.task?.kind==='land'&&v.task.beacon){delete v.task;v.air=true}
  delete v.lunarLock
  if(!v.lunar||v.lunarRecall)return
  if(v.lunar.leg==='cross')Object.assign(v.lunar,{paused:true,speed:0})
  else delete v.lunar
}

export function engageLunar(g,v,a,m){
  const target=!a.held&&!mining(g,v,a)&&sight(g,v,m,false)
  if(!target){
    if(v.lunar)throw Error('Aim at Home or the Moon to resume')
    return false
  }
  launch(g,v,target.to)
  return true
}

function acquire(g,v,a,drive){
  if(!v.cruise||!a||a.held||drive.planet!==v.planet||drive.breakLunar||
    drive.strafe||drive.lift||mining(g,v,a)||!sight(g,v,drive,true)){
    delete v.lunarLock
    return
  }
  v.lunarLock=Math.min(1,(v.lunarLock??0)+dt)
  if(v.lunarLock===1){
    launch(g,v,v.planet===MOON?0:MOON)
    g.flightDirty=true
  }
}

function collision(g,v,id,from,to,yaw){
  if(tankerBlocked(g,v,{...to,planet:id,yaw},{...from,planet:id,yaw:v.yaw}))return true
  if(hullBlocked(id,from,to,v.yaw,yaw,g.s.asteroids))return true
  const ark=g.s.fleet.meridian
  if(id===ark.planet&&Math.abs(to.y-ark.y)<500){
    const n=Math.ceil(Math.abs(to.y-from.y)/20)||1
    for(let i=1;i<=n;i++){
      const t=i/n
      if(nearMeridianHull(ark,{planet:id,x:from.x+t*(to.x-from.x),
        y:from.y+t*(to.y-from.y),z:from.z+t*(to.z-from.z)}))return true
    }
  }
  if(Math.min(to.y,from.y)>3000)return false
  const w=g.world(id)
  if(id===MOON&&lunarObstruction(w.p.modules,to,v.pad))return true
  if(to.y<w.floor(to.x,to.z)||w.prospect.blocksHull(v.kind,to.x,to.y,to.z,yaw,from))return true
  return from.y<w.floor(from.x,from.z)+40&&
    !clearPath(w,from,{...to,yaw},to.x-from.x,to.z-from.z)
}

export function recallLunar(g,p,v){
  if(v.owner!==p.id||v.kind!=='Kestrel'||p.planet!==0)throw Error('Recall a lunar ship from Home')
  if(v.lunarRecall)return
  if(v.task||v.lock||v.docked||v.carrier||v.inLock||v.driver||v.claimAt>g.s.tick||
    Object.values(g.s.players).some(q=>q.seat===v.id))throw Error('Ship occupied or reserved')
  if(g.world(v.planet).passage(v.x,v.y,v.z)?.top<Infinity)throw Error('Fly out of the tunnel before recall')
  v.lunarRecall=true
  launch(g,v,0)
}

function pickup(g,v){
  const p=g.s.players[v.owner],w=g.world(0)
  if(p.planet===0&&g.active.has(p.id)&&!p.seat&&!p.transit&&!p.swim&&
    !(w.passage(p.x,p.y,p.z)?.top<Infinity)){
    try{
      // Reuse local pad selection at the current position. No saved
      // coordinates from a minute ago may override a new obstruction.
      g.recall(p,v,w)
      return
    }catch(error){
      if(!/No room|occupied|clear|shelf|pickup|asteroid|recall/i.test(error.message))throw error
    }
  }
  p.groundNotice={id:g.s.nextId++,message:'Ship waiting outside the asteroid belt · recall from open ground'}
}

import {repel} from './aegis.mjs'
export function guidedFlight(g,v,a,drive,hover){
  if(!v.lunar){
    if(v.planet!==0&&v.planet!==MOON)return false
    acquire(g,v,a,drive)
    if(!v.lunar)return false
  }
  const route=v.lunar,recall=v.lunarRecall
  if(route.paused||a?.lunarGap?.route===route){
    // A burst of old input after a network stall must never propel the
    // hull. Require two distinct new control samples over separate ticks
    // on the same live helm. Explicit F, hold or disconnect clears this
    // short, unsaved grace period and needs a new command.
    const gap=a?.lunarGap
    if(!gap||gap.route!==route)return true
    if(gap.epoch!==v.epoch||a.held||gap.until<g.s.tick||drive.breakLunar||
      drive.move||drive.lift||drive.strafe||mining(g,v,a)){
      delete a.lunarGap
      hover(v)
      return true
    }
    if(!drive.seq||drive.seq<=gap.seq)return true
    if(!gap.first){
      gap.first=g.s.tick
      gap.seq=drive.seq
      return true
    }
    if(g.s.tick-gap.first<2)return true
    delete a.lunarGap
    route.paused=false
    g.flightDirty=true
  }
  if(!recall&&(!a||a.held||a.cruiseUntil<g.s.tick||drive.breakLunar||
    drive.strafe||drive.lift||drive.move<0||mining(g,v,a))){
    // Planet upload and the first detailed terrain patches arrive in
    // separate bursts. Wait longer in a stationary approach for the
    // pilot to acknowledge the new seat epoch.
    const approach=route.leg==='approach'||route.leg==='arc'&&route.to===MOON
    const interrupted=a&&!a.held&&a.cruiseUntil<g.s.tick
    if(interrupted&&(route.leg==='cross'||approach))
      a.lunarGap={route,seq:a.seq,epoch:v.epoch,until:g.s.tick+(approach?200:60)}
    if(interrupted&&approach){
      route.speed=v.velocity=v.orbit=0
      v.boost=false
    }else hover(v)
    g.flightDirty=true
    return true
  }
  const before=route.leg
  // Empty ships can clear the lunar horizon faster. Allow time for
  // the normal final pickup and descent within the one-minute return.
  const seconds=recall?dt*(before==='cross'?1.2:4):dt
  const target=route.beacon?flightSite(g,v,route.beacon):undefined
  const next=lunarStep(route,v.planet,v,seconds,height(g),(...args)=>collision(g,v,...args),target)
  if(repel(g,v,next)){
    delete v.lunar;delete v.lunarRecall;hover(v)
    g.flightDirty=true
    return true
  }
  if(next.diverted){
    notice(g,v,next.blocked?'Beacon unavailable · hovering clear':'Beacon unavailable · continuing to the usual Moon arrival point')
    g.flightDirty=true
  }
  if(next.planet!==v.planet){
    g.world(next.planet)
    v.epoch++
    v.transfer=g.s.nextId++
    if(a){
      // Acknowledgements for the old seat epoch must not stall the burn.
      a.until=0
      a.cruiseUntil=g.s.tick+25
      a.applied=undefined
    }
    g.flightDirty=true
  }
  const {x,y,z,planet,yaw,pitch,boost}=next
  Object.assign(v,{x,y,z,planet,yaw,pitch,velocity:route.speed,orbit:boost,
    boost:boost>.1,cruise:true,spool:1,air:true})
  if(next.done){
    delete v.lunar
    delete v.lunarRecall
    hover(v)
    if(next.blocked&&!next.diverted)notice(g,v,'Flight path blocked · hovering',!!target)
    else if(recall&&!next.blocked)pickup(g,v)
    else if(target&&!next.blocked)notice(g,v,target.name+' · 1.5 km above terrain · V to land',false)
  }
  if(next.done||route.leg!==before)g.flightDirty=true
  g.carry(v)
  return true
}
