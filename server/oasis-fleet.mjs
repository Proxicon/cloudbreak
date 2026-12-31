import {worlds} from '../src/orbital.ts'
import {spend} from '../src/industry.ts'
import {hullCapacity,tankCapacity,tankCost,rackSites,portOffset,pipeReach,lipOffset,tapOffset} from '../src/oasis-hardware.js'
import {trace} from './bases.mjs'
import {relative} from './fleet-pose.mjs'
import {present} from './yard-access.mjs'
import {validCommand} from './industry-save.mjs'
import {mounted,parked,tankPose,parkingFeet,speed,hitchHint,tankerBlocked} from './tanker-fit.mjs'
export {tankerBlocked}
export {validTankers} from './tanker-save.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const amount=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const distance=(a,b)=>a.planet===b.planet?Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z):Infinity
const available=v=>!v.lunar&&!v.carrier&&!v.docked&&!v.task&&!v.lock&&!v.inLock&&!v.cruise
const free=(g,v)=>!v.driver&&!v.task&&!v.lock&&!v.inLock&&v.claimAt<=g.s.tick&&
  !Object.values(g.s.players).some(q=>q.seat===v.id)

function onBoard(g,v){
  let litres=(v.waterL??0)+(mounted(g,v)?.waterL??0)
  if(v.kind==='Meridian')for(const other of Object.values(g.s.fleet)){
    if(other.kind==='Kestrel'&&(other.carrier===v.id||other.docked===v.id))litres+=onBoard(g,other)
  }
  return litres
}
export function recallWater(g,v,destination){
  if(!v||v.planet===destination&&!v.lunar)return
  const litres=onBoard(g,v)
  check(!litres,litres.toLocaleString('en-US')+' L on '+worlds[v.planet]+' · Pilot delivery required')
}

// The owner travels back to a stranded loaded hull. It stays on its planet.
function rescueShip(g,p){
  if(p.seat||p.transit||p.jet||p.swim)return
  const ships=Object.values(g.s.fleet).filter(v=>v.owner===p.id&&v.kind==='Kestrel')
  if(ships.some(v=>v.planet===p.planet||!onBoard(g,v)&&free(g,v)))return
  return ships.find(v=>onBoard(g,v)&&free(g,v)&&available(v)&&!v.air&&!v.afloat)
}
function rescue(g,p,id){
  const v=rescueShip(g,p)
  check(v&&v.id===id,'No stranded water ship to recover')
  const q=relative(v,0,0,12)
  q.y=g.ground(q,true)
  check(Math.abs(q.y-v.y)<4&&g.safe(q,p),'Clear the boarding area at the water ship')
  const old=relative(p,0,0,0)
  Object.assign(p,q)
  try{g.board(p,v)}catch(e){Object.assign(p,old);throw e}
  g.carry(v)
}
function cue(g,at,type,fields={}){
  const {x,y,z,planet}=at
  g.events.push({x,y,z,planet,type,...fields,id:g.s.nextId++,tick:g.s.tick})
}
function build(g,p,m,a){
  const state=g.s.industry,history=state.history[p.id]??[]
  check(present(g,p)&&!g.s.fleet.meridian.task,'Visit the Meridian hangar to build a tanker')
  const cmd=m.cmd??('tanker_'+m.rev)
  check(validCommand(cmd),'Missing tanker order number')
  const duplicate=history.find(h=>h.cmd===cmd)
  if(duplicate){a.receipt=duplicate;return}
  check(m.rev===state.rev,'Supplies changed · check the cost again')
  check(g.s.tankers.length<128,'Shared fleet full')
  const rack=rackSites.findIndex((_,i)=>!g.s.tankers.some(t=>t.rack===i))
  check(rack>=0,'Clear a pickup rack outside Meridian')
  const at=tankPose(g,{rack})
  check(!Object.values(g.s.fleet).some(v=>!v.carrier&&distance(v,at)<22)&&
    !Object.values(g.s.players).some(q=>!q.seat&&distance(q,at)<8),'Move clear of the pickup rack')
  check(spend([p.stock],tankCost),'Need 10 iron, 6 copper and 2 titanium ingots in your pack')
  g.s.tankers.push({id:'tanker-'+g.s.nextId++,rack,waterL:0,open:false})
  a.receipt={cmd,message:'Tanker ready · Launch and follow the cyan rack lights'}
  history.push(a.receipt)
  state.history[p.id]=history.slice(-32)
  state.rev++
  cue(g,at,'tankBuild',{actor:p.id})
}

function access(g,p,t,at){
  if(p.seat||p.transit||!parked(t)||p.planet!==t.planet)return false
  const eye=relative(p,0,1.45,0)
  if(distance(eye,at)>4.2)return false
  const w=g.world(p.planet)
  if(trace(w.p,eye,at))return false
  for(let i=1;i<12;i++){
    const f=i/12
    if(w.solid(eye.x+(at.x-eye.x)*f,eye.y+(at.y-eye.y)*f,eye.z+(at.z-eye.z)*f))return false
  }
  return true
}
export function tankerTap(g,p,target){
  return g.s.tankers.find(t=>parked(t)&&(!target||target===t.id)&&access(g,p,t,relative(t,...tapOffset)))??null
}
export function drawTap(g,p,target,want){
  const tank=tankerTap(g,p,target)
  if(!tank||!amount(want,250))return 0
  const moved=Math.min(tank.waterL,want)
  tank.waterL-=moved
  if(tank.open&&!tank.waterL)valve(g,tank,false,'Tank empty')
  return moved
}
function valveAt(g,p,id){
  return g.s.tankers.find(t=>parked(t)&&(!id||id===t.id)&&access(g,p,t,relative(t,0,1.15,2.14)))
}
function valve(g,t,open,reason,operator){
  t.open=open;t.reason=reason
  if(open)t.operator=operator
  else delete t.operator
  cue(g,t,'tankValve',{open,tanker:t.id})
}
// Only a new patch of standing water earns the pond objective. Existing
// rivers and seas are already wet. Save the observation with the crew so a
// disconnect or restart during the settling interval cannot erase the goal.
function observePool(g,id,at,n,dry){
  const owner=g.s.players[g.oasisCrew?.(id)??id]
  if(!owner?.oasisGoals||owner.oasisGoals[2]||n<=0)return
  const {x,z,planet}=at
  let pool=owner.pondCheck
  if(!pool||planet!==pool.planet||Math.floor(x/4)!==Math.floor(pool.x/4)||Math.floor(z/4)!==Math.floor(pool.z/4)){
    if(!dry)return
    pool=owner.pondCheck={planet,x,z,litres:0}
  }
  pool.litres+=n
  pool.until=g.s.tick+20
}
function settlePool(g,owner,water){
  const pool=owner.pondCheck
  if(!pool||pool.until>g.s.tick)return false
  delete owner.pondCheck
  const {planet,x,z}=pool
  if(pool.litres>=125&&Number.isFinite(water.level(g,planet,x,z)))g.oasisCredit(owner.id,'pond',1)
  return true
}
function channel(g,t,water){
  const at=relative(t,...lipOffset),w=g.world(t.planet)
  if(!t.waterL)return 'Tank empty'
  if(w.solid(at.x,at.y,at.z)||w.ice(at.x,at.z)>=at.y||trace(w.p,relative(t,0,1.15,2.14),at))
    return 'Outlet blocked · lower the channel bed'
  if(water.level(g,t.planet,at.x,at.z)>=at.y)return 'Water at outlet'
}
function flow(g,t,water){
  const at=relative(t,...lipOffset),reason=channel(g,t,water)
  if(reason){valve(g,t,false,reason);return}
  const request=Math.min(10,t.waterL)
  const dry=!Number.isFinite(water.level(g,t.planet,at.x,at.z))
  const moved=water.transfer(g,t.planet,at.x,at.y,at.z,request,'valve')
  if(!moved&&water.busy?.(g,t.planet))return false
  t.waterL-=moved
  if(t.operator)observePool(g,t.operator,at,moved,dry)
  if(!t.waterL||moved<request||water.level(g,t.planet,at.x,at.z)>=at.y)
    valve(g,t,false,!t.waterL?'Tank empty':moved?'Water at outlet':'Outlet full or blocked')
}
function hitch(g,v,target){
  const t=g.s.tankers.find(q=>q.id===target)
  check(t&&!t.ship,'Tanker already linked')
  check(!mounted(g,v),'One tanker at a time')
  const hint=hitchHint(g,v,t.id)
  check(hint?.ready,hint?.hint??'Reverse towards the tanker')
  const at=tankPose(g,t),w=g.world(v.planet)
  check(!trace(w.p,relative(v,0,5.55,6.5),relative(at,0,5.55,0)),'Coupling path blocked')
  if(t.open)valve(g,t,false,'Linked')
  // Replacing the parked record also invalidates any old tap reference.
  g.s.tankers[g.s.tankers.indexOf(t)]={id:t.id,ship:v.id,open:false,waterL:t.waterL}
  cue(g,at,'tankLink',{ship:v.id,tanker:t.id})
}
function detach(g,v,water){
  const t=mounted(g,v)
  check(t,'No tanker linked')
  check(!v.pipe&&!v.air&&!v.afloat&&v.y<1500&&speed(v)<.2,'Land on stable ground and retract the pipe')
  const at=tankPose(g,t),feet=parkingFeet(g,at,v,water)
  check(feet,'Tanker needs four dry supports and a clear ramp')
  delete t.ship
  Object.assign(t,at,{feet,reason:'Outlet closed'})
  cue(g,t,'tankPark',{ship:v.id,tanker:t.id})
}

function stop(g,v,hint=''){
  const pipe=v.pipe
  if(!pipe)return
  if(pipe.mode){
    cue(g,v,'shipPump',{ship:v.id,mode:''})
    pipe.hint=''
  }
  pipe.mode=''
  if(hint)pipe.hint=hint
}
function retract(g,v){
  if(!v.pipe?.open)return
  stop(g,v,'Retracting pipe')
  v.pipe.open=false
  cue(g,v,'shipPipe',{ship:v.id,open:false})
}
function pump(g,v,a,mode){
  check(['fill','pour','stop'].includes(mode),'Choose a pump direction')
  if(mode==='stop'){stop(g,v);return}
  check(!a.held&&v.pipe?.open,'Lower the pipe first')
  check(!v.pipe.mode,'Release the pump first')
  // Latch the discharge source on the press. An empty hull stops a pour
  // even if the operator holds the button for the rest of the trip.
  const tank=mounted(g,v)
  const tanker=mode==='pour'&&!v.waterL
  check(!tanker||tank?.waterL,'No water aboard')
  check(mode!=='fill'||(v.waterL??0)<hullCapacity(v)||tank&&tank.waterL<tankCapacity,'Tanks full')
  Object.assign(v.pipe,{mode,tanker,hint:'',start:g.s.tick})
  cue(g,v,'shipPump',{ship:v.id,mode})
}
const manoeuvres=new Set(['flight','roll','land','dock','berth','warp','load','deploy','retrieve'])
export function fleetGuard(g,p,m){
  const v=g.s.fleet[p.seat]
  if(!v?.pipe||v.driver!==p.id)return
  if(m.op==='hold'||m.op==='input'&&m.cut===true)stop(g,v)
  if(m.op==='exit'||m.op==='rescue'||m.op==='input'&&m.cut===true)retract(g,v)
  if(manoeuvres.has(m.op)){
    retract(g,v)
    throw Error('Pipe retracting · repeat once stowed')
  }
}
const commands=new Set(['buildTanker','waterRescue','valve','hitch','detach','pipe','pump'])
export function fleetAction(g,p,m,water){
  if(!commands.has(m.action))return
  const a=g.active.get(p.id),v=g.s.fleet[p.seat]
  check(m.planet===p.planet&&!p.transit&&a,'Planet or pilot changed')
  if(m.action==='buildTanker'){build(g,p,m,a);return true}
  if(m.action==='waterRescue'){rescue(g,p,m.target);return true}
  if(m.action==='valve'){
    const t=valveAt(g,p,m.target)
    check(t&&t.id===m.target&&typeof m.open==='boolean','Stand beside the outlet')
    if(t.open===m.open)return false
    const reason=m.open&&channel(g,t,water)
    check(!reason,reason)
    valve(g,t,m.open,m.open?'Feeding channel':'Outlet closed',p.id)
    return true
  }
  check(v?.kind==='Kestrel'&&v.driver===p.id&&v.planet===p.planet,'Pilot a Kestrel or Miner')
  if(m.action==='pump'&&m.mode==='stop'){stop(g,v);return false}
  if(m.action==='pipe'&&m.open===false){retract(g,v);return false}
  check(available(v),'Hover clear of the hangar')
  if(m.action==='hitch'){hitch(g,v,m.target);return true}
  if(m.action==='detach'){detach(g,v,water);return true}
  if(m.action==='pipe'){
    check(m.open===true&&v.air&&v.y<1500&&speed(v)<=12&&(v.rollStart==null||g.s.tick-v.rollStart>=22),
      'Hover above the site before lowering the pipe')
    if(v.pipe?.open)return false
    a.lockInput=a.press=a.harvest=a.lastCutter=undefined
    g.extractors.cancel(p.id)
    v.pipe={open:true,length:v.pipe?.length??0,mode:'',hint:'Lowering pipe',epoch:v.epoch}
    cue(g,v,'shipPipe',{ship:v.id,open:true})
  }else pump(g,v,a,m.mode)
  return false
}

// A pipe is a conduit, with no concealed volume. Only the amount accepted
// by the water simulation changes cargo. Positive quantities enter the world.
function transfer(g,v,water,point){
  const pipe=v.pipe,t=mounted(g,v),fill=pipe.mode==='fill'
  const tank=fill?t&&t.waterL<tankCapacity:pipe.tanker
  const source=tank?t:v,capacity=tank?tankCapacity:hullCapacity(v)
  const litres=source?.waterL??0
  const request=Math.min(75,fill?capacity-litres:litres)
  if(!request){stop(g,v,fill?'Tanks full':'Tank empty');return false}
  const actual=water.transfer(g,v.planet,point.x,point.y,point.z,fill?-request:request,'pipe')
  if(!actual&&water.busy?.(g,v.planet)){pipe.hint='Waiting for water';return false}
  if(!actual){stop(g,v,fill?'Intake dry':'Outlet blocked');return false}
  source.waterL=litres-actual
  if(fill)g.oasisCredit(v.driver,'water',-actual)
  else observePool(g,v.driver,{...point,planet:v.planet},actual,pipe.level===null)
  if(fill&&source===v&&source.waterL===capacity)stop(g,v,'Tanks full')
  else if(!fill&&!source.waterL)stop(g,v,source===v&&t?.waterL?'Ship empty · Right click again for tanker':'Tank empty')
  else pipe.hint=(fill?'Filling ':'Pouring from ')+(tank?'tanker':'ship')
  return true
}
function stepPipe(g,v,water){
  const pipe=v.pipe,a=g.active.get(v.driver)
  if(!a||!available(v)||!v.air||v.epoch!==pipe.epoch||v.y>=1500||speed(v)>13)retract(g,v)
  if(!pipe.open){
    pipe.length=Math.max(0,pipe.length-3)
    if(!pipe.length)delete v.pipe
    return false
  }
  if(pipe.mode&&(a.held||a.until<g.s.tick&&g.s.tick-pipe.start>1))stop(g,v,'Pump stopped')
  const w=g.world(v.planet),top=relative(v,...portOffset)
  const {x,z}=top,room=w.passage(x,top.y,z)
  const bed=room?.bottom??w.floor(x,z)
  const level=water.level(g,v.planet,x,z)
  const wet=Number.isFinite(level)&&level>bed
  const target=wet&&pipe.mode!=='pour'?level-Math.min(.22,(level-bed)*.5):Math.max(bed,level)+1.15
  const blocked=room?.top<Infinity||w.ice(x,z)>bed-.01||top.y<=bed+.45||
    trace(w.p,top,{x,y:Math.max(bed,top.y-pipeReach),z})
  const length=blocked?0:Math.min(pipeReach,Math.max(0,top.y-target))
  pipe.length=Math.max(0,Math.min(pipe.length+1.8,length))
  pipe.bed=bed
  pipe.level=wet?level:null
  const tip=pipe.tip={x,y:top.y-pipe.length,z}
  const reason=blocked?'Pipe blocked':target<top.y-pipeReach?'Beyond 100 m · descend':
    length<.35?'Rise above the site':pipe.mode==='fill'&&!wet?'Intake dry':''
  if(reason){
    stop(g,v,reason)
    return false
  }
  if(pipe.length<length-.001){
    if(pipe.hint!=='Ship empty · Right click again for tanker')pipe.hint='Lowering pipe'
    return false
  }
  if(!pipe.mode){
    if(!['Tanks full','Tank empty','Ship empty · Right click again for tanker','Pump stopped'].includes(pipe.hint))
      pipe.hint=wet?'Intake submerged':'Ready to pour'
    return false
  }
  return transfer(g,v,water,tip)
}
export function fleetStep(g,water){
  let changed=false
  for(const v of Object.values(g.s.fleet))if(v.pipe&&stepPipe(g,v,water))changed=true
  for(const t of g.s.tankers)if(t.open&&flow(g,t,water)!==false)changed=true
  for(const owner of Object.values(g.s.players))if(settlePool(g,owner,water))changed=true
  return changed
}
export function fleetFrame(g,p,water){
  const v=g.s.fleet[p.seat],tankers=[]
  for(const t of g.s.tankers){
    const at=tankPose(g,t)
    if(at.planet!==p.planet||distance(at,p)>=1200)continue
    const tank={...t,...at}
    if(t.open){
      const {x,y,z}=relative(t,...lipOffset),w=g.world(t.planet)
      const bed=w.passage(x,y,z)?.bottom??w.floor(x,z)
      tank.drop=Math.max(0,y-Math.max(bed,water.level(g,t.planet,x,z)))
    }
    tankers.push(tank)
  }
  const result={tankers}
  if(v?.kind==='Kestrel'){
    const t=mounted(g,v),pipe=v.pipe
    result.ship={waterL:v.waterL??0,capacity:hullCapacity(v),tanker:t?.id,tankerL:t?.waterL??0,
      pipe:pipe?.length??0,open:!!pipe?.open,mode:pipe?.mode??'',hint:pipe?.hint??''}
    if(p.id===v.driver&&!t)result.hitch=hitchHint(g,v)
  }else if(!v){
    const tap=valveAt(g,p)
    if(tap)result.valve={id:tap.id,open:tap.open,waterL:tap.waterL,reason:tap.reason}
    const ship=rescueShip(g,p)
    if(ship)result.rescue={id:ship.id,planet:ship.planet,waterL:onBoard(g,ship)}
  }
  return result
}
