const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const {GAME,WWQA,BACKEND='native',MATRIX}=process.env
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[],runs=[]
 try{
 for(const renderer of MATRIX&&MATRIX!=='single'?['native','compat','webgl']:[BACKEND]){
  const p=await b.newPage({viewport:{width:1280,height:660}})
  const ev=(f,a)=>p.evaluate(f,a)
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,180))})
  p.on('console',m=>{if(m.type()==='error'||/validation error/.test(m.text())){if(errors.length<5)console.log(m.text().slice(0,160));errors.push(m.text().slice(0,240))}})
  await p.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true})))
  await p.goto(GAME+'?qa&renderer='+renderer)
  const start=async()=>{await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:85000});await p.click('#play')}
  await start()
  await ev(()=>{const q=cloudbreakQA;q.reset(2841);document.querySelector('#run-clock').checked=false;q.trip.board()})
  for(const quality of MATRIX?['balanced','low','high','ultra']:['balanced']){
   if(quality!=='balanced'){
    await p.keyboard.press('Escape');await p.waitForSelector('#menu[open]');await p.selectOption('#quality',quality);await p.click('#resume')
   }
   const shot=async(name,view,t=12)=>{
    await ev(({view,t})=>{
      const q=cloudbreakQA,s=q.trip
      Object.assign(s.state,{ride:'ship',dock:-1,flight:'hover',velocity:0})
      s.ship.set(view[0]-8,Math.max(40,view[1]),view[2]+25)
      q.setTime(t);q.frameView(view);q.frames(true)
    },{view,t})
    await p.waitForTimeout(quality==='balanced'?1200:450)
    const v=await ev(()=>{const q=cloudbreakQA,a=q.state(),f=q.frames().slice(-24).sort((a,b)=>a-b)
     return {id:q.trip.planet,quality:a.quality,graphics:a.pacing.graphics,backend:a.backend,resources:a.memory,median:f[f.length>>1],p95:f[Math.floor(.95*f.length)],worst:f.at(-1),scale:a.pixelRatio}})
    assert.equal(v.quality,quality)
    console.log(renderer,quality,name,v.id,v.backend,v.median,v.p95)
    runs.push({name,view,t,renderer,...v})
    fs.writeFileSync(WWQA+'/tour.json',JSON.stringify({runs,errors},null,2))
    await p.screenshot({path:WWQA+'/'+renderer+'-'+quality+'-'+name+'.jpg',quality:88})
   }
   if(quality==='balanced'){
    await shot('creek',[1484,82,-3283,1520,86,-3289])
    await shot('lake',[714,23.7,-3690,610,27,-4160],18)
    await shot('surf',[2400,2.3,3563,2470,1,3610])
    await shot('cove',[2415,11,3569,2430,0,3581])
   }
   for(const id of [1,2,3,4,5,6,0]){
     const a=await ev(id=>{
      const q=cloudbreakQA,t=q.trip
      q.frameView(null);t.travel(id)
      const z=650;let x=0
      if(id===2)while(x<8000&&(q.ice.top(x,z)<1||q.bedAt(x,z)>-60))x+=10
      return [t.planet,x,z,q.tideWater(x,z),q.checkpointIssue(q.snapshot())]
     },id)
     assert.equal(a[0],id);assert.equal(a[4],'')
     const [,x,z,level]=a
     if([1,3,4,5].includes(id))assert(level<-900)
     if(id===2){
      assert(x<8000);assert.equal(level,.6)
      await shot('frost',[x-28,29,z+65,x,2,z])
      if(quality==='balanced'){
       const check=await ev(([x,z])=>{
         const q=cloudbreakQA,t=q.trip
         t.ship.set(x,80,z);t.state.deep=true;t.drop()
         const keys=new Set()
         for(let i=0;i<80&&t.state.charges.length;i++)t.step(.04,keys)
         return [q.snapshot().expedition.visit.count,q.ice.save()?.waves.length,q.checkpointIssue(q.snapshot())]
       },[x,z])
       assert.deepEqual(check,[1,1,''])
       await shot('calving',[x-40,57,z+110,x,0,z])
       await shot('underside',[x,-8,z,x+85,-1,z])
       assert(await ev(()=>cloudbreakQA.save()))
       await p.reload();await start()
       const copy=await ev(()=>{const q=cloudbreakQA;return [q.trip.planet,q.snapshot().expedition.visit?.count,q.ice.save()?.cuts[0][2]]})
       assert.deepEqual(copy,[2,1,86])
      }
     }else if(id===6){
       for(const h of quality==='balanced'?[1.9,20,75,98,150]:[20])await shot('sea'+h,[42,h,1540,120,0,1660])
     }else await shot('land'+id,[42,130,162,42,0,62])
   }
  }
  await p.close()
 }
 assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
