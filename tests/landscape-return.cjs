// Matched river views and repeated planet travel with no imported data.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {mkdirSync}=require('node:fs'),{join,resolve}=require('node:path')
const {WWQA:out,GAME:game,PREVIOUS_DIST}=process.env
assert.ok(game&&out)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  async function run(url,dir,prior){
   mkdirSync(dir,{recursive:true})
   const errors=[]
   const page=await browser.newPage({viewport:{width:1280,height:720}})
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:25})))
   await page.goto(url+'?qa')
   await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
   await page.click('#play')
   const shot=async(name,wait=1900)=>{
    await page.waitForTimeout(wait)
    const stats=await page.evaluate(()=>{
     const q=cloudbreakQA,s=q.state(),air=q.scene.userData.atmosphere
     return {mode:s.pacing.graphics,at:s.camera,weather:q.weatherTime?.(),hour:s.hour,planet:q.trip.planet,
      seed:q.trip.state.visit?.seed??s.seed,geometry:s.memory.geometries,textures:s.memory.textures,
      field:q.scene.userData.fieldStats,rain:air?.rain,snow:air?.snow,dust:air?.dust,
      voices:q.audioReport().loops,failed:q.audioReport().failed}
    })
    console.log(name,JSON.stringify(stats))
    assert.deepEqual(stats.failed,[])
    await page.screenshot({path:join(dir,'native-balanced-'+name+'.jpg'),quality:92})
    return stats
   }
   await page.evaluate(()=>{
    const q=cloudbreakQA,x=860,z=-1550
    q.jumpTo(x+12,q.bedAt(x+12,z)+.3,z)
    q.setTime(12);q.weatherTime?.(0)
    document.querySelector('#run-clock').checked=false
    const h=q.bedAt(x,z)
    q.frameView([x,h+1.65,z,x-17,h+1.35,z-23])
   })
   const a=await shot('hillside',3600)
   if(!prior){
    await page.evaluate(()=>cloudbreakQA.weatherTime(150))
    await shot('hillside-storm')
    await page.evaluate(()=>{cloudbreakQA.weatherTime(390);cloudbreakQA.setTime(0)})
    const dark=await shot('hillside-night')
    assert.ok(!dark.rain&&!dark.voices.includes('rain'))
    await page.evaluate(()=>cloudbreakQA.trip.board())
    const returns=[]
    for(const id of [2,4,5,0,5,0,5,0]){
     const target=await page.evaluate(id=>{
      const q=cloudbreakQA,t=q.trip
      t.travel(id)
      const x=id?580:860,z=id?-480:-1550
      const h=Math.max(q.bed(x,z),q.tideWater(x,z),0)
      t.ship.set(x+39,h+30,z+15)
      Object.assign(t.state,{flight:'hover',dock:-1,yaw:0,velocity:0,view:0})
      q.setTime(12);q.weatherTime(0)
      q.frameView([x,h+3,z,x-17,h+2,z-23])
      return {seed:t.state.visit?.seed,x,z}
     },id)
     if(id===2||id===4){
      const {fronts}=await import('../src/fronts.js')
      const radius=(id===2?35:25)*60*185/(Math.PI*2)
      let best=0,peak=0
      for(let i=0;i<2400;i+=3){
       const air=fronts(target.seed,radius,target.x,target.z,i)
       const n=air.snow+air.dust
       if(n>peak){peak=n;best=i}
      }
      assert.ok(peak>.01)
      await page.evaluate(time=>cloudbreakQA.weatherTime(time),best)
     }
     const sample=await shot(id===2?'snow':id===4?'ash':(id?'forest-':'return-')+returns.length,2600)
     assert.equal(sample.planet,id)
     if(id===2)assert.ok(sample.snow>0)
     if(id===4)assert.ok(sample.dust>0)
     if(!id){
      returns.push(sample)
      assert.equal(a.seed,sample.seed)
      assert.ok(sample.field.blades>0&&!sample.rain&&!sample.voices.includes('rain'))
     }
    }
    assert.equal(returns.length,3)
    assert.deepEqual(returns[0].at,returns.at(-1).at)
   }
   await page.close()
   assert.deepEqual(errors,[])
   return a
  }
  let before
  if(PREVIOUS_DIST){
   const {preview}=await import('vite')
   const s=await preview({configFile:false,root:resolve(PREVIOUS_DIST,'..'),build:{outDir:resolve(PREVIOUS_DIST)},preview:{host:'127.0.0.1',port:4199,strictPort:true}})
   try{before=await run('http://127.0.0.1:4199/index.html',resolve(out,'before'),true)}
   finally{await s.close()}
  }
  const now=await run(game,out,false)
  if(before)assert.deepEqual(before.at,now.at)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
