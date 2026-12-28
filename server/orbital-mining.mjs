import {asteroidHit,children,distance,fields,lerpPoint,newBelt,validBelt} from '../src/asteroids.js'
import {Extractors,fracture,nearBody,recoverSites,operator} from '../src/space-mining.js'
import {addStock,items,MAX_STACK} from '../src/industry.ts'
import {miningModifiers} from '../src/shipyard.ts'
import {oreHold} from './shipyard.mjs'
import {cutsPad} from '../src/orbital-flight.js'

const bodies=g=>{
  const fleet=Object.values(g.s.fleet)
  return [...Object.values(g.s.players).filter(p=>!p.seat),...fleet,
    ...fleet.filter(v=>v.task?.kind==='land'||v.task?.kind==='recall'&&v.task.route).map(v=>v.task.to)]
}
function notice(g,id,message){
  const a=g.active.get(id)
  if(a)a.orbitNote={message,tick:g.s.tick}
}
export function initOrbit(g){
  if(!validBelt(g.s.asteroids))throw Error('Invalid asteroid data')
  g.s.asteroids??=newBelt()
  g.extractors=new Extractors()
}
function actor(g,id){
  const p=g.s.players[id],v=g.s.fleet[p?.seat],a=g.active.get(id)
  if(!a||a.held||a.until+12<g.s.tick||p.transit||(v??p).y<22000||
    v&&(v.kind!=='Kestrel'||v.planet!==p.planet||v.task||v.docked||v.carrier||v.driver!==id||v.lock||v.inLock))return
  const who=operator(id,p.planet,v??p,v?.id,v?.epoch,!!v?.miner,miningModifiers(v?v.gear:p.handGear),b=>nearBody(b,bodies(g),22))
  who.blockDrill=(target,b)=>Object.values(g.s.fleet).some(ship=>!ship.carrier&&ship.kind==='Kestrel'&&
    (cutsPad(b,target.cell,ship)||ship.task?.to&&cutsPad(b,target.cell,ship.task.to)))
  return who
}
export function orbitCut(g,p,m){
  if(m.cancel===true){g.extractors.cancel(p.id);return false}
  const a=g.active.get(p.id),owner=actor(g,p.id)
  if(!owner||p.planet!==m.planet||!Number.isFinite(m.yaw)||!Number.isFinite(m.pitch)||Math.abs(m.pitch)>Math.PI/2||
    a.nextOrbit>g.s.tick)throw Error('Check extraction controls')
  a.nextOrbit=g.s.tick+2
  a.charge=a.lockInput=a.harvest=undefined
  const bag=owner.hand?p.stock:g.s.industry.yard?.holds[owner.source]
  owner.full=q=>(bag?.[q.item]||0)+q.amount>MAX_STACK
  notice(g,p.id,g.extractors.toggle(g.s.asteroids,owner,m.yaw,m.pitch,m.prefer,owner.hand&&m.held===true))
  return false
}
export function strike(g,b,from){
  const s=g.s.asteroids,hit=asteroidHit(b.planet,from,b,0,s)
  if(!hit)return false
  const before=s.sites[hit.rock.id]?.face
  const at=lerpPoint(from,b,hit.t),status=fracture(s,hit.rock,at,b.heavy,bodies(g))
  const site=s.sites[hit.rock.id]
  if(site?.until||!before&&site?.face)g.industryDirty=true
  if(status)notice(g,b.shooter,status)
  g.events.push({...at,tick:g.s.tick,type:'asteroid',id:b.id,planet:b.planet,heavy:b.heavy})
  return true
}
export function stepOrbit(g){
  const s=g.s.asteroids
  s.time+=.05
  // A click queues one bite. Repeated bites require the same fresh steering
  // lease as a terrain cutter. Rare crystals keep their independent lock.
  for(const [id,a] of g.active)if(a.until<g.s.tick&&g.extractors.drilling(id))g.extractors.stopDrilling(id)
  if(g.s.tick%20===0&&Object.keys(s.sites).length)recoverSites(s,bodies(g))
  g.extractors.step(s,id=>actor(g,id),(a,q)=>{
    const bag=a.hand?g.s.players[a.owner].stock:oreHold(g,g.s.fleet[a.source])
    if(!addStock(bag,q.item,q.amount))return false
    g.industryDirty=true;g.s.industry.rev++
    notice(g,a.owner,'+'+q.amount+' '+items[q.item].name+(a.hand?' · Pack':' · Hold'))
    return true
  },(id,message)=>notice(g,id,message))
}
export function orbitFrame(g,p,a){
  const origin=g.s.fleet[p.seat]??p
  if(origin.y<16500)return
  const belt=g.s.asteroids,extra=belt.extra.filter(v=>v.planet===p.planet&&distance(origin,v)<13000),sites={}
  function include(b){
    const m=belt.sites[b.id]
    if(!m)return
    sites[b.id]=m
    if(m.split!==undefined)for(const child of children(b,belt))include(child)
  }
  for(const field of fields(p.planet)){
    if(distance(field,origin)>13000)continue
    for(const b of field.rocks)include(b)
  }
  for(const b of extra)include(b)
  return {asteroids:{...belt,extra,sites},orbital:{pulls:g.extractors.frame(p.planet),auto:g.extractors.auto.has(p.id),
    note:a.orbitNote&&a.orbitNote.tick>g.s.tick-50?a.orbitNote:undefined}}
}
