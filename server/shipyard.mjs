import {deliver,fit,funded,takeCargo} from '../src/shipyard.ts'
import {MAX_STACK} from '../src/industry.ts'
import {hangar,relative,openPad} from './operations.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const ships=g=>Object.values(g.s.fleet).filter(v=>v.kind==='Kestrel')
const yard=g=>g.s.industry.yard??={version:1,orders:{},holds:{}}
export const oreHold=(g,v)=>yard(g).holds[v.id]??={}
const atDock=(v,ark)=>v?.kind==='Kestrel'&&v.docked===ark.id&&v.planet===ark.planet&&!v.task&&!v.lock
const onDeck=(p,ark)=>!p.seat&&!p.jet&&!p.swim&&!p.transit&&hangar(ark,p)&&Math.abs(p.y-ark.y-20)<1
const present=(g,p)=>onDeck(p,g.s.fleet.meridian)||atDock(g.s.fleet[p.seat],g.s.fleet.meridian)||
  p.seat===g.s.fleet.meridian.id
const label=v=>v.miner?'Miner '+v.serial:'Kestrel'
const vacant=(g,v)=>!v.driver&&!v.task&&!v.lock&&v.claimAt<=g.s.tick&&
  !Object.values(g.s.players).some(p=>p.seat===v.id)

// Use the same seven landing positions as flight. An in-progress approach
// or a walker on a pad must not be displaced by a newly assembled ship.
function berth(g,v={kind:'Kestrel'}){
  const ark=g.s.fleet.meridian
  check(!ark.task,'Meridian busy')
  for(const x of [0,-75,75,-150,150,-225,225]){
    const q=relative(ark,x,20,174)
    if(!openPad(g,v,q))continue
    const blocked=o=>o.planet===q.planet&&Math.abs(o.y-q.y)<18&&Math.hypot(o.x-q.x,o.z-q.z)<30
    if(Object.values(g.s.players).some(p=>!p.seat&&blocked(p)))continue
    if(Object.values(g.s.fleet).some(o=>o!==v&&!o.carrier&&blocked(o)))continue
    return q
  }
  throw Error('Hangar full · clear a berth first')
}

export function spawnMiner(g,p){
  const serial=ships(g).filter(v=>v.owner===p.id&&v.miner).length+1
  check(serial<=63,'Shipyard full')
  const id=p.id+'-Miner-'+serial
  check(!g.s.fleet[id],'Ship already commissioned')
  const q=berth(g)
  g.s.fleet[id]={id,kind:'Kestrel',miner:true,serial,...q,owner:p.id,driver:null,
    claimAt:0,carrier:null,docked:g.s.fleet.meridian.id,items:[],mode:'surface',epoch:0,air:false}
  return 'Miner '+serial+' berthed for '+p.name+' · use Shipyard to board'
}

export function yardView(g,p){
  const ark=g.s.fleet.meridian,seat=g.s.fleet[p.seat],data=g.s.industry.yard
  const here=present(g,p),hand=p.handGear??{}
  const hold=seat?.kind==='Kestrel'?data?.holds[seat.id]??{}:undefined
  const fleet=ships(g)
  const available=fleet.filter(v=>here&&(atDock(v,ark)||v.carrier===ark.id)&&
    (v.owner===p.id||v.dockPilot===p.id))
  const source=available.find(v=>v.id===p.seat&&v.dockPilot===p.id)??available.find(v=>v.dockPilot===p.id)
  const orders=Object.values(g.s.players).map(o=>({owner:o.id,name:o.name,paid:data?.orders[o.id]??{}}))
  orders.sort((a,b)=>Number(b.owner===p.id)-Number(a.owner===p.id))
  const hulls=available.map(v=>({
    id:v.id,name:(v.owner===p.id?'':g.s.players[v.owner].name+' · ')+label(v),gear:v.gear??{},hold:data?.holds[v.id]??{},
    unload:atDock(v,ark)&&v.dockPilot===p.id,own:v.owner===p.id,
    stowed:v.carrier===ark.id,free:vacant(g,v)
  }))
  // Wrist calls can reach personal miners outside the current planet or hangar.
  const calls=seat?undefined:fleet.filter(v=>v.miner&&v.owner===p.id).map(v=>({id:v.id,name:label(v)}))
  return {hold,yard:{present:here,orders,ships:hulls,source:source?.id,seated:p.seat,hand,board:onDeck(p,ark),calls}}
}

export function yardAction(g,p,m){
  const ark=g.s.fleet.meridian
  check(present(g,p)&&!ark.task,'Dock at Meridian or step onto its hangar deck')
  const data=yard(g),fleet=g.s.fleet
  const target=typeof m.ship==='string'&&Object.hasOwn(fleet,m.ship)?fleet[m.ship]:null
  if(m.op==='deliver'||m.op==='construct'){
    check(typeof m.owner==='string'&&Object.hasOwn(g.s.players,m.owner),'Choose a pilot')
    const owner=g.s.players[m.owner],paid=data.orders[owner.id]??{}
    if(m.op==='construct'){
      check(funded(paid),'Finish the material order')
      const message=spawnMiner(g,owner)
      delete data.orders[owner.id]
      return message
    }
    if(m.ship)check(atDock(target,ark)&&target.dockPilot===p.id,'Only the docking pilot can deliver')
    const n=deliver(paid,p.stock,target?data.holds[target.id]:undefined)
    check(n,'No outstanding materials available')
    data.orders[owner.id]=paid
    return 'Delivered '+n+' ingots for '+owner.name+(funded(paid)?' · ready to construct':'')
  }
  if(m.op==='fit'&&m.ship==='hand'){
    const gear=p.handGear??{}
    check(fit(gear,m.key,p.stock),'Check rare elements and installed equipment')
    p.handGear=gear
    return 'Handheld upgrade fitted'
  }
  check(target?.kind==='Kestrel'&&target.owner===p.id&&(atDock(target,ark)||target.carrier===ark.id),
    'Select your own ship at Meridian')
  if(m.op==='takeCargo'){
    check(atDock(target,ark)&&target.dockPilot===p.id,'Dock your own ship first')
    check(takeCargo(p.stock,data.holds[target.id]??{},MAX_STACK),'Hold empty or pack full')
    return 'Ore moved to pack'
  }
  if(m.op==='fit'){
    const gear=target.gear??{}
    check(fit(gear,m.key,p.stock),'Check rare elements and installed equipment')
    target.gear=gear
    return label(target)+' upgraded'
  }
  check(onDeck(p,ark),'Step onto the hangar deck')
  check(vacant(g,target),'Ship occupied or reserved')
  if(m.op==='stow'){
    check(atDock(target,ark),'Already stowed')
    target.carrier=ark.id
    target.docked=null
    delete target.dockPilot
    Object.assign(target,relative(ark,0,0,0))
    g.carry(target)
    return label(target)+' secured for travel'
  }
  check(m.op==='boardHull','Select a ship')
  if(target.carrier===ark.id){
    const q=berth(g,target)
    Object.assign(target,q,{docked:ark.id,carrier:null,dockPilot:p.id})
    g.carry(target)
  }
  // The boarding shuttle only runs between the deck and an empty
  // personal ship in this hangar. Ordinary boarding rules still apply.
  check(hangar(ark,target),'Ship outside the hangar')
  Object.assign(p,relative(target,0,0,12))
  g.board(p,target)
  return 'Aboard '+label(target)+' · M to launch'
}
