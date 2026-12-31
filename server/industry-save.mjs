import {validProspect} from '../src/prospect-save.ts'
import {validLights,validStock,materials,maxHP} from '../src/industry.ts'
import {validGear,validOrder} from '../src/shipyard.ts'
import {validOutposts} from '../src/outpost.ts'
import {members} from './bases.mjs'

const validId=(s,prefix)=>typeof s==='string'&&new RegExp('^'+prefix+'-[1-9][0-9]{0,15}$').test(s)
const object=o=>o&&typeof o==='object'&&!Array.isArray(o)
const check=ok=>{if(!ok)throw Error('Invalid mining and construction checkpoint')}
export const validCommand=cmd=>typeof cmd==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(cmd)

// Also called by the asynchronous checkpoint writer. IDs are global so a
// planet transfer cannot accidentally expose a crate on a different planet.
export function industrySchema(s){
  if(s.industry===undefined){
    check(s.schema<5&&!Object.values(s.players).some(p=>p.stock!==undefined)&&
      !Object.values(s.planets).some(w=>w.prospect!==undefined||w.lights!==undefined||members(w).some(m=>m.base||m.uid||m.material)))
    return 1
  }
  const i=s.industry
  const pilot=id=>typeof id==='string'&&Object.hasOwn(s.players,id)
  check(object(i)&&object(i.bases)&&object(i.stores)&&object(i.history)&&Number.isSafeInteger(i.rev)&&i.rev>=0)
  for(const p of Object.values(s.players))check(validStock(p.stock)&&(p.handGear===undefined||validGear(p.handGear)))
  if(i.yard!==undefined){
    const y=i.yard
    check(y?.version===1&&object(y.holds)&&object(y.orders))
    for(const [id,bag] of Object.entries(y.holds))check(s.fleet[id]?.kind==='Kestrel'&&validStock(bag))
    for(const [id,paid] of Object.entries(y.orders))check(pilot(id)&&validOrder(paid))
  }
  for(const [id,v] of Object.entries(s.fleet)){
    if(v.gear!==undefined)check(v.kind==='Kestrel'&&validGear(v.gear))
    if(v.dockPilot!=null)check(v.kind==='Kestrel'&&pilot(v.dockPilot))
    if(v.miner!==undefined)check(v.miner===true&&v.kind==='Kestrel'&&pilot(v.owner)&&v.id===id&&
      Number.isInteger(v.serial)&&v.serial>=1&&v.serial<=63&&id===v.owner+'-Miner-'+v.serial)
    if(v.carrier==='meridian'&&v.kind==='Kestrel')check(!v.driver&&!v.docked&&!v.task&&!v.lock&&
      !Object.values(s.players).some(p=>p.seat===v.id)&&v.planet===s.fleet.meridian.planet)
  }
  for(const [id,b] of Object.entries(i.bases))check(validId(id,'base')&&b?.id===id&&
    (b.owner===null||pilot(b.owner))&&typeof b.shared==='boolean'&&typeof b.build==='boolean'&&
    Number.isInteger(b.planet)&&s.planets[b.planet]&&Number(id.slice(5))<s.nextId)
  const seen=new Set(),crates=new Set(),assigned=new Set()
  for(const w of Object.values(s.planets)){
    check(validLights(w.lights,w.id,pilot))
    check(validProspect(w.prospect)&&w.prospect.seed===w.seed)
    // Old quick foundations were uncapped. Limit new placements in buildAction.
    check(Array.isArray(w.buildings)&&
      (w.modules===undefined||Array.isArray(w.modules)&&w.modules.length<=4096))
    for(const m of members(w)){
      check(validId(m.uid,'part')&&!seen.has(m.uid)&&Number(m.uid.slice(5))<s.nextId&&
        i.bases[m.base]?.planet===w.id&&[m.x,m.y,m.z].every(x=>Number.isFinite(x)&&Math.abs(x)<=300000)&&
        (m.owner==null||pilot(m.owner))&&Number.isInteger(m.hp)&&m.hp>=0&&m.hp<=maxHP(m.material)&&
        (m.material===undefined||typeof m.material==='string'&&Object.hasOwn(materials,m.material)))
      if(m.k!==undefined){
        check(Number.isInteger(m.k)&&m.k>=0&&m.k<=(w.id===7?14:12)&&Number.isInteger(m.r)&&m.r>=0&&m.r<4)
        if(w.id===7)check(m.lunar===true&&i.outposts!==undefined&&pilot(m.owner)&&pilot(i.bases[m.base].owner))
        else check(!m.lunar)
      }
      if(m.k===12)crates.add(m.uid)
      seen.add(m.uid);assigned.add(m.base)
    }
  }
  check(assigned.size===Object.keys(i.bases).length)
  for(const [id,v] of Object.entries(i.stores))check((crates.has(id)||id.startsWith('vehicle-')&&Object.hasOwn(s.fleet,id.slice(8)))&&
    validStock(v?.stock)&&typeof v.shared==='boolean')
  for(const [id,history] of Object.entries(i.history)){
    check(pilot(id)&&Array.isArray(history)&&history.length<=32)
    const commands=new Set()
    for(const r of history){
      check(validCommand(r?.cmd)&&!commands.has(r.cmd)&&typeof r.message==='string'&&r.message.length<=128)
      commands.add(r.cmd)
    }
  }
  if(i.outposts!==undefined){
    const modules=s.planets[7]?.modules??[]
    check(validOutposts(i.outposts,modules,pilot,id=>typeof id==='string'&&Object.hasOwn(s.fleet,id)&&s.fleet[id].kind==='Kestrel'))
    const byId=new Map(modules.map(m=>[m.uid,m])),pads=new Set()
    for(const site of i.outposts.sites){
      check(site.owner===byId.get(site.id).owner&&site.clock<=s.tick/20)
      for(const link of site.links)if(byId.get(link.id).k===14)pads.add(link.id)
    }
    for(const m of modules){
      if(m.k===12)check(Object.hasOwn(i.stores,m.uid))
      if(m.k===14)check(pads.has(m.uid))
    }
    return 9
  }
  return 5
}
