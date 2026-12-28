import test from 'node:test'
import assert from 'node:assert/strict'
import {basin,cell} from '../src/flow.ts'
import {surfaceLink} from '../server/water-link.mjs'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'

test('worker only sends new coordinates while local cuts race the wet front',()=>{
  const a=basin(()=>-1,()=>false),b=basin(()=>-1,()=>false)
  const initial={version:1,ticks:0,cells:[cell(0,0),1,cell(4,0),0],sources:[]}
  a.restore(initial);b.restore(initial)
  const send=a.publishDepths(),receive=b.subscribeDepths()
  let spare
  function deliver(){
    const p=send(spare)
    const next=structuredClone(p,{transfer:[p.cells.buffer,p.added.buffer]})
    receive(next);spare=next.cells
    for(const [k,d] of a.wet)assert.equal(b.depthAt(k),d)
    assert.equal(b.ticks,a.ticks)
    return next
  }
  assert.equal(deliver().added.length,0)
  b.exchange(800,100,-4)
  a.exchange(-800,100,-3)
  assert.deepEqual([...deliver().added],[cell(-800,100)])
  assert.equal(b.depthAt(cell(800,100)),.25)
  a.exchange(800,100,-4)
  for(let i=0;i<12;i++){a.step();deliver()}
  assert.equal(deliver().added.length,0)
  assert.deepEqual([...b.wet].sort(),[...a.wet].sort())
  const packet=send()
  assert.throws(()=>receive({...packet,added:Float64Array.of(1)}),/journal/)
})

test('stationary receipts skip the old worker sample but observe edits, movement and each new publication',()=>{
  let reads=0
  const land={p:{changes:[]},spills:[],solver:{},waterSample:{},flow:{
    nearby(){reads++;return {cells:[],ticks:1}}
  }}
  const send=surfaceLink(),pilot={x:0,z:0}
  const run=tick=>send({tick},land,pilot,false,true)
  run(1);run(5);run(10)
  assert.equal(reads,1)
  land.waterSample={}
  run(11)
  land.p.changes.push({x:0,z:0,radius:8})
  run(12)
  pilot.x++
  run(16)
  assert.equal(reads,4)
})

test('passive shelter walls keep pressure parallel until a room needs a common pump',async t=>{
  const a=new Game(firstWorld()).world(0),b=new Game(firstWorld()).world(0)
  for(const w of [a,b]){
    w.p.modules=[{x:642,y:-4,z:3882,r:0,k:1,hp:100,open:false}]
    w.append([[160,-1,970,-2],[160,-1,969,-3],[160,-1,968,-10000],[230,-1,970,-2]])
  }
  b.solver=waterJobs(b,3,false)
  t.after(()=>b.solver.close())
  for(let n=0;n<3;n++){
    for(const w of [a,b]){
      if(n===1)w.p.modules[0].open=true
      if(n===2)w.p.modules.push({x:642,y:-4,z:3882,r:0,k:0,hp:100,open:false,fill:0})
      w.graph=undefined
      for(let i=0;i<6;i++){w.step();w.cavesStep()}
    }
    await b.solver.idle()
    const stats=b.solver.stats()
    assert.equal(stats.lanes,n===2?1:3)
    assert.equal(stats.completed,6*(n+1))
    assert.equal(stats.pressureSteps,3*(n+1))
    assert.equal(stats.coalesced,0)
    assert.ok(stats.cost.surfaceMs>0&&stats.cost.pressureMs>0&&stats.cost.applyMs>0)
    assert.deepEqual(b.p.caves,a.p.caves)
    assert.deepEqual(b.flow.snapshot(),a.flow.snapshot())
    assert.deepEqual(b.p.modules.map(m=>m.fill),a.p.modules.map(m=>m.fill))
  }
})

test('back-to-back pressure jobs publish all heads before new passages and checkpoints',async t=>{
  const ref=new Game(firstWorld()).world(0),worker=new Game(firstWorld()).world(0)
  for(const w of [ref,worker]){
    const rows=[]
    for(const x of [160,230,300])for(let z=970;z>944;z--)
      rows.push([x,-1,z,z===970?-1:-10000])
    w.append(rows)
  }
  worker.solver=waterJobs(worker,3,false)
  t.after(()=>worker.solver.close())
  for(const w of [ref,worker])for(let n=0;n<12;n++){
    // Simulate samples that each carry an outstanding pressure pass,
    // without relying on scheduling delays to trigger coalescing.
    w.waterTick=2*n
    if(n===8)w.append([[160,-1,944,-10000]])
    w.step()
    w.cavesStep()
  }
  await worker.solver.idle()
  assert.equal(worker.solver.stats().pressureSteps,12)
  assert.ok(ref.p.caves.some((c,i)=>i%26!==0&&c[3]>-4))
  assert.deepEqual(worker.p.caves,ref.p.caves)
  assert.deepEqual(worker.flow.snapshot(),ref.flow.snapshot())
})
