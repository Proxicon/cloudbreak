// Run in a disposable Edge profile against a staged build. BASELINE=1
// captures the original renderer without requiring the new mesh attributes.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {GAME,WWQA,BASELINE,MATRIX}=process.env
const renderer=process.argv[2]||'native'
assert.ok(GAME&&WWQA)
fs.mkdirSync(WWQA,{recursive:true})

// A downward ray used to place the illuminated rain layer in front of a
// solid wall on direct WebGL. Check actual pixels just below the horizon.
async function sealedRoom(page,contact){
 await page.evaluate(()=>{
  const q=cloudbreakQA,x=-876,y=60,z=1068
  const reduce=document.querySelector('#reduce-flash')
  reduce.checked=false
  reduce.dispatchEvent(new Event('change'))
  q.habitat.restore([0,2,1,1,1,4].map((k,i)=>({x,y,z,k,r:Math.max(0,i-2),hp:100,open:false})))
  q.jumpTo(x,y+1,z)
  q.frameView([x,y+2,z,x-5,y+2,z+2])
 })
 const wall=[]
 for(const [label,time] of [['dark',contact-.16],['lit',contact+.02]]){
  await page.evaluate(t=>window.weatherStamp=t,time)
  await page.waitForFunction(t=>Math.abs(cloudbreakQA.scene.userData.atmosphere.time-t)<1e-5,time)
  await page.waitForTimeout(label==='dark'?1200:250)
  const state=await page.evaluate(()=>{
   const q=cloudbreakQA,{atmosphere,discharge}=q.scene.userData
   return [q.habitat.dry(-876,62,1068),atmosphere.flash>0,discharge.foot.w,discharge.channel.w,q.scene.getObjectByName('Rain').count]
  })
  assert.deepEqual(state,[true,label==='lit',0,0,0])
  const png=await page.screenshot({path:path.join(WWQA,'webgl-room-'+label+'.png')})
  wall.push(await page.evaluate(async data=>{
   const img=await createImageBitmap(await (await fetch('data:image/png;base64,'+data)).blob())
   const ctx=new OffscreenCanvas(60,32).getContext('2d')
   ctx.drawImage(img,-810,-375)
   img.close()
   const pixels=ctx.getImageData(0,0,60,32).data
   return pixels.reduce((sum,n,i)=>sum+(i%4===3?0:n),0)/(60*32*3)
  },png.toString('base64')))
 }
 assert.ok(Math.abs(wall[0]-wall[1])<8,`rain flash crossed the sealed wall: ${wall}`)
}

async function check(browser,quality){
 const page=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GPUValidationError|WebGPU unavailable|shader error/i.test(m.text()))errors.push(m.text().slice(0,400))})
 try{
  const {fronts}=await import('../src/fronts.js')
  const first=fronts(2841,333000/(2*Math.PI),660,-780,10.3).strike
  const contact=10.3-first.age
  await page.addInitScript(quality=>{
   localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:45,reducedFlash:false}))
   // Hold weather at a chosen instant, compensating for the simulation
   // step about to run. Rendering and the browser clock stay live.
   let last
   function lock(now){
    requestAnimationFrame(lock)
    if(last!=null&&window.weatherStamp!=null)cloudbreakQA.weatherTime(weatherStamp-Math.min(.25,(now-last)/1000))
    last=now
   }
   requestAnimationFrame(lock)
  },quality)
  await page.goto(GAME+'?qa&renderer='+renderer)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  await page.evaluate(()=>{
   const q=cloudbreakQA
   document.querySelector('#run-clock').checked=false
   q.setTime(21.5)
   q.jumpTo(-900,55,87)
   q.frameView([-900,55,87,-899,315,1085])
  })
  await page.waitForTimeout(1400)
  const rows=[]
  for(const weather of MATRIX?['low','medium','high']:['medium']){
   const detail={low:6,medium:13,high:22}[weather]
   const prefix=[renderer,quality,weather].join('-')
   for(const [name,age] of [['leader',-.058],['rising',.006],['contact',.018],['repeat',.2],['fade',.72],['off',2.45],['reduced',.018]]){
    await page.evaluate(([weather,time,reduced])=>{
     const menu=document.querySelector('#weatherQuality'),checkbox=document.querySelector('#reduce-flash')
     if(menu.value!==weather||checkbox.checked!==reduced){
      menu.value=weather;checkbox.checked=reduced
      menu.dispatchEvent(new Event('change'))
     }
     window.weatherStamp=time
    },[weather,contact+age,name==='reduced'])
    await page.waitForFunction(([t,n])=>{
     const scene=cloudbreakQA.scene.userData
     return Math.abs(t-scene.atmosphere.time)<1e-5&&scene.cloudSamples===n
    },[contact+age,detail],{timeout:12000})
    await page.waitForTimeout(90)
    const row=await page.evaluate(()=>{
     const q=cloudbreakQA,s=q.state(),u=q.scene.userData,bolt=q.scene.getObjectByName('Cloud discharge')
     const lights=u.discharge
     return {time:q.weatherTime(),backend:s.backend,gpu:s.pacing.graphics,quality:s.quality,scale:s.pixelRatio,
      eye:s.camera,flash:u.atmosphere.flash,visible:bolt.visible,segments:bolt.userData.segments??bolt.count,
      foot:lights?.foot.w,channel:lights?.channel.w,cloud:u.cloudPulse?.w,version:bolt.geometry.attributes.position.version}
    })
    rows.push({weather,name,...row})
    assert.equal(row.quality,quality)
    assert.ok(Math.abs(row.time-contact-age)<.0001)
    if(!BASELINE){
     if(['leader','rising','contact','repeat'].includes(name)){
      assert.ok(row.visible&&row.segments>168&&row.segments<=1500)
      if(name!=='leader')assert.equal(row.version,rows.at(-2).version)
     }
     if(name==='leader')assert.equal(row.foot+row.channel,0)
     if(name==='contact'){
      assert.ok(row.foot>0&&row.cloud>0)
      assert.equal(row.channel>0,weather!=='low')
     }
     if(name==='off'||name==='reduced'){
      assert.equal(row.visible,false)
      assert.equal(row.foot+row.channel+row.cloud+row.flash,0)
     }
    }
    if(weather==='medium'||name==='contact')await page.screenshot({path:path.join(WWQA,prefix+'-'+name+'.png')})
   }
   console.log(prefix,rows.at(-5).gpu,rows.at(-5).segments)
  }
  if(!BASELINE&&renderer==='webgl'&&quality==='balanced')await sealedRoom(page,contact)
  fs.writeFileSync(path.join(WWQA,renderer+'-'+quality+'.json'),JSON.stringify({rows,errors},null,2))
  assert.deepEqual(errors,[])
 }finally{await page.close()}
}

;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  for(const preset of MATRIX?['low','balanced','high','ultra']:['balanced'])await check(browser,preset)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
