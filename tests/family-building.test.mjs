import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {moduleBlocked,sealRooms} from '../src/modules.ts'

const site={x:360,y:2,z:0,r:0}
function family(){
  const g=new Game(firstWorld())
  const [a,b]=['Builder','Visitor'].map((name,i)=>g.create(name,'#aabbcc',i))
  for(const p of [a,b])g.connect(p.id)
  Object.assign(a,{...site,z:4,stock:{stone:60,timber:10,iron:6}})
  let seq=0
  const act=(p,op,data={})=>g.action(p.id,{planet:p.planet,seat:null,cmd:'building-'+(++seq),seq,op,rev:g.s.industry.rev,...data})
  const place=(p,k,extra={})=>act(p,'placeModule',{...site,k,...extra})
  const frame=p=>g.frame(p.id).industry
  return {g,a,b,w:g.world(0),act,place,frame}
}

test('a final ceiling joins the same owner’s two builds only after payment and seals the room',()=>{
  const {g,a,w,act,place}=family()
  place(a,1,{x:348})
  const [left]=w.p.modules
  act(a,'shareBase',{base:left.base,shared:true,build:true})
  place(a,1,{x:372})
  const right=w.p.modules[1]
  assert.notEqual(left.base,right.base)
  const original=structuredClone(g.s.industry.bases)
  a.stock.stone=2
  assert.throws(()=>place(a,2),/Need/)
  assert.deepEqual(g.s.industry.bases,original)
  assert.notEqual(left.base,right.base)
  a.stock.stone=40
  place(a,2)
  assert.equal(left.base,right.base)
  assert.deepEqual(Object.keys(g.s.industry.bases),[left.base])
  const base=g.s.industry.bases[left.base]
  assert.equal(base.owner,a.id)
  assert.equal(base.shared,false)
  assert.equal(base.build,false)
  g.s.tick+=21
  place(a,0)
  for(let r=0;r<4;r++)place(a,1,{r})
  const loaded=new Game(structuredClone(g.snapshot())),parts=loaded.world(0).p.modules
  const dry=new Set()
  sealRooms(parts,dry)
  assert.ok(dry.has('360,2,0'))
  assert.ok(parts.every(m=>m.base===base.id&&m.owner===a.id))
})

test('crew building rights alone never merge different owners or change their grants',()=>{
  const {g,a,b,w,act,place}=family()
  place(a,1,{x:348})
  Object.assign(b,{...site,x:370,stock:{stone:10}})
  place(b,1,{x:372})
  act(b,'shareBase',{base:w.p.modules[1].base,shared:true,build:true})
  const before=structuredClone(g.s.industry.bases)
  assert.throws(()=>place(a,2),/different owners/)
  assert.deepEqual(g.s.industry.bases,before)
  assert.equal(a.stock.stone,58)
})

test('last roof on an existing divided room retains the crate, its contents and builder credit',()=>{
  const {g,a,b,w,place,act}=family()
  place(a,0)
  for(let r=0;r<4;r++)place(a,1,{r})
  place(a,12,{x:363.25,z:-2.35})
  const crate=w.p.modules.at(-1)
  act(a,'transferStock',{container:crate.uid,item:'timber',amount:3,take:false})
  // A historical save contains an independent foundation and an unfinished
  // side belonging to the same owner, placed by a second pilot.
  const s=structuredClone(g.snapshot())
  const id='base-'+s.nextId++
  s.industry.bases[id]={...s.industry.bases[crate.base],id}
  Object.assign(s.planets[0].modules[1],{base:id,owner:b.id})
  const resumed=new Game(s)
  resumed.connect(a.id)
  resumed.action(a.id,{op:'placeModule',seat:null,planet:0,rev:s.industry.rev,cmd:'final-roof',seq:20,...site,k:2})
  const final=new Game(structuredClone(resumed.snapshot())),parts=final.world(0).p.modules,dry=new Set()
  sealRooms(parts,dry)
  assert.ok(dry.has('360,2,0'))
  assert.equal(parts[1].owner,b.id)
  assert.equal(new Set(parts.map(m=>m.base)).size,1)
  assert.equal(final.s.industry.stores[crate.uid].stock.timber,3)
})

test('door use retargets on motion, respects locks, prevents crushing and invalidates the water graph',()=>{
  const {g,a,b,w,act,place,frame}=family()
  place(a,4)
  const [gate]=w.p.modules
  Object.assign(a,{z:-3})
  Object.assign(b,{...site,z:-9})
  const target=gate.uid
  assert.equal(frame(a).use.label,'Open blast door')
  assert.equal(frame(a).use.target,target)
  assert.equal(frame(b).use.label,'Blast door locked')
  assert.throws(()=>act(b,'useModule',{target}),/locked/)
  assert.throws(()=>act(a,'useModule',{target:'part-999999'}),/view/)
  g.s.bombs.push({id:g.s.nextId++,shooter:b.id,planet:0,x:360,y:5,z:-10,yaw:Math.PI,pitch:0,velocity:1200,
    remaining:100,origin:{x:360,y:5,z:-10},launch:g.s.tick+1,mode:'plasma',power:145})
  g.step()
  assert.equal(gate.hp,170)
  assert.ok(moduleBlocked([gate],360,2,-6,.4,1.7))
  const revision=w.p.revision
  act(a,'useModule',{target})
  assert.ok(w.p.revision>revision)
  assert.equal(w.graph,undefined)
  assert.equal(moduleBlocked([gate],360,2,-6,.4,1.7),false)
  assert.equal(frame(a).use.label,'Close blast door')
  assert.equal(frame(b).events.at(-1).action,'doorOpen')
  g.s.tick+=4
  b.z=-6
  assert.throws(()=>act(a,'useModule',{target}),/Clear the door/)
  b.z=-9
  act(a,'useModule',{target})
  assert.equal(frame(b).events.at(-1).action,'doorClose')
  assert.equal(new Game(structuredClone(g.snapshot())).world(0).p.modules[0].open,false)
  g.s.tick+=4
  a.z=4
  assert.equal(frame(a).use,undefined)
  assert.throws(()=>act(a,'useModule',{target}),/view/)
})

test('airlock interlocks leaves through equalisation, reconnect and a locked visitor attempt',()=>{
  const {g,a,b,w,act,place,frame}=family()
  place(a,6)
  const [lock]=w.p.modules,target=lock.uid
  a.z=-3
  assert.equal(frame(a).use.label,'Open airlock')
  act(a,'useModule',{target})
  assert.equal(lock.leaf,-1)
  g.s.tick+=4
  a.z=-6
  assert.equal(frame(a).use.label,'Cycle airlock')
  act(a,'useModule',{target})
  assert.equal(lock.leaf,0)
  assert.ok(lock.cycle)
  const loaded=new Game(structuredClone(g.snapshot()))
  const part=loaded.world(0).p.modules[0]
  loaded.connect(a.id)
  for(let t=0;t<24;t++)loaded.step()
  assert.equal(part.leaf,1)
  assert.equal(part.cycle,0)
  assert.ok(moduleBlocked([part],360,2,-4.35,.4,1.7))
  assert.equal(moduleBlocked([part],360,2,-7.65,.4,1.7),false)
  Object.assign(b,{...site,z:-9})
  assert.throws(()=>act(b,'useModule',{target}),/locked/)
})

test('five-centimetre stations fit between trunks, persist and choose the visible usable face',()=>{
  const {g,a,w,act,place,frame}=family()
  const x=360.15,z=.05
  const trunks=[x-1.99,x+1.99].map(x=>({x,z,y:2,r:.36,height:15}))
  w.prospect.roadTrees=()=>trunks
  assert.throws(()=>place(a,11,{x:360.1,z}),/trunk/)
  assert.throws(()=>place(a,11,{x:360.14,z}),/valid span/)
  assert.throws(()=>place(a,4,{x,z}),/valid span/)
  place(a,11,{x,z})
  const [bench]=w.p.modules
  assert.equal(frame(a).use.label,'Use workbench')
  assert.equal(frame(a).stationId,bench.uid)
  assert.throws(()=>place(a,12,{x,z:1.8}),/existing part/)
  place(a,12,{x,z:2.15})
  const crate=w.p.modules[1]
  assert.equal(frame(a).use.target,crate.uid)
  assert.equal(frame(a).use.label,'Open storage crate')
  act(a,'transferStock',{container:crate.uid,item:'stone',amount:2,take:false})
  const loaded=new Game(structuredClone(g.snapshot()))
  assert.equal(loaded.world(0).p.modules[0].x,x)
  assert.equal(loaded.s.industry.stores[crate.uid].stock.stone,2)
  a.z=-4
  place(a,1)
  a.z=-7
  assert.equal(frame(a).use,undefined)
  assert.equal(frame(a).station,false)
})

test('placing a workbench keeps both nearby Home trees rooted through recovery',()=>{
  const {g,a,w,place}=family()
  const x=-1319.8,z=351.3
  const trees=world=>world.prospect.roadTrees(x,z,4,0).map(t=>t.tree.key).sort()
  const before=trees(w)
  assert.equal(before.length,2)
  Object.assign(a,{x,y:93.6,z:z+4})
  place(a,11,{x,y:93.6,z})
  assert.deepEqual(trees(w),before)
  const loaded=new Game(structuredClone(g.snapshot()))
  assert.deepEqual(trees(loaded.world(0)),before)
})
