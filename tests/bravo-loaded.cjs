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



 const key=k=>page.keyboard.press(k),wait=fn=>page.waitForFunction(fn,null,{timeout:120000})
 const reload=async()=>{assert.ok(await qa(()=>cloudbreakQA.save()));await page.reload();await ready();await page.click('#play')}
 const transfer=async()=>{await key('Tab');await key('f')}
 const info=async label=>{
   const v=await qa(()=>{
     const q=cloudbreakQA,t=q.trip,s=t.state,a=s.sky,c=s.carrier,r=s.reserve,snap=q.snapshot()
     return {mode:q.state().mode,planet:t.planet,bravo:s.bravo,carrier:[a.meridian,a.fortPlace,r.place,a.shipPlace],
       load:[c.stowed,c.slot,r.stowed??null],atvs:[...s.sea.atvs,...r.atvs.map(v=>v.place)],heavy:[...s.sea.craft,...r.machines].map(v=>v.place),
       cargo:s.cargo,gallery:s.gallery,issue:q.checkpointIssue(snap),notice:document.querySelector('#notice').textContent}
   })
   console.log(label,JSON.stringify(v))
   assert.ok(!v.issue)
   assert.equal(v.atvs.length,9)
   assert.equal(v.heavy.length,6)
   assert.deepEqual(v.cargo,[0,3,8])
   assert.deepEqual(v.gallery,[11])
   return v
 }
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   s.ride='';s.dock=-1
   s.cargo=[0,3,8];s.gallery=[11]
   const pos=t.ship.clone().set(342,18000,-1606)
   const loose=s.reserve.atvs[0]
   Object.assign(loose,{position:pos.toArray(),place:0,attached:false})
   if(!t.ark.busy(pos,70))throw Error('Reserve ATV missed')
   loose.place=2
   if(t.ark.busy(pos,70))throw Error('ATV on wrong planet')
   Object.assign(loose,{position:q.atvs[3].start.toArray(),place:0,attached:true})
   const machine=s.reserve.machines[0]
   Object.assign(machine,{x:342,y:18001,z:-1606,place:0})
   if(!t.ark.busy(pos,70))throw Error('Reserve machine missed')
   machine.place=-2
   const other=s.sea.craft[2],was={...other}
   Object.assign(other,{x:342,y:18001,z:-1606,place:0})
   if(!t.ark.busy(pos,70))throw Error('Active machine missed')
   Object.assign(other,was)
 })
 await transfer()
 assert.ok((await info('crew to Bravo')).bravo)
 const carried=await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   for(const i of [0,1,3])s.sea.craft[i].place=-1
   Object.assign(s.carrier,{slot:5,stowed:true,rider:-1})
   t.board();t.ship.set(342,18145,-900);s.flight='hover';s.dock=-1;s.sky.shipBay=false
   q.syncBay()
   t.key('KeyT');t.key('KeyF');t.key('Digit7')
   for(let j=0;j<180;j++)t.step(.025,new Set())
   return t.planet
 })
 assert.equal(carried,6)
 await reload()
 const jump=await info('loaded jump')
 assert.deepEqual(jump.carrier,[6,6,0,6]);assert.deepEqual(jump.load,[true,5,null])
 assert.deepEqual(jump.heavy,[-1,-1,0,-1,-2,-2])
 await key('Tab');await key('7');await key('l')
 await wait(()=>cloudbreakQA.trip.state.flight==='park')
 await key('e');await key('v')
 await wait(()=>cloudbreakQA.state().mode==='atv')
 const unloaded=await info('drive out')
 assert.equal(unloaded.atvs[5],6)
 assert.ok(await qa(()=>cloudbreakQA.atvs[5].root.visible))
 await reload()
 assert.equal((await info('reload on ATV')).mode,'atv')
 await key('p')
 await wait(()=>cloudbreakQA.state().mode==='explore')
 await transfer()
 const away=await info('return to Alpha')
 assert.ok(!away.bravo&&away.planet===0&&away.atvs[8]===6)
 await reload()
 await transfer()
 const back=await info('return to Bravo')
 assert.ok(back.bravo&&back.planet===6&&back.atvs[5]===6)
 assert.deepEqual(back.heavy,jump.heavy)
 assert.deepEqual(back.load,[false,-1,null])

 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
