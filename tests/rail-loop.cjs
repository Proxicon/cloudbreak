const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1280,height:620}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')


 const nodes=[[-8704,-7936],[-160,-7936],[8704,-7936],[-8704,148],[-160,148],[8704,148],[-8704,7936],[-160,7936],[8704,7936]]
 const tour=[0,1,2,5,8,7,6,3,4,5,4,1,4,7,4,3,0]
 await qa(()=>{const q=cloudbreakQA,t=q.trip,s=t.state
  s.ride='train';s.view=-Math.PI/2;s.pitch=-.08
  Object.assign(s.rail,{x:-8704,z:-7936,dx:1,dz:0,speed:0,goal:null,calling:false,turn:0})
 })
 const directions=new Set()
 for(const rev of [false,true]){
   const route=rev?[...tour].reverse():tour
   for(const [n,j] of route.slice(1).entries()){
    const i=route[n],path=i+'-'+j
    if(directions.has(path)&&i===j)continue
    directions.add(path)
    const check=await qa(({target,time})=>{
      const q=cloudbreakQA,t=q.trip,r=t.state.rail,keys=new Set()
      q.setTime(time);r.goal=target
      const old=r.z
      for(let i=0;i<15000&&r.goal;i++){
       t.step(.04,keys)
       if(r.x===-160&&Math.abs(r.z+600)<3&&Math.abs(old-r.z)>100)break
      }
      return [r.x,r.z,!!r.goal,r.speed]
    },{target:nodes[j],time:rev?7:12})
    if(check[2]&&check[0]===-160&&Math.abs(check[1]+600)<3){
     await page.screenshot({path:out+'/rail-'+rev+'-'+path+'.jpg',quality:80})
     const saved=await qa(async()=>{const q=cloudbreakQA;return [q.trip.state.rail.z,await q.saves.save(q.snapshot())]})
     assert.ok(saved[1]);await page.reload();await ready()
     const before=await qa(()=>{const r=cloudbreakQA.trip.state;return [r.ride,r.rail.z]})
     assert.ok(before[0]==='train'&&Math.abs(saved[0]-before[1])<5,JSON.stringify([saved,before]))
     await page.click('#play')
     const rest=await qa(()=>{const t=cloudbreakQA.trip,r=t.state.rail
      for(let i=0;i<15000&&r.goal;i++)t.step(.04,new Set())
      return [r.x,r.z,!!r.goal,r.speed]})
     check.splice(0,4,...rest)
    }
    console.log(path,check);assert.deepEqual(check.slice(0,2),nodes[j])
   }
 }
 assert.equal(directions.size,24)
 if(process.env.ROAD_LIGHTS){
   await qa(()=>{
     const q=cloudbreakQA
     q.setTime(12)
     Object.assign(q.trip.state.rail,{x:-160,z:-618,dx:0,dz:1,speed:0,goal:null,calling:false})
   })
   const beam=on=>page.waitForFunction(on=>!!cloudbreakQA.scene.userData.roadLights[3]===on,on)
   await beam(true)
   await page.waitForTimeout(600)
   await page.screenshot({path:out+'/tunnel-lights.png'})
   await page.keyboard.press('l')
   await beam(false)
   await page.screenshot({path:out+'/tunnel-dark.png'})
   await page.keyboard.down('s')
   await page.waitForFunction(()=>cloudbreakQA.scene.userData.roadLights[15]===1)
   await page.keyboard.up('s')
   await page.keyboard.down('Space')
   await page.waitForFunction(()=>cloudbreakQA.scene.userData.roadLights[11]===1)
   await page.keyboard.up('Space')
   console.log('Train tunnel auto, manual, reversing and brake lamps OK')
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
