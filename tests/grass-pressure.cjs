// GAME=<ordinary staged index> WWQA=<fresh folder> node tests/grass-pressure.cjs [native|compat|webgl]
// Replay controller inputs, not a throughput benchmark. Only RAF timestamps change.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {GAME,WWQA}=process.env,renderer=process.argv[2]||'native'
const backend={native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'}[renderer]
assert.ok(GAME&&WWQA&&backend,'Set GAME, WWQA and a supported renderer')
const url=new URL(GAME),prefix=path.join(WWQA,'grass-pressure-'+renderer)
for(const [key,value] of Object.entries({qa:'',nativePixels:'',renderer}))url.searchParams.set(key,value)
fs.mkdirSync(WWQA,{recursive:true})

;(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
 const report={renderer,browser:browser.version(),frames:[],shots:{},errors:[]}
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{
   if(m.type()==='error'||/GPUValidationError|shader error|validation error|GL_INVALID_OPERATION/i.test(m.text()))
    report.errors.push(m.text().slice(0,500))
  })
  await page.addInitScript(()=>{
   localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:25}))
   const raf=window.requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(now=>fn(window.grassNow??now))
   window.addEventListener('click',e=>{if(e.target.id==='play')window.grassNow=performance.now()},true)
  })
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await page.click('#play')
  await page.addStyleTag({content:'#world > :not(#canvas-host){visibility:hidden!important}'})
  report.view=await page.evaluate(async()=>{
   const q=cloudbreakQA,z=-780,x=728+110*Math.sin(z/310),y=q.bedAt(x,z)
   const view=[x,y+1.9,z+5,x,y+1,z-9]
   document.querySelector('#run-clock').checked=false
   q.jumpTo(x+8,q.bedAt(x+8,z)+.4,z)
   q.frameView(view)
   q.setTime(11.6)
   q.weatherTime(0)
   await new Promise(requestAnimationFrame)
   q.frames(true)
   return view
  })

  // Stop as soon as the game reports a requested budget change. Hold the
  // timestamp between phases so capturing images consumes no simulation time.
  async function advance(phase,ms,limit,target){
   const rows=await page.evaluate(async({phase,ms,limit,target})=>{
    const q=cloudbreakQA,rows=[]
    for(let i=0;i<limit;i++){
     window.grassNow+=ms
     await new Promise(requestAnimationFrame)
     const {level,light,fps}=q.state().pacing
     const {detail,blending,blades}=q.scene.userData.fieldStats
     rows.push({phase,ms,level,light,fps,detail,blending,blades})
     if(level===target)break
    }
    const actual=q.frames(true)
    if(actual.length!==rows.length||actual.some(v=>Math.abs(v-ms)>.01))
     throw Error('Unexpected frame intervals in '+phase+': '+actual.slice(0,5))
    return rows
   },{phase,ms,limit,target})
   report.frames.push(...rows)
   if(target!=null)assert.equal(rows.at(-1).level,target,phase)
   return rows
  }
  async function shot(name,level){
   const s=report.shots[name]=await page.evaluate(()=>{
    const q=cloudbreakQA,{seed,backend,adapter,quality,pixelRatio,camera,hour,pacing}=q.state()
    const canvas=document.querySelector('#canvas-host canvas')
    return {seed,backend,adapter,quality,pixelRatio,camera,hour,pacing,weather:q.weatherTime(),
     resolution:[canvas.width,canvas.height],field:q.scene.userData.fieldStats}
   })
   assert.equal(s.seed,2841)
   assert.equal(s.backend,backend)
   assert.equal(s.quality,'balanced')
   assert.equal(s.pixelRatio,1)
   assert.deepEqual(s.resolution,[1280,720])
   assert.deepEqual(s.camera,report.view.slice(0,3))
   assert.equal(s.pacing.level,level)
   assert.equal(s.pacing.light,level>0)
   assert.ok(s.field.blades>0)
   await page.screenshot({path:prefix+'-'+name+'.png'})
  }
  await advance('settle',20,26)
  await shot('full',0)
  await advance('burst',50,2,1)
  await advance('reduce',22.5,25)
  await shot('light',1)
  // Each fast sampling window contributes to the controller's 6 s reserve.
  await advance('reserve',22.5,300,0)
  await advance('restore',45,9)
  await shot('recovery',0)
  await advance('restore',45,10)
  await shot('restored',0)
  const severe=await advance('severe',120,2,2)
  await shot('urgent',2)
  const {full,light,recovery,restored}=report.shots
  if('detail' in full.field){
   const intermediate=r=>r.detail>23&&r.detail<32
   assert.equal(full.field.detail,32)
   assert.equal(light.field.detail,23)
   assert.ok(report.frames.some(r=>r.light&&intermediate(r)),'ordinary reduction eased')
   assert.ok(intermediate(recovery.field),'recovery eased')
   assert.equal(restored.field.detail,32)
   assert.deepEqual(severe.map(r=>[r.level,r.detail]),[[0,32],[2,23]])
   for(const s of Object.values(report.shots))assert.ok(s.field.blending>0)
  }
  assert.deepEqual(report.errors,[])
  console.log(prefix,report.frames.length,'controlled draws',Object.keys(report.shots))
 }finally{
  await browser.close()
  fs.writeFileSync(prefix+'.json',JSON.stringify(report,null,2))
 }
})().catch(error=>{console.error(error);process.exitCode=1})
