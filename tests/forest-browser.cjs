// Use the same real terrain coordinates on an unchanged build (BASELINE=1)
// and on the candidate. Playwright only touches a disposable browser profile.
const {chromium}=require('playwright')
const {mkdirSync,writeFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const {GAME,WWQA,BASELINE,QUICK,MOTION,SITES}=process.env
const [renderer='native',quality='balanced']=process.argv.slice(2)
assert(GAME&&WWQA)
mkdirSync(WWQA,{recursive:true})
const prefix=WWQA+'/'+renderer+'-'+quality+'-'
const routes=[
 [0,'woodland',-634,722,16],[0,'ridge',1551,-3185,17],[0,'coast',2295,3440,10],
 [0,'bank',675,-1183,14],[0,'grassland',628,-1295,8],
 [1,'ember',580,-480],[2,'frostfall',580,-480],
 [3,'lumina',757,-377,15],[3,'hollow',776,-409,17],[3,'lumina-frontier',2195,-522,14],
 [4,'inferno',580,-480],
 [5,'verdara',875,634,17],[5,'shelter',858,652,11],[5,'verdara-frontier',2223,518,25],
 [6,'coconut',1012,1805,12],[6,'island',898,-2918,21]
]
async function check(){
 const browser=await chromium.launch({channel:'msedge'})
 const errors=[]
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720},...(MOTION?{recordVideo:{dir:WWQA,size:{width:1280,height:720}}}:{})})
  await page.addInitScript(require('./forest-gpu.cjs'))
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{
   if(m.type()==='error'||/validation error|shader error|invalid shader|WGSL.*error/i.test(m.text())){
    console.error(m.text().slice(0,650));errors.push(m.text().slice(0,240))
   }
  })
  await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:25})),quality)
  await page.goto(GAME+'?qa&renderer='+renderer)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:110000})
  await page.click('#play')
  const qa=(fn,arg)=>page.evaluate(fn,arg)
  await qa(()=>{const q=cloudbreakQA;q.reset(2841);document.querySelector('#run-clock').checked=false})
  for(const [id,name,x,z,height] of routes){
   if(SITES&&!SITES.split(',').includes(name))continue
   if(QUICK&&!['woodland','lumina','verdara','coconut'].includes(name))continue
   const site=await qa(([id,x,z])=>{
    const q=cloudbreakQA,t=q.trip
    if(id!==t.planet){
     if(!t.planet)t.board()
     const prior=Math.random
     try{Math.random=()=>.00000095;t.travel(id)}finally{Math.random=prior}
     if(t.planet!==id)throw Error('travel failed')
    }
    q.weatherTime(0);q.setTime(11.6)
    const y=q.bedAt(x,z)
    if(!id)q.jumpTo(x,y+1,z)
    else{
      t.ship.set(x-60,Math.max(y+55,85),z-12)
      Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
    }
    const near=q.forestNear?.(x,z,120)??[]
    return {y,seed:t.state.visit?.seed??q.state().seed,habitats:[...new Set(near.map(t=>t.habitat))],
      species:[...new Set(near.map(t=>t.species))],total:near.length,nearest:near.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0]?.key}
   },[id,x,z])
   console.log(name,JSON.stringify(site))
   assert.equal(site.seed,id?-100-id:2841)
   if(!BASELINE)assert.equal(site.total>0,!!height,name)
   const y=site.y,h=height??16
   const camera=(d,rise,theta=0)=>[x+Math.sin(theta)*d,y+rise,z+Math.cos(theta)*d,x,y+.45*h,z]
   const capture=async(label,view,first=false)=>{
    await qa(v=>{
     const q=cloudbreakQA
     v[1]=Math.max(v[1],q.bed(v[0],v[2])+2.25)
     q.frameView(v)
    },view)
    await page.waitForTimeout(first?2250:550)
    await qa(()=>cloudbreakQA.frames(true))
    await page.waitForTimeout(720)
    const result=await qa(()=>{
     const q=cloudbreakQA,s=q.state(),ticks=q.frames(true).sort((a,b)=>a-b)
     return {graphics:s.pacing.graphics,backend:s.backend,quality:s.quality,position:s.camera,scale:s.pixelRatio,
       forest:q.scene.userData.forestStats,hour:s.hour,wind:q.scene.userData.windTime,
       calls:s.render.drawCalls??s.render.calls,triangles:s.render.triangles,memory:s.memory,
       frames:ticks.length,fps:Math.round(1000*ticks.length/ticks.reduce((a,b)=>a+b,0)),p95:ticks[Math.floor(.95*ticks.length)]}
    })
    console.log(label,JSON.stringify(result))
    assert(result.frames>0)
    assert.equal(result.quality,quality)
    if(renderer==='native')assert.match(result.graphics,/Gelatin WebGPU/)
    if(renderer==='webgl')assert.equal(result.backend,'WebGLRenderer')
    if(!BASELINE){
     const f=result.forest
     assert(f.tiles<=797)
     assert.equal(f.close+f.play+f.coarse+f.distant>0,!!height,label)
    }
    await page.screenshot({path:prefix+label+'.jpg',quality:94,timeout:60000})
    writeFileSync(prefix+label+'.json',JSON.stringify({site,...result},null,2))
    assert.deepEqual(errors.slice(0,4),[])
   }
   const pilot=['coconut','woodland','lumina','verdara'].includes(name)
   if(pilot){
    await capture(name+'-flight',camera(225,113),true)
    await capture(name+'-approach',camera(65,25))
   }
   // The ridge target sits downhill from a basalt outcrop. Approach it
   // from the open valley to avoid framing the back of the rock.
   const ground=name==='ridge'?camera(42,26,Math.PI):camera(h*1.35,height?2.6:20)
   await capture(name,ground,!pilot)
   if(!QUICK&&pilot)await capture(name+'-overhead',camera(5,100))
   if(name==='lumina'){
    await qa(()=>cloudbreakQA.setTime(23))
    await capture('lumina-night',camera(22,5))
   }
   if(pilot&&MOTION){
    await qa(async([x,y,z,h])=>{
     const q=cloudbreakQA
     document.querySelector('#run-clock').checked=true
     q.setTime(16);q.weatherTime(150)
     const start=performance.now()
     await new Promise(resolve=>{
      function frame(){
       const t=Math.min(1,(performance.now()-start)/6500),a=t*2*Math.PI,r=10+205*(1+Math.cos(a))/2
       const u=x+r*Math.sin(a),v=z+r*Math.cos(a)
       q.frameView([u,Math.max(q.bed(u,v)+3,y+3+r*.37),v,x,y+h*.42,z])
       if(t<1)requestAnimationFrame(frame);else resolve()
      }
      frame()
     })
     document.querySelector('#run-clock').checked=false
    },[x,y,z,h])
   }
  }
  await page.close()
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
