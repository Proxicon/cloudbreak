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

 await qa(()=>{const t=cloudbreakQA.trip;t.board();Object.assign(t.state,{dock:-1,flight:'hover'});for(const id of [1,2,3,4,5,6,0])t.travel(id)})
 const before=await qa(async()=>{const q=cloudbreakQA,t=q.trip;const old=t.state.sea.worlds[1].ground.seed
   const blockedHome=!(await t.regenerate(0))
   t.state.charges.push({place:1,x:31000,y:98765,z:28000,speed:28,deep:true,water:-10000})
   const blockedCharge=!(await t.regenerate(1))
   t.state.charges.pop()
   const write=q.saves.save
   let interrupted=false
   try{
    q.saves.save=async snap=>{if(!snap.expedition.sea.worlds[1]){interrupted=true;return false}return write(snap)}
    const failed=!(await t.regenerate(1))
    const retained=t.state.sea.worlds[1].ground.seed===old&&(await q.saves.load()).expedition.sea.worlds[1].ground.seed===old
    return {blockedHome,blockedCharge,interrupted,failed,retained}
   }finally{q.saves.save=write}
 })
 console.log('guards',before)
 assert.ok(Object.values(before).every(Boolean))
 for(let id=1;id<=6;id++){
   const rec=await qa(async id=>{
    const q=cloudbreakQA,t=q.trip,seed=t.state.sea.worlds[id].ground.seed
    const rest=()=>Object.entries(t.state.sea.worlds).filter(([i])=>Number(i)!==id).map(([i,v])=>[i,v.ground.seed])
    const others=JSON.stringify(rest())
    Object.assign(t.state.sea.craft[2],{place:id,x:1004,y:154,z:1208})
    const ok=await t.regenerate(id),copy=await q.saves.previous()
    const parked=t.state.sea.craft[2].place,removed=!t.state.sea.worlds[id]
    const verified=copy?.expedition.sea.worlds[id].ground.seed===seed
    t.travel(id)
    const fresh=t.state.visit?.seed!==seed
    t.travel(0)
    const same=others===JSON.stringify(rest())
    return {id,ok,parked,removed,verified,fresh,same}
   },id)
   console.log(rec)
   assert.ok(rec.ok&&!rec.parked&&rec.removed&&rec.fresh&&rec.verified&&rec.same)
 }
 const committed=await qa(async()=>{
   const q=cloudbreakQA,current=await q.saves.load()
   return [q.trip.planet,q.checkpointIssue(q.snapshot()),current.expedition.visit?.seed??0,Object.keys(current.expedition.sea.worlds)]
 })
 console.log('committed',committed)
 assert.deepEqual(committed,[0,'',0,['1','2','3','4','5','6']])
 await page.reload();await ready()
 const count=await qa(()=>Object.keys(cloudbreakQA.trip.state.sea.worlds).length)
 console.log('planets stored after reload',count)
 assert.equal(count,6);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
