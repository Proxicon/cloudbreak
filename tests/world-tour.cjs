// Three round trips in a disposable profile. Use the chart for every crossing.
// Move the camera down to a landmark on each planet before sampling memory.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {WWQA,GAME}=process.env
assert(WWQA&&GAME)
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
  const p=await b.newPage({viewport:{width:1280,height:720}})
  const errors=[],homes=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  await p.goto(GAME+'?qa')
  const ready=()=>p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await ready();await p.click('#play')
  await p.evaluate(()=>{const q=cloudbreakQA;q.reset(2841);q.damage(1590,-3298,80,145)
   const t=q.trip;t.board();t.state.flight='hover';t.state.cargo=[1,5,7]})
  let supplied=0
  for(let lap=0;lap<3;lap++)for(const id of [1,2,3,4,5,6,0]){
   await p.evaluate(i=>{
    const q=cloudbreakQA,t=q.trip;q.frameView(null)
    t.ship.y=1660;t.key('KeyT');t.key('Digit'+(i+1))

   },id)
   await p.waitForFunction(i=>cloudbreakQA.trip.planet===i,id,{timeout:13000})
   await p.waitForTimeout(550)
   if(id===6&&lap===0){
     assert(await p.evaluate(()=>cloudbreakQA.save()))
     await p.reload();await ready()
     assert.equal(await p.evaluate(()=>cloudbreakQA.trip.planet),6)
     await p.click('#play')
   }
   await p.evaluate(i=>{
    const q=cloudbreakQA,t=q.trip
    const [x,z]=i?[t.ship.x,t.ship.z]:[1412,-3276]
    const y=Math.max(q.bed(x,z),0)+100
    t.ship.set(x,y+14,z)
    q.frameView([x,y,z,x+93,y-85,z-42])
   },id)
   await p.waitForTimeout(4200)
   const data=await p.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip,s=q.state()
    return {planet:t.planet,renderer:s.pacing.graphics,resources:s.memory,triangles:s.render.triangles,
      heapMiB:Math.round(performance.memory.usedJSHeapSize/1048576),cargo:t.state.cargo,
      flow:q.streamStats().supplied,edits:q.snapshot().world.count,failed:q.audioReport().failed}
   })
   console.log(lap,id,JSON.stringify(data))
   assert.equal(data.planet,id);assert.match(data.renderer,/Gelatin WebGPU/)
   assert(data.triangles>0);assert.deepEqual(data.cargo,[1,5,7]);assert.deepEqual(data.failed,[])
   assert(data.flow>supplied);supplied=data.flow
   if(!id){homes.push(data.resources);assert.equal(data.edits,1)}
   if(!lap)await p.screenshot({path:WWQA+'/world-'+id+'.jpg',quality:92})
   assert.deepEqual(errors,[])
  }
  console.log('Home resource samples',homes)
  console.log('21 chart crossings, cargo, edits, reload away and running streams PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
