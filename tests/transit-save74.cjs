// Pause via the same visibility handler the browser calls. Reload from real IndexedDB in a disposable profile.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[]
 try{
  const p=await b.newPage({viewport:{width:1120,height:680}})
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.goto(process.env.GAME+'?qa')
  const ready=async()=>p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await ready()
  for(const phase of ['approach','align','surface','lifting','rise','deploying']){
   await p.click('#play');await p.waitForTimeout(450)
   const pending=await p.evaluate(async phase=>{
    const q=cloudbreakQA,t=q.trip,o=q.ocean
    q.reset(2841);t.board();t.state.flight='hover';t.state.dock=-1;t.ship.y=1650;t.key('KeyT');t.key('Digit7')
    const a=t.state.sea,act=k=>o.action(k,'explore',0)
    a.craft[3].place=-1
    if(phase==='rise'||phase==='deploying'){
     t.ship.set(42,.6,275);t.state.flight='park';a.afloat=true;a.craft[0].place=-1
     act('KeyH');act('board0')
    }else{
     let depth=0
     for(let z=1710;z>=1200;z-=5){
      const y=q.sample(-42,z)
      if(y>=-124)continue
      Object.assign(a.craft[1],{place:6,x:-42,y:y+6,z});depth=-y
      t.ship.set(-42,43,z);break
     }
     if(depth<124)throw Error('Need deep water')
     act('Tab');act('Digit2');act('KeyC')
    }
    for(let i=0;i<1300&&o.phase&&o.phase!==phase;i++)o.step(.04,new Set())
    if(o.phase!==phase)throw Error(phase+' was skipped, got '+o.phase)
    o.step(.01,new Set())
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    if(!q.state().paused||!await q.save())throw Error('Pause or write failed')
    return {ride:t.state.ride,pilot:a.pilot,places:a.craft.map(v=>v.place),planet:t.planet}
   },phase)
   assert.equal(pending.planet,6)
   assert.equal(pending.pilot,phase==='rise'||phase==='deploying'?-1:1)
   await p.reload();await ready()
   const after=await p.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip,a=t.state.sea
    if(q.ocean.phase||q.ocean.open||document.querySelector('#play').textContent!=='Continue playground')throw Error('Incomplete restore')
    return {ride:t.state.ride,pilot:a.pilot,places:a.craft.map(v=>v.place),planet:t.planet}
   })
   assert.deepEqual(after,pending);console.log(phase,after)
  }
  assert.deepEqual(errors,[])
  console.log('All six interrupted stages, pause, write and reload kept ownership and pilot PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
