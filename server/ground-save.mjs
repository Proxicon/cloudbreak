import {isRoad,profiles,validDrive} from '../src/driving.ts'
import {isGarage} from '../src/garage.ts'
import {orbitCeiling} from '../src/orbital-flight.js'
import {BELT,CROSSING} from '../src/lunar.js'

// Garage ownership is implicit. An absent pilot/model key is an unused
// vehicle, not a second copy waiting at Home.
export const garageId=(owner,kind)=>owner+'-'+kind
export const deliveryTicks={fetch:100,approach:60,deploy:68}
const keys=Object.entries
const check=ok=>{if(!ok)throw Error('Invalid ground fleet checkpoint')}
const bounded=(n,bound)=>Number.isFinite(n)&&Math.abs(n)<=bound
const pose=(q,ceiling=orbitCeiling+50)=>q&&bounded(q.x,300000)&&bounded(q.z,300000)&&bounded(q.y,ceiling)&&Number.isFinite(q.yaw)
const counter=n=>Number.isSafeInteger(n)&&n>=0

// Also used by the background SQLite writer. Validate before starting the
// transaction so a corrupt wheel state cannot replace a recoverable world.
export function groundSchema(s){
  const calls=s.groundCalls??{}
  check(typeof calls==='object'&&!Array.isArray(calls))
  let version=s.groundCalls?4:1
  for(const [id,v] of keys(s.fleet)){
    if(v.trackSpeed!==undefined)check(bounded(v.trackSpeed,100))
    if(v.task?.delivery||v.task?.kind==='delivery')check(calls[v.owner]?.ship===id)
    if(v.task?.cargo&&isGarage(s.fleet[v.task.cargo]?.kind))check(s.fleet[v.task.cargo].lock===id)
    if(!isRoad(v.kind)){check(v.road===undefined);continue}
    if(!isGarage(v.kind)&&v.road===undefined)continue
    version=4
    const hull=s.fleet[v.carrier]
    const crossing=hull?.lunar?.leg==='cross'&&hull.planet===0&&hull.y===v.y
    check(id===v.id&&pose(v,crossing?BELT+CROSSING+1:undefined)&&counter(v.epoch)&&Number.isInteger(v.planet)&&s.planets[v.planet])
    if(isGarage(v.kind)){
      check(Object.hasOwn(s.players,v.owner)&&id===garageId(v.owner,v.kind))
      check(!v.task&&!v.docked&&!v.inLock)
      const seats=new Set()
      for(const p of Object.values(s.players))if(p.seat===id){
        check(p.planet===v.planet&&counter(p.chair)&&p.chair<profiles[v.kind].seats&&!seats.has(p.chair))
        check((p.id===v.driver)===(p.chair===0&&!!v.driver))
        if(p.seatUntil!==undefined)check(counter(p.seatUntil))
        seats.add(p.chair)
      }
      if(v.driver)check(s.players[v.driver]?.seat===id&&seats.has(0))
      if(v.carrier||v.lock){
        const ship=s.fleet[v.carrier||v.lock]
        check(ship?.kind==='Kestrel'&&ship.id===v.owner+'-Kestrel'&&ship.owner===v.owner&&ship.planet===v.planet)
        check(v.road===undefined&&(!v.carrier||v.carrier===ship.id&&!seats.size))
        if(v.lock){
          const t=ship.task
          check(v.lock===ship.id&&t?.cargo===id&&(calls[v.owner]?.kind!==v.kind||t.delivery===true))
          check(['load','deploy','retrieve'].includes(t.kind)&&!!v.carrier===(t.kind==='deploy'))
          check([t.from,t.site,t.to].every(q=>pose(q)&&q.planet===v.planet))
          check(counter(t.start)&&t.start<=s.tick&&counter(t.duration)&&t.start+t.duration>s.tick)
          if(t.kind==='retrieve')check(t.operator===v.owner&&seats.size===1&&seats.has(0)&&s.players[v.owner].seat===id)
          else check(!seats.size&&(!t.enter||t.enter===v.owner))
        }
      }
    }
    if(v.road!==undefined){
      check(validDrive(v.road,v.kind)&&v.road.x===v.x&&v.road.y===v.y&&v.road.z===v.z)
    }
  }
  for(const [id,p] of keys(s.players)){
    if(p.chair!==undefined||p.seatUntil!==undefined)
      check(p.id===id&&isGarage(s.fleet[p.seat]?.kind))
    if(p.nextCall!==undefined)check(counter(p.nextCall)&&p.nextCall<=s.tick+12)
  }
  for(const [id,call] of keys(calls)){
    check(Object.hasOwn(s.players,id)&&call&&isGarage(call.kind))
    check(pose(call.site)&&Number.isInteger(call.planet)&&s.planets[call.planet])
    check(counter(call.until)&&call.until>s.tick)
    const v=s.fleet[garageId(id,call.kind)]
    check(v?call.source===v.epoch&&!v.driver&&!Object.values(s.players).some(p=>p.seat===v.id):call.source===null)
    if(call.ship===undefined){check(call.until<=s.tick+40);continue}
    const ship=s.fleet[call.ship],t=ship?.task
    check(call.ship===id+'-Kestrel'&&ship?.owner===id&&ship.kind==='Kestrel'&&!ship.miner&&!ship.driver&&
      !ship.docked&&!ship.carrier&&!ship.lunar&&!ship.lock&&!Object.values(s.players).some(p=>p.seat===ship.id))
    const {stage}=call
    check(t?.delivery===true&&typeof stage==='string'&&Object.hasOwn(deliveryTicks,stage)&&t.stage===stage&&t.duration===deliveryTicks[stage]&&
      counter(t.start)&&t.start<=s.tick&&s.tick<t.start+t.duration)
    check(pose(t.from)&&s.planets[t.from.planet]&&[t.to,t.site].every(q=>pose(q)&&q.planet===call.planet))
    check(t.site.x===call.site.x&&t.site.z===call.site.z&&t.site.y===call.site.y&&t.site.yaw===call.site.yaw-Math.PI)
    if(t.jump)check(pose(t.jump)&&t.jump.planet===call.planet&&t.crossAt===t.start+14)
    else check(t.crossAt===undefined&&!t.berth)
    if(t.berth)check((t.berth.docked==='meridian'&&!t.berth.carrier||t.berth.carrier==='meridian'&&!t.berth.docked)&&
      (!t.berth.dockPilot||Object.hasOwn(s.players,t.berth.dockPilot)))
    check(ship.planet===(t.jump&&s.tick<t.crossAt?t.from.planet:call.planet))
    const left=stage==='fetch'?deliveryTicks.approach+deliveryTicks.deploy:stage==='approach'?deliveryTicks.deploy:0
    check(call.until===t.start+t.duration+left)
    if(stage==='fetch')check(!v?.carrier&&!v?.lock)
    else check(v?.carrier===ship.id&&t.to.x===t.site.x&&t.to.z===t.site.z&&t.to.y===t.site.y+23)
    if(stage==='deploy')check(t.kind==='deploy'&&t.cargo===v.id&&v.lock===ship.id&&!t.enter&&!t.jump)
    else check(t.kind==='delivery'&&!t.cargo&&!v?.lock)
  }
  return version
}
