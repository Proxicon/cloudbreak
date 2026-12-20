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



 const minutes=[30,20,35,15,25,40,45]
 for(const [id,m] of minutes.entries()){
   const results=await qa(({id,m})=>{
     const q=cloudbreakQA,t=q.trip,s=t.state
     if(id)t.travel(id);else t.board()
     const half=m*60*185/2,vehicle=q.atvs[0].root
     q.scene.add(vehicle)
     s.sea.atvs[0]=id
     const a=[]
     for(const sign of [-1,1])for(const pole of [false,true]){
       const x=pole?240:sign*half,z=pole?sign*half/2:240
       const dx=pole?0:sign,dz=pole?sign:0
       const y=Math.ceil(q.bed(x,z)/6)*6
       q.habitat.restore([{x:Math.round(x/12)*12,y,z:Math.round(z/12)*12,k:0,r:0,hp:100,open:false}])
       vehicle.position.set(x+3,y,z-4)
       const yaw=Math.atan2(-dx,-dz)
       Object.assign(s,{dock:-1,flight:'cruise',view:yaw,yaw,pitch:0,velocity:185})
       s.sky.shipBay=false
       t.ship.set(x-dx*120,740,z-dz*120)
       let largest=0,nearest=2000
       const keys=new Set()
       for(let i=0;i<48;i++){
         const start=t.ship.clone()
         t.step(.035,keys)
         largest=Math.max(largest,t.ship.distanceTo(start))
         nearest=Math.min(nearest,Math.hypot(t.ship.x-vehicle.position.x,t.ship.z-vehicle.position.z))
       }
       t.key('KeyF')
       const along=(t.ship.x-x)*dx+(t.ship.z-z)*dz
       a.push({sign,pole,largest,along,nearest})
     }
     return a
   },{id,m})
   console.log(id,JSON.stringify(results))
   for(const r of results)assert.ok(r.largest<7&&r.along>160&&r.nearest<8)
 }
 assert.ok(await qa(()=>cloudbreakQA.save()))
 await page.reload();await ready();await page.click('#play')
 const back=await qa(()=>{const q=cloudbreakQA;return [q.trip.planet,q.habitat.save().length,q.atvs[0].root.position.toArray(),q.trip.ship.toArray(),q.checkpointIssue(q.snapshot())]})
 console.log('reload',back)
 assert.ok(back[0]===6&&back[1]===1&&Math.abs(back[2][2]-back[3][2])<300&&!back[4])

 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
