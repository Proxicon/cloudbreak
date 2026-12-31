import test from 'node:test'
import assert from 'node:assert/strict'
import {PlanetFluids,validFluids} from '../src/planet-fluids.js'
import {localPacket} from '../server/local-water.mjs'
import {retireSnowGrid} from '../server/frostfall.mjs'
import {Game,firstWorld} from '../dist-server/index.mjs'

const cold=(height=()=>30)=>new PlanetFluids({height,raw:height,seed:-84477232},2,61831)
const volume=local=>[...local.water.values()].reduce((q,c)=>q+(c.h+c.pack)*16,local.output-local.input)

test('flying through storms samples snow and traction without seeding hydraulic cells',()=>{
  const local=cold()
  for(let t=0;t<10000;t++)local.observe(t*6,320,t)
  local.step(.1,25,12)
  assert.ok(local.cover(662,-778)>0)
  assert.ok(local.grip(662,30,-778)<1)
  assert.equal(local.grip(662,35,-778),1)
  local.shelter=()=>true
  assert.equal(local.grip(662,30,-778),1)
  assert.equal(local.water.size,0)
  assert.equal(local.solver.capacity,0)
  assert.equal(local.save(),undefined)
})

test('dry weather removes powder from a hillside and a sealed shelf without creating runoff',()=>{
  const local=cold(x=>x===662?-5:30)
  local.lid=x=>x===662?2:-Infinity
  const hill=local.ensure(658,-778),ice=local.ensure(662,-778)
  local.weather(38,12)
  assert.ok(hill.pack>0&&ice.pack>0&&ice.lid)
  local.weather(211,12)
  assert.ok(local.output>0)
  for(const c of [hill,ice])assert.equal(c.h,0)
  assert.ok(Math.abs(volume(local)-local.precipitation)<1e-10)
})

test('solid ice cannot donate or accept liquid and a breach reconnects interior faces',()=>{
  const local=cold((x,z)=>x===2&&z===2?-1:3)
  local.lid=(x,z)=>x===2&&z===2?2:-Infinity
  for(let x=-2;x<=6;x+=4)for(let z=-2;z<=6;z+=4)local.ensure(x,z)
  const center=local.lookup(2,2)
  local.lookup(-2,2).h=.2
  local.step(.1,.1,12)
  assert.equal(local.edges.filter(e=>e.a===center||e.b===center).length,0)
  assert.equal(center.h,0)
  local.lid=()=>-Infinity
  local.step(.9,1,12)
  assert.equal(center.lid,false)
  assert.equal(local.edges.filter(e=>e.a===center||e.b===center).length,4)
  assert.ok(center.h>=1.6)
})

test('retiring the old snow grid conserves transfers, sheltered ponds, edits, caves and sea beds',()=>{
  const local=cold((x,z)=>x===2||x===22||x===42?-2:x===62&&z===2?26:30)
  local.lid=x=>x===2||x===22?2:-Infinity
  for(let x=2;x<=142;x+=20){
    const c=local.ensure(x,2)
    c.h=x>=82?.001:1
    c.pack=.003
  }
  const before=volume(local)
  retireSnowGrid(local,{changes:[{x:22,z:2,radius:3},{x:102,z:2,radius:3}],
    caves:[[30,-4,0,-10000]],modules:[{x:142,z:2}]})
  assert.equal(local.lookup(2,2),undefined)
  assert.equal(local.lookup(22,2).h,0)
  assert.equal(local.lookup(22,2).pack,.003)
  assert.equal(local.lookup(42,2).h,1)
  assert.equal(local.lookup(62,2).h,1)
  assert.equal(local.lookup(82,2),undefined)
  for(const x of [102,122,142])assert.equal(local.lookup(x,2).h,.001)
  assert.ok(Math.abs(before-volume(local))<1e-10)
  assert.ok(validFluids(local.save()))
  assert.equal(localPacket(local).snowModel,2)
})

test('a family reload retires weather-only rows once and leaves subsequent finite water exact',()=>{
  const state=firstWorld(),w=new Game(state).world(2)
  w.local.ensure(2,2).h=.0003
  w.local.precipitation=.0003*16
  w.p.fluids=w.local.save()
  w.p.fluids.water[0][2]=30
  delete w.p.fluids.snowModel
  const restored=new Game(structuredClone(state)),v=restored.world(2)
  assert.equal(v.local.water.size,0)
  assert.equal(v.local.output,.0003*16)
  v.local.ensure(2,2).h=.0005
  const again=new Game(structuredClone(restored.snapshot())).world(2)
  assert.deepEqual(again.local.save(),v.local.save())
})
