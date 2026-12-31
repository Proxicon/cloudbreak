import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {firstWorld,Game,cutterPose} from '../dist-server/index.mjs'
import {PlanetFluids,validFluids} from '../src/planet-fluids.js'
import {nearby,receiveNearby} from '../src/fluid-link.js'
import {magma} from '../src/magma.ts'
import {phaseView} from '../src/phase-view.ts'

const x=2,z=-2
function inferno(){
 const state=firstWorld()
 state.planets[4]={id:4,seed:-84477234,changes:[],buildings:[],ice:structuredClone(state.planets[0].ice),revision:0}
 return new Game(state)
}
const centre=store=>store.rock.layers.find(s=>s.x===x&&s.z===z&&s.high===Infinity)
const head=s=>s.low+s.depth+s.rock
function balance(store){
 const {layers,mined,injected}=store.rock
 const total=layers.reduce((sum,s)=>sum+16*(s.depth+s.rock),mined)
 assert(Math.abs(total-injected)<1e-6,`${total} vs ${injected}`)
 assert(validFluids(store.save()))
}

test('a real Inferno crater fills below the original lake, replicates and resumes older fixed-head saves',()=>{
 const g=inferno(),w=g.world(4),bed=w.terrain.height(x,z),store=w.local
 assert(bed<16)
 assert(w.dig(x,z,18,12))
 const opening=centre(store)
 assert(!opening.source)
 assert(Math.abs(opening.depth-(16-bed))<1e-6)
 assert(head(opening)<5)
 balance(store)
 const old=structuredClone(g.snapshot()),record=old.planets[4].fluids
 // Previous builds wrote infinite sources right down to the blast floor.
 for(const row of record.lava){row[4]=1;row[5]=0}
 record.injected=0
 const repaired=new Game(old).world(4).local
 assert.deepEqual(repaired.save(),store.save())
 const wire={},client=new PlanetFluids(w.terrain,4,44166)
 const sync=reset=>receiveNearby(client,nearby(store,wire,{x,z},reset,w.p.revision))
 sync(true)
 assert(!centre(client).source&&centre(client).vent)
 for(let t=1;t<=50;t++)w.step(2*t)
 assert(head(opening)>12&&head(opening)<16)
 assert(store.rock.layers.some(s=>Math.hypot(s.u,s.v)>.05))
 sync(false)
 assert(Math.abs(head(centre(client))-head(opening))<.0001)
 balance(store)
 const clone=new Game(structuredClone(g.snapshot())).world(4)
 assert.deepEqual(clone.local.save(),store.save())
 for(let t=51;t<=600;t++)clone.step(2*t)
 const pool=centre(clone.local)
 assert(head(pool)>15.99&&pool.depth>10&&pool.heat>.56)
 const before=clone.local.rock.injected
 assert(clone.dig(x,z,12,6))
 assert.equal(clone.local.rock.injected,before)
 assert(head(centre(clone.local))<12)
 balance(clone.local)
 assert.equal(clone.water(x,z),-10000)
})

test('a cutter breaches the reservoir, but a sealed gallery below the same bed stays dry',()=>{
 const g=inferno(),w=g.world(4)
 const r=w.local.rock
 const cavity=[[0,-2,-1,-10000]]
 r.cut(cavity);w.append(cavity)
 for(let t=1;t<=30;t++)w.step(2*t)
 const sealed=r.layers.find(s=>s.low===-8)
 assert.equal(sealed.depth+sealed.rock,0)
 assert.equal(w.excavate(cutterPose('Pilot',{x,y:24,z},0,-Math.PI/2)),'cut')
 const inlet=centre(w.local),initial=head(inlet)
 assert(initial<12)
 for(let t=31;t<=45;t++)w.step(2*t)
 assert(head(inlet)>initial)
 assert.equal(sealed.depth+sealed.rock,0)
 assert(w.drill({x,y:inlet.low,z,pitch:-Math.PI/2,yaw:0,power:10}))
 assert(centre(w.local).low<=-8)
 balance(w.local)
 // A checkpoint written before undercut grades were discarded can
 // have two layers even though the row journal has no intervening rock.
 const old=structuredClone(g.snapshot()),record=old.planets[4].fluids
 const row=record.lava.find(s=>s[0]===x&&s[1]===z)
 record.lava.push([x,z,row[2],4,0,0,0,1])
 row[2]=inlet.low
 const restored=new Game(old).world(4)
 assert.equal(centre(restored.local).low,centre(w.local).low)
 assert.equal(centre(restored.local).depth,centre(w.local).depth)
 balance(restored.local)
})

test('a vent-only change replaces the same remote layer, then ordinary depth updates reuse it',()=>{
 const server=new PlanetFluids({},4,44166),client=new PlanetFluids({},4,44166)
 const layer=server.rock.add(x,z,0,Infinity,false,3),wire={}
 const sync=reset=>receiveNearby(client,nearby(server,wire,{x,z},reset,1))
 sync(true)
 assert.equal(centre(client).vent,false)
 layer.vent=true
 sync(false)
 const active=centre(client)
 assert.equal(active.vent,true)
 layer.depth=5
 sync(false)
 assert.equal(centre(client),active)
 assert.equal(active.depth,5)
 layer.vent=false
 sync(false)
 assert.equal(centre(client).vent,false)
 assert.equal(server.save().lava[0].length,8)
})

test('the reservoir mesh yields to the advancing surface when the matching layer arrives late',()=>{
 const w=inferno().world(4),scene=new T.Scene(),lake=magma(scene),phase=phaseView(scene)
 const client=new PlanetFluids(w.terrain,4,44166)
 const mesh=scene.getObjectByName('Inferno • magma channels')
 function refresh(){
  const before=mesh.geometry.attributes.position?.version
  for(let i=0;i<500;i++){
   lake.step(w.terrain,()=>undefined,x,z,1,.016,client.rock)
   if(mesh.visible&&mesh.geometry.attributes.position.version!==before)return
  }
  assert.fail('No complete reservoir survey')
 }
 function height(layer){
  const p=layer.geometry.attributes.position
  for(let i=0;i<layer.geometry.drawRange.count;i++)if(p.getX(i)===x&&p.getZ(i)===z)return p.getY(i)
 }
 try{
  assert(w.dig(x,z,18,12))
  refresh()
  assert.equal(height(mesh),16)
  receiveNearby(client,nearby(w.local,{},{x,z},true,w.p.revision))
  refresh()
  phase.update(client,x,z,lake.crust())
  assert.equal(height(mesh),undefined)
  const moving=scene.getObjectByName('Molten channels')
  assert(moving.visible)
  assert(Math.abs(height(moving)-head(centre(client)))<.0001)
  const p=moving.geometry.attributes.position,corners=new Map()
  for(let i=0;i<moving.geometry.drawRange.count;i++){
   if(p.getX(i)%4||p.getZ(i)%4)continue
   const key=p.getX(i)+' '+p.getZ(i)
   if(corners.has(key))assert.equal(corners.get(key),p.getY(i))
   corners.set(key,p.getY(i))
  }
  assert(corners.size>20)
 }finally{phase.dispose();lake.dispose()}
})

test('a crater 260 m ahead stays uncapped through the last moving tile and the reservoir handoff',()=>{
 const scene=new T.Scene(),lake=magma(scene),phase=phaseView(scene)
 const bed=(x,z)=>Math.abs(x)<32&&Math.abs(z)<32?2:40
 const land={seed:-84477234,raw:bed,vertex:(i,j)=>bed(4*i,4*j)}
 const client=new PlanetFluids(land,4,44166)
 for(const a of [x,x+8,x+12])client.rock.add(a,z,2,Infinity,false,3).vent=true
 const meshes=['Inferno • magma channels','Inferno • outlying reservoirs','Molten channels'].map(name=>scene.getObjectByName(name))
 const height=a=>{
  const ray=new T.Raycaster(new T.Vector3(a,30,z),new T.Vector3(0,-1,0))
  return ray.intersectObjects(meshes.filter(m=>m.visible),false)[0]?.point.y
 }
 function move(observer,target){
  for(let i=0;i<500;i++){
   lake.step(land,()=>undefined,observer,z,1,.016,client.rock)
   phase.update(client,observer,z,lake.crust(),.016,lake.center)
   if(lake.center)assert.equal(height(x),x-lake.center.x<360?5:16)
   if(lake.center?.x===target)return
  }
  assert.fail('Incomplete reservoir handoff')
 }
 try{
  move(x-260,-252)
  move(-348,-348)
  move(-395,-348)
  assert.equal(height(x+8),5)
  assert.equal(height(x+12),16)
  move(-396,-396)
  move(x-260,-252)
 }finally{phase.dispose();lake.dispose()}
})
