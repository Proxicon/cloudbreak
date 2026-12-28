import {asteroidHit,distance,fields,lerpPoint,newBelt,validBelt} from '../src/asteroids.js'
import {Extractors,fracture,nearBody,recoverSites,operator} from '../src/space-mining.js'
import {addStock,items,MAX_STACK} from '../src/industry.ts'
import {miningModifiers} from '../src/shipyard.ts'
import {oreHold} from './shipyard.mjs'

const bodies=g=>[...Object.values(g.s.players).filter(p=>!p.seat),...Object.values(g.s.fleet)]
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
  return operator(id,p.planet,v??p,v?.id,v?.epoch,!!v?.miner,miningModifiers(v?v.gear:p.handGear),b=>nearBody(b,bodies(g),22))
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
  notice(g,p.id,g.extractors.toggle(g.s.asteroids,owner,m.yaw,m.pitch,m.prefer))
  return false
}
export function strike(g,b,from){
  const s=g.s.asteroids,hit=asteroidHit(b.planet,from,b,0,s)
  if(!hit)return false
  const at=lerpPoint(from,b,hit.t),status=fracture(s,hit.rock,at,b.heavy,bodies(g))
  if(status)notice(g,b.shooter,status)
  g.events.push({...at,tick:g.s.tick,type:'asteroid',id:b.id,planet:b.planet,heavy:b.heavy})
  return true
}
export function stepOrbit(g){
  const s=g.s.asteroids
  s.time+=.05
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
  for(const field of fields(p.planet)){
    if(distance(field,origin)>13000)continue
    for(const b of field.rocks)if(belt.sites[b.id])sites[b.id]=belt.sites[b.id]
  }
  for(const b of extra)if(belt.sites[b.id])sites[b.id]=belt.sites[b.id]
  return {asteroids:{...belt,extra,sites},orbital:{pulls:g.extractors.frame(p.planet),auto:g.extractors.auto.has(p.id),
    note:a.orbitNote&&a.orbitNote.tick>g.s.tick-50?a.orbitNote:undefined}}
}
