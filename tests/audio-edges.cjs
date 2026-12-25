// Failure and cancellation tests. AudioContext is the game's own context, with no OS volume changes.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const folder=path.resolve(process.env.WWQA||'planning/phase-7/evidence')
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({viewport:{width:960,height:600}}),errors=[]
  const ev=(f,v)=>p.evaluate(f,v),get=()=>ev(()=>cloudbreakQA.audioReport()),key=k=>p.keyboard.press(k),wait=n=>p.waitForTimeout(n)
  const until=f=>p.waitForFunction(f,null,{timeout:90000})
  p.on('pageerror',e=>errors.push(e.message))
  const route=[]
  await p.addInitScript(()=>{
   const set=Storage.prototype.setItem
   Storage.prototype.setItem=function(k,v){
    if(k==='gelatin-mix-v1'){
      window.blockedMix=true
      throw new DOMException('storage disabled','QuotaExceededError')
    }
    return set.call(this,k,v)
   }
  })
  await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=webgl')
  await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  assert.equal((await get()).voices,0)
  await p.click('#play')
  await wait(1100)
  await ev(()=>{const q=cloudbreakQA;q.relocateFortress(660,196);q.aim(0,.73)})
  await wait(850)
  await p.mouse.down();await wait(620);await p.mouse.up()
  // At partial charge the 26 km miss can take up to 127 simulation
  // seconds. Wait for actual expiry even on a fast renderer.
  await p.waitForFunction(()=>!cloudbreakQA.orbs.report().flight.length,null,{timeout:180000})
  const miss=await get()
  assert.equal(miss.events.filter(v=>v.key==='fortorb').length,1)
  assert(!miss.events.some(v=>['blast','debris','splash','earthhit','vaporhit'].includes(v.key)))
  route.push({scene:'miss',miss})
  await p.mouse.down();await wait(260);await key('Escape');await p.mouse.up();await wait(650)
  const cancelled=await get()
  assert.equal(cancelled.events.filter(v=>v.key==='fortorb').length,1)
  assert.equal(cancelled.voices,0)
  route.push({scene:'cancel',cancelled})
  await p.click('#mixer summary')
  await p.focus('#mix-music');await key('Home')
  assert.equal((await get()).levels.music,0)
  assert.equal(await ev(()=>window.blockedMix),true)
  await p.click('#reset-mix')
  assert.equal((await get()).levels.music,.65)
  await p.click('#resume')
  await ev(()=>{const q=cloudbreakQA;q.jumpTo(4,4.2,77);q.trip.state.ride='train'})
  await wait(350);await key('m')
  assert.equal(await ev(()=>cloudbreakQA.trip.menu),'rail')
  await key('m')
  assert.equal((await get()).volume,.4)
  await ev(()=>{const t=cloudbreakQA.trip;t.key('KeyY');t.state.flight='hover';t.ship.y=1650})
  await wait(300)
  await key('t')
  assert.equal(await ev(()=>cloudbreakQA.trip.menu),'space')
  await key('1');await wait(500)
  assert(!(await get()).events.some(v=>v.key==='warp'))
  await ev(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))})
  await wait(800)
  assert.equal((await get()).voices,0)
  await ev(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
  assert(await ev(()=>cloudbreakQA.state().paused))
  await p.click('#resume');await wait(1600)
  const resumed=await get()
  assert.equal(resumed.volume,.4);assert(resumed.voices>0)
  assert.equal(new Set(resumed.loops).size,resumed.loops.length)
  route.push({scene:'resume',resumed})
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(folder,'audio-edges.json'),JSON.stringify(route,null,1))
  console.log('PASS miss, cancelled charge, blocked mixer storage, rail and orbit shortcuts, current planet, hidden, resume')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
