// Exercise actual keys via an isolated Edge profile. No user save or settings.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[]
 try{
  const p=await b.newPage({viewport:{width:1240,height:718}})
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.goto(process.env.GAME+'?qa')
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await p.click('#play');await p.waitForTimeout(600)
  const arrange=async x=>{
   await p.evaluate(x=>{
    const q=cloudbreakQA,t=q.trip,f=q.carrierDeck
    q.reset(2841);q.park()
    const pad=f.pad(0)
    Object.assign(t.state,{dock:0,flight:'park',yaw:pad.yaw})
    t.ship.copy(pad.point);q.mount(4)
    const r=q.atvs[4].root;r.position.copy(t.port(x,11.3));r.position.y+=.07
    r.rotation.y=pad.yaw+Math.PI+.052
   },x)
   await p.waitForTimeout(250)
  }
  const state=()=>p.evaluate(()=>{
   const q=cloudbreakQA,t=q.trip,r=q.atvs[4].root
   return {at:t.local(r.position).toArray(),a:r.rotation.y-t.state.yaw-Math.PI,speed:q.state().speed,stowed:t.state.carrier.stowed}
  })
  await arrange(.58)
  await p.keyboard.down('Space');await p.keyboard.down('w');await p.waitForTimeout(520)
  const braked=await state()
  assert(Math.abs(braked.speed)<.01&&Math.abs(braked.a-.052)<.001&&Math.abs(braked.at[2]-11.3)<.01&&!braked.stowed)
  await p.keyboard.up('Space');await p.waitForTimeout(215);await p.keyboard.up('w')
  const moving=await state()
  assert(moving.at[2]<braked.at[2]&&Math.abs(moving.a)<braked.a)
  await p.keyboard.down('Space');await p.waitForTimeout(780)
  const stopped=await state()
  assert(Math.abs(stopped.speed)<.05&&!stopped.stowed)
  await p.keyboard.up('Space')
  console.log('Forward, brake and resume',braked,moving,stopped)
  await arrange(6.4)
  await p.keyboard.down('w');await p.waitForTimeout(800);await p.keyboard.up('w')
  const beside=await state()
  console.log('Parallel pass',beside)
  assert(!beside.stowed&&Math.abs(beside.a-.052)<.001&&beside.at[2]<9)
  await p.evaluate(()=>{const q=cloudbreakQA;q.reset(2841);q.relocateFortress(660,196);q.aim(0,.53)})
  await p.waitForTimeout(800);await p.mouse.move(550,310)
  for(let i=0;i<2;i++){
   const mark=await p.evaluate(()=>performance.now())
   await p.mouse.down();await p.waitForFunction(()=>cloudbreakQA.chargeState()>2.12,null,{timeout:8000})
   await p.waitForTimeout(370)
   const clicks=await p.evaluate(start=>cloudbreakQA.audioReport().events.filter(e=>e.time>=start&&e.bus==='combat'&&e.key==='click').length,mark)
   assert.equal(clicks,1);console.log('Ready clicks for mode',i,clicks)
   await p.mouse.up();await p.waitForTimeout(610);await p.mouse.wheel(0,100);await p.waitForTimeout(220)
  }
  assert.deepEqual(errors,[])
  console.log('Braking, forward correction, passing alongside and one click per full charge PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
