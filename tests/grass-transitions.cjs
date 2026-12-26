// GAME=<staged index> WWQA=<fresh folder> node tests/grass-transitions.cjs native balanced [capture|timing|motion]
// Use the same GRASS_ROOT=x,z for both revisions. GRASS_SITE=x,z and GRASS_STYLE
// select a new anchor. Keep GRASS_RISE equal for both views.
// For GRASS_CONTROL=1 run "node tests/grass-transitions.cjs build" from
// each checkout, then serve dist-grass-qa separately on loopback. The plugin
// applies only to that invocation. Use the ordinary dist for timing and motion.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')

async function diagnostic(){
 const {build}=await import('vite')
 let field=false,frame=false
 await build({build:{outDir:'dist-grass-qa',emptyOutDir:false},plugins:[{
  name:'grass-test-only',enforce:'pre',
  transform(code,id){
   if(id.endsWith('/src/main.ts')){
    const end='renderer.render(scene, camera);renderCount++;'
    if(!code.includes(end))throw Error('Update the grass readback hook')
    frame=true
    return code.replace(end,end+`
     const qa=scene.userData.grassQA
     if(qa){qa.frame=renderCount;qa.copy?.(canvas)}`)
   }
   if(!id.endsWith('/src/field.ts'))return
   const start='const ground=eye.y',write='mesh.setMatrixAt(i,m)'
   if(!code.includes(start)||!code.includes(write))throw Error('Update the grass diagnostic hooks')
   field=true
   // Move one instance below the ground without changing draw order, counts,
   // shadow eligibility, or the terrain and contact state.
   return code.replace(start,`const qa=scene.userData.grassQA
    if(qa?.still){flow={x:0,z:0,gust:0};people=[];wash.length=0}
    if(qa?.light!=null)light=qa.light
    ${start}`).replace(write,`if(grass&&qa?.hide&&Math.abs(x-qa.hide[0])<.001&&Math.abs(z-qa.hide[1])<.001)m.elements[13]-=1500
    ${write}`)
  }
 }]})
 assert.ok(field&&frame,'Missing diagnostic adapters')
}
if(process.argv[2]==='build'){
 diagnostic().catch(error=>{console.error(error);process.exitCode=1})
 return
}
const {GAME,WWQA,GRASS_STYLE:style,GRASS_ROOT,GRASS_SITE}=process.env
const [renderer='native',quality='balanced',mode='capture']=process.argv.slice(2)
const controlled=process.env.GRASS_CONTROL==='1',light=process.env.GRASS_DETAIL==='light'||quality==='low'
const seconds=Number(process.env.GRASS_SECONDS||10),step=Number(process.env.GRASS_STEP||.25)
const widths=(process.env.GRASS_BANDS||'6,9').split(',').map(Number)
const viewport={width:1280,height:720}
const site=GRASS_ROOT||GRASS_SITE,centre=site?site.split(',').map(Number):[728+110*Math.sin(-780/310),-780]
assert.ok(GAME&&WWQA,'Set GAME to a staged index and WWQA to a new evidence folder')
assert.ok(['native','compat','webgl'].includes(renderer)&&['low','balanced','high','ultra'].includes(quality))
assert.ok(['capture','timing','motion'].includes(mode))
assert.ok(!controlled||mode!=='timing','Time unmodified builds without GRASS_CONTROL')
assert.ok(centre.length===2&&centre.every(Number.isFinite)&&step>0&&step<=1&&seconds>0)
assert.ok(widths.length===2&&widths.every(v=>v>0&&v<30))
const prefix=path.join(WWQA,['grass',renderer,quality,mode].join('-'))
fs.mkdirSync(WWQA,{recursive:true})
const url=new URL(GAME)
url.searchParams.set('qa','')
url.searchParams.set('renderer',renderer)
if(controlled)url.searchParams.set('nativePixels','')
const errors=[]

// Replay the original game's cutoffs. A draw slot is not stable across frames.
function cutoffs({x,z},reduced){
 let h=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^41
 h=Math.imul(h^(h>>>13),1274126177)
 const j=((h^(h>>>16))>>>0)/4294967296
 return [(quality==='low'?16:reduced?23:32)+j*12,(quality==='low'?53:reduced?65:82)+j*18]
}

async function prepare(page){
 await page.addInitScript(({quality,freeze})=>{
  localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:25}))
  // Only paired diagnostic stills use stepped time. Rendering stays live.
  if(freeze){
   const raf=window.requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(t=>fn(window.grassTime??t))
  }
 },{quality,freeze:controlled&&mode==='capture'})
 await page.goto(url.href)
 await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
 await page.click('#play')
 await page.evaluate(({centre:[x,z],controlled,light})=>{
  const q=cloudbreakQA,y=q.bedAt(x,z)
  document.querySelector('#run-clock').checked=false
  q.setTime(11.6)
  q.weatherTime(0)
  if(controlled)q.scene.userData.grassQA={still:true,light}
  q.jumpTo(x+8,q.bedAt(x+8,z)+.4,z)
  q.frameView([x,y+1.9,z+5,x,y+1,z-9])
 },{centre,controlled,light})
 await page.waitForTimeout(2500)
 const root=await page.evaluate(({centre:[cx,cz],exact,style,incline})=>{
  const q=cloudbreakQA,roots=[]
  for(const o of q.scene.children){
   if(!o.visible||!/^Habitat · (lawn|painterly|meadow)$/.test(o.name))continue
   const kind=o.name.split(' ').at(-1)
   if(style&&style!==kind)continue
   const a=o.instanceMatrix.array
   for(let i=0;i<16*o.count;i+=16){
    const x=a[i+12],y=a[i+13],z=a[i+14],d=Math.hypot(x-cx,z-cz)
    if(d<(exact?.001:10))roots.push({kind,x,y,z,d,height:Math.hypot(a[i+4],a[i+5],a[i+6])})
   }
  }
  // Prefer a tall tuft close to the chosen site. The rest of the route
  // stays in this tuft's vertical plane and clears the intervening terrain.
  const r=roots.sort((a,b)=>Math.round(b.height*20)-Math.round(a.height*20)||a.d-b.d)[0]
  if(!r)throw Error('No matching near grass. Check GRASS_SITE, GRASS_ROOT and GRASS_STYLE')
  let rise=.14
  for(let d=2;d<=104;d++)rise=Math.max(rise,(q.bedAt(r.x,r.z+d)-r.y+.6)/d)
  r.rise=incline==null?rise:Number(incline)
  r.target=r.y+.25
  q.frameView([r.x,r.target+1.6+12*r.rise,r.z+12,r.x,r.target,r.z])
  return r
 },{centre,exact:!!GRASS_ROOT,style,incline:process.env.GRASS_RISE})
 await page.waitForTimeout(1500)
 const setup=await page.evaluate(()=>{
  const q=cloudbreakQA,s=q.state(),canvas=document.querySelector('#canvas-host canvas')
  return {seed:s.seed,backend:s.backend,adapter:s.adapter,quality:s.quality,pacing:s.pacing,
   pixelRatio:s.pixelRatio,resolution:[canvas.width,canvas.height],deviceScale:devicePixelRatio,
   weather:q.weatherTime(),hour:s.hour,field:q.scene.userData.fieldStats,readback:!!q.scene.userData.grassQA?.frame}
 })
 assert.equal(setup.seed,2841)
 assert.equal(setup.quality,quality)
 if(controlled){
  assert.equal(setup.pixelRatio,1)
  assert.deepEqual(setup.resolution,[viewport.width,viewport.height])
 }
 assert.ok(setup.field.blades>0)
 const cuts=cutoffs(root,controlled?light:setup.pacing.light)
 console.log('Route',JSON.stringify({root,cuts,setup}))
 return {root,cuts,setup}
}

// Keep a single mutable QA view instead of preparing terrain on every step.
// Timed runs never record the screen, read pixels or force the frame clock.
async function sweep({root:r,seconds,record}){
 const q=cloudbreakQA,canvas=document.querySelector('#canvas-host canvas')
 const view=[r.x,r.target+1.6+12*r.rise,r.z+12,r.x,r.target,r.z]
 q.frameView(view)
 const next=()=>new Promise(requestAnimationFrame)
 const samples=[],chunks=[]
 let recorder,stream
 if(record){
  stream=canvas.captureStream(30)
  recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:10000000})
  recorder.ondataavailable=e=>chunks.push(e.data)
  recorder.start()
 }
 const start=await next()
 q.frames(true)
 let elapsed=0
 do{
  const d=12+92*(1-Math.abs(2*elapsed/(seconds*1000)-1))
  view[1]=r.target+1.6+r.rise*d
  view[2]=r.z+d
  const now=await next()
  elapsed=now-start
  if(elapsed>=samples.length*250){
   const s=q.state()
   samples.push({elapsed,d:s.camera[2]-r.z,level:s.pacing.level,light:s.pacing.light,
    resolution:[canvas.width,canvas.height],scale:s.pixelRatio,triangles:s.render.triangles,
    calls:s.render.drawCalls??s.render.calls,field:{...q.scene.userData.fieldStats}})
  }
 }while(elapsed<seconds*1000)
 const frames=q.frames(true).sort((a,b)=>a-b)
 const result={samples,elapsed,frames:frames.length,fps:1000*frames.length/frames.reduce((a,b)=>a+b,0),
  median:frames[frames.length>>1],p95:frames[Math.ceil(frames.length*.95)-1],max:frames.at(-1)}
 if(record){
  await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop()})
  stream.getTracks().forEach(t=>t.stop())
  result.clip=await new Promise(resolve=>{
   const reader=new FileReader()
   reader.onload=()=>resolve(reader.result.split(',')[1])
   reader.readAsDataURL(new Blob(chunks))
  })
 }
 return result
}

// Copy pixels before the renderer's animation callback returns. For an
// independent compositor check, GRASS_CDP=1 reads the same crop through Edge.
async function measureTuft(page,side,r,kind,stem,screen,compositor){
 const read=images=>page.evaluate(async({images,side,r,kind,save})=>{
  const q=cloudbreakQA,qa=q.scene.userData.grassQA
  const crop=document.createElement('canvas')
  crop.width=crop.height=side
  const ctx=crop.getContext('2d',{willReadFrequently:true}),shots=[],attempts=[0,0]
  const valid=data=>data?.some((v,k)=>k%4!==3&&v>0)
  async function pixels(i){
   let data
   if(images){
    const image=await createImageBitmap(await (await fetch('data:image/png;base64,'+images[i])).blob())
    if(image.width!==side||image.height!==side)throw Error('Unexpected compositor crop dimensions')
    ctx.drawImage(image,0,0)
    image.close()
    data=ctx.getImageData(0,0,side,side).data
    if(!valid(data))throw Error('The compositor returned an empty crop')
   }else{
    if(i)qa.hide=[r.x,r.z]
    // Wait for the exact render callback. An unrelated animation frame does
    // not guarantee that the game's own draw has finished on this backend.
    while(attempts[i]<3&&!valid(data)){
     attempts[i]++
     data=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{delete qa.copy;resolve(null)},2500)
      qa.copy=canvas=>{
       clearTimeout(timer)
       delete qa.copy
       try{
        ctx.clearRect(0,0,side,side)
        ctx.drawImage(canvas,(canvas.width-side)/2,(canvas.height-side)/2,side,side,0,0,side,side)
        resolve(ctx.getImageData(0,0,side,side).data)
       }catch(e){reject(e)}
      }
     })
    }
    if(!valid(data))return null
   }
   if(save)shots.push(crop.toDataURL().split(',')[1])
   return data
  }
  const visible=await pixels(0),hidden=visible&&await pixels(1)
  delete qa.hide
  if(!hidden)return {fallback:visible?'hidden':'shown',attempts}
  let moved=0
  for(const o of q.scene.children){
   if(!o.visible||o.name!=='Habitat · '+kind)continue
   const a=o.instanceMatrix.array
   for(let i=0;i<16*o.count;i+=16)
    if(Math.abs(a[i+12]-r.x)<.001&&Math.abs(a[i+14]-r.z)<.001&&Math.abs(a[i+13]-r.y+1500)<.001)moved++
  }
  if(moved!==1)throw Error('Expected exactly one hidden '+kind+' tuft at the selected anchor')
  let changed=0,contrast=0
  for(let i=0;i<visible.length;i+=4){
   const a=Math.abs(visible[i]-hidden[i]),b=Math.abs(visible[i+1]-hidden[i+1]),c=Math.abs(visible[i+2]-hidden[i+2])
   if(Math.max(a,b,c)>=8)changed++
   contrast+=(a+b+c)/3
  }
  if(changed===side*side)throw Error('The full crop changed. Check the camera and lighting')
  return {side,changed,coverage:changed/(side*side),contrast:contrast/(side*side),
   readback:images?'compositor':'render callback',attempts,shots}
 },{images,side,r,kind,save:!!stem})
 let metrics=compositor?null:await read()
 if(!metrics||metrics.fallback){
  // Retry the whole pair so both samples always use the same readback path.
  const show=hide=>page.evaluate(async hide=>{
   const qa=cloudbreakQA.scene.userData.grassQA
   qa.hide=hide
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  },hide)
  await show(null)
  const shown=await screen(side)
  await show([r.x,r.z])
  metrics={...await read([shown,await screen(side)]),...metrics}
 }
 if(stem)for(const [i,label] of ['shown','hidden'].entries())
  fs.writeFileSync(stem+'-'+label+'.png',Buffer.from(metrics.shots[i],'base64'))
 delete metrics.shots
 return metrics
}

async function capture(page,{root,cuts,setup}){
 const cdp=await page.context().newCDPSession(page)
 const screen=async side=>{
  const clip=side?{x:(viewport.width-side)/2,y:(viewport.height-side)/2,width:side,height:side,scale:1}:undefined
  return (await cdp.send('Page.captureScreenshot',{format:'png',optimizeForSpeed:true,clip})).data
 }
 const compositor=process.env.GRASS_CDP==='1'||!setup.readback
 const poses=[{d:12,name:'near'},{d:104,name:'far'}]
 for(const [i,cut] of cuts.entries()){
  const margin=Math.ceil(1/step)
  for(let j=-Math.ceil(widths[i]/step)-margin;j<margin;j++){
   const delta=(j+.5)*step
   const shot=j===-1?'before':j===0?'after':j===-Math.ceil(widths[i]/(2*step))?'middle':null
   poses.push({d:cut+delta,cut:i+1,delta,name:shot&&'cut'+(i+1)+'-'+shot})
  }
 }
 if(!controlled)for(let d=14;d<104;d+=2)if(poses.every(p=>Math.abs(p.d-d)>step))poses.push({d})
 poses.sort((a,b)=>a.d-b.d)
 const rows=[]
 for(const direction of ['out','back']){
  for(const pose of direction==='out'?poses:poses.slice().reverse()){
   const data=await page.evaluate(async({pose:{d},r,controlled})=>{
    const q=cloudbreakQA
    const qa=q.scene.userData.grassQA
    const next=()=>new Promise(requestAnimationFrame)
    if(controlled){
     window.grassTime=(window.grassTime??await next())+1000/60
     q.weatherTime(0)
     delete qa.hide
    }
    q.frameView([r.x,r.target+1.6+d*r.rise,r.z+d,r.x,r.target,r.z])
    await next()
    const s=q.state()
    if(Math.abs(s.camera[2]-r.z-d)>.001)throw Error('Camera did not reach the selected pose')
    const active=[]
    for(const o of q.scene.children){
     if(!o.visible||!/^Habitat · (lawn|painterly|meadow|stubble|fringe)$/.test(o.name))continue
     const a=o.instanceMatrix.array
     for(let i=0;i<o.count*16;i+=16){
      if(Math.abs(a[i+12]-r.x)>.001||Math.abs(a[i+14]-r.z)>.001)continue
      active.push({kind:o.name.split(' ').at(-1),shear:Math.hypot(a[i+4],a[i+6]),span:Math.hypot(a[i],a[i+2]),
       blend:o.geometry.attributes.grassBlend?.getX(i)})
     }
    }
    if(active.length!==1)throw Error('Expected exactly one tracked tuft at '+d+', found '+active.length)
    const row={...active[0],camera:s.camera,light:s.pacing.light,level:s.pacing.level,scale:s.pixelRatio,
     blades:q.scene.userData.fieldStats.blades,triangles:s.render.triangles,calls:s.render.drawCalls??s.render.calls}
    if(controlled&&row.shear>1e-6)throw Error('Controlled field is still bending. Check the diagnostic build.')
    return row
   },{pose,r:root,controlled})
   const stem=pose.name&&prefix+'-'+direction+'-'+pose.name
   if(stem)fs.writeFileSync(stem+'.png',Buffer.from(await screen(),'base64'))
   if(controlled&&(pose.cut||stem)){
    // Centre a four-metre crop at the target using the 64-degree vertical FOV.
    const side=2*Math.ceil(viewport.height/(Math.tan(32*Math.PI/180)*Math.hypot(pose.d,1.6+pose.d*root.rise)))
    Object.assign(data,await measureTuft(page,side,root,data.kind,stem,screen,compositor))
   }
   rows.push({direction,...pose,...data})
  }
 }
 const summary=[]
 for(const direction of ['out','back'])for(const cut of [1,2]){
  const a=rows.filter(r=>r.direction===direction&&r.cut===cut)
  const swaps=a.slice(1).filter((r,i)=>r.kind!==a[i].kind).map(r=>r.d)
  const item={direction,cut,swaps}
  if(controlled){
   item.sparse=a.filter(r=>r.changed<4).length
   for(const metric of ['coverage','contrast']){
    item[metric]=a.slice(1).map((r,i)=>({from:a[i].d,to:r.d,jump:Math.abs(r[metric]-a[i][metric])}))
     .sort((a,b)=>b.jump-a.jump)[0]
   }
  }
  summary.push(item)
 }
 const fallbacks=rows.filter(r=>r.fallback).length
 return {summary,rows,fallbacks,readback:controlled?(compositor?'compositor':fallbacks?'mixed':'render callback'):undefined}
}

;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport,deviceScaleFactor:1})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GPUValidationError|shader error/i.test(m.text()))errors.push(m.text().slice(0,350))})
  const route=await prepare(page)
  if(mode==='capture')await page.addStyleTag({content:'#world > :not(#canvas-host){visibility:hidden!important}'})
  const result=mode==='capture'?await capture(page,route):await page.evaluate(sweep,{root:route.root,seconds,record:mode==='motion'})
  if(result.clip){
   fs.writeFileSync(prefix+'.webm',Buffer.from(result.clip,'base64'))
   delete result.clip
  }
  const report={renderer,quality,mode,controlled,light,step,widths,viewport,browser:browser.version(),...route,...result,errors}
  fs.writeFileSync(prefix+'.json',JSON.stringify(report,null,2))
  const {rows,samples,...summary}=result
  console.log(prefix,JSON.stringify(summary))
  assert.deepEqual(errors,[])
  assert.equal(route.setup.backend,{native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'}[renderer])
  if(mode!=='capture')assert.ok(result.frames>0&&samples.some(s=>s.d>95)&&samples.at(-1).d<25)
  if(controlled&&mode==='capture')for(const item of result.summary){
   assert.equal(item.swaps.length,1,'Expected one tier change per crossing')
   assert.ok(item.sparse===0,'Insufficient visible pixels. Inspect occlusion or choose a clearer anchor.')
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
