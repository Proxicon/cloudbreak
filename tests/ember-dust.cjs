// Matched solo flight. Uses a new browser profile, never the player's save.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {GAME,WWQA,EMBER_SAVE,BASELINE,FILM,QUICK,MATRIX}=process.env
const [renderer='native',quality='balanced']=process.argv.slice(2)
assert.ok(GAME&&WWQA&&EMBER_SAVE)
fs.mkdirSync(WWQA,{recursive:true})
const file=n=>path.join(WWQA,n)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/validation error|shader error|WGSL compilation/i.test(m.text()))errors.push(m.text().slice(0,375))})
  await page.addInitScript(quality=>{
   localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,weatherQuality:quality==='balanced'?'medium':quality==='ultra'?'high':quality,drag:true,fog:25}))
   localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0}))
   const connect=AudioNode.prototype.connect
   DynamicsCompressorNode.prototype.connect=function(dest,...args){
    if(dest===this.context.destination){
     window.audioTap=this.context.createMediaStreamDestination()
     connect.call(this,audioTap)
    }
    return connect.call(this,dest,...args)
   }
   let prev
   // Set weather time before the game advances it. The sun has a separate clock.
   function step(now){
    requestAnimationFrame(step)
    if(window.cloudbreakQA&&window.stamp!=null&&prev!=null)
     cloudbreakQA.weatherTime(stamp-Math.min(.25,(now-prev)/1000))
    prev=now
   }
   requestAnimationFrame(step)
  },quality)
  await page.goto(GAME+'?qa&nativePixels&renderer='+renderer)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  if(!fs.existsSync(EMBER_SAVE)){
   const text=await page.evaluate(()=>{
    const q=cloudbreakQA
    q.trip.board()
    // Pin just the first visit's seed draw. Reuse the exported visit thereafter.
    const random=Math.random
    Math.random=()=>{Math.random=random;return .00001995}
    try{q.trip.travel(1)}finally{Math.random=random}
    q.weatherTime(118)
    return JSON.stringify(q.snapshot(),(_,v)=>v instanceof Float32Array?{float32:Array.from(v)}:v)
   })
   fs.writeFileSync(EMBER_SAVE,text,{flag:'wx'})
  }
  await page.evaluate(async text=>{
   const q=cloudbreakQA
   q.restore(await q.saves.import(new File([text],'ember.json')))
  },fs.readFileSync(EMBER_SAVE,'utf8'))
  await page.click('#play')
  await page.addStyleTag({content:'body *{visibility:hidden!important} #canvas-host canvas{visibility:visible!important}'})
  const {fronts}=await import('../src/fronts.js')
  const {dustDevils}=await import('../src/dust.js')
  const radius=222000/(Math.PI*2)
  const centre=t=>dustDevils(fronts(-2001,radius,0,0,t,1,true).near,t).find(d=>d.key==='-2001/0/0/0')
  const d=centre(120)
  const info=await page.evaluate(d=>{
   const q=cloudbreakQA,s=q.state(),t=q.trip
   document.querySelector('#run-clock').checked=false
   q.setTime(12)
   window.eye=(x,y,z,tx,ty,tz)=>{
    t.ship.set(x+22,Math.max(q.bed(x+22,z+26)+12,y+12),z+26)
    Object.assign(t.state,{flight:'hover',dock:-1,yaw:0,velocity:0,view:0})
    q.frameView([x,y,z,tx,ty,tz])
   }
   const h=q.bed(d.x,d.z)
   return {seed:t.state.visit?.seed,planet:t.planet,backend:s.backend,adapter:s.adapter,quality:s.quality,h,d,original:q.bed(0,0)}
  },d)
  assert.equal(info.seed,-2001)
  assert.equal(info.planet,1)
  const {x,z}=d,{h,original:y}=info,records=[]
  const shots={
   ground:[0,y+2.2,0,0,y+2,-50],
   side:[x+34,h+11,z+66,x,h+19,z],
   dry:[x+400,h+115,z+460,x,h+20,z],
   overhead:[x+16,h+96,z+25,x,h+18,z],
   inside:[x+2,h+8,z+2,x-11,h+16,z-20],
   far:[0,430,-2450,0,330,-210]
  }
  const set=async(view,time,hour=12)=>page.evaluate(({view,time,hour})=>{
   window.stamp=time;cloudbreakQA.setTime(hour);eye(...view)
  },{view,time,hour})
  const capture=async(name,view,time=120,hour=12)=>{
   await set(view,time,hour)
   await page.waitForTimeout(records.length?850:2400)
   if(MATRIX){
    await page.evaluate(()=>cloudbreakQA.frames(true))
    await page.waitForTimeout(1100)
   }
   const data=await page.evaluate(()=>{
    const q=cloudbreakQA,s=q.state(),air=q.scene.userData.atmosphere
    const a=q.frames(true).sort((x,y)=>x-y)
    return {time:air.time,at:s.camera,wind:air.flow,dust:air.dust,flakes:q.scene.getObjectByName('Flurries')?.count,stats:q.scene.userData.dustStats,devils:air.devils,
     frames:a.length,fps:1000*a.length/a.reduce((n,t)=>n+t,0),p95:a[Math.floor(a.length*.95)],samples:q.scene.userData.cloudSamples,
     scale:s.pixelRatio,quality:s.quality,level:s.pacing.level,backend:s.backend,weather:air.name,memory:s.memory,loops:q.audioReport().loops}
   })
   console.log(name,JSON.stringify(data).slice(0,268))
   records.push({name,hour,view,time,...data})
   fs.writeFileSync(file('flight.json'),JSON.stringify({info,records,errors},null,1))
   await page.screenshot({path:file(name+'.png')})
   assert.ok(Math.abs(data.time-time)<.002,'weather time '+data.time)
   if(name==='ground')assert.ok(BASELINE?data.flakes>0:data.stats.grit>0&&!data.flakes)
   if(name.endsWith('side')&&!BASELINE)assert.ok(data.stats.columns>0&&!data.flakes)
   if(name==='calm'&&!BASELINE)assert.equal(data.stats.grit+data.stats.columns,0)
  }
  if(MATRIX){
   for(const preset of ['low','balanced','high','ultra']){
    await page.evaluate(value=>{
     document.getElementById('weatherQuality').value=value==='low'?'low':value==='balanced'?'medium':'high'
     const select=document.getElementById('quality')
     select.value=value;select.dispatchEvent(new Event('change'))
    },preset)
    await capture(preset+'-side',shots.side)
    assert.equal(records.at(-1).quality,preset)
    assert.equal(records.at(-1).samples,({low:6,balanced:13,high:22,ultra:22})[preset])
   }
   await capture('approach',[x+400,h+335,z+460,x,h+20,z])
   assert.equal(records.at(-1).dust,0)
   if(!BASELINE)assert.ok(records.at(-1).stats.columns>0)
   await page.evaluate(d=>{
    cloudbreakQA.damage(d.x,d.z,24,9)
    document.getElementById('run-clock').checked=true
   },d)
   await capture('slope',shots.side)
   assert.deepEqual(errors,[])
   return
  }
  for(const name of QUICK?['ground','side']:Object.keys(shots))await capture(name,shots[name])
  if(!QUICK){
   await capture('shade',shots.side,120,17.5)
   await capture('calm',shots.ground,330)
  }
  if(FILM){
   const track=[]
   await set(shots.side,118)
   await page.waitForTimeout(1300)
   const recording=await page.evaluate(async()=>{
    const rec=new MediaRecorder(audioTap.stream,{mimeType:'audio/webm;codecs=opus'})
    const done=new Promise(resolve=>rec.ondataavailable=async e=>{
     const data=new Uint8Array(await e.data.arrayBuffer())
     resolve(btoa(Array.from(data,v=>String.fromCharCode(v)).join('')))
    })
    window.stamp=null
    rec.start()
    await new Promise(resolve=>setTimeout(resolve,4000))
    rec.stop()
    return done
   })
   fs.writeFileSync(file('wind.webm'),Buffer.from(recording,'base64'))
   for(let i=0;i<96;i++){
    const t=118+i/24,s=i/95
    const view=[x+45-49*s,h+10+s*5,z+72-23*s,x+17-36*s,h+19,z-10+23*s]
    await set(view,t)
    track.push(await page.evaluate(async()=>{
     for(let i=0;i<2;i++)await new Promise(requestAnimationFrame)
     return cloudbreakQA.scene.userData.atmosphere.time
    }))
    await page.screenshot({path:file(String(i).padStart(3,'0')+'.jpg'),quality:93,type:'jpeg'})
   }
   fs.writeFileSync(file('frames.json'),JSON.stringify(track))
  }
  if(!QUICK){
   const times=[]
   for(let pass=0;pass<3;pass++)for(const name of ['ground','side','inside','dry']){
    await set(shots[name],118)
    await page.waitForTimeout(850)
    await page.evaluate(()=>{window.stamp=null;cloudbreakQA.frames(true)})
    await page.waitForTimeout(2400)
    const result=await page.evaluate(()=>{
     const q=cloudbreakQA,a=q.frames(true).sort((a,b)=>a-b),s=q.state()
     return {fps:a.length*1000/a.reduce((v,t)=>v+t,0),p95:a[Math.floor(a.length*.95)],n:a.length,scale:s.pixelRatio,level:s.pacing.level,backend:s.backend}
    })
    assert.ok(result.n>0)
    times.push({name,pass,...result})
    fs.writeFileSync(file('timings.json'),JSON.stringify(times,null,1))
   }
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
