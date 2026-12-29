import {test} from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import './fixture.mjs'
const {Game,firstWorld}=await import('../server/game.mjs')
const {run}=await import('../server/index.mjs')
const {water}=await import('../server/oasis-water.mjs')
const {oreHold,spawnMiner}=await import('../server/shipyard.mjs')
const {actionSave,cursors}=await import('../server/action-save.mjs')
const {store,token,digest}=await import('../server/storage.mjs')
const {industrySchema}=await import('../server/industry-save.mjs')
const {advanceOutposts,cutResource}=await import('../server/industry.mjs')
const {lunarControl}=await import('../server/outposts.mjs')
const {cutterPose}=await import('../src/cutter.ts')
const {MAX_STACK}=await import('../src/industry.ts')

function checkpoint(t,g){
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-post-'))
  const db=store(dir,{admin:token(),world:g.snapshot()})
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  db.startPlay()
  return db
}
function pilot(g,p){
  const w=g.world(7),h=(x,z)=>Math.round(w.terrain.height(x,z)*20)/20
  g.connect(p.id)
  function at(x,z){Object.assign(p,{planet:7,x,y:h(x,z),z})}
  const view=()=>g.frame(p.id).industry
  function act(op,args={}){
    const seq=g.active.get(p.id).seq+1
    return g.action(p.id,{op,planet:p.planet,seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,
      cmd:'lunar-'+g.s.tick+'-'+seq,rev:g.s.industry.rev,seq,...args})
  }
  act('resume')
  function build(k,x,z,y=k>=11?h(x,z):Math.round(h(x,z))){
    at(x,z+(k===14?26:k===0?9:4))
    act('placeModule',{k,x,y,z,r:0,supplyShip:view().outpost.ship?.id??''})
    return w.p.modules.at(-1)
  }
  function post(action,m={}){
    const v=view().outpost
    return act('outpost',{action,id:v.site?.id,supplyShip:v.ship?.id??'',...m})
  }
  return {g,w,p,at,view,act,build,post}
}
function scene(){
  const g=new Game(firstWorld())
  const a=pilot(g,g.create('Dust','#666699',0))
  a.at(60,30)
  return a
}
function factory(){
  const a=scene(),{p,g,build,post}=a
  p.stock={stone:60,iron:30,copper:18,titanium:30}
  const mill=build(11,48,48),crate=build(12,54,48),beacon=build(13,60,48)
  post('link',{part:crate.uid,mode:'output'})
  post('industrial',{part:mill.uid})
  const pad=build(14,120,48,64.8)
  g.s.tick+=20
  const site=g.s.industry.outposts.sites[0],stock=g.s.industry.stores[crate.uid].stock
  return {...a,mill,crate,beacon,pad,site,stock}
}
const park=(v,pad)=>Object.assign(v,{planet:7,x:pad.x,z:pad.z,y:pad.y+.18,pad:pad.uid,air:false,docked:null})
const advance=(g,n)=>{for(let i=0;i<n;i++){g.s.tick+=10;advanceOutposts(g)}}

function rollback(dir){
  const copy=join(dir,'rollback')
  mkdirSync(copy)
  copyFileSync(join(dir,'before-moon-bases.sqlite'),join(copy,'family.sqlite'))
  const db=store(copy)
  try{return db.read()}finally{db.close()}
}

test('schema 8 Oasis keeps its water and grove through the first lunar construction and a recovered action',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-oasis-post-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const {g,w,p,act,at}=scene()
  p.stock={iron:2,copper:2,titanium:1}
  p.roots={oak:2}
  p.packL=75
  const ship=g.s.fleet[p.id+'-Kestrel']
  ship.waterL=3000
  g.s.tankers.push({id:'tanker-'+g.s.nextId++,ship:ship.id,waterL:50000,open:false})
  assert.ok(w.dig(102,102,7,2.3))
  assert.equal(water.transfer(g,7,102,100,102,5000,'pipe'),5000)
  at(102,109)
  act('oasis',{action:'plant',species:'oak',yaw:0})
  g.disconnect(p.id)
  const initial=store(dir,{admin:token(),world:g.snapshot()})
  initial.close()
  const server=await run(dir,0,'http://127.0.0.1')
  try{
    assert.equal(server.game.s.schema,8)
    assert.equal(server.game.s.industry.outposts,undefined)
  }finally{await server.close()}
  const prior=rollback(dir)
  assert.equal(prior.id,g.s.id)
  assert.equal(prior.schema,8)
  assert.equal(prior.industry.outposts,undefined)
  assert.equal(prior.players[p.id].packL,75)
  assert.deepEqual(prior.planets[7].grove,w.p.grove)
  const db=store(dir)
  try{
    const next=new Game(db.read()),a=pilot(next,next.s.players[p.id])
    const base=cursors(next.s)
    db.startPlay()
    a.at(102,102)
    assert.ok(a.act('oasis',{action:'refill'}))
    const beacon=a.build(13,60,48)
    assert.equal(next.s.schema,9)
    db.action(actionSave(next,base),1)
    const recovered=new Game(db.read()),s=recovered.s
    assert.equal(s.schema,9)
    assert.equal(s.industry.outposts.sites[0].id,beacon.uid)
    assert.deepEqual(s.players[p.id].stock,{})
    assert.deepEqual(s.players[p.id].roots,{oak:1})
    assert.equal(s.players[p.id].packL,100)
    assert.equal(s.fleet[ship.id].waterL,3000)
    assert.deepEqual(s.tankers,g.s.tankers)
    assert.deepEqual(s.planets[7].grove,prior.planets[7].grove)
    const remaining=[...recovered.world(7).local.water.values()].reduce((n,c)=>n+c.h*16000,0)
    assert.ok(Math.abs(remaining-4975)<.001)
    db.periodic(recovered.snapshot(),1)
    assert.deepEqual(db.read().industry.outposts,s.industry.outposts)
  }finally{db.close()}
})

test('a prototype schema 8 lunar checkpoint is validated and backed up before promotion to 9',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-post-preview-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const {g,site,stock}=factory()
  stock.titanium=7
  const initial=store(dir,{admin:token(),world:g.snapshot()})
  initial.close()
  // Reproduce the old writer in this disposable fixture only.
  const db=new DatabaseSync(join(dir,'family.sqlite'))
  try{
    const state=JSON.parse(db.prepare('SELECT data FROM world WHERE id=1').get().data)
    state.schema=8
    const data=JSON.stringify(state)
    db.prepare('UPDATE world SET data=?,checksum=? WHERE id=1').run(data,digest(data))
  }finally{db.close()}
  const server=await run(dir,0,'http://127.0.0.1')
  try{assert.equal(server.game.s.schema,9)}finally{await server.close()}
  const old=rollback(dir)
  assert.equal(old.schema,8)
  assert.equal(old.industry.outposts.sites[0].id,site.id)
  const current=store(dir)
  try{
    const state=current.read()
    assert.equal(state.schema,9)
    assert.deepEqual(state.industry,old.industry)
    state.industry.outposts.sites[0].members.push('part-999999')
    assert.throws(()=>current.save(state),/checkpoint/)
    assert.deepEqual(current.read().industry,old.industry)
  }finally{current.close()}
})

test('empty arrival to lunar workshop, ingot, filled crate and idempotent SQLite recovery',t=>{
  const {p,g,w,act,build,view}=scene(),a=g.active.get(p.id)
  const db=checkpoint(t,g),base=cursors(g.s)
  assert.equal(db.read().schema,7)
  assert.deepEqual(p.stock,{})
  assert.throws(()=>act('build'),/Habitat/)
  for(let x=-80;x<=-30;x+=10){
    g.s.tick+=10
    Object.assign(p,{x,y:w.floor(x,60)+1,z:60})
    const pose=cutterPose('Pilot',p,0,-Math.PI/2)
    assert.equal(cutResource(g,w,p,pose,a,g.s.tick,undefined,.5),'cut')
  }
  assert.deepEqual(p.stock,{stone:6})
  for(const [x,z,item,n] of [[-102,58,'ironOre',2],[2,-90,'ilmenite',1]]){
    Object.assign(p,{x,y:w.floor(x,z)+8,z})
    for(let i=0;i<12&&(p.stock[item]??0)<n;i++){
      const pose=cutterPose('Pilot',p,0,-Math.PI/2),hit=w.prospect.target(pose,g.s.tick/20)
      assert.equal(hit?.item,item)
      assert.equal(cutResource(g,w,p,pose,a,g.s.tick,hit,.5),'cut')
      g.s.tick+=10
    }
    assert.ok(p.stock[item]>=n)
  }
  const mill=build(11,48,48)
  assert.equal(view().stationId,mill.uid)
  for(const recipe of ['iron','ilmenite'])act('craft',{stationId:mill.uid,recipe})
  const crate=build(12,54,48)
  assert.equal(p.stock.stone,undefined)
  assert.equal(p.stock.iron,undefined)
  const deposit={cmd:'one-titanium',container:crate.uid,take:false,item:'titanium',amount:1}
  act('transferStock',deposit)
  assert.equal(view().events.filter(e=>e.action==='postBuild').length,2)
  const guest=pilot(g,g.create('Rim','#aa6699',1))
  guest.at(54,52)
  assert.ok(!guest.view().stores.some(q=>q.id===crate.uid))
  assert.throws(()=>guest.act('transferStock',{...deposit,take:true}),/locked/)
  assert.throws(()=>act('undoModule'),/Empty the crate/)
  g.disconnect(p.id)
  db.action(actionSave(g,base),1)
  const state=db.read()
  assert.equal(state.schema,9)
  const next=new Game(state),r=pilot(next,next.s.players[p.id])
  r.act('transferStock',deposit)
  assert.deepEqual(next.s.industry.stores[crate.uid].stock,{titanium:1})
  assert.equal(r.p.stock.titanium,undefined)
  assert.equal(r.view().receipt.cmd,deposit.cmd)
  assert.equal(next.s.planets[7].caves.length,w.p.caves.length)
})

test('one selected site owns the spend, independent of visits, operation and withdrawals',()=>{
  const {p,g,at,post,site,stock,crate,beacon,mill,act}=factory()
  const b=pilot(g,g.create('Vale','#996699',1))
  b.at(54,52)
  at(60,52)
  stock.stone=9
  const grant=right=>post('grant',{right,pilot:b.p.id})
  assert.throws(()=>b.post('select',{id:site.id}),/unavailable/)
  post('access',{access:'invited'});grant('visit')
  b.post('select',{id:site.id})
  assert.equal(b.view().outpost.target.id,site.id)
  assert.equal(b.view().events.at(-1).action,'postBeacon')
  assert.deepEqual(b.view().outpost.supply,{})
  assert.throws(()=>b.build(0,72,48),/permission/)
  grant('build')
  assert.throws(()=>b.build(0,72,48),/Need/)
  grant('withdraw')
  b.at(54,52)
  assert.throws(()=>b.act('placeModule',{k:0,x:72,z:48,y:64,r:0,container:crate.uid}),/Need/)
  assert.equal(stock.stone,9)
  grant('withdraw')
  grant('spend')
  const floor=b.build(0,72,48)
  assert.equal(stock.stone,6)
  assert.ok(site.members.includes(floor.uid))
  assert.equal(g.s.industry.bases[floor.base].owner,p.id)
  b.at(54,52)
  const take={container:crate.uid,take:true,item:'stone',amount:1}
  assert.throws(()=>b.act('transferStock',take),/locked/)
  assert.throws(()=>b.post('rename',{name:'Taken'}),/Manage/)
  b.at(48,52)
  b.p.stock.ironOre=2
  assert.throws(()=>b.act('craft',{stationId:mill.uid,recipe:'iron'}),/Station/)
  g.s.tick+=20
  grant('operate')
  b.act('craft',{stationId:mill.uid,recipe:'iron'})
  assert.equal(b.p.stock.iron,1)
  grant('withdraw')
  b.at(54,52)
  b.act('transferStock',take)
  assert.equal(stock.stone,5)
  grant('withdraw')
  assert.throws(()=>b.act('transferStock',take),/locked/)
  assert.throws(()=>b.act('outpost',{action:'select',id:site.id,planet:0}),/Planet changed/)
  assert.throws(()=>act('removeModule',beacon),/linked/)
  g.s.tick+=20
  grant('operate')
  assert.equal(lunarControl(g,{...floor,k:4},b.p),false)
  b.at(floor.x,floor.z)
  assert.equal(lunarControl(g,{...floor,k:4},b.p),true,'exit after revocation')
  post('upgrade')
  assert.equal(site.tier,1)
  assert.equal(g.industryEvents.at(-1).action,'postUpgrade')
  g.disconnect(p.id)
  b.build(0,84,48)
  assert.equal(stock.stone,3,'grants persist offline')
})

test('automatic supply uses one quoted eligible hull, rechecks departure, and serialises competing builders',()=>{
  const {g,p,at,act,post,view}=scene()
  const other=pilot(g,g.create('Crest','#889999',1))
  spawnMiner(g,p)
  const a=g.s.fleet[p.id+'-Kestrel'],b=g.s.fleet[p.id+'-Miner-1']
  Object.assign(a,{planet:7,x:100,y:65,z:48,air:false})
  Object.assign(b,{planet:7,x:105,y:65,z:54,air:false,docked:null})
  const hold=oreHold(g,a),alt=oreHold(g,b)
  hold.stone=2;alt.stone=30
  at(72,57);other.at(72,58)
  p.stock.stone=1
  other.p.stock.stone=1
  assert.equal(view().outpost.ship.id,a.id)
  assert.equal(other.view().outpost.ship,undefined)
  post('cargo',{id:a.id,pilot:other.p.id})
  assert.equal(other.view().outpost.ship.id,a.id)
  assert.throws(()=>other.post('unload',{id:a.id,item:'stone',amount:1}),/landed ship/)
  const order={x:72,y:64,z:48,k:0,r:0,supplyShip:a.id,rev:g.s.industry.rev}
  a.air=true
  assert.equal(view().outpost.ship.id,b.id)
  assert.throws(()=>act('placeModule',order),/Ship supply changed/)
  a.air=false
  act('placeModule',order)
  assert.throws(()=>other.act('placeModule',order),/Supplies or access changed/)
  assert.deepEqual(hold,{})
  assert.deepEqual(alt,{stone:30})
  assert.equal(p.stock.stone,undefined)
  post('source',{id:b.id})
  assert.equal(view().outpost.ship.id,b.id)
  b.task={kind:'launch'}
  assert.equal(view().outpost.ship,undefined)
  delete b.task
  post('cargo',{id:a.id,pilot:other.p.id})
  assert.equal(other.view().outpost.ship,undefined)
})

test('only a completed pad delivery feeds filtered ore, continues offline and recovers exactly once',t=>{
  const {g,p,pad,post,stock,site,act,crate}=factory()
  const v=park(g.s.fleet[p.id+'-Kestrel'],pad),hold=oreHold(g,v)
  Object.assign(hold,{ilmenite:100,ironOre:40})
  assert.throws(()=>act('removeModule',pad),/occupied/)
  post('filter',{id:v.id,item:'ilmenite'})
  delete v.pad
  advance(g,2)
  assert.equal(hold.ilmenite,100)
  v.task={pad:pad.uid,kind:'land'}
  assert.throws(()=>act('removeModule',pad),/reserved/)
  advance(g,1)
  delete v.task
  v.pad=pad.uid
  assert.deepEqual(site.intake,{})
  const db=checkpoint(t,g),base=cursors(g.s)
  g.disconnect(p.id)
  for(let i=0;i<20;i++)g.step()
  assert.deepEqual(hold,{ironOre:40})
  assert.equal(stock.titanium+site.intake.ilmenite,100)
  const event=g.industryEvents.find(e=>e.action==='padCargo')
  assert.deepEqual([event.ship,event.item,event.amount],[v.id,'ilmenite',100])
  db.action(actionSave(g,base),1)
  const next=new Game(db.read())
  advance(next,105)
  const result=next.s.industry
  assert.deepEqual(result.stores[crate.uid].stock,{titanium:100})
  assert.deepEqual(result.yard.holds[v.id],{ironOre:40})
  assert.equal(result.outposts.sites[0].processed,100)
  assert.equal(industrySchema(next.s),9)
  const corrupted=structuredClone(next.s)
  corrupted.industry.outposts.sites[0].members.push('part-999')
  assert.throws(()=>industrySchema(corrupted),/checkpoint/)
})

test('blocked output stays buffered and flushes to the next linked crate',()=>{
  const {g,p,post,build,at,site,stock,mill}=factory()
  at(48,52)
  p.stock.ironOre=8
  post('batch',{item:'ironOre',amount:8})
  stock.iron=MAX_STACK
  advance(g,8)
  assert.deepEqual(site.ready,{iron:4})
  assert.equal(site.mill,mill.uid)
  const second=build(12,66,48)
  advance(g,2)
  assert.deepEqual(site.ready,{})
  assert.equal(stock.iron,MAX_STACK)
  assert.deepEqual(g.s.industry.stores[second.uid].stock,{iron:4})
})

test('a pad cannot be built through a parked tanker or an unwatered root',()=>{
  const {g,w,p,build,at,act}=scene()
  p.stock={stone:60,iron:30,copper:18,titanium:30}
  build(13,60,48)
  const stock={...p.stock}
  const tank={id:'tanker-'+g.s.nextId++,planet:7,x:132,y:w.floor(132,48),z:48,yaw:0,
    feet:[0,0,0,0],open:false,waterL:50000}
  g.s.tankers.push(tank)
  assert.throws(()=>build(14,120,48,64.8),/Clear the build site/)
  assert.equal(tank.waterL,50000)
  assert.deepEqual(p.stock,stock)
  g.s.tankers.pop()
  at(132,51)
  p.roots={oak:1}
  act('oasis',{action:'plant',species:'oak',yaw:0})
  assert.throws(()=>build(14,120,48,64.8),/planted roots/)
  assert.deepEqual(p.stock,stock)
  assert.equal(w.p.grove.trees[0].litres,0)
  assert.equal(w.p.modules.length,1)
})

test('lunar supports reject direct, graded, blast and secondary rockfall damage before mutation',()=>{
  const {g,p,w,build}=scene()
  p.stock={iron:2,copper:2,titanium:1}
  build(13,50,50)
  assert.match(w.supportRisk([[12,15,12]]),/beacon supports/)
  assert.match(w.supportRisk([],[[12,13,12,57,1,1]]),/supports/)
  assert.equal(w.supportRisk([[12,8,12]]),undefined,'deep seam')
  // A thin shelf over an old cut has a single remaining contact on one side.
  w.append([[12,15,12],[11,16,12],[12,16,11],[12,16,13]])
  const proposed=[[13,16,12]],cells=w.cells.size
  assert.equal(w.unsafe(proposed),false)
  assert.match(w.supportRisk(proposed),/beacon supports/)
  assert.equal(w.dig(50,50,30,20),false)
  assert.equal(w.cells.size,cells)
  assert.equal(w.p.changes.length,0)
  g.disconnect(p.id)
  assert.equal(w.dig(50,50,30,20),false)
})

test('repair in overlapping coverage restores the beacon identity and charges only its own output',t=>{
  const {g,p,at,build,post,site,beacon,stock}=factory()
  const guest=pilot(g,g.create('Cairn','#996699',1))
  at(60,52)
  post('grant',{pilot:guest.p.id,right:'manage'})
  guest.at(60,54)
  guest.post('rename',{name:'Respite'})
  assert.throws(()=>guest.post('upgrade'),/Build permission/)
  const other=build(13,60,90)
  const crate=build(12,54,90)
  post('access',{access:'family'})
  p.stock={}
  Object.assign(stock,{iron:2,copper:2,titanium:1})
  const untouched={iron:3,copper:3,titanium:4}
  Object.assign(g.s.industry.stores[crate.uid].stock,untouched)
  beacon.hp=0
  const db=checkpoint(t,g)
  const next=new Game(db.read()),r=pilot(next,next.s.players[p.id])
  r.at(60,52)
  assert.deepEqual(r.view().outpost.destinations.map(d=>d.id),[other.uid])
  assert.throws(()=>r.act('placeModule',beacon),/matching outpost/)
  r.post('choose',{id:site.id})
  r.act('placeModule',beacon)
  assert.deepEqual(r.view().outpost.site.grants[guest.p.id],['manage'])
  assert.equal(r.view().outpost.site.name,'Respite')
  assert.equal(r.view().outpost.destinations.length,2)
  assert.deepEqual(r.view().outpost.supply,{})
  assert.deepEqual(next.s.industry.stores[crate.uid].stock,untouched)
  assert.equal(industrySchema(next.s),9)
})

test('both cutters can dig alongside a parked ship without touching the pad, even when the builder signs out',()=>{
  const {g,p,w,pad}=factory()
  park(g.s.fleet[p.id+'-Kestrel'],pad)
  g.disconnect(p.id)
  const before=w.cells.size
  for(const kind of ['Pilot','Kestrel']){
    const cut=x=>w.excavate(cutterPose(kind,{x,z:40,y:w.floor(x,40)+(kind==='Pilot'?1:15)},0,-Math.PI/2))
    assert.match(cut(120),/landing pad supports/)
    assert.equal(w.cells.size,before)
  }
  for(const kind of ['Pilot','Kestrel']){
    const x=kind==='Pilot'?40:65
    const pose=cutterPose(kind,{x,z:90,y:w.floor(x,90)+(kind==='Pilot'?1:15)},0,-Math.PI/2)
    assert.equal(w.excavate(pose),'cut')
  }
  assert.ok(w.cells.size>before)
})

test('simultaneous Kestrel and miner delivery survives interrupted intake and blocked output',t=>{
  const {g,p,pad,build,post,stock,crate,site,at}=factory()
  const second=build(14,120,-16,65)
  spawnMiner(g,p)
  const one=park(g.s.fleet[p.id+'-Kestrel'],pad)
  const two=park(g.s.fleet[p.id+'-Miner-1'],second)
  for(const ship of [one,two]){
    Object.assign(oreHold(g,ship),{ilmenite:50,ironOre:20})
    at(ship.x,ship.z+26)
    post('filter',{id:ship.id,item:'ilmenite'})
  }
  stock.titanium=MAX_STACK
  g.disconnect(p.id)
  advance(g,1)
  assert.deepEqual(site.intake,{ilmenite:100})
  const db=checkpoint(t,g)
  const next=new Game(db.read())
  advance(next,103)
  assert.deepEqual(next.s.industry.outposts.sites[0].ready,{titanium:100})
  assert.equal(next.s.industry.stores[crate.uid].stock.titanium,MAX_STACK)
  const restored=new Game(checkpoint(t,next).read())
  const a=pilot(restored,restored.s.players[p.id])
  a.at(54,52)
  a.act('transferStock',{container:crate.uid,take:true,item:'titanium',amount:100})
  advance(restored,2)
  const i=restored.s.industry
  assert.deepEqual(i.outposts.sites[0].ready,{})
  assert.equal(i.stores[crate.uid].stock.titanium,MAX_STACK)
  assert.equal(i.outposts.sites[0].processed,100)
  for(const ship of [one,two])assert.deepEqual(i.yard.holds[ship.id],{ironOre:20})
})
