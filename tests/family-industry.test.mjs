import {test} from 'node:test'
import {harvestTicks} from '../src/harvest.ts'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync,copyFileSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Game,firstWorld,cutterPose,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {writeFileSync,readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import WebSocket from 'ws'
import {claimBase} from '../server/bases.mjs'

const site={x:360,y:2,z:0,r:0}
function family(){
  const g=new Game(firstWorld())
  const a=g.create('Stone','#bbbbbb',0),b=g.create('Tree','#88aa44',1)
  for(const p of [a,b])g.connect(p.id)
  return {g,a,b,w:g.world(0)}
}

test('the Kestrel exposes iron over a lower gallery, drops it to the first floor and keeps its yield',()=>{
  const {g,a,b,w}=family(),x=-58,z=-182
  const vein=world=>world.prospect.deposits(x,z,0)[0]
  const {y,id,patches}=vein(w)
  const cut=h=>w.excavate(cutterPose('Kestrel',{x,y:h,z:z+16},0,0))
  const centre=world=>vein(world).patches[0].y
  assert.equal(vein(w).item,'ironOre')
  assert.equal(vein(w).depth,30)
  assert.equal(cut(y-52),'cut')
  assert.equal(w.prospect.movingOre,false,'a separate gallery leaves the supporting rock intact')
  assert.equal(centre(w),y)
  const previous=g.frame(b.id).industry.prospect
  assert.equal(cut(y-5),'cut')
  const sent=g.frame(b.id).industry.prospect
  assert.notEqual(sent,previous)
  const mark=sent.ore.find(m=>m.i===vein(w).i&&m.k===vein(w).k)
  const drop=mark.drops.find(d=>d.n===0)
  assert.equal(drop.from,y)
  assert.ok(Math.abs(drop.rest-patches[0].ry-(y-11))<.001)
  for(let i=0;i<10;i++)g.step()
  assert.ok(Math.abs(centre(w)-(y-4.905*.25))<.001)
  const state=structuredClone(g.snapshot())
  const next=new Game(state),resumed=next.world(0)
  assert.equal(centre(resumed),centre(w))
  for(let i=0;i<30;i++){g.step();next.step()}
  assert.equal(centre(resumed),drop.rest)
  assert.equal(centre(w),drop.rest)
  assert.equal(w.prospect.solid(x,y,z),false)
  assert.ok(w.prospect.solid(x,drop.rest,z))
  assert.ok(w.prospect.scan({x,y:drop.rest,z},0,2).some(q=>q.y===drop.rest&&q.item==='ironOre'))
  assert.equal(a.stock.ironOre,undefined,'a blast never awards ore')
  const pose=cutterPose('Pilot',{x,y:drop.rest+3,z},0,-Math.PI/2)
  for(let i=0;i<4;i++){
    const hit=w.prospect.target(pose,2)
    assert.equal(hit.id,id+'#0')
    assert.equal(w.prospect.strike(hit,2).amount,i===3?11:0)
  }
  assert.notEqual(w.prospect.target(pose,2)?.id,id+'#0')
})
test('mining a cooled basalt support on Inferno releases the ore above it without a new bore',()=>{
  const s=firstWorld()
  s.planets[4]={id:4,seed:-104,changes:[],ice:structuredClone(s.planets[0].ice),buildings:[],revision:0}
  const w=new Game(s).world(4)
  const b=w.prospect.deposits(0,0,600).find(p=>p.size==='medium'&&p.depth>10)
  const {x,y,z,ry}=b.patches[0],foot=y-ry,floor=Math.floor((foot-7)/4)*4
  const rows=[]
  for(let u=x-8;u<=x+4;u+=4)for(let v=z-4;v<=z+4;v+=4)
    for(let j=floor/4;j*4<y+4;j++)rows.push([Math.floor(u/4),j,Math.floor(v/4),-10000])
  w.append(rows)
  const layer=w.local.rock.add(x,z,floor,Infinity,false,0,foot-floor)
  w.recheck(x,z,8)
  assert.equal(b.patches[0].y,y)
  const count=w.cells.size
  assert.equal(w.excavate(cutterPose('Pilot',{x:x-6,y:foot-5,z},-Math.PI/2,0)),'cut')
  assert.equal(layer.rock,0)
  assert.equal(w.cells.size,count)
  w.prospect.gravity(3)
  assert.ok(Math.abs(b.patches[0].y-ry-floor)<.001)
})
let sequence=0
const prep=(g,p,op,data={})=>({cmd:'industry-'+(++sequence),rev:g.frame(p.id).industry.rev,
  seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,planet:p.planet,op,...data})
function send(g,p,data){return g.action(p.id,{...data,seq:++sequence})}
function act(g,p,op,data={}){return send(g,p,prep(g,p,op,data))}
function tmp(t){
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-industry-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
function shot(g,p,power=4){
  const b={id:g.s.nextId++,shooter:p.id,planet:0,x:360,y:5,z:-2,yaw:0,pitch:0,velocity:1200,
    remaining:100,origin:{x:360,y:5,z:-2},launch:g.s.tick+1,mode:'plasma',power}
  g.s.bombs.push(b)
}

test('pre-industry worlds keep every quick foundation above the new placement limit',()=>{
  const {g,a}=family(),s=g.s
  s.schema=4
  delete s.industry
  for(const p of Object.values(s.players))delete p.stock
  const w=s.planets[0]
  delete w.prospect
  w.buildings=Array.from({length:4097},(_,i)=>({
    id:s.nextId++,owner:a.id,x:360+4*(i%65),z:4*Math.floor(i/65),y:2,yaw:0,planet:0
  }))
  const migrated=new Game(structuredClone(s))
  const restored=new Game(structuredClone(migrated.snapshot()))
  const parts=restored.s.planets[0].buildings
  assert.equal(parts.length,4097)
  assert.equal(new Set(parts.map(part=>part.uid)).size,4097)
  assert.ok(parts.every(part=>part.owner===a.id&&part.hp===100&&part.base===parts[0].base))
  assert.equal(restored.s.industry.bases[parts[0].base].owner,null)
})

test('old mixed-builder forts stay locked until claimed, including breaches and retained builder credits',async t=>{
  const {g,a,b}=family(),s=g.s
  delete s.industry
  for(const p of [a,b])delete p.stock
  delete s.planets[0].prospect
  s.planets[0].modules=[{...site,k:1,owner:b.id,hp:80,open:false},{...site,k:4,r:1,owner:a.id,hp:0,open:true}]
  for(const schema of [1,2,3,4]){
    s.schema=schema
    const legacy=new Game(structuredClone(s)),w=legacy.world(0)
    const [wall,door]=w.p.modules
    assert.equal(wall.base,door.base)
    assert.notEqual(wall.uid,door.uid)
    assert.equal(legacy.s.industry.bases[wall.base].owner,null)
    assert.equal(wall.owner,b.id)
    assert.equal(door.hp,0)
    assert.equal(door.open,true)
    legacy.connect(b.id);legacy.connect(a.id)
    shot(legacy,b,43);legacy.step()
    assert.equal(wall.hp,80)
    assert.equal(w.guarded({x:360,y:5,z:-18.29}),true)
    assert.equal(w.guarded({x:360,y:5,z:-18.31}),false)
    assert.equal(w.guarded({x:360,y:20.01,z:-6}),false)
  }
  const dir=tmp(t)
  store(dir,{admin:'unused',world:s}).close()
  const server=await run(dir,0,'http://127.0.0.1',{dist:'dist'})
  const base=server.game.s.planets[0].modules[0].base
  try{
    assert.ok(existsSync(join(dir,'before-industry.sqlite')))
    claimBase(server.game.s,base,a.id)
    assert.throws(()=>claimBase(server.game.s,base,b.id),/assigned/)
  }finally{await server.close()}
  const copy=join(dir,'old')
  mkdirSync(copy)
  copyFileSync(join(dir,'before-industry.sqlite'),join(copy,'family.sqlite'))
  const old=store(copy)
  assert.equal(old.read().schema,4);old.close()
  const db=store(dir)
  try{
    const data=db.read()
    assert.equal(data.schema,6)
    assert.equal(data.industry.bases[base].owner,a.id)
    const fresh=new Game(data)
    fresh.connect(a.id)
    const owner=fresh.s.players[a.id]
    Object.assign(owner,{x:363,y:6,z:3})
    act(fresh,owner,'removeModule',{...site,k:1})
    assert.deepEqual(owner.stock,{})
    for(const damage of [
      s=>s.players[a.id].stock.iron=-2,
      s=>s.players[a.id].stock.forged=9,
      s=>s.planets[0].modules[0].hp=1000,
      s=>s.planets[0].modules[0].base='missing',
      s=>s.industry.bases[base].owner='unknown',
      s=>s.industry.stores['vehicle-unknown']={stock:{},shared:true},
      s=>s.planets[0].prospect.seed++
    ]){
      const bad=structuredClone(fresh.snapshot());damage(bad)
      assert.throws(()=>db.save(bad),/Invalid mining/)
    }
    assert.equal(db.read().planets[0].modules.length,2)
  }finally{db.close()}
})

test('holding the cutter on a mineral never bores through the newly exposed floor',()=>{
  const {g,a,w}=family(),x=-38,z=-102
  Object.assign(a,{x,y:w.floor(x,z)+3,z})
  const aim={move:0,strafe:0,lift:0,cut:true,yaw:0,pitch:0,cutYaw:0,cutPitch:-Math.PI/2}
  act(g,a,'resume')
  const hit=w.prospect.target(cutterPose('Pilot',a,0,-Math.PI/2),0)
  assert.equal(hit.item,'ironOre')
  const held=()=>{
    act(g,a,'input',aim)
    for(let i=0;i<3;i++)g.step()
  }
  for(let i=0;i<hit.health+15;i++)held()
  assert.ok(a.stock.ironOre>=hit.amount)
  assert.equal(w.prospect.target(cutterPose('Pilot',a,0,-Math.PI/2),g.s.tick/20),undefined)
    for(let i=0;i<10;i++)g.step()
    assert.equal(g.cutters.length,0)
    held()
  assert.equal(w.cells.size,0)
  assert.equal(a.stock.stone,undefined)
  act(g,a,'input',{...aim,cut:false})
  g.step()
  held()
  assert.ok(w.cells.size>0)
  assert.equal(a.stock.stone,1)
})

test('a contested exposed ore face pays once, persists wear and crafts once across reconnect',t=>{
  const {g,a,b,w}=family(),dir=tmp(t)
  const x=-38,z=-102,y=w.floor(x,z)+3
  const aim={move:0,strafe:0,lift:0,cut:true,yaw:0,pitch:0,cutYaw:0,cutPitch:-Math.PI/2}
  for(const p of [a,b]){
    Object.assign(p,{x,y,z})
    act(g,p,'resume');act(g,p,'input',aim)
  }
  const hit=w.prospect.target(cutterPose('Pilot',a,0,-Math.PI/2),0)
  assert.equal(hit.item,'ironOre')
  assert.equal(hit.health,4)
  assert.equal(g.step(),true)
  assert.equal(g.frame(b.id).industry.prospect.ore.find(m=>m.i===-1&&m.k===-2).wear[0],2)
  assert.deepEqual(a.stock,{});assert.deepEqual(b.stock,{})
  const db=store(dir,{admin:'unused',world:g.snapshot()})
  try{
    const resumed=new Game(db.read()),players=Object.values(resumed.s.players)
    for(const p of players){resumed.connect(p.id);act(resumed,p,'resume');act(resumed,p,'input',aim)}
    resumed.step()
    const [first,last]=players
    assert.equal(first.stock.ironOre,undefined)
    assert.equal(last.stock.ironOre,hit.amount)
    assert.equal(resumed.frame(first.id).pilots.find(q=>q.id===last.id).stock,undefined)
    assert.equal(resumed.frame(last.id).industry.events.filter(e=>e.action==='fracture').length,1)
    assert.notEqual(resumed.world(0).prospect.target(cutterPose('Pilot',first,0,-Math.PI/2),.1)?.id,hit.id)
    Object.assign(last,resumed.home(last))
    const stationId=resumed.frame(last.id).industry.stationId
    assert.equal(stationId,'vehicle-alpha')
    const request=prep(resumed,last,'craft',{recipe:'iron',stationId,container:''})
    send(resumed,last,request);send(resumed,last,request)
    assert.deepEqual(last.stock,{ironOre:hit.amount-2,iron:1})
    db.save(resumed.snapshot())
    const next=new Game(db.read()),pilot=next.s.players[last.id]
    next.connect(pilot.id)
    send(next,pilot,request)
    assert.equal(next.frame(pilot.id).industry.receipt.cmd,request.cmd)
    assert.deepEqual(pilot.stock,last.stock)
    assert.deepEqual(next.world(0).p.prospect,resumed.world(0).p.prospect)
  }finally{db.close()}
})

test('tree cutting, ground credit, scanner cooldown and directed mining respect confirmed contacts',()=>{
  const {g,a,w}=family()
  act(g,a,'scanOre')
  const survey=g.frame(a.id).industry
  assert.ok(survey.scan.length)
  assert.throws(()=>act(g,a,'scanOre'),/charging/)
  const tree=survey.guide.find(q=>q.item==='timber')
  Object.assign(a,{x:tree.x,y:tree.y,z:tree.z+4})
  const pose=cutterPose('Pilot',a,0,0)
  const trunk=w.prospect.target(pose,0)
  assert.equal(trunk.kind,'tree')
  act(g,a,'resume')
  const aim={move:0,strafe:0,lift:0,cut:true,yaw:0,pitch:0}
  for(let i=0;i<trunk.health;i++){
    act(g,a,'input',aim)
    for(let j=0;j<harvestTicks;j++){
      if(j===4)act(g,a,'input',aim)
      g.step()
      const beam=g.cutters.find(c=>c.id===a.id)
      assert.ok(beam.contact)
      assert.equal(beam.harvest.id,trunk.id)
      assert.equal(beam.harvest.shape.species,tree.size)
      assert.equal(beam.harvest.finished,i===trunk.health-1)
      assert.ok(Math.abs(beam.harvest.progress-(i+1)/trunk.health)<1e-6)
    }
  }
  assert.equal(a.stock.timber,trunk.amount)
  assert.ok(w.p.prospect.trees.some(t=>t.id===trunk.id&&t.cut!==undefined))
  const completion=g.frame(a.id).industry.events.filter(e=>e.action==='fell')
  assert.equal(completion.length,1)
  assert.equal(completion[0].finished,true)
  assert.equal(completion[0].emitter,a.id)
  assert.equal(completion[0].target,trunk.id)
  Object.assign(a,{x:360,y:2,z:0})
  act(g,a,'input',{...aim,cutYaw:0,cutPitch:-Math.PI/2})
  for(let i=0;i<3;i++)g.step()
  assert.equal(a.stock.stone,undefined)
  assert.equal(w.cells.size,0)
  act(g,a,'input',{...aim,cut:false})
  act(g,a,'input',{...aim,cutYaw:0,cutPitch:-Math.PI/2})
  g.step()
  assert.equal(a.stock.stone,1)
  assert.ok(w.cells.size>0)
  act(g,a,'hold')
  for(let i=0;i<15;i++)g.step()
  assert.equal(a.stock.stone,1)
})

test('nearby private storage, revocation and contention on the last ingots are authoritative',()=>{
  const {g,a,b,w}=family()
  Object.assign(a,{x:365,y:2,z:0,stock:{timber:4,stone:8,ironOre:2}})
  Object.assign(b,{x:367,y:2,z:0})
  act(g,a,'placeModule',{...site,k:0,width:2})
  act(g,a,'placeModule',{...site,k:11})
  act(g,a,'placeModule',{...site,x:372,k:12})
  const [table,crate]=w.p.modules.slice(-2)
  const container=crate.uid
  assert.equal(g.frame(a.id).industry.stationId,table.uid)
  assert.equal(g.frame(b.id).industry.stores.length,0)
  const transfer={container,item:'ironOre',amount:2,take:false}
  assert.throws(()=>act(g,a,'transferStock',{...transfer,amount:1.5}),/quantity/)
  act(g,a,'transferStock',transfer)
  assert.deepEqual(a.stock,{})
  assert.throws(()=>act(g,b,'transferStock',{...transfer,take:true}),/locked/)
  assert.throws(()=>act(g,a,'removeModule',{...site,x:372,k:12}),/Empty/)
  const permissions={base:table.base,shared:true,build:false}
  act(g,a,'shareBase',permissions)
  const recipe={recipe:'iron',container,stationId:table.uid}
  const open=prep(g,b,'craft',recipe)
  act(g,a,'shareBase',{...permissions,shared:false})
  assert.throws(()=>send(g,b,open),/changed/)
  assert.throws(()=>act(g,b,'craft',recipe),/locked/)
  act(g,a,'shareBase',permissions)
  const race=prep(g,a,'craft',recipe)
  act(g,b,'craft',recipe)
  assert.throws(()=>send(g,a,race),/changed/)
  assert.throws(()=>act(g,a,'craft',recipe),/Need/)
  assert.deepEqual(b.stock,{iron:1})
  assert.deepEqual(g.frame(a.id).industry.stores[0].stock,{})
  g.disconnect(a.id)
  assert.equal(g.frame(b.id).industry.stores.length,0)
  assert.equal(g.frame(b.id).industry.station,false)
})

test('construction validates every bay and spends once for a whole span, then charges for repair',()=>{
  const {g,a,b,w}=family()
  Object.assign(a,{x:360,y:2,z:4,stock:{timber:4}})
  Object.assign(b,{x:372,y:2,z:-6})
  const span={...site,k:1,width:2,material:'timber'}
  const place=()=>act(g,a,'placeModule',span)
  assert.throws(place,/Clear/)
  assert.equal(w.p.modules,undefined)
  assert.equal(a.stock.timber,4)
  Object.assign(b,{z:6})
  assert.throws(()=>act(g,a,'placeModule',{...span,material:'hardwood'}),/Need/)
  assert.throws(()=>act(g,a,'placeModule',{...span,width:6}),/span/)
  assert.throws(()=>act(g,a,'placeModule',{...span,material:'constructor'}),/material/)
  assert.throws(()=>act(g,a,'placeModule',{...span,planet:2}),/Planet/)
  assert.deepEqual(a.stock,{timber:4})
  const request=prep(g,a,'placeModule',span)
  send(g,a,request);send(g,a,request)
  const [first,last]=w.p.modules
  assert.equal(w.p.modules.length,2)
  assert.equal(first.base,last.base)
  assert.equal(first.hp,65)
  assert.deepEqual(a.stock,{})
  assert.throws(place,/strength/)
  shot(g,b);g.step()
  assert.equal(first.hp,29)
  assert.equal(last.hp,65)
  assert.throws(()=>act(g,a,'placeModule',{...span,width:1}),/Need/)
  assert.equal(first.hp,29)
  a.stock.timber=2
  act(g,a,'placeModule',{...span,width:1})
  assert.deepEqual(a.stock,{})
  assert.equal(first.hp,65)
  assert.equal(w.p.modules.length,2)
  assert.throws(()=>act(g,b,'removeModule',{...site,k:1}),/own nearby/)
  assert.throws(()=>act(g,b,'placeModule',{...site,x:384,k:1}),/permission/)
})

test('offline owner protects a remote helper extension, terrain, drill and held contacts until return',()=>{
  const {g,a,b,w}=family()
  Object.assign(a,{x:360,y:2,z:4,stock:{alloy:2}})
  Object.assign(b,{x:372,y:2,z:4,stock:{stone:2}})
  act(g,a,'placeModule',{...site,k:1,material:'alloy'})
  const [panel]=w.p.modules
  act(g,a,'shareBase',{base:panel.base,shared:true,build:true})
  act(g,b,'placeModule',{...site,k:1,x:372})
  const extension=w.p.modules[1]
  assert.equal(extension.owner,b.id)
  assert.equal(extension.base,panel.base)
  shot(g,b);g.step()
  assert.equal(panel.hp,900,'small arms cannot penetrate this alloy')
  shot(g,b,43);g.step()
  const partial=panel.hp
  assert.ok(partial>0&&partial<900)
  shot(g,b,145)
  g.s.bombs.at(-1).x=372
  const before=w.p.changes.length
  g.disconnect(a.id)
  g.step()
  assert.equal(extension.hp,170)
  assert.equal(w.p.changes.length,before)
  assert.equal(w.dig(376,-5,8,4),false)
  assert.equal(w.drill({x:372,y:0,z:-6,pitch:0,yaw:0,power:4}),false)
  const pose=cutterPose('Pilot',{x:372,y:6,z:1},0,-Math.PI/2)
  assert.equal(w.excavate(pose),'Base protected')
  assert.equal(w.cells.size,0)
  assert.throws(()=>act(g,b,'removeModule',{...site,k:1,x:372}),/own nearby/)
  assert.equal(w.dig(440,0,8,4),true)
  g.connect(a.id)
  shot(g,b,145);g.step()
  assert.equal(panel.hp,0)
  assert.equal(extension.hp,170)
  assert.equal(w.p.changes.length,before+1)
  assert.equal(g.frame(b.id).industry.events.at(-1).action,'breach')
})

test('a breached crate retains its goods through restart, requires paid restoration, and cannot be looted',()=>{
  const {g,a,b,w}=family()
  Object.assign(a,{x:365,y:2,z:0,stock:{timber:2,crystal:3}})
  Object.assign(b,{x:364,y:2,z:0})
  const crate={...site,k:12}
  act(g,a,'placeModule',crate)
  const [part]=w.p.modules
  act(g,a,'transferStock',{container:part.uid,take:false,item:'crystal',amount:3})
  shot(g,b,43)
  Object.assign(g.s.bombs.at(-1),{y:2.8,z:2})
  g.step()
  assert.equal(part.hp,0)
  assert.deepEqual(g.frame(a.id).industry.stores,[])
  assert.equal(g.s.industry.stores[part.uid].stock.crystal,3)
  const loaded=new Game(structuredClone(g.snapshot())),owner=loaded.s.players[a.id]
  loaded.connect(owner.id);loaded.connect(b.id)
  assert.throws(()=>act(loaded,owner,'removeModule',crate),/Empty/)
  assert.throws(()=>act(loaded,owner,'placeModule',crate),/Need/)
  owner.stock.timber=2
  act(loaded,owner,'placeModule',crate)
  const [store]=loaded.frame(owner.id).industry.stores
  assert.equal(store.id,part.uid)
  assert.equal(store.stock.crystal,3)
  assert.deepEqual(loaded.frame(b.id).industry.stores,[])
  act(loaded,owner,'transferStock',{container:part.uid,take:true,item:'crystal',amount:3})
  assert.deepEqual(owner.stock,{crystal:3})
})

test('moving deck, Meridian and private vehicle lockers revalidate pilot, planet, epoch and station',()=>{
  const {g,a,b}=family()
  const {alpha,meridian}=g.s.fleet
  a.stock={ironOre:8,crystal:2}
  const craft=()=>prep(g,a,'craft',{recipe:'iron',stationId:g.frame(a.id).industry.stationId})
  const moving=craft()
  const before={...alpha}
  alpha.x+=15
  g.moveDeck(before,alpha)
  send(g,a,moving)
  assert.equal(a.stock.iron,1)
  const stale=craft()
  alpha.x+=500
  assert.throws(()=>send(g,a,stale),/Station/)
  Object.assign(a,{x:meridian.x,y:meridian.y+20,z:meridian.z+120})
  assert.equal(g.frame(a.id).industry.stationId,'vehicle-meridian')
  send(g,a,craft())
  assert.equal(a.stock.iron,2)
  Object.assign(a,{seat:meridian.id})
  const seated=craft()
  meridian.epoch++
  assert.throws(()=>send(g,a,seated),/Seat/)
  a.seat=null
  const ship=g.s.fleet[a.id+'-Kestrel']
  for(const p of [a,b])Object.assign(p,{x:ship.x,y:ship.y,z:ship.z+4})
  const container='vehicle-'+ship.id
  const locker=p=>g.frame(p.id).industry.stores.find(v=>v.id===container)
  act(g,a,'transferStock',{container,take:false,item:'crystal',amount:2})
  assert.deepEqual(locker(a).stock,{crystal:2})
  assert.equal(locker(b),undefined)
  act(g,a,'shareStore',{container,shared:true})
  assert.deepEqual(locker(b).stock,{crystal:2})
  const request=prep(g,b,'transferStock',{container,take:true,item:'crystal',amount:2})
  ship.x+=100
  assert.throws(()=>send(g,b,request),/locked/)
  ship.x-=100
  ship.planet=1
  assert.throws(()=>send(g,b,request),/locked/)
  ship.planet=0
  send(g,b,request)
  assert.deepEqual(b.stock,{crystal:2})
  assert.deepEqual(locker(a).stock,{})
  assert.deepEqual(ship.items,[])
})


test('non-grid-height room seals align to the placed floor and reject offset duplicate slots',()=>{
  const {g,a,w}=family()
  Object.assign(a,{x:364,y:2,z:4,stock:{stone:32}})
  const place=d=>act(g,a,'placeModule',{...site,...d})
  place({k:0})
  for(const r of [0,1,2,3])place({k:1,r})
  place({k:2})
  assert.equal(w.roomWater(360,2.1,0,14),-10000)
  assert.equal(w.roomWater(360,7.9,0,14),-10000)
  assert.equal(w.roomWater(360,8.1,0,14),14)
  for(const d of [{k:1,y:3},{k:1,y:3,z:-12,r:2},{k:0,y:3},{k:2,y:1}])
    assert.throws(()=>place(d),/existing part/)
  assert.equal(a.stock.stone,18)
  assert.throws(()=>place({k:1,y:8}),/view/)
  a.y=8
  place({k:1,y:8})
  assert.equal(w.p.modules.length,7)
  w.p.modules[0].fill=2
  assert.equal(w.roomWater(360,2.1,0,14),4)
})

test('a pending ground arrival blocks the second bay before payment',()=>{
  const {g,a,b,w}=family()
  Object.assign(a,{x:360,y:2,z:4,stock:{stone:4}})
  g.s.groundCalls={[b.id]:{kind:'Kudu',planet:0,site:{x:372,y:2,z:-6,yaw:0}}}
  assert.throws(()=>act(g,a,'placeModule',{...site,k:1,width:2}),/Clear/)
  assert.equal(a.stock.stone,4)
  assert.equal(w.p.modules,undefined)
})

test('a reserved driver seat and a held co-builder cutter do not keep the base vulnerable',()=>{
  const {g,a,b,w}=family()
  const home={x:a.x,y:a.y,z:a.z}
  Object.assign(a,{x:360,y:2,z:4,stock:{stone:2,iron:1}})
  act(g,a,'placeModule',{...site,k:4})
  const [door]=w.p.modules
  act(g,a,'shareBase',{base:door.base,build:true,shared:true})
  Object.assign(a,home)
  act(g,a,'board',{target:'alpha'})
  act(g,a,'resume')
  act(g,a,'input',{move:1,strafe:0,lift:0,yaw:0,cut:true})
  Object.assign(b,{x:360,y:2,z:-3})
  act(g,b,'resume')
  act(g,b,'input',{move:0,strafe:0,lift:0,yaw:0,cut:true,cutYaw:0,cutPitch:-Math.PI/2})
  shot(g,b,145)
  assert.equal(g.disconnect(a.id),true)
  assert.equal(g.s.fleet.alpha.driver,null)
  assert.ok(g.s.fleet.alpha.claimAt>g.s.tick)
  g.step()
  assert.equal(g.cutters.find(c=>c.id===b.id).blocked,'Base protected')
  assert.ok(!g.cutters.some(c=>c.id==='alpha'))
  assert.equal(w.cells.size,0)
  assert.equal(door.hp,170)
  assert.throws(()=>act(g,b,'useModule'),/locked/)
  assert.throws(()=>act(g,b,'useModule',{planet:1}),/Planet/)
  assert.equal(door.open,false)
})


test('two sockets receive only committed ore, last disconnect freezes and restarts without replay',{timeout:30000},async t=>{
  const dir=tmp(t),{g,a,b}=family()
  const peers=[a,b].map(p=>({id:p.id,device:token(),seq:0}))
  const db=store(dir,{admin:token(),world:g.snapshot()})
  const pin=await pinHash('4386')
  for(const s of peers){db.approve(s.device,'Fixture');db.save(g.s,{id:s.id,pin})}
  db.close()
  const portProbe=createServer()
  portProbe.listen(0,'127.0.0.1')
  await once(portProbe,'listening')
  const {port}=portProbe.address()
  await new Promise(done=>portProbe.close(done))
  const origin='http://127.0.0.1:'+port
  const server=await run(dir,port,origin)
  const reader=store(dir)
  const wait=async condition=>{
    for(let i=0;i<400;i++){
      if(condition())return
      await delay(20)
    }
    assert.fail('Timed out waiting for a durable survey update')
  }
  const send=(peer,op,extra={})=>peer.ws.send(JSON.stringify({op,planet:0,seq:++peer.seq,...extra}))
  const aim={move:0,strafe:0,lift:0,cut:true,yaw:0,pitch:0,cutYaw:0,cutPitch:-Math.PI/2}
  const events=[]
  let durableAtReceipt
  try{
    for(const peer of peers){
      const device='device='+peer.device
      const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json',cookie:device},
        body:JSON.stringify({id:peer.id,pin:'4386',version:'local'})})
      assert.equal(login.status,200)
      const headers={cookie:device+'; '+login.headers.get('set-cookie').split(';')[0]}
      peer.ws=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers})
      peer.ws.on('message',payload=>{
        const frame=JSON.parse(payload)
        if(!frame.industry)return
        peer.tick=frame.tick
        if(frame.industry.prospect)peer.ore=frame.industry.prospect.ore
        if(frame.industry.stock.ironOre&&!durableAtReceipt)durableAtReceipt=reader.read().players[peer.id].stock.ironOre
        events.push(...frame.industry.events.filter(e=>e.action==='fracture').map(e=>e.id))
      })
      await once(peer.ws,'message')
    }
    const live=server.game,w=live.world(0)
    for(let round=1;round<=2;round++){
      for(const s of peers){
        Object.assign(live.s.players[s.id],{x:-38,y:w.floor(-38,-102)+3,z:-102,vy:0})
        if(round===1)send(s,'resume')
        send(s,'input',aim)
        send(s,'input',{...aim,cut:false})
      }
      await wait(()=>peers.every(s=>s.ore?.some(q=>q.i===-1&&q.k===-2&&q.wear[0]===2*round)))
      if(round===1)await wait(()=>live.s.tick>=live.industryTick+harvestTicks)
    }
    assert.equal(new Set(events).size,1)
    assert.ok(durableAtReceipt>0)
    const sum=s=>peers.reduce((n,p)=>n+(s.players[p.id].stock.ironOre??0),0)
    assert.equal(sum(live.s),durableAtReceipt)
    const start=performance.now()
    writeFileSync(join(dir,'closed'),'')
    for(const s of peers)s.ws.terminate()
    const readStatus=()=>JSON.parse(readFileSync(join(dir,'status.json'),'utf8'))
    await wait(()=>readStatus().frozen)
    const status=readStatus()
    assert.equal(status.players,0)
    assert.equal(status.tick,status.saved)
    assert.equal(status.water.pending,0)
    assert.equal(sum(reader.read()),durableAtReceipt)
    t.diagnostic('Last disconnect to freeze '+Math.round(performance.now()-start)+' ms, maximum fixed step '+status.maxMs.toFixed(2)+' ms')
  }finally{
    for(const s of peers)s.ws?.terminate()
    reader.close()
    await server.close()
  }
  const restart=store(dir)
  try{
    const next=new Game(restart.read())
    assert.equal(peers.reduce((n,s)=>n+(next.s.players[s.id].stock.ironOre??0),0),durableAtReceipt)
    assert.equal(next.world(0).p.prospect.ore.find(q=>q.i===-1&&q.k===-2).wear[0],4)
  }finally{restart.close()}
})
