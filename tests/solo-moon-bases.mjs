// Run from the source root. Set GAME to the staged /index.html for the
// additional real IndexedDB migration, download, import and recovery drill.
import assert from 'node:assert/strict'
import {q} from './fixture.mjs'
import {MOON} from '../src/lunar.js'
const {cutterPose}=await import('./qa-cutter.mjs')
const {industry:i,habitat:h,trip:t,valley:w}=q,p=q.navigation.player
const down=(kind,pos)=>cutterPose(kind,pos,0,-Math.PI/2)
function visit(id){
  // Use the same planet handoff as the assisted crossing, skipping its timer.
  // The Home rescue code can put a grounded ship on a carrier after a reload.
  t.state.dock=-1
  t.state.lunarPad=null
  t.state.flight='hover'
  t.travel(id,false,false,true)
  assert.equal(t.planet,id)
}
const point=(x,z)=>p.clone().set(x,q.bed(x,z),z)
function snapshot(version=11){
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  assert.equal(save.version,version)
  return save
}
function place(k,x,z,remove=false,material='stone'){
  h.configure(k,material)
  const message=h.update(p,p.clone().set(x,0,z),q.caves.floor)
  h.begin()
  const n=h.save().length
  let result=''
  h.place(p,s=>result=s,remove)
  if(!remove)assert.equal(h.save().length,n+1,result||message)
  return remove?result:h.save().at(-1)
}
function mine(kind,x,z,item){
  const body=w.prospect.deposits(x,z,0).find(b=>b.item===item)
  assert.ok(body,'missing natural '+item+' seam')
  const pos=kind==='Pilot'?p:t.ship
  pos.set(x,body.y+(kind==='Pilot'?8:25),z)
  const bag=kind==='Pilot'?i.stock:i.hold,prior=bag[item]??0
  for(let n=0;n<14&&(bag[item]??0)===prior;n++){
    const pose=down(kind,pos),hit=w.prospect.target(pose,0)
    assert.equal(hit?.item,item)
    assert.equal(i.cut(pose,true,true,hit),'cut')
  }
  assert.ok(bag[item]>prior)
}
q.reset(2841)
visit(MOON)
assert.deepEqual([i.stock,i.hold],[{},{}])
// No import kit. Six different empty cuts and two naturally exposed seams.
for(let x=-120;x<=-60;x+=12){
  p.copy(point(x,0))
  const pose=down('Pilot',p)
  assert.equal(w.prospect.target(pose,0),undefined)
  assert.equal(i.cut(pose,true),'cut')
  i.step(.55)
}
assert.equal(i.stock.stone,6)
mine('Pilot',6,82,'ironOre')
mine('Kestrel',2,-90,'ilmenite')
const haul=i.hold.ilmenite
t.ship.copy(point(70,35));t.ship.y+=5
Object.assign(t.state,{flight:'park',dock:-1})
p.copy(point(70,0))
const legacy=snapshot(10)
assert.equal(legacy.industry.outposts,undefined)
q.restore(structuredClone(legacy))
assert.equal(i.read().outpost.ship?.id,'Kestrel')
const mill=place(11,1,0)
assert.equal(mill.material,'stone')
assert.equal(i.stock.stone,2)
assert.equal(i.read().station,true)
assert.match(i.execute('craft',{recipe:'iron'}),/^Made/)
// Losing the supply ship before committing the recipe cannot spend its ore.
t.state.flight='hover'
assert.match(i.execute('craft',{recipe:'ilmenite'}),/^Check supplies/)
assert.equal(i.hold.ilmenite,haul)
t.state.flight='park'
assert.match(i.execute('craft',{recipe:'ilmenite'}),/^Made/)
assert.equal(i.hold.ilmenite,haul-1)
const crate=place(12,-1,0),key='crate-7-'+crate.uid
assert.equal(crate.material,'iron')
assert.equal(i.stock.stone,undefined)
assert.match(i.execute('transferStock',{container:key,item:'titanium',amount:1,take:false}),/^Stored/)
assert.match(place(12,-1,0,true),/Empty/i)
const workshop=snapshot()
assert.deepEqual(workshop.industry.stores[key],{titanium:1})
assert.equal(workshop.industry.outposts.sites.length,0)
for(const mutate of [
  s=>{s.version=10},
  s=>{delete s.industry.outposts},
  s=>{s.expedition.visit.modules.pop()},
  s=>{s.expedition.visit.modules[0]=null},
  s=>{s.expedition.visit.modules[0].uid=crate.uid},
  s=>{s.expedition.visit.modules[0].lunar=false},
  s=>{s.industry.outposts.source.solo='Miner-67'},
  s=>{s.industry.outposts.selected.solo='missing'},
  s=>{s.world.modules.push({...crate})}
]){
  const bad=structuredClone(workshop);mutate(bad)
  assert.ok(q.checkpointIssue(bad),String(mutate))
}
visit(0)
const away=snapshot()
assert.deepEqual(away.industry.stores[key],{titanium:1})
assert.equal(away.expedition.sea.worlds[7].ground.modules.length,2)
q.restore(away)
visit(MOON)
t.state.flight='park'
q.restore(snapshot())
assert.deepEqual(i.read().stores.find(s=>s.id===key)?.stock,{titanium:1})
assert.match(i.execute('outpost',{action:'unload',id:'Kestrel',item:'ilmenite',amount:1}),/^1 moved/)
assert.equal(i.stock.ilmenite,1)
assert.equal(i.hold.ilmenite,haul-2)
const moveOre=take=>i.execute('transferStock',{container:key,item:'ilmenite',amount:1,take})
assert.match(moveOre(false),/^Stored/)
t.state.flight='hover'
assert.match(i.execute('craft',{container:key,recipe:'ilmenite'}),/^Check supplies/)
assert.match(moveOre(true),/^Took/)
t.state.flight='park'
assert.match(i.execute('craft',{recipe:'ilmenite'}),/^Made/)
assert.equal(i.hold.ilmenite,haul-2,'pack must be debited before hold')

// Surface blasts and shallow excavations must leave the workshop standing.
// A tunnel below the supporting rock can still pass underneath.
const bed=q.bed(mill.x,mill.z),under=point(mill.x,mill.z)
assert.match(w.excavate(down('Pilot',under)),/support/i)
q.damage(mill.x,mill.z,20,20)
assert.equal(q.bed(mill.x,mill.z),bed)
under.y-=20
assert.equal(w.excavate(cutterPose('Pilot',under,0,0)),'cut')
assert.equal(q.bed(mill.x,mill.z),bed)

// Seed a second haul only after the unassisted first workshop is proven.
Object.assign(i.stock,{iron:24,copper:16,titanium:16,stone:24,ironOre:8})
const beacon=place(13,0,-1),id=beacon.uid
const command=(action,extra={})=>i.execute('outpost',{action,id,...extra})
assert.match(command('rename',{name:'Tycho'}),/Tycho/)
assert.match(command('upgrade'),/240 m/)
assert.match(command('industrial',{part:mill.uid}),/ready/)
assert.match(command('link',{part:crate.uid,mode:'both'}),/updated/)
assert.match(command('batch',{item:'ironOre',amount:8}),/queued/)
p.copy(point(96,0))
const pad=place(14,1,0)
assert.equal(i.outpostFlight().pads[0].id,pad.uid)
t.ship.set(pad.x,pad.y+.18,pad.z)
assert.match(command('filter',{id:'Kestrel',item:'ilmenite'}),/updated/)
i.step(.6)
assert.equal(i.hold.ilmenite,haul-2,'a ship near a pad cannot auto-unload without confirmed touchdown')
t.state.lunarPad=pad.uid
const berth=snapshot()
assert.equal(berth.expedition.lunarPad,pad.uid)
const invalid=structuredClone(berth)
invalid.expedition.ship[0]+=1
assert.match(q.checkpointIssue(invalid),/landing pad/)
q.restore(berth)
i.step(.6)
assert.equal(i.hold.ilmenite,undefined)
assert.deepEqual(i.read().outpost.site.intake,{ironOre:6,ilmenite:haul-2})
visit(0)
assert.equal(i.outpostFlight().name,'Tycho')
assert.equal(i.read().outpost.site,undefined)
i.step(.6)
const mid=snapshot()
assert.equal(mid.industry.outposts.sites[0].processed,2)
q.restore(mid)
assert.equal(i.outpostFlight().name,'Tycho')
i.step(0)
assert.equal(snapshot().industry.outposts.sites[0].processed,2)
for(let n=0;n<40;n++)i.step(.55)
const complete=snapshot()
assert.deepEqual(complete.industry.stores[key],{iron:4,titanium:haul-1})
assert.deepEqual(complete.industry.outposts.sites[0].intake,{})
assert.equal(complete.industry.outposts.sites[0].processed,haul+2)
q.restore(complete)
visit(MOON)
p.copy(point(150,0))
assert.deepEqual(i.read().outpost.supply,{iron:4,titanium:haul-1})
assert.equal(i.read().stores.length,0)
assert.equal(i.outpostFlight(id).pads.length,1)
assert.deepEqual(snapshot().industry.stores[key],{iron:4,titanium:haul-1})
// Pay for a foundation away from the crate, but within the chosen outpost.
p.copy(point(70,0))
const left=i.stock.iron
assert.match(i.execute('transferStock',{container:key,item:'iron',amount:left,take:false}),/^Stored/)
p.copy(point(-36,0))
assert.equal(i.read().stores.length,0)
assert.equal(i.stock.iron,undefined)
assert.equal(place(0,1,0,false,'iron').material,'iron')
assert.equal(snapshot().industry.stores[key].iron,left+1)
q.restore(legacy)
assert.equal(i.outpostFlight(),undefined)
assert.equal(h.save().length,0)
snapshot(10)
console.log('Solo lunar workshop, protected ground, linked storage, docked intake and away processing passed')
if(process.env.GAME){
  const {browserRecovery}=await import('./solo-outpost-recovery.mjs')
  await browserRecovery(legacy,workshop,complete,key)
}
process.exit(0)
