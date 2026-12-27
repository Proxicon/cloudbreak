import {mkdtempSync,mkdirSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {store,token} from '../server/storage.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PlanetFluids,validFluids} from '../src/planet-fluids.js'
import {nearby,receiveNearby} from '../src/fluid-link.js'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {floodRooms} from '../src/modules.ts'
const land=(bed,raw=bed)=>({height:bed,raw,seed:-84477232})
const total=s=>Array.from(s.water.values()).reduce((v,c)=>v+(c.h+c.pack)*16,0)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, a+' != '+b)
function pond(){
 const g=land((x,z)=>z===2&&x===2?-4:7,()=>7)
 const f=new PlanetFluids(g,6,80000)
 f.ensure(2,2)
 return f
}
test('isolated pits, measured injection and return, deeper cuts and exact restart',()=>{
 const s=pond()
 for(let t=0;t<10;t++)s.step(.1,t*.1,12)
 assert.equal(s.level(2,2),-10000)
 close(s.exchange(2,2,-32),-32);close(s.exchange(2,2,12),12)
 close(total(s),20)
 const a=pond();a.restore(JSON.parse(JSON.stringify(s.save())))
 const before=a.level(2,2)
 a.land.height=()=>-6
 a.patch(2,2,0)
 assert.ok(a.level(2,2)<before)
 close(total(a),20)
 assert.ok(!validFluids({...s.save(),water:[...s.save().water,...s.save().water]}))
})
test('finite shoreline with a sill, overtopping, flow and return after restart',()=>{
 const terrain=land((x,z)=>z!==2?6:x<0?-1:x===2?.9:x===6?-3:6,(x,z)=>x<0&&z===2?-1:6)
 const a=new PlanetFluids(terrain,6,80000)
 a.ensure(2,2);a.ensure(6,2)
 a.step(1,1,12)
 close(total(a),0)
 a.shore=()=>1
 a.step(4,5,12)
 assert.ok(a.level(6,2)>-3&&a.input>0)
 close(total(a),a.input-a.output)
 const b=new PlanetFluids(terrain,6,80000)
 b.restore(a.save());a.shore=()=>0
 for(const v of [a,b])v.step(2,7,12)
 close(total(a),a.input-a.output)
 assert.ok(a.output>0)
 close(total(a),total(b))
})
test('snow traction, 160 litres over ice, mid-thaw save and an intact roof',()=>{
 const g=land(()=>-1),a=new PlanetFluids(g,2,61831)
 a.lid=()=>2
 const c=a.ensure(2,2)
 c.pack=.01
 assert.ok(a.grip(2,2,2)<1)
 assert.equal(a.grip(2,22,2),1)
 a.thaw(c,.005)
 close(c.pack*16000,80)
 const b=new PlanetFluids(g,2,61831)
 b.restore(a.save())
 b.thaw(b.lookup(2,2),.005)
 close(total(b)*1000,160)
 assert.equal(b.exchange(2,2,4),0)
 const hill=new PlanetFluids(land(()=>30),2,61831)
 hill.shelter=x=>x<660
 hill.ensure(658,-778);hill.ensure(662,-778)
 hill.weather(38,12)
 assert.equal(hill.cover(658,-778),0)
 assert.ok(hill.cover(662,-778)>0)
 close(total(hill),hill.precipitation)
})
test('dry worlds stay dry and a closed airlock exchanges measured water',()=>{
 const a=pond()
 a.exchange(2,2,-32)
 const lock={k:6,x:0,y:-4,z:0,r:1,hp:50,open:false,cycle:6,fill:0}
 for(let i=0;i<6;i++)floodRooms([lock],()=>a.level(2,2),undefined,(x,y,z,q)=>a.exchange(2,2,q))
 close(total(a)+36*lock.fill,32)
 const game=new Game(firstWorld())
 for(const id of [1,3,4,5])assert.equal(game.world(id).water(0,0),-10000)
})
test('lava respects barriers and occupancy, cools into mineable rock and replicates removal',()=>{
 const a=new PlanetFluids(land(()=>40),4,44166),r=a.rock
 r.add(-2,2,1,Infinity,true)
 const s=r.add(2,2,4,12)
 r.add(2,2,-8,-4)
 a.wall=()=>true;a.step(1,1,12);close(s.depth,0)
 a.wall=()=>false;a.obstructed=()=>true;a.step(1,2,12);close(s.depth,0)
 a.obstructed=()=>false;a.step(4,6,12)
 assert.ok(s.depth>0)
 const b=new PlanetFluids(a.land,4,44166);b.restore(a.save())
 b.wall=()=>true;b.step(23,29,12)
 const top=b.rock.floor(2,2,5)
 assert.ok(top>4);assert.equal(b.rock.floor(2,2,-7),-Infinity)
 close((top-4)*16,b.rock.injected)
 const client=new PlanetFluids(a.land,4,44166),ws={},eye={x:2,z:2}
 const sync=reset=>receiveNearby(client,nearby(b,ws,eye,reset,3))
 sync(true);assert.ok(client.rock.solid(2,4.1,2))
 assert.ok(b.rock.drill({x:2,y:3,z:2,dx:1,dz:0,dy:0,eye:1.2,flat:1,reach:7,width:2},()=>false))
 sync(false);assert.ok(!client.rock.solid(2,4.1,2))
 close(b.rock.mined,b.rock.injected)
 assert.equal(nearby(b,ws,eye,false,3),undefined)
})
test('family checkpoint retains a thermal passage and snow while empty',()=>{
 const game=new Game(firstWorld()),w=game.world(4)
 const ice=game.world(2)
 ice.local.ensure(2,2).pack=.008
 w.local.rock.add(2,2,2,7,false,2,0,.61)
 for(let i=0;i<200;i++)game.step()
 const clone=new Game(structuredClone(game.snapshot()))
 assert.ok(clone.world(4).solid(2,3,2))
 assert.deepEqual(clone.world(2).local.save(),ice.local.save())
})
test('opposite longitude and polar faces share the same store and conserve volume',()=>{
 const radius=64/Math.PI
 for(const [x,z,dx,dz] of [[62,2,4,0],[2,30,0,4],[2,-30,0,-4]]){
  const a=new PlanetFluids(land(()=>40),6,radius)
  const left=a.ensure(x,z),right=a.ensure(x+dx,z+dz)
  assert.equal(a.lookup(right.x,right.z),right)
  assert.equal(a.lookup(x+dx,z+dz),right)
  left.h=.2;a.step(.1,.1,12)
  assert.ok(right.h>0)
  close(total(a),3.2)
  if(dz)close(left.v,-right.v)
  else close(left.u,right.u)
  assert.equal(a.edges.length,1)
 }
})
test('the family shore reuses only unchanged faces and tracks airlock leaves and new beds',()=>{
 const game=new Game(firstWorld())
 function fixture(w,cache){
  w.terrain.height=w.terrain.raw=()=>10
  w.p.modules=[{k:6,r:3,x:-3.65,y:9,z:2,hp:100,open:false,leaf:0}]
  const f=w.local
  const left=f.ensure(2,2),right=f.ensure(6,2)
  left.h=4
  const wall=f.wall
  let calls=0
  f.wall=(a,b)=>{calls++;return wall(a,b)}
  if(!cache)f.wallKey=()=>undefined
  return {f,left,right,door:w.p.modules[0],calls:()=>calls}
 }
 const a=fixture(game.world(6),true),b=fixture(new Game(firstWorld()).world(6),false)
 function advance(change){
  for(const store of [a,b]){
   change?.(store)
   store.f.step(.1,store.f.tick*.1,12)
  }
  assert.deepEqual(a.f.save(),b.f.save())
 }
 advance()
 const count=a.calls()
 assert.ok(count>0)
 advance()
 assert.equal(a.calls(),count)
 assert.equal(a.right.h,0)
 advance(s=>{s.door.leaf=1})
 assert.ok(a.right.h>0)
 advance()
 advance(s=>{s.door.leaf=0})
 assert.equal(a.left.e,0)
 advance(s=>{s.left.bed=s.right.bed=16})
 assert.ok(a.left.e>0)
 advance(s=>{s.f.ensure(10,2)})
 advance(s=>{s.f.restore(s.f.save())})
 advance()
})
test('a rising finite pool expands in face order across successive boundary rings',()=>{
 const f=new PlanetFluids(land(()=>10),6,80000)
 const centre=f.ensure(2,2)
 centre.h=3
 const ring=()=>[...f.water.values()].map(c=>[c.x,c.z])
 for(let i=1;i<=4;i++)f.step(.1,i/10,12)
 assert.equal(f.water.size,1)
 f.step(.1,.5,12)
 assert.deepEqual(ring(),[[2,2],[6,2],[-2,2],[2,6],[2,-2]])
 const replay=new PlanetFluids(f.land,6,80000)
 replay.restore(f.save())
 for(let i=6;i<=10;i++)for(const state of [f,replay])state.step(.1,i/10,12)
 assert.ok(ring().some(([x,z])=>x===10&&z===2))
 assert.deepEqual(f.save(),replay.save())
 close(total(f),48)
})
test('opening an ice lid sends the remaining snow and runoff to the ocean once',()=>{
 const ice=new PlanetFluids(land(()=>-3),2,61831)
 ice.lid=()=>2
 const c=ice.ensure(2,2)
 c.pack=.005;c.h=.005
 ice.lid=()=>-Infinity
 ice.weather(38,12);ice.weather(39,12)
 close(ice.output,.16)
 close(ice.input,16*3.6)
 assert.equal(ice.grip(2,2,2),1)
})
test('a ten second ocean drift is independent of frame rate and matches the family server',()=>{
 const game=new Game(firstWorld()),p=game.create('Swimmer','#72daa4',0)
 game.connect(p.id)
 const w=game.world(6)
 w.terrain.height=w.terrain.raw=()=>-100
 Object.assign(p,{x:620,y:-.62,z:800,planet:6,swim:true})
 const start={x:p.x,z:p.z}
 for(let i=0;i<200;i++)game.step()
 for(const hz of [30,60,90]){
  let {x,z}=start
  for(let i=0;i<10*hz;i++){
   const drift=w.local.current(x,z)
   x+=drift.u/hz;z+=drift.v/hz
  }
  assert.ok(Math.hypot(x-p.x,z-p.z)<.1,[x,z,p.x,p.z].join())
 }
})
test('fresh cover increases stopping distance while a stale steering lease is an immediate stop',()=>{
 const game=new Game(firstWorld()),p=game.create('Driver','#72daa4',0)
 game.connect(p.id)
 const w=game.world(2)
 w.terrain.height=w.terrain.raw=()=>40
 w.ice=()=>-Infinity
 const c=w.local.ensure(2,2)
 function coast(snow,stale){
  c.pack=snow
  Object.assign(p,{x:2,y:40,z:2,planet:2,vy:0,swim:false})
  const input={yaw:0,move:0,strafe:0,lift:0,boost:false}
  const a={input,until:stale?-1:50,snow:{actor:p,dx:.25,dz:0}}
  for(let i=0;i<20;i++)game.motion(p,null,a)
  return p.x-2
 }
 close(coast(0,false),0)
 assert.ok(coast(.012,false)>.5)
 close(coast(.012,true),0)
})


test('the first family upgrade keeps the old database and persists graded thermal data',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'cloudbreak-thermal-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const data=firstWorld()
 data.schema=2
 const initial=store(dir,{admin:token(),world:data})
 initial.close()
 const server=await run(dir,0,'http://127.0.0.1',{dist:'dist'})
 try{
  const w=server.game.world(4)
  w.p.gradeVersion=1;w.p.ramps=[[0,1,0,4,0,0]]
  w.local.rock.add(2,2,4,8,false,0,2,0)
  w.local.rock.injected=32
 }finally{await server.close()}
 const saved=store(dir)
 try{
  const next=saved.read()
  assert.equal(next.schema,5)
  assert.equal(next.planets[4].fluids.lava[0][6],2)
  next.planets[4].fluids.lava[0][6]=Infinity
  assert.throws(()=>saved.save(next),/invalid planetary fluids/)
  assert.equal(saved.read().planets[4].fluids.lava[0][6],2)
 }finally{saved.close()}
 const dest=join(dir,'restored')
 mkdirSync(dest)
 copyFileSync(join(dir,'before-planet-fluids.sqlite'),join(dest,'family.sqlite'))
 const backup=store(dest)
 try{
  assert.equal(backup.read().schema,2)
  assert.equal(backup.read().id,data.id)
  assert.equal(backup.read().planets[4],undefined)
 }finally{backup.close()}
})

test('nearby views replace stale water, keep exact heads and avoid sending solver state',()=>{
 const a=pond(),b=pond(),ws={},viewer={x:2,z:2}
 const c=a.lookup(2,2)
 c.h=.123456789;c.pack=.001234;c.wet=.87654;c.foam=.35923;c.u=.45678
 const first=nearby(a,ws,viewer,true,7)
 receiveNearby(b,first)
 const preview=b.lookup(2,2)
 assert.equal(preview.h,c.h);assert.equal(preview.pack,c.pack)
 assert.equal(preview.wet,.877);assert.equal(preview.u,.457)
 c.e=.5;c.s=3;c.u+=.0001
 assert.equal(nearby(a,ws,viewer,false,7),undefined)
 c.h+=.000001
 const next=nearby(a,ws,viewer,false,7)
 receiveNearby(b,next);receiveNearby(b,next)
 assert.equal(b.lookup(2,2).h,c.h)
 assert.equal(c.wet,.87654)
 viewer.x=900
 receiveNearby(b,nearby(a,ws,viewer,false,7))
 assert.equal(b.water.size,0)
 viewer.x=2
 receiveNearby(b,nearby(a,ws,viewer,false,7))
 a.water.clear()
 receiveNearby(b,nearby(a,ws,viewer,false,7))
 assert.equal(b.water.size,0)
})

test('ice shelf samples follow drifting floes, direct cuts and delayed pressure waves',()=>{
 function frost(){
  const s=firstWorld()
  s.planets[2]={id:2,seed:-84477232,changes:[],ice:structuredClone(s.planets[0].ice),buildings:[],revision:0}
  return new Game(s).world(2)
 }
 for(const delayed of [false,true]){
  const w=frost(),x=194,z=222,ice=w.p.ice
  const shelf=w.local.lid(x,z)
  assert(shelf>2)
  ice.floes.push([x,z,1,0,0])
  close(w.local.lid(x,z),1.4)
  ice.floes.length=0
  close(w.local.lid(x,z),shelf)
  if(delayed){ice.waves.push([x,z,.05]);w.step(2)}
  else assert(w.cut(x,z,25))
  assert.equal(w.local.lid(x,z),-Infinity)
  assert.equal(w.local.lid(x,z),w.ice(x,z))
 }
})
