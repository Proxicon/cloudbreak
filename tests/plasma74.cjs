// Live effects and seats, in an isolated Edge context. No input through an installed profile.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=process.env.WWQA||'planning/phase-7/7.4/evidence'
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[]
 const p=await b.newPage({viewport:{width:1280,height:720}})
 const ev=(fn,a)=>p.evaluate(fn,a),key=k=>p.keyboard.press(k),wait=n=>p.waitForTimeout(n)
 const until=(fn,t=12000)=>p.waitForFunction(fn,null,{timeout:t})
 const snap=async n=>p.screenshot({path:path.join(out,n+'.jpg'),quality:92})
 const right={button:'right'},down=()=>p.mouse.down(),up=()=>p.mouse.up()
 const get=()=>ev(()=>cloudbreakQA.orbs.report())
 const count=async()=> (await get()).launches
 const audio=()=>ev(()=>{const a=cloudbreakQA.audioReport();return {peak:a.peak,events:a.events.map(e=>e.key),failed:a.failed,loops:a.loops}})
 const reset=()=>ev(()=>cloudbreakQA.orbs.clear())
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 try{
  await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.goto(process.env.GAME+'?qa')
  await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,90000)
  await p.click('#play');await wait(600);await p.mouse.move(550,310)
  console.log(await ev(()=>[document.querySelector('script[src]').src,cloudbreakQA.state().pacing.graphics]))
  await ev(()=>{const q=cloudbreakQA;q.reset(2841);q.relocateFortress(660,196);q.aim(0,.53);q.setTime(19)})
  await wait(740)
  for(let i=0;i<2;i++){
   const n=await count()
   await p.mouse.down(right);await down();await p.mouse.move(566,302);await p.mouse.up(right)
   await until(()=>cloudbreakQA.chargeState()>2.12)
   assert.equal(await count(),n)
   const s=await audio()
   assert(s.loops.includes('whine'))
   await snap('charging-'+i)
   await up();await wait(185);assert.equal(await count(),n+1)
   assert.equal((await get()).flight.filter(o=>o.age<1.9).length,1);await snap('amber-'+i)
   await wait(210);assert(!(await audio()).loops.includes('whine'))
   await down();await wait(245);await up();assert.equal(await count(),n+2)
   await down();await wait(120);await p.mouse.wheel(0,100);await wait(200);await up();assert.equal(await count(),n+2)
   console.log('Manual mode',i,'long and early release, right release, cancel by selection PASS')
  }
  await reset();let n=await count();await down();await wait(235)
  assert.equal((await get()).flight.length,2)
  await p.mouse.down(right);await wait(1800);await up();await p.mouse.move(612,337);await p.mouse.up(right)
  assert(await count()>=n+2);n=await count();await wait(1040);assert.equal(await count(),n)
  console.log('Twin hold, left release first PASS',n)
  await ev(()=>{const q=cloudbreakQA,t=q.trip;q.park();t.board();t.ship.set(380,390,3100);Object.assign(t.state,{flight:'cruise',dock:-1,view:0,yaw:0,velocity:702,pitch:0});q.setTime(9)})
  await p.keyboard.down('Shift');await p.keyboard.down('w');await reset();await wait(800)
  n=await count();await down();await wait(270)
  const spot=await ev(()=>({flight:cloudbreakQA.orbs.report().flight,ship:cloudbreakQA.trip.ship.toArray(),speed:cloudbreakQA.trip.state.velocity}))
  console.log('Boost',spot)
  assert.equal(spot.flight.length,2);assert(spot.speed>625&&spot.flight.every(o=>o.at[2]<spot.ship[2]-20))
  await snap('emerald');await wait(1520);await up();await p.keyboard.up('Shift');await p.keyboard.up('w')
  const repeats=(await count())-n
  const wings=(await audio()).events.filter(k=>k==='wingorb').length
  assert(repeats>=2);assert.equal(wings,repeats)
  console.log('Boost pair one sound each',wings,'PASS')
  await ev(()=>{const t=cloudbreakQA.trip;t.state.flight='hover';t.state.velocity=0;t.state.pitch=-.28})
  await wait(980);await down();await wait(110);await key('h')
  await until(()=>cloudbreakQA.ocean.open);n=await count();await key('Escape');await wait(1010);await up()
  assert.equal(await count(),n)
  console.log('H cancels held fire PASS')
  await ev(()=>{const q=cloudbreakQA,t=q.trip;q.reset(2841);q.jumpTo(4,4.2,77);Object.assign(t.state,{ride:'train',pitch:.2,weapon:0})})
  await wait(650)
  for(const i of [0,1,2]){
   await reset();if(i)await key('r')
   n=await count();await down();await wait(140);await up()
   const rail=await get();console.log('Rail',i,rail.flight)
   assert.equal(await count(),n+1);assert.equal(rail.flight.length,i===2?2:1);await snap('rail-'+i)
  }
  for(const i of [2,3]){
   await ev(i=>{const q=cloudbreakQA;q.reset(2841);q.setTime(i===2?10:22);q.jumpTo(5,5,77)},i)
   if(i===3)await p.setViewportSize({width:850,height:540})
   await key('Tab');await key(String(i+1));await until(()=>cloudbreakQA.trip.state.sea.pilot>=2)
   await key('k');await p.keyboard.down('Space');await wait(635);await p.keyboard.up('Space')
   await p.keyboard.down('w');await wait(610);await p.keyboard.up('w')
   for(const j of [1,2,3]){
    await key(String(j));await reset();n=await count();await down();await wait(j===3?293:100);await up()
    const state=await ev(()=>({heading:document.querySelector('#sonar').innerText,status:document.querySelector('#cargo-display').innerText,mode:cloudbreakQA.trip.state.sea.mode,orbs:cloudbreakQA.orbs.report().flight.length}))
    assert(state.heading.includes(i===2?'Sol':'Nova'));assert.equal(state.mode,j-1)
    assert.equal(await count(),n+1);if(j===3)assert(state.orbs>=3)
    await snap('pod-'+i+'-'+j);console.log('Titan',i,j,state)
   }
  }
  const final=await audio();console.log('Mixer',final)
  assert(final.peak<=32);assert.deepEqual(final.failed,[]);assert.deepEqual(errors,[])
  console.log('Manual, hold, boost, rail, panoramic Titan seats and tools PASS')
 }catch(e){await snap('failure').catch(()=>{});console.log((await get()).flight,await audio());throw e}
 finally{await b.close()}
})()
