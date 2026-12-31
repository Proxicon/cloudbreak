// Record the bow, cockpit and look controls during actual turns in a clean profile.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=process.env.WWQA||'planning/phase-7/7.4/evidence'
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),p=await b.newPage({viewport:{width:1280,height:720}}),errors=[]
 const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k),wait=n=>p.waitForTimeout(n)
 const until=fn=>p.waitForFunction(fn,null,{timeout:60000})
 p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.goto(process.env.GAME+'?qa')
  await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await p.click('#play');await wait(540)
  await ev(()=>{
   const q=cloudbreakQA,t=q.trip;q.reset(2841);t.board()
   t.state.sea.craft[0].place=-1;t.state.flight='hover';t.state.dock=-1;t.ship.y=1650;t.key('KeyT');t.key('Digit7')
   t.ship.set(42,41,820)
  })
  await wait(750);await key('h')
  await p.locator('[data-command="board0"]').click({timeout:6000})
  await until(()=>cloudbreakQA.trip.state.sea.pilot===0)
  await p.keyboard.down('w');await p.keyboard.down('Shift');await wait(780)
  for(const name of ['chase','bridge']){
   if(name==='bridge')await key('k')
   await p.mouse.move(600,318);await p.mouse.down({button:'right'})
   await p.mouse.move(600,353,{steps:4})
   const initial=await ev(()=>{const q=cloudbreakQA;return {a:q.trip.state.sea.craft[0].yaw,edits:q.state().world.edits,launches:q.orbs.report().launches}})
   await ev(()=>{
    window.firstOrb=null
    const started=performance.now(),q=cloudbreakQA
    function sample(){
     const orb=q.orbs.report().flight.at(-1),v=q.trip.state.sea.craft[0]
     if(orb)window.firstOrb={p:orb.at,h:[v.x,v.y,v.z],a:v.yaw,s:q.ocean.speed}
     else if(performance.now()-started<1500)requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
   })
   await p.mouse.down()
   await p.mouse.move(680,352,{steps:4})
   const shot=await ev(()=>window.firstOrb)
   assert(shot&&shot.p[1]>.6&&Math.hypot(shot.p[0]-shot.h[0],shot.p[2]-shot.h[2])>=7)
   await p.screenshot({path:path.join(out,name+'-turn.jpg'),quality:91})
   await p.mouse.move(815,361,{steps:15});await wait(740)
   await p.mouse.up();await p.mouse.up({button:'right'});await wait(1200)
   const result=await ev(()=>{const q=cloudbreakQA,r=q.orbs.report();return {a:q.trip.state.sea.craft[0].yaw,edits:q.state().world.edits,hits:r.hits.map(v=>v.wet),launches:r.launches}})
   console.log(name,{initial,shot,result})
   assert(Math.abs(result.a-initial.a)>.24&&shot.s>20)
   assert.equal(initial.edits,result.edits)
   assert(result.launches>initial.launches&&result.hits.length===result.launches&&result.hits.every(Boolean))
  }
  assert.deepEqual(errors,[]);console.log('Moving Anchor, turns, both cameras, water contacts PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
