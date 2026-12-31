// Staged visual check. Never open or modify a pilot's normal profile.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const out=process.env.WWQA,renderer=process.argv[2]||'native',quality=process.argv[3]||'balanced'
assert(out,'Set WWQA to a disposable capture directory')
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,500));errors.push(m.text())}})
  await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:25})),quality)
  await page.goto(process.env.GAME+'?qa&renderer='+renderer)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.click('#play')
  const qa=(fn,arg)=>page.evaluate(fn,arg)
  await qa(()=>{const q=cloudbreakQA;q.setTime(11.6);document.querySelector('#run-clock').checked=false})
  const capture=async(name,view,delay=850)=>{
   if(view)await qa(v=>cloudbreakQA.frameView(v),view)
   await page.waitForTimeout(process.env.MATRIX?Math.min(delay,name==='meadow'?1300:330):delay)
   await qa(()=>cloudbreakQA.frames(true))
   await page.waitForTimeout(process.env.MATRIX?540:1050)
   const s=await qa(()=>{
    const q=cloudbreakQA,s=q.state(),a=q.frames(true).sort((a,b)=>a-b)
    if(!a.length)throw Error("no rendered frames")
    return {mode:s.pacing.graphics,quality:s.quality,backend:s.backend,seed:q.trip.planet?q.snapshot().expedition.visit?.seed:s.seed,hour:s.hour,weather:q.weatherTime(),at:s.camera,scale:s.pixelRatio,fps:Math.round(1000*a.length/a.reduce((t,n)=>t+n,0)),p95:Math.round(a[Math.floor(.95*a.length)]),triangles:s.render.triangles,calls:s.render.drawCalls??s.render.calls,field:q.scene.userData.fieldStats,storm:q.scene.userData.atmosphere?.rain,drops:q.scene.getObjectByName('Rain')?.count,planet:q.trip.planet}
   })
   console.log(name,JSON.stringify(s))
   assert.equal(s.quality,quality)
   if(name==='meadow')assert.ok(s.field.blades>0)
   if(name==='rain')assert.ok(s.drops>0)
   if(name==='front')assert.equal(s.drops,0)
   await page.screenshot({path:out+'/'+renderer+'-'+quality+'-'+name+'.jpg',quality:91,timeout:50000})
  }
  const z=-780,x=660+110*Math.sin(z/310)
  const h=await qa(([x,z])=>{const q=cloudbreakQA,h=q.bed(x+68,z);q.jumpTo(x+68,h+1,z);return h},[x,z])
  await capture('meadow',[x+68,h+1.9,z+5,x+68,h+1,z-9],2300)
  await capture('bank',[x+65,h+5,z+10,x,0,z-52])
  await capture('flight',[x+68,57,z+40,x,0,z-84])
  await qa(()=>{cloudbreakQA.weatherTime(150);cloudbreakQA.setTime(15.5)})
  await capture('rain',[x+55,h+2,z+6,x+48,h+4,z-30])
  await capture('front',[x+10,535,z,x,70,z-1050])
  if(process.env.MATRIX){
   // Same seeded Home stone as the two-pilot cutter test. Its neighbours
   // may change slots as tiles load. Follow it by horizontal position.
   const rock=await qa(()=>{
    const q=cloudbreakQA,x=-270.94311,z=319.28423,y=q.bedAt(x,z)
    // Keep the pilot to the side of the camera path.
    q.weatherTime(0);q.setTime(11.6);q.jumpTo(x+5,q.bedAt(x+5,z+8)+1,z+8)
    return {x,y,z}
   })
   const observe=async(name,distance)=>{
    const view=await qa(({x,y,z,d})=>{
     const q=cloudbreakQA
     return [x+d,Math.max(y+.68,q.bedAt(x+d,z)+(d>10?6:1)),z-.3,x,y+.42,z]
    },{...rock,d:distance})
    await capture(name,view)
    const pose=await qa(({x,z})=>{
     const mesh=cloudbreakQA.scene.getObjectByName('Habitat · stone')
     if(!mesh?.visible)return
     const a=mesh.instanceMatrix.array
     for(let i=0;i<mesh.count*16;i+=16){
      if(Math.hypot(a[i+12]-x,a[i+14]-z)<.002)
       return {scale:a[i+5],y:a[i+13],shadow:mesh.castShadow}
     }
    },rock)
    assert.ok(pose,name+' stone missing')
    if(quality==='low')assert.equal(pose.shadow,false)
    console.log(name+'-pose',JSON.stringify(pose))
    return pose
   }
   const near=await observe('rock-near',3)
   await qa(()=>{cloudbreakQA.setTime(17.7);document.querySelector('#run-clock').checked=true})
   const play=await observe('rock-play',8)
   assert.equal(near.y,play.y)
   const far=await observe('rock-far',quality==='low'?97:131)
   assert.ok(far.scale>0&&far.scale<near.scale)
   assert.ok(far.y<near.y,'distant stone still at full height')
   return assert.deepEqual(errors,[])
  }
  await qa(()=>{cloudbreakQA.weatherTime(0);cloudbreakQA.setTime(12)})
  await qa(([x,z])=>cloudbreakQA.damage(x,z,51,185),[x,z])
  await capture('lip',[x,111,z+20,x,0,z],100)
  await capture('upstream',[x,111,z-28,x,0,z+5],110)
  await qa(()=>{cloudbreakQA.setTime(17.7);cloudbreakQA.weatherTime(90)})
  await capture('sunset',[x+30,65,z,x-50,78,z+18])
  for(const y of [215,472,600,750,1600,3250,5200,5750,18000])await capture('height-'+y,[x+10,y,z,x,0,z-y*.67],360)
  await qa(()=>{cloudbreakQA.setTime(12);cloudbreakQA.weatherTime(0)})
  await capture('later',[x,111,z-28,x,0,z+5])
  const inspect=async(name,x,z)=>{
   const view=await qa(([x,z,name])=>{
    const q=cloudbreakQA
    if(name==='lilies'){
     for(let d=0;d<=110;d++){
      const depth=q.tideWater(x+d,z)-q.bedAt(x+d,z)
      if(depth>.8&&depth<3.9){x+=d;break}
     }
    }
    const y=Math.max(q.bed(x,z),q.tideWater(x,z))
    q.jumpTo(x,y+.35,z)
    return [x,y+1.7,z+3,x+(name==='lilies'?4:0),y+.2,z-7]
   },[x,z,name])
   await capture(name,view,1350)
  }
  await inspect('flowers',860,-1550)
  await inspect('reeds',800,-1406)
  await inspect('lilies',295,-3530)
  await qa(()=>{document.querySelector('#run-clock').checked=true;cloudbreakQA.setTime(17.7);cloudbreakQA.weatherTime(90)})
  await capture('sunset-live',[x+30,65,z,x-50,78,z+18])
  if(process.env.PLANETS){
   await qa(()=>cloudbreakQA.trip.board())
   for(let id=1;id<=6;id++){
    const view=await qa(id=>{
      const q=cloudbreakQA,t=q.trip
      t.travel(id);q.setTime(12);q.weatherTime(0);if(t.planet!==id)throw Error("travel failed")
      let x=580,z=-480
      if(id===6){
       shelf:for(let u=153;u<2500;u+=16)for(let v=180;v<800;v+=16){
        const b=q.bedAt(u,v)
        if(b< -7&&b> -35&&Math.abs(b-q.bedAt(u,v-12))<2&&Math.abs(b-q.bedAt(u+12,v))<3){
         x=u;z=v;break shelf
        }
       }
       if(x===580)throw Error('missing shelf')
      }
      const y=q.bed(x,z)
      t.ship.set(x+24,Math.max(y+45,55),z+18);Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
      return [x,y+2,z,x-3,y+1,z-14]
    },id)
    await capture('world-'+id,view,2400)
    await capture('sky-'+id,[view[0],260,view[2]+90,view[0],0,view[2]-240])
   }
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
