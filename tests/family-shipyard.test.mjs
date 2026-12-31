import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
// Load the same shared TypeScript modules as the browser and the game server.
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.endsWith('.ts')&&specifier.startsWith('.')&&!/\.[jt]s$/.test(specifier))specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,context)
  }
})
const {Game,firstWorld}=await import('../server/game.mjs')
const {planet}=await import('../server/land.mjs')
const {oreHold,spawnMiner}=await import('../server/shipyard.mjs')
const {advance,relative}=await import('../server/operations.mjs')
const {miningModifiers,deliveryPlan,deliver,minerCost,validYard}=await import('../src/shipyard.ts')
const {soloIndustry}=await import('../src/solo-industry.ts')
const {craft,validStock,MAX_STACK}=await import('../src/industry.ts')
const {yardPanel,yardSelection}=await import('../src/shipyard-ui.ts')

const ore={ironOre:56,copperOre:34,titaniumOre:16}
test('Meridian spends ingots first, combines odd stacks once and preserves additives and excess',()=>{
  const pack={iron:12,ironOre:5,vanadium:1,copperOre:12},hold={ironOre:27,copper:17,copperOre:2,titaniumOre:1,iridium:2},paid={}
  const [iron,copper,titanium]=deliveryPlan(paid,pack,hold)
  assert.deepEqual([iron.bars,iron.raw,iron.refine,iron.short],[12,32,16,0])
  assert.equal(copper.short,0)
  assert.equal(titanium.short,8)
  assert.equal(deliver(paid,pack,hold),45)
  assert.equal(deliver(paid,pack,hold),0)
  assert.deepEqual(hold,{copperOre:2,titaniumOre:1,iridium:2})
  assert.deepEqual(pack,{vanadium:1,copperOre:12})
  assert.deepEqual(paid,{iron:28,copper:17})
  pack.titaniumOre=16
  assert.equal(deliver(paid,pack,hold),8)
  assert.deepEqual(paid,minerCost)
  assert.equal(pack.titaniumOre,1)
  // A preview and the active inventory can refer to the same bag.
  const single={ironOre:3}
  assert.equal(deliver({},single,single),1)
  assert.deepEqual(single,{ironOre:1})
})
test('forge bonuses need explicit opt-in, a forge and space for the whole batch',()=>{
  const pack={iron:4,nickel:2,manganese:2,vanadium:1,iridium:1}
  assert.equal(craft([pack],'steel',true),true)
  assert.equal(pack.vanadium,1)
  assert.equal(craft([pack],'steel',false,true),false)
  assert.equal(craft([pack],'steel',true,true),true)
  assert.deepEqual(pack,{steel:7,iridium:1})
  Object.assign(pack,{crystal:1,cobalt:1,tungsten:1,titanium:1,alloy:MAX_STACK-2})
  assert.equal(craft([pack],'alloy',true,true),false)
  assert.equal(pack.iridium,1)
  delete pack.alloy
  assert.equal(craft([pack],'alloy',true,true),true)
  assert.deepEqual(pack,{steel:7,alloy:3})
})

function solo(){
  const state={cargo:[2],docked:true,ok:true}
  const world={baseworks:{charge(){},save(){return []}},industryTime(){}}
  const model=soloIndustry(world,{},{
    vehicle:()=>'Kestrel',station:()=>true,planet:()=>0,
    yardAccess:()=>({present:state.docked,docked:state.docked,seated:true,board:state.docked}),
    relics:()=>state.cargo,board:cargo=>{state.cargo=cargo},
    commit:async(supplies,cargo)=>{
      if(state.ok)state.save=structuredClone({supplies,cargo})
      return state.ok
    }
  })
  return {state,model}
}
test('solo starts with its Kestrel and migrates a legacy inventory without losing private lockers',async()=>{
  const {model,state}=solo()
  model.restore({time:120,stock:{ironOre:1},stores:{'locker-Kestrel':{vanadium:99}}})
  assert.equal(model.miner,false)
  assert.deepEqual(model.gear,{})
  Object.assign(model.hold,ore)
  state.docked=false
  assert.match(await model.order('deliver',{ship:'Kestrel'}),/Dock/)
  state.docked=true
  state.ok=false
  assert.match(await model.order('deliver',{ship:'Kestrel'}),/Save failed/)
  assert.deepEqual(model.hold,ore)
  state.ok=true
  const delivery=model.order('deliver',{ship:'Kestrel'})
  assert.match(await model.order('deliver',{ship:'Kestrel'}),/busy/)
  assert.match(await delivery,/53 ingots/)
  assert.deepEqual(model.hold,{})
  assert.deepEqual(state.save.supplies.stock,{ironOre:1})
  model.spawnMiner()
  assert.deepEqual(model.read().yard.orders[0].paid,minerCost,'debug must preserve a funded order')
  assert.match(await model.order('construct',{}),/Miner 2/)
  assert.match(await model.order('construct',{}),/Finish/)
  Object.assign(model.stock,{copper:2,vanadium:2,iridium:1})
  await model.order('fit',{key:'range',ship:'Miner-2'})
  await model.order('fit',{key:'scan',ship:'hand'})
  model.hold.ironOre=5
  assert.match(await model.order('boardHull',{ship:'Miner-2'}),/Aboard/)
  assert.deepEqual(state.cargo,[])
  assert.ok(model.storedRelic(2))
  assert.deepEqual(model.read().stores[0].stock,{})
  assert.equal(model.miner,true)
  assert.equal(model.gear.range,true)
  assert.equal(model.handGear.scan,true)
  model.hold.nickelOre=7
  const persisted=structuredClone(model.snapshot())
  assert.equal(validYard(persisted.yard,validStock),true)
  model.restore(persisted)
  assert.equal(model.miner,true)
  await model.order('boardHull',{ship:'Kestrel'})
  assert.equal(model.miner,false)
  assert.deepEqual(state.cargo,[2])
  assert.deepEqual(model.read().stores[0].stock,{vanadium:99})
  assert.deepEqual(model.hold,{ironOre:5})
  assert.equal(model.gear.range,undefined)
  assert.equal(model.handGear.scan,true)
  assert.deepEqual(model.snapshot().yard.ships[2].hold,{nickelOre:7})
  persisted.yard.ships[2].hold.nickelOre=-2
  assert.equal(validYard(persisted.yard,validStock),false)
})

let seq=0
const prep=(g,p,op,data={})=>({op,cmd:'shipyard-'+(++seq),rev:g.s.industry.rev,seat:p.seat,
  epoch:g.s.fleet[p.seat]?.epoch,planet:p.planet,...data})
const send=(g,p,m)=>g.action(p.id,{...m,seq:++seq})
const act=(g,p,op,m)=>send(g,p,prep(g,p,op,m))
function family(state=firstWorld()){
  const g=new Game(state),ark=g.s.fleet.meridian
  const pilots=['Alpha','Bravo','Copper'].map((n,i)=>g.create(n,'#336699',i))
  pilots.forEach((p,i)=>{g.connect(p.id);Object.assign(p,relative(ark,350-10*i,20,240))})
  const [a,b,c]=pilots
  return {g,ark,a,b,c,k:g.s.fleet[a.id+'-Kestrel']}
}

test('wrist recall lists owned miners on the hangar deck and never substitutes the starter for a bad selection',()=>{
  const {g,ark,a,b,k}=family()
  spawnMiner(g,b)
  assert.deepEqual(g.frame(a.id).industry.yard.calls,[])
  spawnMiner(g,a)
  const target=a.id+'-Miner-1',miner=g.s.fleet[target]
  assert.deepEqual(g.frame(a.id).industry.yard.calls,[{id:target,name:'Miner 1'}])
  for(const id of [null,false,'',k.id,b.id+'-Miner-1',a.id+'-Miner-2',[target]])
    assert.throws(()=>act(g,a,'recall',{target:id}),/own miner/)
  assert.throws(()=>act(g,a,'recall',{target,planet:2}),/Planet changed/)
  assert.equal(k.task,undefined)
  assert.equal(miner.task,undefined)
  act(g,a,'recall',{target})
  assert.equal(miner.task.dock,ark.id)
  assert.throws(()=>act(g,a,'recall',{target}),/occupied/)
  for(let i=0;i<90;i++)g.step()
  assert.equal(miner.docked,ark.id)
  assert.ok(g.frame(a.id).boardable.includes(target))
  act(g,a,'board',{target})
  assert.equal(g.frame(a.id).industry.yard.calls,undefined)
  Object.assign(b,relative(miner,0,0,12))
  act(g,b,'board',{target})
  act(g,a,'exit')
  assert.throws(()=>act(g,a,'recall',{target}),/occupied/)
  g.disconnect(b.id)
  assert.throws(()=>act(g,a,'recall',{target}),/occupied/)
  assert.equal(g.connect(b.id).seat,target)
  act(g,b,'exit')
  act(g,a,'recall')
  assert.equal(k.task.kind,'recall')
  assert.equal(miner.task,undefined)
})

test('a stowed miner called across planets retains its hold and equipment through a mid-flight restart',()=>{
  const state=firstWorld()
  state.planets[2]=planet(2,-40005532)
  const {g,a,k}=family(state)
  spawnMiner(g,a)
  spawnMiner(g,a)
  const first=a.id+'-Miner-1',target=a.id+'-Miner-2',miner=g.s.fleet[target]
  miner.gear={range:true}
  oreHold(g,miner).ilmenite=6
  act(g,a,'stow',{ship:target})
  const w=g.world(2)
  Object.assign(a,{planet:2,x:10,z:650,y:Math.max(w.floor(10,650),w.water(10,650))})
  const frame=g.frame(a.id)
  assert.ok(!frame.fleet.some(v=>v.id===target))
  assert.deepEqual(frame.industry.yard.calls.map(v=>v.id),[first,target])
  act(g,a,'recall',{target})
  assert.equal(miner.carrier,null)
  assert.equal(miner.task.to.planet,2)
  const next=new Game(structuredClone(g.snapshot()))
  for(let i=0;i<165;i++)next.step()
  const landed=next.s.fleet[target]
  assert.ok(landed.recalled&&!landed.task&&!landed.air)
  assert.equal(landed.planet,2)
  assert.equal(next.s.fleet[first].docked,'meridian')
  assert.equal(next.s.fleet[k.id].planet,0)
  assert.deepEqual(landed.gear,{range:true})
  assert.deepEqual(oreHold(next,landed),{ilmenite:6})
  next.connect(a.id)
  assert.ok(next.frame(a.id).boardable.includes(target))
})

test('only the docking pilot may deliver from a borrowed ship, including on foot after restart',()=>{
  const {g,ark,a,b,c,k}=family()
  Object.assign(k,relative(ark,30,55,870),{air:true})
  Object.assign(a,relative(k,0,0,12))
  g.board(a,k)
  Object.assign(b,relative(k,0,0,12))
  g.board(b,k)
  g.disconnect(a.id)
  g.s.tick+=301
  act(g,b,'take')
  act(g,b,'dock')
  g.s.tick+=180
  advance(g,k)
  assert.equal(k.dockPilot,b.id)
  const locker='vehicle-'+k.id
  g.s.industry.stores[locker]={stock:{iron:5},shared:false}
  Object.assign(oreHold(g,k),ore,{nickelOre:8})
  act(g,b,'exit')
  assert.equal(g.frame(b.id).industry.yard.source,k.id)
  const next=new Game(structuredClone(g.snapshot()))
  next.connect(b.id);next.connect(c.id)
  const borrower=next.s.players[b.id],crew=next.s.players[c.id]
  const stock=next.frame(b.id).industry
  assert.equal(stock.stores.some(s=>s.id===locker),false)
  assert.equal(stock.yard.source,k.id)
  assert.throws(()=>act(next,crew,'deliver',{owner:a.id,ship:k.id}),/docking pilot/)
  assert.throws(()=>act(next,borrower,'takeCargo',{ship:k.id}),/own ship/)
  const request=prep(next,borrower,'deliver',{owner:a.id,ship:k.id})
  send(next,borrower,request)
  send(next,borrower,request)
  assert.deepEqual(next.s.industry.yard.orders[a.id],minerCost)
  assert.deepEqual(oreHold(next,k),{nickelOre:8})
  assert.equal(next.s.industry.stores[locker].stock.iron,5)
  assert.equal(next.s.industry.history[b.id].length,1)
})
test('stale final payments, full pads and repeated commands cannot double-spend or double-build',()=>{
  const {g,a,b,c,k}=family()
  Object.assign(a.stock,minerCost,{iron:27})
  act(g,a,'deliver',{owner:a.id})
  b.stock.iron=c.stock.iron=1
  const last=prep(g,b,'deliver',{owner:a.id}),stale=prep(g,c,'deliver',{owner:a.id})
  send(g,b,last)
  assert.throws(()=>send(g,c,stale),/changed/)
  assert.equal(c.stock.iron,1)
  for(let i=0;i<7;i++)spawnMiner(g,c)
  assert.throws(()=>act(g,b,'construct',{owner:a.id}),/Hangar full/)
  assert.deepEqual(g.s.industry.yard.orders[a.id],minerCost)
  act(g,c,'stow',{ship:c.id+'-Miner-1'})
  const request=prep(g,b,'construct',{owner:a.id})
  send(g,b,request);send(g,b,request)
  assert.throws(()=>act(g,b,'construct',{owner:a.id}),/Finish/)
  const miner=g.s.fleet[a.id+'-Miner-1']
  assert.equal(miner.owner,a.id)
  assert.equal(g.s.fleet[a.id+'-Miner-2'],undefined)
  assert.equal(g.s.fleet[k.id],k)
  Object.assign(a.stock,{vanadium:2,iridium:1,copper:2})
  act(g,a,'fit',{ship:miner.id,key:'range'})
  act(g,a,'fit',{ship:'hand',key:'scan'})
  assert.equal(miningModifiers(miner.gear).reach,1.5)
  assert.equal(miningModifiers(k.gear).reach,1)
  assert.equal(miningModifiers(a.handGear).scan,1.5)
  assert.throws(()=>act(g,b,'fit',{ship:miner.id,key:'speed'}),/own ship/)
  act(g,a,'boardHull',{ship:miner.id})
  assert.equal(a.seat,miner.id)
  assert.equal(miner.driver,a.id)
  assert.equal(g.frame(a.id).industry.yard.hand.scan,true)
  const save=structuredClone(g.snapshot()),reloaded=new Game(structuredClone(save))
  reloaded.connect(b.id)
  send(reloaded,reloaded.s.players[b.id],request)
  assert.equal(reloaded.s.fleet[miner.id].gear.range,true)
  assert.equal(reloaded.s.fleet[k.id].gear,undefined)
  assert.equal(reloaded.s.fleet[a.id+'-Miner-2'],undefined)
  save.fleet[miner.id].gear.speed='yes'
  assert.throws(()=>new Game(save),/Invalid mining/)
})
test('shipyard preview distinguishes pack, hold, refinement yield and crew totals',()=>{
  const {model}=solo()
  model.hold.ironOre=8
  model.stock.iron=2
  const {yard,stock,hold}=model.read()
  const page=yardPanel(yard,stock,hold,yardSelection(),s=>s,()=>'<svg/>')
  assert.match(page.left,/0 \/ 28 delivered · 2 in stock/)
  assert.match(page.left,/8 raw ore → 4 ingots/)
  assert.match(page.left,/22 short/)
  assert.match(page.right,/Refine 2 ore into 1 ingot/)
  assert.match(page.left,/Deliver · 6 ingots/)
})
