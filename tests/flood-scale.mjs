import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {TerrainData}=await import('../src/terrain-data.ts')
const {distantFlood}=await import('../src/caverns.ts')
const cells=[]
for(let x=0;x<200;x++)for(let z=0;z<30;z++)for(let y=-10;y<0;y++)cells.push([x,y,z,-10000])
const data={height:(x,z)=>x<4?0:20},lake=()=>4,parts=[]
const {performance}=await import('node:perf_hooks')
const run=()=>distantFlood(cells,data,.2,lake,parts)
let now=performance.now()
run()
console.log('network init ms',Math.round(performance.now()-now))
let times=[]
for(let n=0;n<60;n++){
 now=performance.now();run();times.push(performance.now()-now)
}
times.sort((a,b)=>a-b)
console.log('60k cells ms',times[30],times[57],times[59],cells.filter(c=>c[3]>-10000).length)

// Solo mouths can draw from an untouched reach without taking over the
// worker. Time 200 such lookups against 60k finite 4 m surface cells.
// Drive only the worker messages here so the timer excludes solver work.
const {waterways}=await import('../src/water.ts')
const {basin,cell}=await import('../src/flow.ts')
const land=new TerrainData(2841,new Float32Array(289*265))
const group=new T.Group()
group.visible=false
const flow=waterways(group,new T.MeshStandardMaterial(),false)
const saved=depths=>({version:1,ticks:0,sources:[],cells:depths})
const depths=[]
for(let i=0;i<60000;i++)depths.push(cell(-4000+4*(i%300),500+4*Math.floor(i/300)),0)
let worker
const previous=globalThis.Worker
const previousSelf=globalThis.self
globalThis.Worker=class {
 constructor(){worker=this}
 postMessage(message){this.revision=message.revision}
 terminate(){}
 send(values,revision=this.revision){
   this.onmessage({data:{revision,flood:saved(Float64Array.from(values))}})
 }
}
try{
 flow.init(land,saved(depths),true)
 const batches=[]
 let total=0
 for(let i=-3;i<16;i++){
   const start=performance.now()
   for(let n=0;n<200;n++)total+=flow.exchange(n*4,-700,1)
   if(i>=0)batches.push(performance.now()-start)
 }
 assert.equal(total,3800)
 assert.equal(flow.stats().engine,'worker')
 console.log('200 untracked exchanges, 60k cells, median batch ms',batches.sort((a,b)=>a-b)[8])

 // A mesh neighbour, an omitted row and a stale packet cannot transfer
 // ownership. A finite row must, even when its entire volume is gone.
 const a=cell(100,100),b=cell(104,100),c=cell(108,100)
 worker.send([a,1,b,2])
 assert.equal(flow.exchange(108,100,4),4)
 flow.edit(100,100,4,{})
 worker.send([b,0,c,1])
 worker.send([a,1],worker.revision-1)
 assert.equal(flow.exchange(100,100,4),4)
 assert.equal(flow.stats().engine,'worker')
 assert.equal(flow.exchange(104,100,4),0)
 assert.equal(flow.stats().engine,'local')
 assert.equal(flow.exchange(108,100,20),16)
 assert.deepEqual(flow.snapshot().cells,[b,0,c,0])

 // Restart with a shorter journal, then credit a new discharge.
 flow.init(land,saved([a,1]),true)
 assert.equal(flow.exchange(108,100,4),4)
 assert.equal(flow.stats().engine,'worker')
 assert.equal(flow.exchange(108,100,-8),-8)
 assert.deepEqual(flow.snapshot().cells,[a,1,c,.5])

 // Run the real worker handler with real ArrayBuffer transfers. Deliver
 // replies manually so we can save, edit, fail or reset during a tick.
 const replies=[]
 let allocations=0,returns=0,reuse
 globalThis.self={
   postMessage(message,options){
     if(message.flood.cells.buffer!==reuse)allocations++
     const data=structuredClone(message,options),target=worker
     assert.equal(message.flood.cells.byteLength,0)
     replies.push(()=>target.onmessage({data}))
   }
 }
 await import('../src/flow-worker.ts')
 globalThis.Worker=class {
   constructor(){worker=this}
   postMessage(message,transfer=[]){
     const data=structuredClone(message,{transfer})
     reuse=data.reuse?.buffer
     if(reuse){returns++;assert.equal(message.reuse.byteLength,0)}
     self.onmessage({data})
   }
   terminate(){}
 }
 const tick=()=>flow.step(.1,0,0,0,1,false)
 const deliver=()=>replies.shift()()
 const initial=saved(depths.slice(0,256))
 flow.init(land,initial,true)
 for(let i=0;i<12;i++){tick();deliver()}
 assert.equal(allocations,2)
 assert.equal(returns,10)
 tick()
 const checkpoint=flow.snapshot()
 const expected={...initial,inflow:0,outflow:0,ticks:12}
 assert.deepEqual(checkpoint,expected)
 flow.edit(100,100,4,{})
 deliver()
 assert.equal(flow.stats().ticks,12,'stale step rejected')
 deliver()
 assert.equal(flow.stats().ticks,13,'updated cut accepted')
 tick()
 worker.onerror({preventDefault(){}})
 deliver()
 assert.equal(flow.stats().engine,'local')
 assert.equal(flow.stats().ticks,13,'failed worker cannot replace fallback')
 tick();tick()
 assert.deepEqual(flow.snapshot(),{...expected,ticks:15})
 assert.deepEqual(checkpoint,expected)

 flow.init(land,initial,true)
 tick();deliver();tick();deliver();tick()
 flow.init(land,saved([a,0]),true)
 deliver()
 assert.deepEqual(flow.snapshot(),saved([a,0]),'earlier generation ignored')
 tick()
 assert.equal(reuse,undefined,'new world owns its own buffers')
 deliver()
 assert.deepEqual(flow.snapshot().cells,[a,0])
 assert.deepEqual(checkpoint,expected)

 // A browser that blocks workers starts directly in the local solver.
 // Make the journal grow and compare all depths against fresh storage.
 globalThis.Worker=undefined
 const reference=basin((x,z)=>land.vertex(x/4,z/4))
 const pool=saved([a,4])
 flow.init(land,pool,true)
 reference.restore(pool)
 assert.equal(flow.stats().engine,'local')
 for(let i=0;i<30;i++){tick();reference.step()}
 assert.ok(reference.wetCount>1)
 assert.deepEqual(flow.snapshot(),reference.snapshot())
 assert.deepEqual(pool,saved([a,4]))
 console.log('Worker transfer, stale edits, fallback, save isolation and restart passed')
}finally{
 flow.dispose()
 if(previous===undefined)delete globalThis.Worker
 else globalThis.Worker=previous
 if(previousSelf===undefined)delete globalThis.self
 else globalThis.self=previousSelf
}
