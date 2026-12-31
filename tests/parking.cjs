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


 const guards=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip
   t.board();t.state.dock=-1;t.state.flight='hover'
   t.travel(1);t.travel(0)
   const s=t.state,n=s.sea.worlds[1].ground.seed,spare=s.reserve
   const parked=s.sea.craft[2]
   Object.assign(parked,{x:600,y:10,z:400,place:1})
   const modules=Array.from({length:300},(_,i)=>({k:0,x:(i%20)*26-250,z:Math.floor(i/20)*28+227,y:2,r:0,hp:100,open:false}))
   q.habitat.restore(modules)
   const failed=!await t.regenerate(1)&&s.sea.worlds[1].ground.seed===n&&parked.place===1
   q.habitat.restore([])
   Object.assign(spare,{bay:false,place:1,dock:0})
   spare.hull={position:[0,80,300],yaw:1.5,deck:16,ramp:true}
   spare.atvs.forEach(a=>a.place=1)
   Object.assign(s.sky,{shipPlace:1,shipBay:false})
   s.flight='park';s.ride=''
   Object.assign(s.sea.craft[1],{x:342,y:18022,z:-1606,place:0})
   const blocked=!await t.regenerate(1)&&s.reserve.place===1&&s.sky.shipPlace===1&&s.sea.worlds[1].ground.seed===n
   Object.assign(s.sea.craft[1],{x:1000,y:0,z:5700,place:0})
   const issue=q.checkpointIssue(q.snapshot()),success=await t.regenerate(1)
   const now=t.state
   return {failed,blocked,success,issue,place:now.reserve.place,park:now.reserve.hull.position,dock:now.reserve.dock,ship:t.ship.toArray(),sky:now.sky.shipPlace,kept:(await q.saves.previous())?.expedition.sea.worlds[1].ground.seed===n}
 })
 console.log('recovery',guards)
 assert.ok(guards.failed&&guards.blocked&&guards.success&&guards.kept&&!guards.place&&!guards.sky&&guards.dock===0)
 assert.deepEqual(guards.park,[342,18000,-1606])
 assert.deepEqual(guards.ship,[342+27*.84,18016,-1572])
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
