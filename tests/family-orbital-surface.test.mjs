import {test} from 'node:test'
import assert from 'node:assert/strict'
import './fixture.mjs'
import {orbitalLink} from '../server/orbital-surface.mjs'
import {receiveSurfaces,surfaceCell,packSurface,unpackSurface} from '../src/orbital-surface.js'

const {Game,firstWorld}=await import('../server/game.mjs')
const {basin,cell}=await import('../src/flow.ts')
const {riverX}=await import('../src/terrain-data.ts')
const {adjustSky}=await import('../src/sky-clock.js')

function viewer(game,pilot){
  const link=orbitalLink(),bodies=new Map(),read=receiveSurfaces(bodies)
  function update(tick,reset=false,ack=true){
    const p=game.world(pilot.planet).p
    const f={tick,planet:pilot.planet,sky:p.sky}
    link.publish(f,game.land,pilot,reset)
    const wire=JSON.parse(JSON.stringify(f))
    if(wire.orbitalSurface)assert(JSON.stringify(wire.orbitalSurface).length<=12*1024)
    assert(read(wire,p))
    if(ack&&wire.orbitalSurface)link.ack(wire.orbitalSurface.update)
    return wire.orbitalSurface
  }
  return {link,bodies,update}
}

test('signed chart cells keep negative water levels separate from a dry basin and a removal',()=>{
  for(const [x,z] of [[-16,-16],[-200016,120016],[249744,-124880],[16,16]]){
    const key=surfaceCell(x,z)
    assert.deepEqual(unpackSurface(key,packSurface(-13.25,32)),{x,z,level:-13.25,coverage:.5})
    assert.notEqual(packSurface(0,0),0)
  }
})

test('two pilots see a large cut fill and drain from orbit and the Moon, including a cold join',()=>{
  const game=new Game(firstWorld()),home=game.world(0)
  const crew=[0,1].map(i=>game.create('Survey '+i,'#bb5577',i))
  for(const pilot of crew)game.connect(pilot.id)
  const [worker,pilot]=crew
  const x=1936,z=1424,k=surfaceCell(x,z)
  Object.assign(worker,{x:x+200,z,y:home.floor(x+200,z)+2})
  Object.assign(pilot,{planet:0,x,z,y:44000})
  const flight=viewer(game,pilot)
  flight.update(0,true)
  assert(!game.land.has(7),'reading the sky created the Moon')
  const cockpit=flight.bodies.get(0)
  for(let t=1;t<=40&&!cockpit.ready;t++)flight.update(t)
  assert(cockpit.ready)
  assert(cockpit.water.get(surfaceCell(riverX(-3280),-3280))?.level>10,'missing reservoir')
  assert(!cockpit.water.has(k))
  assert(home.dig(x,z,112,32))
  const bodyVersion=cockpit.editVersion
  flight.update(41)
  assert(cockpit.editVersion>bodyVersion)
  function exchange(add){
    for(let i=x-16;i<x+16;i+=4)for(let j=z-16;j<z+16;j+=4)
      home.flow.exchange(i,j,add?-64:64)
  }
  exchange(true)
  const stored=home.flow.snapshot()
  const moon=game.world(7)
  const lunar=viewer(game,Object.assign(worker,{planet:7,y:100}))
  for(let t=42;t<=85;t++){
    flight.update(t)
    lunar.update(t,t===42)
  }
  const remote=lunar.bodies.get(0)
  assert(remote.ready)
  assert.equal(remote.changes.length,home.p.changes.length)
  assert.equal(remote.changes.at(-1).radius,112)
  assert.equal(remote.seed,home.p.seed)
  assert.equal(remote.water.get(k).coverage,1)
  assert.deepEqual(remote.water.get(k),cockpit.water.get(k))
  assert.deepEqual(home.flow.snapshot(),stored,'viewing the river changed the solve')
  const revision=remote.editVersion
  pilot.y=4900
  exchange(false)
  home.p.sky=adjustSky(home.p.sky,86,'wind',2)
  for(let t=86;t<=102;t++){flight.update(t);lunar.update(t)}
  assert(!cockpit.water.has(k)&&!remote.water.has(k))
  assert.equal(remote.editVersion,revision)
  assert.equal(remote.sky.wind,2)
  assert.equal(remote.sky.windTicks,home.p.sky.windTicks)
  assert(moon.dig(2420,1040,62,12))
  flight.update(103)
  assert.equal(flight.bodies.get(7).changes.at(-1).x,2420)
  // The crossing retains the remote counterpart's journal. Incoming
  // changes cannot append to the local authoritative map by reference.
  pilot.planet=7
  flight.update(104)
  assert(home.dig(x,z,58,11))
  flight.update(105)
  assert.equal(cockpit.changes.length,home.p.changes.length)
  assert.notEqual(cockpit.changes,home.p.changes)
  assert.equal(cockpit.changes.at(-1).depth,11)
  const rejoin=viewer(game,worker)
  for(let t=106;t<=145;t++)rejoin.update(t,t===106)
  const restored=rejoin.bodies.get(0)
  assert.equal(restored.changes.length,2)
  assert(!restored.water.has(k))
  assert.equal(restored.ready,true)
})

test('a completed worker mirror and a local liquid can both advance without another terrain revision',()=>{
  const game=new Game(firstWorld()),home=game.world(0)
  const observer=viewer(game,{planet:0,y:18600})
  const src=basin(()=>20),publish=src.publishDepths(),receive=home.flow.subscribeDepths()
  const key=surfaceCell(1552,1408)
  home.solver={}
  home.waterSample={edits:0}
  src.exchange(1552,1408,-64)
  receive(publish())
  for(let t=0;t<=32;t++)observer.update(t,t===0)
  const overview=observer.bodies.get(0)
  assert.equal(overview.water.get(key).coverage,1/64)
  assert.equal(overview.editsThrough,0)
  src.exchange(1552,1408,64)
  receive(publish())
  for(let t=33;t<=48;t++)observer.update(t)
  assert(!overview.water.has(key))
  const body=game.world(6)
  const visit=viewer(game,{planet:6,y:4100})
  const patch=body.local.ensure(-46,-46)
  patch.bed=-3;patch.h=5
  visit.update(50,true)
  const sea=visit.bodies.get(6)
  assert.equal(sea.water.get(surfaceCell(-46,-46)).level,2)
  patch.h=0
  visit.update(55)
  assert.equal(sea.water.get(surfaceCell(-46,-46)).coverage,0)
  patch.bed=4
  visit.update(60)
  assert.equal(sea.water.size,0)
})

test('a falling reservoir changes independently of a partially wet finite channel',()=>{
  const game=new Game(firstWorld()),land=game.world(0)
  const observer=viewer(game,{planet:0,y:18600})
  const river=surfaceCell(656,16),lake=surfaceCell(riverX(-3280),-3280)
  land.flow.restore({ticks:0,sources:[],cells:[cell(656,16),.006]})
  observer.update(0,true)
  const body=observer.bodies.get(0)
  for(let t=1;t<40&&!body.ready;t++)observer.update(t)
  assert.equal(body.water.get(lake).level,22)
  assert.equal(body.water.get(river).coverage,1/64)
  const revision=body.editVersion
  land.p.hydro.stored=6000000
  for(let t=40;t<=51;t++)observer.update(t)
  assert.equal(body.water.get(lake).level,10)
  assert.equal(body.water.get(river).coverage,1/64)
  assert.equal(body.editVersion,revision)
})

test('a returning pilot waits for current coverage when the previous flood dried out of sight',()=>{
  const game=new Game(firstWorld()),land=game.world(5)
  const pilot={planet:5,y:7100},view=viewer(game,pilot)
  land.local.water.set(0,{x:32,z:0,bed:6,h:10})
  view.update(0,true)
  assert(view.bodies.get(5).water.has(surfaceCell(32,0)))
  pilot.y=100
  view.update(1)
  land.local.water.clear()
  // More cells than the per-tick budget, with one surviving wet cell.
  for(let i=0;i<34000;i++)land.local.water.set(i,{x:i*4,z:0,bed:6,h:i?0:1})
  pilot.y=7100
  view.update(300)
  const current=view.bodies.get(5)
  assert(!current.ready&&!current.water.has(surfaceCell(32,0)))
  view.update(301)
  assert(current.ready&&current.water.has(surfaceCell(0,0)))
  assert.equal(view.update(306),undefined)
  assert.equal(view.update(307),undefined)
})

test('a cold lunar observer receives ordered geology and erosion without private state',()=>{
  const game=new Game(firstWorld()),{p}=game.world(0)
  const pilot={planet:7,y:1400},view=viewer(game,pilot)
  p.geology.preserved=Array.from({length:915},(_,i)=>i-420)
  p.changes=Array.from({length:96},(_,i)=>({x:2200+i*4,z:1900,radius:12,depth:0,
    drift:[2204+i*4,1900,14.5,10.25]}))
  for(let t=0;t<40;t++){
    const patch=view.update(t,t===0)?.bodies.find(b=>b.id===0)
    if(!patch)continue
    assert((patch.changes?.length??0)<=24&&(patch.preserved?.length??0)<=192)
    if(view.bodies.get(0).geology.preserved.length<915){
      assert(patch.preserving)
      assert(!patch.changes&&!patch.cells)
    }
    for(const key of ['caves','ramps','modules','buildings','pilots','fleet','inventory','sites'])
      assert(!Object.hasOwn(patch,key))
  }
  const remote=view.bodies.get(0)
  assert(remote.ready)
  assert.deepEqual(remote.geology.preserved,p.geology.preserved)
  assert.deepEqual(remote.changes,p.changes)
  assert.equal(remote.editsThrough,96)
})

test('slow observers are bounded, recover from reset and cannot mix old water or edits with a new world',()=>{
  const game=new Game(firstWorld()),land=game.world(5)
  for(let i=0;i<1900;i++)land.local.water.set(i,{x:i*32,z:0,bed:100,h:10})
  const pilot={planet:5,y:12000}
  const view=viewer(game,pilot)
  let receipt
  for(let i=0;i<5;i++)receipt=view.update(i,i===0,false)
  assert.equal(view.update(5,false,false),undefined)
  view.link.ack(receipt.update)
  const more=view.update(6)
  assert(more.bodies[0].cells.length>0)
  const foreign=receiveSurfaces(new Map())
  assert.equal(foreign({orbitalSurface:more}),false)
  for(let i=7;i<20;i++)view.update(i)
  assert.equal(view.bodies.get(5).water.size,1900)
  land.local.water.clear()
  view.update(20,true)
  assert.equal(view.bodies.get(5).water.size,0)
  pilot.planet=3
  view.update(21)
  assert.deepEqual([...view.bodies.keys()],[3])
  pilot.y=90
  view.update(22)
  assert.equal(view.bodies.size,0)
})
