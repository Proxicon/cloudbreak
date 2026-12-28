import * as T from 'three'
import {aimOre,drillHit,emitter,Extractors,fracture,nearBody,operator,recoverSites,surveyRange} from './space-mining.js'
import {newBelt,asteroidHit,lerpPoint} from './asteroids.js'
import {cutsPad} from './orbital-flight.js'
import {miningModifiers} from './shipyard.ts'
import {addStock,items,MAX_STACK} from './industry.ts'
import {orbitView} from './orbit-view.js'
import {sound} from './audio.ts'

export function rockAim(planet,belt,camera,range){
  if(!belt||camera.position.y<16000)return
  const from=camera.position,to=from.clone().addScaledVector(camera.getWorldDirection(new T.Vector3()),range)
  const hit=asteroidHit(planet,from,to,0,belt)
  return hit?new T.Vector3().lerpVectors(from,to,hit.t):undefined
}
// Correct for shoulder and chase cameras. The server independently casts from
// the physical emitter, never trusting a client target or camera position.
export function sight(planet,belt,camera,pos,hand){
  const dir=camera.getWorldDirection(new T.Vector3()),from=camera.position
  const end=from.clone().addScaledVector(dir,surveyRange)
  const piece=aimOre(planet,belt,from,end,surveyRange,hand)
  const target=piece||(hand?drillHit(planet,belt,from,end):rockAim(planet,belt,camera,surveyRange))||end
  const d=new T.Vector3().copy(target).sub(emitter(pos,hand))
  return {yaw:Math.atan2(-d.x,-d.z),pitch:Math.atan2(d.y,Math.hypot(d.x,d.z)),prefer:piece?.id}
}
export function localOrbit(scene,camera,trip,industry,player,rig,cutting,notify,fortress){
  const view=orbitView(scene,camera)
  let belt,extract,cycle=0
  function sync(){
    const next=trip.state.sky.asteroids??=newBelt()
    if(next!==belt){
      belt=next;extract=new Extractors();view.reset();cycle=0
    }
    return belt
  }
  const bodies=()=>{
    const {sky,reserve}=trip.state
    const actors=[{...player,planet:trip.planet},{...trip.ship,planet:sky.shipPlace},
      {...fortress.root.position,planet:sky.fortPlace}]
    if(trip.orbitalPad)actors.push(trip.orbitalPad)
    if(reserve){
      const [x,y,z]=reserve.hull.position
      actors.push({x,y,z,planet:reserve.place})
    }
    return actors
  }
  const pilot=()=>{
    const hand=rig()==='Pilot',ship=rig()==='Kestrel'
    if(!hand&&!ship||trip.menu||trip.warping||trip.state.sky.shipBay&&ship)return
    const pos=ship?trip.ship:{...player,bootSurface:trip.state.sea.bootSurface}
    if(pos.y<22000)return
    const actor=operator('solo',trip.planet,pos,ship?'craft':undefined,industry.miner?1:0,ship&&industry.miner,
      miningModifiers(hand?industry.handGear:industry.gear),b=>nearBody(b,bodies(),22))
    actor.blockDrill=(target,b)=>bodies().slice(1).some(q=>cutsPad(b,target.cell,q))
    return actor
  }
  const cancel=()=>extract?.cancel('solo')
  return {cancel,scan:view.scan,release(){extract?.stopDrilling('solo')},
    get collecting(){return !!extract?.pulling('solo')},
    click(){
      sync()
      const a=pilot()
      if(!a)return false
      const aim=sight(trip.planet,belt,camera,a.pos,a.hand)
      a.full=q=>((a.hand?industry.stock:industry.hold)[q.item]||0)+q.amount>MAX_STACK
      notify(extract.toggle(belt,a,aim.yaw,aim.pitch,aim.prefer,a.hand))
      return true
    },
    aim:range=>rockAim(trip.planet,sync(),camera,range),
    launch(v){
      if(v.speed===930&&rig()==='Kestrel'&&industry.miner){
        v.heavy=true;sound.play('starcannon','combat',.85,1,v.origins[0],640)
      }
    },
    impact(from,to,v){
      if(to.y<21700||v.speed!==930)return false
      const hit=asteroidHit(trip.planet,from,to,0,sync())
      if(!hit)return false
      const point=lerpPoint(from,to,hit.t)
      const message=fracture(belt,hit.rock,point,v.heavy,bodies())
      if(message)notify(message)
      view.strike(point,v.heavy)
      return true
    },
    step(dt){
      sync()
      belt.time+=dt
      if((cycle+=dt)>=1){
        cycle%=1
        if(Object.keys(belt.sites).length)recoverSites(belt,bodies())
      }
      if(!cutting()&&!industry.miner)cancel()
      if(extract.drilling('solo')){
        const a=pilot()
        if(!cutting()||!a?.hand)cancel()
        else{
          const {yaw,pitch}=sight(trip.planet,belt,camera,a.pos,true)
          extract.aimDrill('solo',yaw,pitch)
        }
      }
      extract.step(belt,pilot,(a,p)=>{
        if(!addStock(a.hand?industry.stock:industry.hold,p.item,p.amount))return false
        industry.markChanged()
        notify('+'+p.amount+' '+items[p.item].name+(a.hand?' · Pack':' · Hold'))
        return true
      },(_,msg)=>notify(msg))
    },
    draw(reduced){
      sync()
      const ship=rig()==='Kestrel'
      const craft={id:'craft',pos:trip.ship,orbit:trip.state.lunar?0:trip.state.sky.afterburner,miner:industry.miner,hull:trip.hull,
        running:trip.state.flight!=='park',local:ship}
      view.draw({planet:trip.planet,belt,at:ship?trip.ship:player,ships:[craft],local:'solo',hand:!ship,ship,
        gear:ship?industry.gear:industry.handGear,hold:industry.hold,cutting:cutting(),reduced,
        pulls:extract.frame(trip.planet),auto:extract.auto.has('solo'),resolve:id=>id==='craft'?trip.ship:player})
    }}
}
