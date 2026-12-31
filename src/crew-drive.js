import {displacement,thrust} from './drive.js'
import {MathUtils,Vector3} from 'three'

const motion=d=>d&&(d.move||d.strafe||d.lift)

// A single checked step gives immediate feedback when leaving rest. During
// sustained movement the camera, rider and hull follow the same clock. Do
// not replace a sampled pose with the latest 20 Hz packet on every draw.
function firstStep(t,kind,sample,excavating){
  const target={...t}
  const {c,sn,...d}=displacement(target,sample)
  if(kind==='Kestrel'){
    d.climb=thrust(target,sample,target.cruise,excavating)
    const forward=target.velocity*Math.cos(target.pitch)
    d.dx=.05*(c*target.side-sn*forward);d.dz=-.05*(sn*target.side+c*forward)
  }else if(kind==='Pilot'){if(!t.jet||t.flare)d.climb=0}
  else if(kind!=='Bubble')d.climb=0
  return new Vector3(d.dx,d.climb,d.dz).clampLength(0,sample.cut?.32:kind==='Kestrel'?3:1.8)
}

// Render only. The object passed to displacement and thrust is a copy,
// never the authoritative frame or the network interpolation history.
export function localDrive(){
  const history=[]
  let identity,latest,press,lastHit=-1,start
  const stats={corrections:0,maxError:0,depth:0,steps:0,beams:0}
  function clear(){
    history.length=0;latest=press=start=undefined
    lastHit=-1;stats.depth=0
  }
  function observe(f,p,v){
    const key=[f.planet,p.id,p.seat,v?.epoch,v?.driver].join('/')
    if(key!==identity||p.transit||v&&v.driver!==p.id||f.streamReset)clear()
    identity=key
    const applied=f.applied
    if(applied&&applied.tick<=f.tick){
      while(history.length&&history[0].seq<=applied.seq)history.shift()
      if(press&&applied.seq>=press.seq)press.applied=true
    }
    stats.depth=history.length
  }
  function input(seq,drive,now){
    if(drive.cancelHarvest)press={seq,now,cancelled:true}
    else if(drive.cut&&(!latest?.cut||drive.station!==latest.station))press={seq,now,lock:!!drive.lockHarvest,drive}
    if(motion(drive)&&!motion(latest))start={drive,now}
    latest={...drive,seq,now}
    history.push(latest)
    if(history.length>10)history.shift()
  }
  function draw(now,dt,f,p,v,moving,space,makePose){
    const t=v||p,id=t.id,kind=v?.kind||'Pilot'
    const list=f.cutters||[]
    if(!latest||now-latest.now>350||p.transit||p.stun>f.tick||
      v&&(v.driver!==p.id||v.lunar||v.task||v.carrier||v.docked||v.inLock||v.lock)){
      if(latest)clear()
      return list
    }
    const active=moving.get(id),rider=moving.get(p.id)
    // Keep suspension and track poses on the server timeline. Cutter
    // previews and hit confirmations still apply to every vehicle.
    if(start&&(p.bootSurface||now-start.now>=210||!active||!rider||start.track&&start.track!==active||
      !start.track&&active.speed>.1||v&&!['Kestrel','Bubble','Sol','Nova','Anchor'].includes(kind)))start=undefined
    if(start){
      start.track=active
      const cutting=start.drive.cut||list.some(c=>c.id===id)||f.orbital?.pulls.some(p=>p.source===id)
      const delta=start.step??=firstStep(t,kind,start.drive,cutting)
      const age=now-start.now
      const amount=Math.min(1,age/65)*(1-MathUtils.smoothstep(age,65,210))
      const position=active.pos
      if(!active.path)position.copy(t)
      if(space(position.x+delta.x*amount,position.y+delta.y*amount,position.z+delta.z*amount,t)){
        position.addScaledVector(delta,amount)
        if(v)rider.pos.addScaledVector(delta,amount)
        stats.steps++
      }else{
        stats.maxError=Math.max(stats.maxError,delta.length()*amount)
        stats.corrections++
        start=undefined
      }
    }
    if(!press)return list
    if(press.cancelled)return list.filter(c=>c.id!==id)
    // A large gallery delta can span a whole input lease. After a server
    // rearm keep the local coils lit for the same held station. No contact,
    // yield or dust is ever inferred from this preview.
    const held=!press.lock&&latest.cut&&latest.station!==undefined
    const contact=list.find(c=>c.id===id&&c.epoch===v?.epoch&&
      (c.press===press.seq||held&&c.station===latest.station&&c.press>press.seq))
    const hit=f.confirmed
    if(contact?.contact)lastHit=contact.hitTick
    if(!contact&&hit?.press===press.seq&&hit.hitTick>lastHit){
      lastHit=hit.hitTick
      return [...list.filter(c=>c.id!==id),{...hit,echo:true}]
    }
    if(contact)return list
    if(!held&&(press.applied||now-press.now>350||!press.lock&&!latest.cut&&now-press.now>80))return list.filter(c=>c.id!==id)
    const aim=press.lock?press.drive:latest
    const pose=makePose(kind,t,aim.cutYaw??aim.yaw,aim.cutPitch??aim.pitch,aim.station)
    if(!pose)return list
    stats.beams++
    return [...list.filter(c=>c.id!==id),{...pose,id,press:press.seq,ready:true,contact:false,preview:true}]
  }
  return {input,clear,observe,draw,stats}
}
