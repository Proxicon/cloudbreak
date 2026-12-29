import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {Worker} from 'node:worker_threads'
import {basin,cell} from '../src/flow.ts'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'

test('inland focus reuses a distant shore buffer but publishes pressure debits and wakes immediately',async t=>{
  const game=new Game(firstWorld()),home=game.world(0)
  home.dig(10002,9002,14,4)
  const initial=game.snapshot().planets[0]
  const worker=new Worker(new URL('../dist-server/hydrology.mjs',import.meta.url))
  t.after(async()=>{
    if(worker.threadId<0)return
    const exit=once(worker,'exit')
    worker.postMessage(null)
    await exit
  })
  worker.postMessage({initial,lanes:1,parallelShore:true})
  let step=0,shore
  const inland=[[642,3800]]
  async function send(...items){
    const jobs=items.map(args=>({seconds:++step/10,hour:12,wind:1,gates:[],
      lockHeight:initial.hydro.lock.height,focus:inland,...args}))
    const reply=once(worker,'message',{signal:AbortSignal.timeout(30000)})
    worker.postMessage({jobs,shore},shore?[shore.buffer]:[])
    const [message]=await reply
    shore=message.local?.rows??message.unusedShore
    return message
  }
  const full=await send({focus:undefined})
  const size=shore.length
  assert(size>0)
  const skip=await send({},{})
  assert.equal(skip.local,undefined)
  assert.equal(skip.unusedShore.length,size)
  // The one-lane fallback advances the entire passage even on a
  // regional step. A remote source must still be debited and mirrored.
  const exchange=await send({cave:true,runs:[2500,-29,2250,-10000,2]})
  assert(exchange.heads.length)
  assert.equal(exchange.local.tick,full.local.tick)
  const next=await send({})
  assert(next.local.tick>full.local.tick)
  assert.equal((await send({})).local,undefined)
  const wake=await send({wakes:[[10002,9002,0,.04]]},{})
  assert(wake.local.tick>next.local.tick)
  assert((await send({focus:[[8000,0]]})).local.tick>wake.local.tick)
  assert((await send({edits:[{x:10006,z:9002,radius:8,depth:4}]})).local)
})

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
