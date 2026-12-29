import {isRoad,rollingSpeed} from '../src/driving.ts'
import {hourAt} from '../src/sky-clock.js'
import {railCovered} from '../src/tracks.ts'
import {autoLights,headlights,signals,nextBeam,roadMotion,trainStops} from '../src/road-signals.ts'
import {fort,hangar} from './fleet-pose.mjs'

// These belong to the current drive only. Never add settings or inferred
// lamp states to the stored vehicle, pilot, or movement input.
export function roadLamps(g){
  const station=trainStops()
  let trainMotion=0
  function available(v){
    if(!v||v.air||v.task||v.lock||v.inLock||v.docked||v.carrier)return false
    if(isRoad(v.kind)||v.kind==='Rail')return true
    if(!fort(v.kind)||hangar(g.s.fleet.meridian,v))return false
    const w=g.world(v.planet)
    return !v.lifting&&w.water(v.x,v.z)-w.floor(v.x,v.z)<=1.35
  }
  function active(v){
    const p=g.s.players[v.driver]
    if(p&&p.seat===v.id&&p.planet===v.planet&&!p.transit)return g.active.get(p.id)
  }
  function read(v){
    const a=active(v),rail=v.kind==='Rail'
    if(!a&&!(rail&&(v.route.calling||trainMotion)))return 0
    if(!available(v))return 0
    const w=g.world(v.planet),at=g.s.tick
    const covered=Number.isFinite(w.passage(v.x,v.y+.7,v.z)?.top)||rail&&railCovered(v.route,(x,z)=>w.floor(x,z))
    const auto=autoLights(hourAt(w.p.sky,at),covered)
    if(!a)return trainMotion|(auto?headlights:0)
    const d=a.input,control=!a.held&&a.until>=at&&d?.seat===v.id&&d.planet===v.planet&&d.epoch===v.epoch?d:null
    const speed=rail?v.route.speed:isRoad(v.kind)?rollingSpeed(v.road):v.trackSpeed??0
    // Space raises a fortress. Only opposing throttle applies its track brake.
    const brake=rail?control?.lift>0:isRoad(v.kind)&&control?.brake
    const motion=roadMotion(speed,control?.move??0,brake)||(rail?trainMotion:0)
    const drive=a.roadLights
    const override=drive?.vehicle===v&&drive.epoch===v.epoch&&drive.planet===v.planet?drive.beam:undefined
    return signals(auto,override,motion)
  }
  function toggle(a,v,planet){
    if(!v||active(v)!==a||a.held||planet!==v.planet||!available(v))throw Error('Drive a ground vehicle first')
    if(g.s.tick<(a.roadLights?.next??0))return false
    const beam=nextBeam(read(v))
    a.roadLights={vehicle:v,epoch:v.epoch,planet,beam,next:g.s.tick+2}
    return false
  }
  function step(){
    for(const a of g.active.values()){
      const drive=a.roadLights
      if(!drive)continue
      const v=drive.vehicle
      if(active(v)!==a||drive.epoch!==v.epoch||drive.planet!==v.planet||!available(v))delete a.roadLights
    }
    const v=g.s.fleet.train,r=v.route
    trainMotion=station(g.s.tick/20,r.speed,!!(r.goal||r.calling),!!v.driver)
    if(!v.driver&&!r.calling&&r.speed)trainMotion=0
  }
  return {read,toggle,step}
}
