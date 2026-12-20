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


 const reload=async()=>{await page.reload();await ready();await page.click('#play')}
 const setup=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,f=q.carrierDeck,a=s.sky
   const original=f.snapshot()
   Object.assign(s.reserve,{bay:false,wet:false,place:0,hull:original})
   f.restore({position:[42,18000,-1606],yaw:0,ramp:false})
   Object.assign(a,{fortBay:true,fortPlace:0,floating:false,shipPlace:0,shipBay:false})
   s.cargo=[0,4,8];s.gallery=[11];s.dock=-1;s.sea.afloat=false
   s.sea.craft.forEach((v,i)=>{v.place=i===2?0:-1;v.x=100+i})
   s.reserve.machines.forEach((v,i)=>{v.x=200+i})
   Object.assign(s.carrier,{stowed:true,slot:4,rider:-1})
   q.syncBay()
   t.board();t.ship.set(42,18145,62);s.flight='hover'
   t.key('KeyT');t.key('Digit3')
   for(let i=0;i<40;i++)t.step(.025,new Set())
   const solo=[t.planet,a.meridian,a.fortPlace,s.reserve.place]
   t.key('KeyT');t.key('KeyM')
   t.step(.05,new Set())
   const issue=q.checkpointIssue(q.snapshot()),saved=await q.saves.save(q.snapshot())
   return {solo,issue,saved,follow:a.follow,locations:[a.fortPlace,s.reserve.place,a.meridian]}
 })
 console.log('solo + summon',setup)
 assert.deepEqual(setup.solo,[2,0,0,0]);assert.ok(setup.saved&&setup.follow>0)
 assert.deepEqual(setup.locations,[2,0,2])
 await reload()
 const jump=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,a=s.sky
   const tick=n=>{for(let i=0;i<n;i++)t.step(.025,new Set())}
   const resumed=a.follow
   tick(180)
   t.key('KeyT');t.key('KeyF');t.key('Digit6');tick(190)
   const group=[t.planet,a.meridian,a.fortPlace,s.reserve.place,a.shipPlace]
   t.key('KeyT');t.key('KeyF');t.key('Digit3');tick(190)
   const f=q.carrierDeck
   s.ride='';s.flight='park';s.dock=1;t.ship.copy(f.pad(1).point)
   a.piloting=true;t.ark.reset()
   t.ark.key('Space');tick(320)
   const launch=[a.flying,a.fortBay,f.root.position.y]
   t.ark.key('KeyL');tick(700)
   const clear=f.root.position.z
   t.ark.key('KeyL');tick(900)
   const returned=a.fortBay
   t.ark.key('KeyE')
   return {resumed,group,launch,clear,returned,body:f.snapshot().position,issue:q.checkpointIssue(q.snapshot()),saved:await q.saves.save(q.snapshot())}
 })
 console.log('carrier',jump)
 assert.deepEqual(jump.group,[5,5,5,0,5])
 assert.ok(jump.resumed>0&&jump.saved&&jump.launch[0]&&!jump.launch[1]&&jump.launch[2]>18024&&Math.abs(jump.clear+1214)<1&&jump.returned)
 const pass=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   const v=s.reserve.atvs[0],old={...v}
   Object.assign(v,{attached:true,position:[26.4*.84,10,-6]})
   t.transferCrew()
   const blocked=!s.bravo&&t.planet===2
   Object.assign(v,old)
   t.transferCrew()
   const invalid=structuredClone(q.snapshot())
   invalid.expedition.sea.craft[0].place=-1
   const extra=q.checkpointIssue(invalid)
   const issue=q.checkpointIssue(q.snapshot())
   return {blocked,extra,place:t.planet,bravo:s.bravo,stowed:s.reserve.stowed,machines:s.reserve.machines.map(v=>v.place),issue,saved:await q.saves.save(q.snapshot())}
 })
 console.log('Alpha to Bravo',pass)
 assert.ok(pass.blocked&&pass.extra&&pass.place===0&&pass.bravo&&pass.stowed===4&&pass.saved)
 assert.deepEqual(pass.machines,[-1,-1])
 await reload()
 for(let i=0;i<3;i++){
  const back=await qa(async i=>{
    const q=cloudbreakQA,t=q.trip,s=t.state
    if(i)t.transferCrew()
    t.transferCrew()
    return {bravo:s.bravo,place:t.planet,dock:s.dock,slot:s.carrier.slot,stowed:s.carrier.stowed,ride:s.ride,atvs:q.snapshot().vehicles.length+s.reserve.atvs.length,heavy:s.sea.craft.map(v=>v.place),ids:[...s.sea.craft,...s.reserve.machines].map(v=>v.x),cargo:s.cargo,gallery:s.gallery,issue:q.checkpointIssue(q.snapshot()),saved:await q.saves.save(q.snapshot())}
  },i)
  console.log('return',i,back)
  assert.ok(!back.bravo&&back.place===2&&back.dock===1&&back.slot===4&&back.stowed&&!back.ride&&back.atvs===9&&back.saved)
  assert.deepEqual(back.ids,[100,101,102,103,200,201])
  assert.deepEqual(back.heavy,[-1,-1,0,-1])
  assert.deepEqual(back.cargo,[0,4,8]);assert.deepEqual(back.gallery,[11])
 }
 await reload()
 assert.deepEqual(await qa(()=>{const s=cloudbreakQA.trip.state;return [s.bravo,s.sky.fortPlace,s.reserve.place,s.dock,s.carrier.slot,s.carrier.stowed]}),[false,2,0,1,4,true])
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
