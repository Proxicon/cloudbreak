import {displacement,thrust} from './drive.js'

// Render only. The object passed to displacement and thrust is a copy,
// never the authoritative frame or the network interpolation history.
export function localDrive(){
  const history=[]
  let identity,latest,press,lastHit=-1,last,offset,at=0
  const stats={corrections:0,maxError:0,depth:0,steps:0,beams:0}
  function clear(){
    history.length=0;latest=press=last=offset=undefined
    lastHit=-1;at=0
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
    if(drive.cut&&!latest?.cut)press={seq,now}
    latest={...drive,seq,now}
    history.push(latest)
    if(history.length>10)history.shift()
  }
  function draw(now,dt,f,p,v,moving,space,makePose){
    const t=v||p,id=t.id,kind=v?.kind||'Pilot'
    const list=f.cutters||[]
    if(!latest||now-latest.now>350||p.transit||p.stun>f.tick||
      v&&(v.driver!==p.id||v.task||v.carrier||v.docked||v.inLock||v.lock)){
      if(latest)clear()
      return list
    }
    const active=moving.get(id),rider=moving.get(p.id)
    // Keep suspension and track poses on the server timeline. Cutter
    // previews and hit confirmations still apply to every vehicle.
    if(active&&rider&&(!v||['Kestrel','Bubble','Sol','Nova','Anchor'].includes(kind))){
      const target={...t}
      let blocked=false
      const start=now-200
      for(let i=0;i<history.length;i++){
        const sample=history[i]
        let ms=Math.min(50,(history[i+1]?.now??now)-Math.max(start,sample.now))
        if(ms<=0)continue
        const {yaw,c,sn,...d}=displacement(target,sample)
        if(kind==='Kestrel'){
          target.pitch=target.cruise?sample.pitch:0
          d.climb=thrust(target,sample,target.cruise)
          const forward=target.velocity*Math.cos(target.pitch)
          d.dx=.05*(c*target.side-sn*forward);d.dz=-.05*(sn*target.side+c*forward)
        }else if(!v)d.climb=p.jet?sample.lift*.05*(sample.boost?43:20):0
        else if(kind!=='Bubble')d.climb=0
        const distance=Math.hypot(d.dx,d.dz,d.climb)
        const amount=Math.min(ms/50,(sample.cut?.32:kind==='Kestrel'?3:1.8)/Math.max(.001,distance))
        const x=target.x+d.dx*amount,z=target.z+d.dz*amount,y=target.y+d.climb*amount
        if(!space(x,y,z,target)){blocked=true;break}
        Object.assign(target,{x,y,z,yaw})
        stats.steps++
      }
      // Ease only small corrections and recheck the smoothed location.
      // A contact or a discontinuity snaps to the last safe position.
      const position=active.pos
      if(!blocked&&last&&at!==f.tick){
        const error=last.distanceTo(target)
        if(error>.15){stats.corrections++;stats.maxError=Math.max(stats.maxError,error)}
        if(error<1.2)offset=last.clone().sub(target)
        else offset=undefined
      }
      if(blocked)offset=undefined
      position.copy(target)
      if(offset){
        offset.multiplyScalar(Math.exp(-dt*22))
        if(space(target.x+offset.x,target.y+offset.y,target.z+offset.z,target))position.add(offset)
        else offset=undefined
      }
      at=f.tick;last=position.clone()
      if(v)rider.pos.set(p.x+position.x-v.x,p.y+position.y-v.y,p.z+position.z-v.z)
    }
    if(!press)return list
    const contact=list.find(c=>c.id===id&&c.press===press.seq&&c.epoch===v?.epoch)
    const hit=f.confirmed
    if(contact?.contact)lastHit=contact.hitTick
    if(!contact&&hit?.press===press.seq&&hit.hitTick>lastHit){
      lastHit=hit.hitTick
      return [...list.filter(c=>c.id!==id),{...hit,echo:true}]
    }
    if(contact)return list
    if(press.applied||now-press.now>350||!latest.cut&&now-press.now>80)return list.filter(c=>c.id!==id)
    const pose=makePose(kind,t,latest.cutYaw??latest.yaw,latest.cutPitch??latest.pitch)
    if(!pose)return list
    stats.beams++
    return [...list.filter(c=>c.id!==id),{...pose,id,press:press.seq,ready:true,contact:false,preview:true}]
  }
  return {input,clear,observe,draw,stats}
}
