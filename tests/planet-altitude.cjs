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
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:180000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')



 const until=async()=>page.waitForFunction(()=>window.cloudbreakQA&&cloudbreakQA.state().renderCount>1,null,{timeout:120000})
 const capture=async(id,phase)=>{
   await page.waitForTimeout(850)
   await page.screenshot({path:out+'/climb-'+id+'-'+phase+'.jpg',quality:87,timeout:60000})
 }
 for(let id=0;id<7;id++){
   const climb=await qa(id=>{
     const q=cloudbreakQA,t=q.trip,s=t.state
     if(!id)t.board()
     else t.travel(id)
     const x=28640,z=-17100
     const floor=Math.max(q.bed(x,z),q.tideWater(x,z))
     t.ship.set(x,floor+25,z)
     Object.assign(s,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
     s.sky.shipBay=false;s.sea.afloat=false
     const keys=new Set()
     t.look(0,-1.56)
     t.key('KeyF')
     let n=0,last=t.ship.y,maxDelta=0
     while(t.ship.y<240000&&n++<6500){
       t.step(.04,keys)
       const d=t.ship.y-last
       if(d<0||d>82)throw Error('ascent step '+d)
       maxDelta=Math.max(maxDelta,d);last=t.ship.y
     }
     t.key('KeyF')
     t.look(0,3.12)
     for(let i=0;i<60;i++)t.step(.04,keys)
     return {id:t.planet,at:t.ship.toArray(),seconds:n*.04,maxDelta,issue:q.checkpointIssue(q.snapshot()),mode:s.flight}
   },id)
   console.log('ceiling',JSON.stringify(climb))
   assert.ok(climb.id===id&&climb.at[1]===240000&&climb.mode==='hover'&&!climb.issue)
   if(id===0||id===6){
     assert.ok(await qa(()=>cloudbreakQA.save()))
     await page.reload({timeout:120000});await ready();await page.click('#play');await until()
     const again=await qa(()=>{const t=cloudbreakQA.trip;return [t.planet,t.ship.y,t.state.flight]})
     console.log('cold orbit',again)
     assert.deepEqual(again,[id,240000,'hover'])
   }
   await capture(id,'orbit')
   for(const target of [18000,5200,1600,750]){
     const result=await qa(target=>{
       const q=cloudbreakQA,t=q.trip,s=t.state,keys=new Set()
       t.look(s.view-Math.PI,s.pitch+1.553)
       t.key('KeyF')
       let n=0,last=t.ship.y,maxDelta=0
       while(t.ship.y>target&&n++<6500){
         t.step(.04,keys)
         const d=last-t.ship.y
         if(d<0||d>82)throw Error('descent step '+d)
         maxDelta=Math.max(maxDelta,d);last=t.ship.y
       }
       t.key('KeyF')
       t.look(0,s.pitch+.72)
       for(let j=0;j<65;j++)t.step(.04,keys)
       return {at:t.ship.toArray(),mode:s.flight,maxDelta}
     },target)
     assert.ok(result.at[1]<=target&&target-result.at[1]<83&&result.mode==='hover',JSON.stringify(result))
     if(target!==750)await capture(id,target)
   }
   const landing=await qa(async()=>{
     const q=cloudbreakQA,t=q.trip,s=t.state
     t.key('KeyL')
     for(let i=0;i<1300&&s.flight!=='park';i++)t.step(.04,new Set())
     return {id:t.planet,mode:s.flight,at:t.ship.toArray(),wet:s.sea.afloat,issue:q.checkpointIssue(q.snapshot()),saved:await q.saves.save(q.snapshot())}
   })
   console.log('touchdown',JSON.stringify(landing))
   assert.ok(landing.id===id&&landing.mode==='park'&&!landing.issue&&landing.saved)
   await capture(id,'surface')
 }

 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
