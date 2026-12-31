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
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:35000}).catch(async e=>{console.log((await page.locator('body').innerText()).slice(-600));throw e})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')
 const capture=async name=>{
 await page.waitForTimeout(1300)
 console.log(name,await qa(()=>{const s=cloudbreakQA.state();return [s.at,s.camera,s.pacing.graphics,s.quality,s.pacing.fps,document.querySelector('#save-status')?.textContent]}))
 await page.screenshot({path:out+'/'+name+'-'+backend+'-'+quality+'.jpg',quality:86})
 }

 const crew=await qa(async()=>{
  const q=cloudbreakQA,t=q.trip
  const old=q.snapshot().fortress.position
  console.log('before',t.state.ride,t.state.sea.pilot)
  const original={ride:t.state.ride,dock:t.state.dock,slot:t.state.carrier.slot,active:q.state().mode,pilot:t.state.sea.pilot,machines:t.state.sea.craft.map(v=>v.place)}
  if(t.state.ride==='ship'){t.state.ride='';t.state.dock=-1}
  t.transferCrew()
  const active=q.snapshot()
  const ok=await q.saves.save(active)
  t.transferCrew()
  const home=q.snapshot()
  return {original,old,ok,bravo:active.fortress.position,again:home.fortress.position,issue:q.checkpointIssue(home)}
 })
 console.log('crew',crew);assert.ok(crew.ok&&crew.bravo[1]===18000);assert.ok(Math.hypot(...crew.old.map((n,i)=>n-crew.again[i]))<.01)
 const data=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,tick=n=>{for(let i=0;i<n;i++)t.step(.05,new Set())}
   t.board();Object.assign(t.state,{flight:'hover',dock:-1,deep:true})
   const x=48316,z=32000,h=q.bed(x,z)
   t.ship.set(x,47500,z);tick(1);t.drop()
   const saved=await q.saves.save(q.snapshot())
   return {saved,h,count:t.state.charges.length}
 })
 console.log(data);assert.ok(data.saved&&data.count===1)
 await page.reload();await ready();await page.click('#play')
 const journey=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip
   const count=t.state.charges.length
   t.travel(6)
   const seeds=[]
   for(const k of [6,1,2,3,4,5,6]){
     if(t.planet!==k)t.travel(k)
     seeds.push([k,t.planet,t.state.visit?.seed])
   }
   const awaySave=await q.saves.save(q.snapshot())
   for(let i=0;i<800;i++)t.step(.1,new Set())
   const n=t.state.charges.length
   t.travel(0)
   const x=48316,z=32000
   const depth=q.bed(x,z)
   const v=t.ship.clone().set(48002,0,32002),y=Math.floor(q.bed(v.x,v.z)/4)*4-12
   v.y=y+1
   const cut=q.excavate(v,t.ship.clone().set(1,0,0),false)
   const floor=q.caves.floor(v.x,v.z,v.y),roof=q.caves.roof(v.x,v.y,v.z)
   const mods=[0,2,1,1,1,4].map((k,i)=>({x:48000,y:12,z:32004,k,r:Math.max(0,i-2),hp:100,open:false}))
   q.habitat.restore(mods)
   const dry=()=>q.habitat.dry(48000,13,32004)
   const initial=dry()
   q.habitat.use(v.set(48005,12,32004),()=>{})
   const leak=dry()
   q.habitat.use(v,()=>{})
   const repaired=dry()
   return {count,seeds,awaySave,n,depth,cut,floor,roof,y,initial,leak,repaired,issue:q.checkpointIssue(q.snapshot()),save:await q.saves.save(q.snapshot())}
 })
 console.log(journey)
 assert.ok(journey.seeds.every(([a,b])=>a===b)&&journey.seeds[0][2]===journey.seeds.at(-1)[2])
 assert.ok(journey.awaySave&&journey.save&&journey.count===1&&!journey.n&&data.h-journey.depth>159)
 assert.ok(journey.cut&&journey.floor===journey.y&&journey.roof===journey.y+4)
 assert.ok(journey.initial&&!journey.leak&&journey.repaired)
 await page.reload();await ready();await page.click('#play')
 assert.deepEqual(await qa(()=>[cloudbreakQA.habitat.save().length,cloudbreakQA.caves.save().length>0,cloudbreakQA.trip.state.charges.length]),[6,true,0])
 const result=await qa(async()=>{
  const q=cloudbreakQA,t=q.trip
  const guard=await t.regenerate(0)
  const previous=t.state.sea.worlds[1].ground.seed
  Object.assign(t.state.sea.craft[2],{place:1,x:250,y:100,z:230})
  const changed=await t.regenerate(1)
  const backup=await q.saves.previous()
  const parked=t.state.sea.craft[2].place
  const removed=!t.state.sea.worlds[1]
  t.travel(1)
  return {guard,previous,changed,backup:backup?.expedition.sea.worlds[1].ground.seed,parked,removed,next:t.state.visit?.seed}
 })
 console.log('regeneration',result)
 assert.ok(!result.guard&&result.changed&&result.backup===result.previous&&!result.parked&&result.removed&&result.next!==result.previous)
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
