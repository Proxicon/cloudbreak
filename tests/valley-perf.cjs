// Isolated Edge replay. Pass an exported playground, never a browser profile.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const [file,label='valley',renderer='']=process.argv.slice(2)
const out=process.env.WWQA||'planning/phase-7/evidence'
;(async()=>{
 const data=fs.readFileSync(file,'utf8'),original=JSON.parse(data)
 const browser=await chromium.launch({channel:'msedge',args:process.env.DEFAULT_EDGE?[]:['--force_high_performance_gpu']})
 try{
  const viewport=process.env.FULL_HD?{width:1920,height:1080}:{width:1528,height:685}
  const p=await browser.newPage({viewport,deviceScaleFactor:2.5})
  const errors=[]
  if(process.env.BLOCK)await p.route('**/flow-worker-*.js',r=>r.abort())
  // Exercise the CPU mesh fallback without disabling Gelatin or the solver.
  if(process.env.BLOCK_RIVER)await p.addInitScript(()=>{
    const create=GPUDevice.prototype.createComputePipelineAsync
    GPUDevice.prototype.createComputePipelineAsync=function(desc){
      if(desc.label==='Cloudbreak river grid'){
        window.blockedRiver=true
        return Promise.reject(new Error('River compute unavailable for test'))
      }
      return create.call(this,desc)
    }
  })
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,180))})
  p.on('console',m=>{if(m.type()==='error'||m.text().startsWith('stall'))console.error(m.text().slice(0,150))})
  await p.addInitScript(trace=>{
   if(trace&&window.GPUQueue){
    let count=0,bytes=0
    for(const name of ['writeBuffer','submit']){
     const orig=GPUQueue.prototype[name]
     GPUQueue.prototype[name]=function(...args){
      const start=performance.now()
      if(name==='writeBuffer'){count++;bytes+=args[4]??args[2].byteLength}
      const val=orig.apply(this,args),ms=performance.now()-start
      if(ms>75)console.log('stall GPU',name,Math.round(start),Math.round(ms),count,bytes,args[0].label,args[0].size)
      if(name==='submit'){count=bytes=0}
      return val
     }
    }
   }
   localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',fog:10,drag:true}))
   window.stalls=[]
   new PerformanceObserver(entries=>{
    for(const e of entries.getEntries())if(e.duration>140)
      console.log('stall',Math.round(e.startTime),Math.round(e.duration),e.scripts.map(s=>s.invoker+':'+s.sourceFunctionName+' '+Math.round(s.duration)).join(' / '))
   }).observe({type:'long-animation-frame'})
   new PerformanceObserver(entries=>{for(const e of entries.getEntries())window.stalls.push(Math.round(e.duration))}).observe({type:'longtask'})
  },!!process.env.TRACE_GPU)
  // Optional matched probe for releases that counted animation callbacks
  // even when Gelatin declined the frame. Exclude shadow-only and FFT jobs.
  if(process.env.TRACE_PRESENT||process.env.FULL_RESOLUTION||process.env.GPU_TIMINGS)await p.addInitScript(()=>{
    if(!window.GPUCanvasContext||!window.GPUQueue)return
    const get=GPUCanvasContext.prototype.getCurrentTexture,submit=GPUQueue.prototype.submit
    let acquired=false
    window.canvasSizes=new Set()
    window.presentTimes=[]
    GPUCanvasContext.prototype.getCurrentTexture=function(){
      const texture=get.call(this)
      acquired=true
      window.canvasSizes.add(texture.width+'x'+texture.height)
      return texture
    }
    GPUQueue.prototype.submit=function(commands){
      const result=submit.call(this,commands)
      if(acquired)presentTimes.push(performance.now())
      acquired=false
      return result
    }
  })
  const pixels=process.env.FULL_RESOLUTION?'&resolution=full':process.env.NATIVE_PIXELS?'&nativePixels':''
  const timings=process.env.GPU_TIMINGS?'&gpuTimings':''
  await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer='+renderer+pixels+timings)
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  const check=await p.evaluate(async text=>{
   const q=cloudbreakQA
   q.restore(await q.saves.import(new File([text],'valley.json')))
   const s=q.state(),w=q.snapshot().world
   return {seed:s.seed,edits:w.count,cells:w.flood.cells.length/2,ticks:w.flood.ticks,adapter:s.adapter,backend:s.backend,scale:s.pixelRatio}
  },data)
  console.log(JSON.stringify(check))
  assert.equal(check.edits,original.world.count)
  if(process.env.BLOCK_RIVER){
    assert.equal(check.backend,'WebGPUBackend')
    assert(await p.evaluate(()=>window.blockedRiver&&!cloudbreakQA.state().render.river))
  }
  await p.click('#play',{timeout:60000})
  await p.evaluate(()=>{const q=cloudbreakQA;q.fortress();q.aim(-1.05,-.24);document.querySelector('#run-clock').checked=false})
  // Sample hull support on the fallback run. Keep the three worker timings free of diagnostic polling.
  if(process.env.BLOCK||process.env.TRACE_HULL)await p.evaluate(()=>{
    window.hullTrace=[]
    const q=cloudbreakQA,f=q.carrierDeck
    if(!f||!q.bed||!q.tideWater)return
    window.hullTimer=setInterval(()=>{
      const hull=f.root.position
      const probes=[[-54,-28],[49,-28],[-54,48],[49,48],[0,0]].map(([x,z])=>{
        const at=f.toWorld(x,0,z)
        return [q.bed(at.x,at.z),q.tideWater(at.x,at.z)]
      })
      window.hullTrace.push({time:performance.now(),height:hull.y,probes})
    },200)
  })
  const results=[]
  async function measure(scene,duration,extra){
   await p.evaluate(()=>{
     cloudbreakQA.frames(true);window.stalls.length=0
     if(window.presentTimes){presentTimes.length=0;window.canvasSizes.clear();window.presentStart=performance.now()}
   })
   if(extra)await extra()
   await p.waitForTimeout(duration)
   const stats=await p.evaluate(()=>{
    const now=performance.now()
    const q=cloudbreakQA,s=q.state(),a=q.frames(true).sort((a,b)=>a-b),w=q.snapshot().world
    let gpu
    if(window.presentTimes){
      const times=presentTimes.slice(1).map((t,i)=>t-presentTimes[i]).sort((a,b)=>a-b)
      if(!times.length)throw Error('Expected WebGPU canvas submissions')
      gpu={frames:presentTimes.length,fps:+(1000*presentTimes.length/(now-presentStart)).toFixed(1),
        p95:+times[Math.floor(.95*times.length)].toFixed(1),max:+times.at(-1).toFixed(1),sizes:[...window.canvasSizes]}
      // The opt-in Gelatin timestamp ring contains the latest 32 GPU samples.
      const ring=s.render.timings?.samples
      if(ring?.length){
        gpu.passMs=Object.fromEntries(Object.keys(ring[0].passTimingsMs).map(key=>{
          const ms=ring.map(sample=>sample.passTimingsMs[key]).sort((a,b)=>a-b)
          return [key,ms[ms.length>>1]]
        }))
      }
    }
    return {gpu,river:s.render.river,frames:a.length,fps:+(1000*a.length/a.reduce((n,t)=>n+t,0)).toFixed(1),median:a[a.length>>1],p95:a[Math.floor(.95*a.length)],p99:a[Math.floor(.99*a.length)],over350:a.filter(n=>n>=350).length,max:a.at(-1),over25:a.filter(n=>n>25).length,over50:a.filter(n=>n>50).length,over140:a.filter(n=>n>140).length,longTasks:window.stalls.length,mainMax:Math.max(0,...window.stalls),edits:w.count,cells:w.flood.cells.length/2,ticks:w.flood.ticks,scale:s.pixelRatio,calls:s.render.drawCalls??s.render.calls,triangles:s.render.triangles,water:s.world.water,pacing:s.pacing,memory:s.memory.geometries}
   })
   if(process.env.BLOCK||process.env.TRACE_HULL){
    const trace=await p.evaluate(()=>window.hullTrace)
    fs.writeFileSync(path.join(out,label+'-buoyancy.json'),JSON.stringify(trace))
   }
   if(process.env.SOAK_VALLEY)stats.dam=await p.evaluate(()=>{
    const d=cloudbreakQA.trip.state.sea.hydro
    return {repair:d.repair,ticks:d.ticks,stored:d.stored,peak:Math.max(...d.wave),exited:d.exited}
   })
   if(pixels)assert.equal(stats.scale,1,'fixed-resolution replay')
   if(pixels&&stats.gpu)assert.deepEqual(stats.gpu.sizes,[viewport.width+'x'+viewport.height],'every submitted texture at full resolution')
   if(timings&&stats.gpu)assert.ok(stats.gpu.passMs?.opaque>0,'requires WebGPU timestamp-query support')
   console.log(scene,JSON.stringify(stats));results.push({scene,...stats})
   fs.writeFileSync(path.join(out,label+'.json'),JSON.stringify({check,results,errors},null,2))
  }
  await measure('settle',5500)
  await measure('steady',9800)
  if(!process.env.SHORT){
   await measure('dig',7800,async()=>p.evaluate(()=>cloudbreakQA.damage(710,320,145,79)))
   const profiler=process.env.PROFILE_VALLEY&&await p.context().newCDPSession(p)
   if(profiler){await profiler.send('Profiler.enable');await profiler.send('Profiler.start')}
   await measure('flood',9200,async()=>p.evaluate(()=>cloudbreakQA.ocean.action('Backslash','explore',0)))
   if(profiler){
    const {profile}=await profiler.send('Profiler.stop')
    const top=profile.nodes.sort((a,b)=>b.hitCount-a.hitCount).slice(0,18)
    console.log(top.map(n=>[n.hitCount,n.callFrame.functionName,n.callFrame.lineNumber,n.callFrame.columnNumber]))
   }
   if(process.env.STRESS_VALLEY){
    // Profile separately from the matched throughput runs. Record frame buckets
    // as well as the 95th percentile, which can jump by a whole refresh period.
    const trace=process.env.PROFILE_OVERLAP&&await p.context().newCDPSession(p)
    if(trace){
     await trace.send('Profiler.enable')
     await trace.send('Profiler.start')
     await p.evaluate(()=>{window.editCost=[]})
    }
    await measure('overlap',10000,async()=>p.evaluate(()=>{
     for(let i=0;i<10;i++)setTimeout(()=>{
      const x=560+i*14,z=406-i*9
      const start=window.editCost&&performance.now()
      cloudbreakQA.damage(x,z,145,79)
      cloudbreakQA.sprayTest(x,z)
      if(window.editCost)window.editCost.push(Math.round(performance.now()-start))
     },i*850)
    }))
    if(trace){
     const {profile}=await trace.send('Profiler.stop')
     const samples=profile.nodes.sort((a,b)=>b.hitCount-a.hitCount).slice(0,25)
       .map(({hitCount,callFrame:f})=>[hitCount,f.functionName,f.url.split('/').at(-1),f.lineNumber,f.columnNumber])
     console.log('Edit cost',JSON.stringify(await p.evaluate(()=>window.editCost)))
     console.log('CPU samples',JSON.stringify(samples))
    }
    assert(results.at(-1).edits>=check.edits+11)
    if(process.env.CHECK_RIVER){
     const [before,after]=results.slice(-2).map(x=>x.river)
     assert(after?.dispatches>before?.dispatches,'no new river compute work during overlapping edits')
     const vertices=after.vertices-before.vertices,heights=after.heightBytes-before.heightBytes
     const bytes=heights+after.gridBytes-before.gridBytes
     assert.equal(heights,vertices*4)
     assert(bytes<vertices*36,'river grid uploads exceed the original three float32x3 attributes')
     console.log('Overlap river compute',JSON.stringify({vertices,bytes,originalBytes:vertices*36}))
    }
   }
   if(process.env.SOAK_VALLEY){
    assert(results.at(-1).dam.repair>0)
    await measure('wave',19000)
    await measure('repair',22000)
    if(results.at(-1).dam.repair>0)await measure('completion',16000)
    assert.equal(results.at(-1).dam.repair,0)
    assert(results.at(-1).dam.exited>results[0].dam.exited)
    assert(results.slice(1).every(r=>r.ticks>check.ticks&&r.fps>10))
   }
  }
  await p.screenshot({path:path.join(out,label+'.jpg'),quality:78,scale:'css',timeout:60000})
  if(results.at(-1).pacing){
   await p.keyboard.press('Escape')
   await p.waitForSelector('#menu[open]')
   const text=await p.innerText('.graphics-info')
   console.log('Settings',text)
   assert(text.includes(results.at(-1).pacing.graphics)&&text.includes('FPS'))
   await p.screenshot({path:path.join(out,label+'-settings.jpg'),quality:78,scale:'css'})
   await p.click('#resume')
   await p.waitForFunction(()=>!cloudbreakQA.state().paused)
   assert.equal(await p.evaluate(()=>cloudbreakQA.state().quality),'balanced')
   assert.equal(results.at(-1).water.engine,process.env.BLOCK?'local':'worker')
  }
  if(process.env.SOAK_VALLEY){
   assert(await p.evaluate(()=>cloudbreakQA.save()))
   await p.reload()
   await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
   const after=await p.evaluate(()=>{const w=cloudbreakQA.snapshot().world;return {edits:w.count,ticks:w.flood.ticks,cells:w.flood.cells.length/2}})
   assert.equal(after.edits,results.at(-1).edits)
   assert(after.ticks>=results.at(-1).ticks&&after.cells>=results.at(-1).cells)
   console.log('Reloaded test copy',after)
  }
  assert.deepEqual(errors,[])
  assert(results.at(-1).ticks>check.ticks,'water must advance')
  if(!process.env.SHORT)assert(results.at(-1).edits>check.edits)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
