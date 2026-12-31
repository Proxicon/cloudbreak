// Measure plant response through the actual solo adapters and rendered matrices.
// The local wake decays in simulation seconds, regardless of frame pacing.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const out=process.env.WWQA
assert.ok(out&&process.env.GAME)
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(process.env.GAME+'?qa')
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  const x=860,z=-1550
  const y=await page.evaluate(([x,z])=>{
   const q=cloudbreakQA,y=q.bedAt(x,z)
   q.setTime(12);q.weatherTime(0)
   document.querySelector('#run-clock').checked=false
   q.jumpTo(x,y+.3,z)
   q.frameView([x,y+5,z+7,x,y+1,z-5])
   return y
  },[x,z])
  const pass=async(label,wait=0)=>{
   await page.waitForTimeout(wait)
   const stats=await page.evaluate(([x,z])=>{
    const q=cloudbreakQA
    let blades=0,bent=0,peak=0
    for(const o of q.scene.children){
     if(!o.visible||!/^Habitat · (lawn|painterly|meadow|stubble)$/.test(o.name))continue
     const a=o.instanceMatrix.array
     for(let i=0;i<o.count*16;i+=16){
      if(Math.hypot(x-a[i+12],z-a[i+14])>19||a[i+5]<.005)continue
      blades++
      const shear=Math.hypot(a[i+4],a[i+6])/a[i+5]
      peak=Math.max(peak,shear)
      if(shear>.35)bent++
     }
    }
    return {blades,bent,peak,t:q.weatherTime(),engine:q.state().pacing.graphics}
   },[x,z])
   console.log(label,stats)
   await page.screenshot({path:path.join(out,'contact-'+label+'.jpg'),quality:92})
   assert.ok(stats.blades>25)
   return stats
  }
  const foot=await pass('on-foot',1800)
  assert.ok(foot.bent>0&&foot.bent<8)
  assert.equal(await page.evaluate(()=>{const q=cloudbreakQA;q.ocean.action('KeyJ','explore',0);return q.trip.state.sea.pilot}),4)
  const jet=await pass('jetpack',550)
  assert.ok(jet.bent>0&&jet.bent<30)
  await page.keyboard.down('w')
  await page.waitForTimeout(520)
  await page.keyboard.up('w')
  const trail=await pass('trail',120)
  assert.ok(trail.bent>jet.bent)
  await page.evaluate(([x,y,z])=>{
   const q=cloudbreakQA,t=q.trip
   q.ocean.action('KeyJ','explore',0)
   t.board()
   t.ship.set(x,y+8,z)
   Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
   t.state.sky.shipBay=false
   q.frameView([x,y+30,z+26,x,y,z])
  },[x,y,z])
  const hover=await pass('hover',1600)
  assert.ok(hover.bent>jet.bent*2)
  await page.keyboard.down('w')
  await page.waitForTimeout(720)
  await page.keyboard.up('w')
  await page.evaluate(()=>{const t=cloudbreakQA.trip;t.ship.y+=65;t.state.velocity=0})
  const wake=await pass('wake',250)
  assert.ok(wake.bent>5)
  await page.waitForFunction(t=>cloudbreakQA.weatherTime()>t,wake.t+13.1,{timeout:45000})
  const final=await pass('recovered')
  assert.equal(final.bent,0)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
