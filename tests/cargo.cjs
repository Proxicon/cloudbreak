process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:960,height:620}}),errors=[]
 p.on('pageerror',e=>{errors.push(e);console.log(e)})
 const wait=ms=>p.waitForTimeout(ms),key=k=>p.keyboard.press(k),ev=(fn,a)=>p.evaluate(fn,a)
 const until=(fn,t=30000)=>p.waitForFunction(fn,null,{timeout:t})
 const tab=async n=>{await key('Tab');await key(''+n);await wait(200)}
 const reload=async()=>{assert(await ev(()=>cloudbreakQA.save()));await p.reload();await start()}
 async function start(){await until(()=>window.cloudbreakQA,70000);await p.click('#play');await wait(500)}
 const warp=async dest=>{await ev(dest=>{const q=cloudbreakQA,t=q.trip;t.state.flight='hover';t.ship.y=1650;t.key('KeyT');t.key('Digit'+(dest+1));if(t.planet!==dest)throw Error('warp')},dest);await wait(220)}
 try{
  await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=compat')
  await start()
  console.log(await ev(()=>[document.querySelector('script[src]').src,cloudbreakQA.state().backend]))
  await ev(()=>{const s=cloudbreakQA.trip.state;Object.assign(s.carrier,{slot:0,stowed:true});s.cargo=[0,3,6]})
  await tab(1);await key('x');await wait(200)
  assert.equal(await ev(()=>cloudbreakQA.trip.state.sea.craft[0].place),-2)
  await tab(1);await until(()=>cloudbreakQA.trip.state.sea.craft[0].place===-1)
  await warp(6);await reload()
  assert.deepEqual(await ev(()=>{const s=cloudbreakQA.trip.state;return [s.carrier.slot,s.carrier.stowed,s.cargo.length,s.sea.craft[0].place]}),[0,true,3,-1])
  console.log('Cancel, assigned ATV, cutter and 3 treasures after warp and real reload PASS')
  await tab(6);await key('h');await p.locator('[data-command="board0"]').click();await until(()=>cloudbreakQA.trip.state.sea.pilot===0)
  await key('p');await until(()=>!cloudbreakQA.ocean.phase);await tab(7);await key('l');await until(()=>cloudbreakQA.trip.state.flight==='park')
  await key('e');await wait(250);await key('v');await until(()=>cloudbreakQA.state().mode==='atv')
  await key('p');await until(()=>!cloudbreakQA.ocean.phase);await key('y')
  const old=await ev(()=>cloudbreakQA.trip.state.visit.seed)
  await warp(0)
  assert.deepEqual(await ev(()=>{const s=cloudbreakQA.trip.state;return [s.carrier.slot,s.sea.atvs[0],s.sea.craft[0].place,s.sea.worlds[6].ground.seed]}),[-1,6,6,old])
  console.log('ATV Park Here + cutter anchor after departure PASS')
  await ev(()=>Object.assign(cloudbreakQA.trip.state.carrier,{slot:1,stowed:true}))
  await tab(2);await key('c')
  // The Home return starts at 18,145 m. At 110 m/s the ship cannot reach
  // the lock in a 30-second wall timeout. Run the actual approach in fixed
  // increments as in transit-save74, then watch the handover at normal speed.
  const descent=await ev(()=>{
    const {trip,ocean}=cloudbreakQA,keys=new Set()
    const start=trip.ship.y
    let ticks=0
    while(ocean.phase==='approach'&&trip.ship.y>500&&ticks<5000){
      ocean.step(.04,keys)
      ticks++
    }
    return {start,ticks,end:trip.ship.y,pilot:trip.state.sea.pilot}
  })
  console.log('Return from orbit',descent)
  assert.equal(descent.pilot,1)
  assert.ok(descent.start>18000&&descent.end<=500&&descent.ticks<5000)
  await until(()=>cloudbreakQA.trip.state.sea.craft[1].place===-1)
  await warp(6);await reload()
  assert.deepEqual(await ev(()=>{const s=cloudbreakQA.trip.state;return [s.carrier.slot,s.sea.atvs[0],s.sea.craft[0].place,s.sea.craft[1].place,s.visit.seed]}),[1,6,6,-1,old])
  console.log('Second assigned ATV + sub, first ATV + boat still parked PASS')
  await warp(0)
  await ev(()=>cloudbreakQA.reset(2841))
  await tab(1);await until(()=>cloudbreakQA.trip.state.sea.craft[0].place===-1)
  await tab(5);await key('h');await p.locator('[data-command="board0"]').click();await until(()=>cloudbreakQA.trip.state.sea.pilot===0);await key('e')
  await until(()=>cloudbreakQA.trip.state.sea.hydro.lock.phase===4)
  await reload();await key('i');await wait(700)
  assert(await ev(()=>{const s=cloudbreakQA.trip.state.sea;return s.pilot===0&&s.hydro.lock.pilot===-1&&s.craft[0].z < -2100&&s.hydro.repair>0}))
  console.log('Restored lock during descent and evacuated on breach PASS')
  await p.screenshot({path:process.env.WWQA+'/breach.jpg'})
  await key('p');await until(()=>!cloudbreakQA.ocean.phase);await tab(4)
  await key('c');await until(()=>cloudbreakQA.trip.state.sea.craft[3].place===-1)
  await key('y');await tab(9);await wait(200)
  assert(await ev(()=>cloudbreakQA.save()))
  console.log('Deck suit pickup and save PASS')
  assert.deepEqual(errors,[])
 }catch(e){
  console.log(await ev(()=>{const q=cloudbreakQA,t=q.trip;return [q.state().at,q.state().mode,t.planet,t.state.sea.pilot,t.state.carrier,t.state.sea.craft,document.querySelector('#notice').textContent]}))
  throw e
 }finally{await b.close()}
})()
