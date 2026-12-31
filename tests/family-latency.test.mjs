import {test} from 'node:test'
import assert from 'node:assert/strict'
import {waterLink} from '../server/water-link.mjs'
import {packCaves,unpackCaves} from '../server/cave-runs.mjs'
import {network} from '../src/cave-water.ts'
import {Game,firstWorld} from '../dist-server/index.mjs'

test('water pressure sends exact shared levels and catches up after moving between basins',()=>{
  const caves=Array.from({length:6000},(_,i)=>[i<3000?1:2000,i%8,2,32.0123])
  const land={p:{caves},wetRevision:1,knownHeads:new Uint8Array(caves.length).fill(1)}
  const link=waterLink(),other=waterLink()
  const frame=(tick,x=0,send=link)=>{
    const f={tick};send(f,land,{x,z:0});return f
  }
  assert.deepEqual(frame(10).waterRuns,[0,3000,0])
  for(const c of caves)c[3]=33.123456
  land.wetRevision++
  assert.deepEqual(frame(11),{tick:11})
  assert.deepEqual(frame(20),{tick:20,waterHeads:[33.123456]})
  assert.deepEqual(frame(20,8000,other).waterRuns,[3000,3000,0])
  caves[3001][3]=-10000
  land.wetRevision++
  assert.deepEqual(frame(30),{tick:30})
  assert.deepEqual(frame(40,8000),{tick:40,waterRuns:[3000,1,0,3001,1,1,3002,2998,0],waterHeads:[33.123456,-10000]})
  assert.deepEqual(frame(50,4000),{tick:50,waterRuns:[],waterHeads:[]})
  assert.deepEqual(frame(60).waterRuns,[0,3000,0])
})

test('dry galleries wake across bit 31, grow, refill, and survive checkpoint transfer',()=>{
  const rows=Array.from({length:32},(_,i)=>[i,0,0,-10000])
  const changed=new Set()
  const graph=network(rows,{height:()=>20},[],i=>changed.add(i))
  graph.tick(()=>-10000)
  graph.append([32,0,0,-10000])
  assert.equal(graph.transfer(126,1,2,-48),-48)
  graph.tick(()=>-10000)
  assert(changed.has(31)&&changed.has(32))
  assert.equal(rows[32][3],1)
  const data=packCaves(rows,0,true)
  const copy=structuredClone(data,{transfer:[data.buffer]})
  assert.deepEqual(unpackCaves(Array.from(copy)),rows)
  assert.deepEqual(Array.from(packCaves(rows,30,true)),packCaves(rows,30))
})

test('two Kestrels firing and bombing in one gallery keep independent cooldowns and salvo ids',()=>{
  const state=firstWorld(),cells=state.planets[0].caves=[]
  for(let x=260;x<290;x++)for(let z=70;z<87;z++)for(let y=-50;y< -38;y++)cells.push([x,y,z,-10000])
  const g=new Game(state),w=g.world(0),initial=w.cells.size
  const pilots=[0,1].map(i=>{
    const p=g.create('Test '+i,'#6699ae',i)
    g.connect(p.id)
    const v=state.fleet[p.id+'-Kestrel']
    Object.assign(v,{x:1070+i*52,y:-180,z:320,yaw:0})
    Object.assign(p,{x:v.x,y:v.y,z:v.z})
    g.board(p,v)
    const send=(op,seq)=>g.action(p.id,{op,seq,seat:v.id,epoch:v.epoch,yaw:0,pitch:0})
    send('resume',1)
    return {p,send}
  })
  for(const {send} of pilots)send('fire',2)
  assert.equal(new Set(state.bombs.map(b=>b.id)).size,4)
  for(const {p,send} of pilots){
    assert.equal(state.bombs.filter(b=>b.shooter===p.id&&b.input===2).length,2)
    assert.throws(()=>send('drop',3),/cooling/)
  }
  for(let n=0;n<17;n++)g.step()
  const holes=w.cells.size
  assert(holes>initial)
  for(const {send} of pilots)send('drop',4)
  assert.equal(state.bombs.filter(b=>b.input===4).length,2)
  for(let n=0;n<35;n++)g.step()
  assert(w.cells.size>holes)
  assert.equal(w.p.changes.length,0)
})
