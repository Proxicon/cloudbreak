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




 const tick=n=>qa(n=>{const t=cloudbreakQA.trip;for(let i=0;i<n;i++)t.step(.04,new Set())},n)
 const save=async()=>assert.ok(await qa(()=>cloudbreakQA.saves.save(cloudbreakQA.snapshot())))
 const reload=async()=>{await page.reload();await ready();await page.click('#play')}
 const get=()=>qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,a=s.sky
   return {at:a.anchor,follow:a.follow,eta:a.reserveETA,other:s.reserve.place,aboard:s.reserve.bay,loc:s.reserve.hull.position,ship:a.shipPlace,shipBay:a.shipBay,issue:q.checkpointIssue(q.snapshot())}
 })
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   t.board();s.flight='hover';s.dock=-1;s.sky.shipBay=false
   t.ship.set(40800,18100,22000);t.step(.04,new Set())
   t.key('KeyT');t.key('KeyM')
 })
 const start=await get();console.log('summon',start);assert.ok(start.follow>0&&start.at[0]>40000)
 await save();await reload();await tick(100)
 const arrived=await get();console.log('arrival',arrived)
 assert.deepEqual(arrived.at,start.at);assert.equal(arrived.follow,0)
 assert.deepEqual(arrived.loc,[start.at[0]+300,18000,start.at[1]+174])
 await qa(()=>cloudbreakQA.trip.key('KeyM'))
 await tick(550);assert.ok((await get()).shipBay)
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   s.ride='';s.sky.level=2;s.reserve.bay=false;s.reserve.hull.position=[1000,400,900]
   s.reserve.atvs.forEach(v=>v.place=0)
   q.jumpTo(s.sky.anchor[0]+116,18096,s.sky.anchor[1]+233)
   t.ark.key('Digit2')
 })
 const call=await get();console.log('call',call);assert.ok(call.eta>0)
 await qa(()=>cloudbreakQA.trip.ark.key('KeyX'));assert.equal((await get()).eta,0)
 await qa(()=>cloudbreakQA.trip.ark.key('Digit2'));await save();await reload();await tick(260)
 const done=await get();console.log('recall',done);assert.ok(done.aboard&&!done.issue);assert.deepEqual(done.loc,arrived.loc)
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   s.sky.level=0;s.sky.shipBay=false;t.board();s.flight='hover'
   t.travel(6);t.travel(0);s.ride='';s.dock=-1;s.flight='park';s.sky.shipPlace=6
   s.sea.afloat=true;t.ship.set(500,.6,700)
   q.jumpTo(60,40,40)
 })
 const evacuated=await qa(()=>cloudbreakQA.trip.regenerate(6))
 const result=await get();console.log('evacuated',evacuated,result)
 assert.ok(evacuated&&result.shipBay&&!result.ship&&!result.issue)
 await reload();assert.ok((await get()).shipBay)
 await qa(()=>{
   const t=cloudbreakQA.trip;t.board();t.state.sky.shipBay=false;t.state.flight='hover'
   t.ship.set(24000,5200,22000);t.state.pitch=-1.42;t.step(.04,new Set());t.drop()
 })
 await page.waitForTimeout(800)
 const pin=await page.locator('#impact-pin').innerText();console.log('predicted',pin)
 assert.match(pin,/Impact/);await page.screenshot({path:out+'/impact-pin.jpg'})
 await tick(480);assert.equal(await qa(()=>cloudbreakQA.trip.state.charges.length),0)
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
