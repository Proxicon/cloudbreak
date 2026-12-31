// Disposable Edge profile. GAME points to a staged solo build. Each result
// records the actual renderer and the camera that produced the capture.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {GAME,WWQA}=process.env,renderer=process.argv[2]||'native',quality=process.argv[3]||'balanced'
assert(GAME&&WWQA,'Set GAME and WWQA for a staged build')
fs.mkdirSync(WWQA,{recursive:true})
const prefix=path.join(WWQA,renderer+'-'+quality+'-')
const short=!!process.env.MATRIX
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 const report=[],errors=[]
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
  await page.addInitScript(quality=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true,fog:35})),quality)
  const url=new URL(GAME);url.searchParams.set('qa','');url.searchParams.set('renderer',renderer)
  await page.goto(url.toString())
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.click('#play')
  const qa=(fn,arg)=>page.evaluate(fn,arg)
  const capture=async(label,duration=0)=>{
   await qa(()=>cloudbreakQA.frames(true))
   if(duration)await page.waitForTimeout(duration)
   await qa(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
   const data=await qa(()=>{
    const q=cloudbreakQA,s=q.state(),b=q.roads.active()
    const times=q.frames().sort((a,b)=>a-b)
    return {backendType:s.backend,backend:s.pacing.graphics,quality:s.quality,seed:s.seed,planet:q.trip.planet,hour:s.hour,
     eye:s.camera,lens:q.camera.fov,direction:q.camera.getWorldDirection(q.camera.position.clone()).toArray(),
     scale:s.pixelRatio,triangles:s.render.triangles,calls:s.render.drawCalls??s.render.calls,refresh:s.pacing.shadowRefreshes,
     memory:s.memory,frames:times.length,fps:Math.round(1000*times.length/times.reduce((a,b)=>a+b,0)),p95:times[Math.floor(.95*times.length)],
     kind:b?.kind,contacts:b?.contacts,travel:b?.travel,speed:b?.speed,position:s.at}
   })
   assert.equal(data.backendType,({native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'})[renderer],data.backend)
   assert.equal(data.quality,quality)
   assert(data.eye.every(Number.isFinite)&&data.direction.every(Number.isFinite))
   assert(data.frames>0)
   if(quality==='low')assert.equal(data.refresh,0)
   report.push({label,...data})
   console.log(label,data.backendType,data.backend,data.frames,data.fps,data.p95)
   await page.screenshot({path:prefix+label+'.jpg',quality:92,timeout:45000})
  }
  await qa(()=>{const q=cloudbreakQA;q.setTime(10.6);document.querySelector('#run-clock').checked=false})
  const kinds=short?['Kudu']:['Kudu','Springbok','Pangolin','ATV']
  for(const [j,kind] of kinds.entries()){
   const x=210+j*48,z=95
   await qa(([x,z])=>{const q=cloudbreakQA;q.jumpTo(x,q.sample(x,z),z)},[x,z])
   if(kind==='ATV'){
    await qa(([x,z])=>{const q=cloudbreakQA;q.mount(0);q.roads.move(x,q.sample(x,z),z,0)},[x,z])
   }else{
    const call=await qa(kind=>cloudbreakQA.roads.call(kind),kind)
    assert(call,kind+' could not be called')
    if(!short&&j===0){
     await page.waitForFunction(()=>{
       const call=cloudbreakQA.roads.state().pending
       return call?.stage==='deploy'&&call.elapsed>1
     })
     await capture('tractor-delivery')
    }
    await page.waitForFunction(()=>!cloudbreakQA.roads.state().pending,null,{timeout:30000})
    await page.waitForFunction(kind=>cloudbreakQA.roads.fleet().some(v=>v.kind===kind&&v.body),kind,{timeout:2500})
    assert(await qa(kind=>cloudbreakQA.roads.mount(kind),kind),kind+' did not board')
   }
   await qa(()=>{
    const q=cloudbreakQA,b=q.roads.active()
    q.roads.move(b.x,b.y,b.z,0)
    q.frameView([b.x+5.4,b.y+3.3,b.z+7,b.x,b.y+1.22,b.z,44])
   })
   await page.waitForTimeout(410)
   await capture(kind+'-front',short?520:960)
   const verified=await qa(()=>{
    const q=cloudbreakQA,{view}=q.roads
    q.frameView(null)
    const lens=q.camera.fov
    if(!view('wheel'))return false
    const base=q.camera.projectionMatrix.toArray()
    if(!view('seat')||!view('wheel')||view('missing'))return false
    const narrow=q.camera.projectionMatrix.toArray()
    return view(null)&&q.camera.fov===lens&&base.every((v,i)=>v===narrow[i])
   })
   assert(verified,'camera did not restore in '+kind)
   if(!short){
    for(const name of ['wheel','seat','chase']){
     assert(await qa(name=>cloudbreakQA.roads.view(name),name))
     await capture(kind+'-'+name)
    }
    await qa(()=>{
     const q=cloudbreakQA,b=q.roads.active()
     q.roads.move(b.x,b.y+18,b.z,b.yaw)
     if(!q.roads.view('underside'))throw Error('underside camera unavailable')
    })
    await capture(kind+'-underside')
    await page.waitForFunction(()=>cloudbreakQA.roads.active().grounded)
   }
   await qa(()=>cloudbreakQA.roads.view(null))
   const refresh=await qa(()=>cloudbreakQA.state().pacing.shadowRefreshes)
   await page.keyboard.down('w')
   await capture(kind+'-driving',short&&!process.env.ROAD_LIGHTS?480:900)
   await page.keyboard.up('w')
   assert(Math.abs(report.at(-1).speed)>.2,'no motion in '+kind)
   if(quality!=='low')assert(report.at(-1).refresh>refresh,'shadows unchanged while driving '+kind)
   await page.keyboard.down('Space')
   await page.waitForFunction(()=>Math.abs(cloudbreakQA.roads.active().speed)<.2)
   await page.keyboard.up('Space')
   if(process.env.ROAD_LIGHTS){
    const beam=on=>page.waitForFunction(on=>!!cloudbreakQA.scene.userData.roadLights[3]===on,on)
    await qa(()=>cloudbreakQA.setTime(0))
    await beam(true)
    await capture(kind+'-night-tail',450)
    await page.keyboard.press('l')
    await beam(false)
    await capture(kind+'-night-dark')
    await page.keyboard.down('Space')
    await page.waitForFunction(()=>cloudbreakQA.scene.userData.roadLights[11]===1)
    await capture(kind+'-night-brake')
    await page.keyboard.up('Space')
    await page.keyboard.down('s')
    await page.waitForFunction(()=>cloudbreakQA.scene.userData.roadLights[15]===1)
    await capture(kind+'-night-reverse')
    await page.keyboard.up('s')
    await page.keyboard.down('Space')
    await page.waitForFunction(()=>Math.abs(cloudbreakQA.roads.active().speed)<.2)
    await page.keyboard.up('Space')
    await page.keyboard.press('l')
    await beam(true)
    await page.keyboard.press('k')
    await capture(kind+'-night-cabin',360)
    await page.keyboard.press('l')
    await beam(false)
    await capture(kind+'-night-cabin-dark')
    await page.keyboard.press('l')
    await beam(true)
    await page.keyboard.press('k')
    await qa(()=>cloudbreakQA.setTime(12))
    await beam(true)
   }
   if(!short){
    await qa(()=>{
     const q=cloudbreakQA,b=q.roads.active()
     q.setTime(17.25);document.querySelector('#run-clock').checked=true
     q.frameView([b.x-5.6,b.y+2.92,b.z-7.6,b.x,b.y+1,b.z,44])
    })
    await capture(kind+'-rear')
    await qa(()=>{
     const q=cloudbreakQA,b=q.roads.active()
     q.setTime(10.6);document.querySelector('#run-clock').checked=false
     q.frameView(null);q.jumpTo(b.x+36,q.sample(b.x+36,b.z),b.z)
     q.frameView([b.x+24,b.y+12,b.z+32,b.x,b.y+1.2,b.z,48])
    })
    await page.waitForTimeout(240)
    await capture(kind+'-distant',450)
    await qa(()=>cloudbreakQA.frameView(null))
   }
  }
  if(process.env.ROAD_LIGHTS){
   await qa(()=>{const q=cloudbreakQA;q.setTime(0);q.fortress()})
   await page.waitForFunction(()=>cloudbreakQA.scene.userData.roadLights[7]>4)
   await capture('fortress-track-lights',450)
   await page.keyboard.press('l')
   await page.waitForFunction(()=>!cloudbreakQA.scene.userData.roadLights[3])
   await capture('fortress-track-dark')
  }
  assert.deepEqual(errors,[])
  fs.writeFileSync(prefix+'report.json',JSON.stringify(report,null,2))
 }catch(e){console.error(errors);throw e}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
