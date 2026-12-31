import {profiles} from './driving.ts'
import {createGait,sampleGait,unpackStride} from './gait.ts'
import {Vector3,MathUtils} from 'three'
import {findBerth} from './deck-berths.js'

// One timeline for the pilot, camera and every moving object. Packets can
// arrive in pairs or repeat a tick when an action is acknowledged. Neither
// event restarts the motion. Times below are milliseconds of server time.
const step=50,delay=65

// A ship at rest cannot bridge a missing packet like a moving fortress.
// Sample the parent only, then carry the hull and seats rigidly with it.
export function deckLinks({fleet,pilots},moving){
  const links=[]
  for(const v of fleet)if(v.kind==='Kestrel'){
    const ship=moving.get(v.id),pad=findBerth(fleet,v)
    ship.moored=!!pad
    if(pad)links.push({ship,pad,deck:moving.get(pad.deck),
      riders:pilots.filter(p=>p.seat===v.id).map(p=>moving.get(p.id))})
  }
  return links
}
export function sampleDeck(links){
  for(const {ship,pad,deck,riders} of links){
    const c=Math.cos(deck.yaw),s=Math.sin(deck.yaw)
    ship.pos.set(c*pad.x+s*pad.z,pad.y,c*pad.z-s*pad.x).add(deck.pos)
    ship.yaw=deck.yaw+pad.yaw
    for(const rider of riders)rider.pos.copy(ship.pos)
  }
}

// Keyboard turns are sampled once per input tick. Spread each increment
// across display frames without delaying pointer input or seat changes.
export function viewAngles(){
  let yaw=0,pitch=.24,fromYaw=yaw,fromPitch=pitch,at=-Infinity
  function sample(now){
    const u=MathUtils.clamp((now-at)/step,0,1)
    return {yaw:MathUtils.lerp(fromYaw,yaw,u),pitch:MathUtils.lerp(fromPitch,pitch,u)}
  }
  function set(y,p,now,stepping){
    if(stepping&&y===yaw&&p===pitch)return
    const from=sample(now)
    fromYaw=from.yaw;fromPitch=from.pitch
    yaw=y;pitch=p;at=stepping?now:-Infinity
  }
  return {set,sample}
}

export function motionClock(){
  let offset=Infinity,anchor=0,drawn,last
  return {
    observe(tick,now,reset=false){
      const sample=now-tick*step
      if(reset||tick<anchor||tick-anchor>20){
        offset=sample
        drawn=undefined
      }else if(tick>anchor||!Number.isFinite(offset)){
        // The earliest arrival best approximates the server clock. Allow
        // slow drift, but never shift the picture on one delayed packet.
        offset=Math.min(sample,offset+(tick-anchor)*.05)
      }
      anchor=tick
    },
    time(now){
      const target=now-offset-delay
      const dt=Math.max(0,now-last)
      if(drawn===undefined||dt>300||Math.abs(target-drawn-dt)>300)drawn=target
      else drawn+=MathUtils.clamp(target-drawn,.96*dt,1.04*dt)
      last=now
      return drawn
    }
  }
}

export function recordPose(old,q,seat,tick,cutting=false){
  const at=tick*step,pos=new Vector3(q.x,q.y,q.z)
  const vehicle=seat||q,ship=vehicle.kind==='Kestrel',rail=vehicle.kind==='Rail'
  const sample={at,pos,yaw:q.lookYaw??q.yaw??0,pitch:q.pitch||0,drive:q.drive,
    boots:q.boots&&unpackStride(q.boots),vy:q.vy||0,flare:q.flare}
  const last=old?.path.at(-1)
  const jump=vehicle.task?.jump&&vehicle.task.crossAt*step
  const span=last?at-last.at:0
  // The automated orbital approach reaches 3,600 m/s. Keep interpolating
  // those packets even when two simulation updates arrive together.
  const limit=ship?Math.max(365,span*(vehicle.task?.soft?3.61:3)):rail?Math.max(96,span*.27):Math.max(42,span*.22)
  if(!last||span<0||span>500||old.seat!==q.seat||old.epoch!==vehicle.epoch||
    (last.boots&&sample.boots&&last.boots.epoch!==sample.boots.epoch)||
    (jump&&last.at<jump&&at>=jump)||pos.distanceToSquared(last.pos)>limit*limit){
    return {path:[sample],pos:pos.clone(),yaw:sample.yaw,pitch:sample.pitch,seat:q.seat,
      epoch:vehicle.epoch,radius:profiles[q.kind]?.radius??1,speed:0,walk:0,lean:0}
  }
  const path=old.path
  if(span===0)path.pop()
  path.push(sample)
  if(path.length>10)path.shift()
  const before=path.at(-2)
  if(before){
    old.speed=pos.distanceTo(before.pos)*1000/(at-before.at)
    old.walk=Math.min(1,old.speed*.0875)
    if(q.jet&&!q.flare)sample.vy=(pos.y-before.pos.y)*1000/(at-before.at)
  }
  // Bridge a late packet only along the measured trajectory. Reserve
  // longer gaps for established straight cruise and cap its distance.
  const speed=old.speed
  old.bridge=ship?0:rail&&vehicle.route?.speed>0?100:50
  if(!rail&&!vehicle.task&&!vehicle.docked&&!vehicle.lock&&!vehicle.carrier&&speed>0&&speed<=710){
    const prev=path.at(-3)
    const steady=prev&&['x','y','z'].every(k=>
      Math.abs((pos[k]-before.pos[k])/(at-before.at)-
        (before.pos[k]-prev.pos[k])/(before.at-prev.at))<.002)
    if(ship&&vehicle.air){
      if(steady&&cutting)old.bridge=Math.min(180,3000/speed)
      else old.bridge=steady&&vehicle.cruise?Math.min(380,80000/speed):Math.min(100,12000/speed)
    }else if(!ship&&steady){
      // Cover two missing samples while walking or driving. Never carry
      // a body over an unseen cell, even on a boosted vehicle.
      old.bridge=Math.min(115,(cutting?600:3000)/speed)
    }
  }
  return old
}

export function samplePose(m,time,dt,caves){
  const path=m.path
  let i=path.length-1
  while(i>1&&path[i-1].at>=time)i--
  const b=path[i],a=path[i-1]||b
  const u=a===b?1:Math.max(0,(Math.min(time,b.at+m.bridge)-a.at)/(b.at-a.at))
  m.pos.lerpVectors(a.pos,b.pos,u)
  if(caves&&u>1){
    const steps=Math.ceil(b.pos.distanceTo(m.pos)/2)
    for(let j=1;j<=steps;j++){
      m.pos.lerpVectors(b.pos,a.pos,(1-u)*j/steps)
      if(caves.solid(m.pos.x,m.pos.y,m.pos.z)){
        m.pos.lerpVectors(b.pos,a.pos,(1-u)*(j-1)/steps)
        break
      }
    }
  }
  const angle=b.yaw-a.yaw
  m.yaw=a.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))*Math.min(1,u)
  m.pitch=MathUtils.lerp(a.pitch,b.pitch,Math.min(1,u))
  // Advance through the acknowledged distance on the presentation clock.
  // The camera may bridge missing packets. A predicted bootfall cannot be
  // unheard if the next packet says the pilot stopped against a wall.
  const current=u<1?a:b
  if(current.boots){
    const from=a.boots,to=b.boots
    if(m.bootEpoch!==current.boots.epoch){
      m.gait=createGait()
      m.bootEpoch=current.boots.epoch
    }
    const foot=current.boots
    const same=from&&to&&from.epoch===to.epoch
    const walking=same&&to.steps>from.steps
    const steps=walking?MathUtils.lerp(from.steps,to.steps,Math.min(u,1)):foot.steps
    sampleGait(m.gait,dt,foot,current.vy,steps,walking?to:foot)
    m.gait.drop=same?MathUtils.lerp(from.drop,to.drop,Math.min(1,u)):foot.drop
    m.flare=current.flare
    m.vy=current.vy
  }else m.gait=m.bootEpoch=undefined
  // The wheel samples bracket the same instant as the body. A forward
  // wheel may travel more than half a revolution when a packet is lost.
  if(a.drive&&b.drive){
    const v=a.drive,w=b.drive,f=Math.min(u,1),s=m.drive??={travel:[]}
    for(const k of ['pitch','roll','steer','speed','load','slip','wet'])s[k]=MathUtils.lerp(v[k],w[k],f)
    for(let j=0;j<w.travel.length;j++)s.travel[j]=MathUtils.lerp(v.travel[j],w.travel[j],f)
    const delta=w.spin-v.spin
    const expected=(w.speed+v.speed)*.0005*(b.at-a.at)/m.radius
    s.spin=v.spin+(delta+Math.round((expected-delta)/(2*Math.PI))*2*Math.PI)*u
    const flags=f<.5?v:w
    s.contacts=flags.contacts;s.grounded=flags.grounded;s.powder=flags.powder;s.land=flags.land;s.bump=flags.bump
    s.rock=flags.rock??0
    s.boulder=flags.boulder??0;s.trunk=flags.trunk??0;s.sapling=flags.sapling??0
  }else m.drive=b.drive?{...b.drive,travel:b.drive.travel.slice()}:undefined
  // Project accepted motion onto the heading that produced this step.
  // Climbing, strafing and waiting for a new packet are neutral. A seat
  // change or reconnect starts with a single sample and no stored lean.
  const forward=-(b.pos.x-a.pos.x)*Math.sin(b.yaw)-(b.pos.z-a.pos.z)*Math.cos(b.yaw)
  m.lean=b.at>a.at&&time<=b.at+m.bridge&&Math.abs(forward)>.001?
    MathUtils.clamp(forward*1000/(b.at-a.at)/30,-1,1):0
}
