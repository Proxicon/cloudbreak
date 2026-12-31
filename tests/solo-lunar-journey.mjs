// Set GAME to the staged loopback index and WWQA to an isolated evidence folder.
// A fresh Kestrel flies both ways on the game clock. The QA surface is read
// only, including during ore acquisition, the refinery order and the save check.
// --cockpit runs a separate short flight for in-flight camera and mixer checks.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {BELT,CROSSING,MOON,lunarAim} from '../src/lunar.js'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {GAME,WWQA,RENDERER='native',QUALITY='balanced'}=process.env
const cockpit=process.argv.includes('--cockpit')
assert(GAME&&WWQA&&new URL(GAME).hostname==='127.0.0.1')
await mkdir(WWQA,{recursive:true})
const browser=await chromium.launch({channel:'msedge'})
const page=await browser.newPage({viewport:{width:1360,height:768}})
const errors=[],steps=[],audio=[],start=Date.now()
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
const wait=(fn,timeout=120000,arg=null)=>page.waitForFunction(fn,arg,{timeout})
const key=k=>page.keyboard.press(k)
const lunarLoop=id=>id.startsWith('moon-')||id.startsWith('lunar')
const log=()=>writeFile(join(WWQA,cockpit?'cockpit.json':'journey.json'),JSON.stringify({steps,audio,errors},null,2))
async function record(name,shot=false){
  const data=await page.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip,s=t.state,r=s.lunar,mix=q.audioReport()
    const hud=document.querySelector('#lunar-range')
    return {backend:q.state().backend,quality:q.state().quality,planet:t.planet,
      at:t.ship.toArray(),heading:[s.view,s.pitch],camera:q.camera.position.toArray(),
      cockpit:!document.querySelector('#cockpit').hidden,
      dial:Number(document.querySelector('#fleet-panel:not([hidden]) .left .digits')?.textContent)||0,
      flight:s.flight,ride:s.ride,leg:r?.leg,meters:r?.meters,speed:r?.speed,
      hud:hud?.hidden?'':hud?.innerText,notice:document.querySelector('#notice')?.innerText,
      target:document.querySelector('.harvest:not([hidden])')?.textContent,
      shipBay:s.sky.shipBay,hold:q.industry.hold,pack:q.industry.stock,
      paid:q.industry.snapshot()?.yard.paid,loops:mix.loops,theme:mix.theme,
      active:mix.active,volume:mix.volume,music:mix.levels.music,failed:mix.failed}
  })
  const elapsed=(Date.now()-start)/1000
  console.log(name,elapsed,data.planet,data.at.map(Math.round),data.hold,data.hud?.split('\n')[0]||'')
  steps.push({name,elapsed,...data})
  if(shot)await page.screenshot({path:join(WWQA,name+'.jpg'),quality:78})
  await log()
  return data
}
async function finishSound(name,keys,tail=800){
  // Collect all evidence before reporting a mix issue.
  try{
    const a=await stopIndustryTap(page,name,keys,tail)
    audio.push({name,peak:a.peak,rms:[a.left,a.right],duration:a.frames/a.rate})
  }catch(e){errors.push(e.message)}
}
async function point(yaw,pitch){
  const [dx,dy]=await page.evaluate(([yaw,pitch])=>{
    const s=cloudbreakQA.trip.state
    const [a,b]=s.ride?[s.view,s.pitch]:cloudbreakQA.snapshot().look
    return [Math.atan2(Math.sin(a-yaw),Math.cos(a-yaw)),b-pitch].map(n=>Math.round(n/.0024))
  },[yaw,pitch])
  // A short right click drops the ship's payload. Use full drags only.
  if(Math.abs(dx)+Math.abs(dy)<=5)return
  const parts=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/210)
  for(let i=0;i<parts;i++){
    await page.mouse.move(460,370)
    await page.mouse.down({button:'right'})
    await page.mouse.move(460+Math.round(dx/parts),370+Math.round(dy/parts),{steps:4})
    await page.mouse.up({button:'right'})
  }
}
async function cross(out){
  const tag=out?'out':'back'
  await startIndustryTap(page)
  await key('f')
  await wait(()=>cloudbreakQA.trip.state.lunar?.leg==='climb',9000)
  await record(tag+'-lock')
  await finishSound(tag+'-lock',['lunarLock','lunarIgnite','lunarBurn'],2100)
  await wait(()=>cloudbreakQA.trip.state.lunar?.leg==='cross')
  const enter=await record(tag+'-start')
  await wait(({out,length})=>{
    const r=cloudbreakQA.trip.state.lunar
    return r?.leg==='cross'&&(out?r.meters:length-r.meters)>length/2
  },140000,{out,length:CROSSING})
  const mid=await record(tag+'-cruise',true)
  assert(mid.speed>2000&&mid.hud)
  assert(mid.loops.includes('moon-pilot'))
  await wait(({out,length})=>{
    const r=cloudbreakQA.trip.state.lunar
    return r?.leg==='cross'&&(out?length-r.meters:r.meters)<4200
  },140000,{out,length:CROSSING})
  const end=await record(tag+'-braking')
  assert(out?enter.meters<mid.meters&&mid.meters<end.meters:enter.meters>mid.meters&&mid.meters>end.meters)
  await startIndustryTap(page)
  await wait(()=>cloudbreakQA.trip.state.lunar?.leg!=='cross',30000)
  await record(tag+'-exit')
  await wait(()=>!cloudbreakQA.trip.state.lunar,70000)
  await finishSound(tag+'-arrival',out?['lunarBrake','lunarArrive']:['lunarArrive'])
  const stop=await record(tag+'-hover',true)
  assert.equal(stop.planet,out?MOON:0)
  assert.equal(stop.flight,'hover')
  assert(!stop.loops.some(lunarLoop))
  if(out)assert(Math.abs(stop.at[1]-await page.evaluate(()=>cloudbreakQA.bed(0,0))-1500)<1)
  else assert(Math.abs(stop.at[1]-BELT)<1)
  return stop
}
async function holdUntil(button,test){
  await page.keyboard.down(button)
  try{await wait(test,55000)}
  finally{await page.keyboard.up(button)}
}
async function mine(){
  // Fly sideways toward the visible violet outcrop on the landing shelf.
  await point(Math.PI/2,0)
  await holdUntil('d',()=>cloudbreakQA.trip.ship.z<=-58.5)
  await holdUntil('q',()=>cloudbreakQA.trip.ship.y<=82)
  await page.waitForTimeout(650)
  const {at:[x,y,z]}=await record('shelf')
  const yaw=Math.atan2(x-2,z+90),distance=Math.hypot(x-2,z+90)
  // At a steep dive the chase camera clears the hull by up to 23 metres.
  // Sweep around the centre of the outcrop and only fire on an actual lock.
  const h=y+4-65,theta=Math.atan2(h,distance)+Math.asin(23/Math.hypot(h,distance))
  await key('4')
  for(const offset of [0,.025,-.025,.05,-.05,.08,-.08,.12,-.12]){
    await point(yaw,-theta+offset)
    await page.waitForTimeout(280)
    if(await page.locator('.harvest:not([hidden])').filter({hasText:'Ilmenite'}).count())break
  }
  const sight=await record('ilmenite',true)
  assert.match(sight.target??'',/Ilmenite/)
  assert.deepEqual(sight.hold,{})
  await startIndustryTap(page)
  await page.mouse.click(680,384)
  await wait(()=>cloudbreakQA.scene.getObjectByName('Excavator · local')?.userData.lunarBeams,9000)
  await record('beam',true)
  await wait(()=>cloudbreakQA.industry.hold.ilmenite>=8&&!cloudbreakQA.scene.getObjectByName('Excavator · local'),40000)
  await finishSound('mining',['lunarBeamStart','lunarBeamHit','lunarBeamLoop','lunarBeamStop'])
  const mined=await record('loaded')
  assert.equal(mined.pack.ilmenite,undefined)
  assert(!mined.loops.some(lunarLoop))
  await key('1')
  // Below orbit M mutes. At the belt it must dock without changing the mix.
  await key('m')
  await page.waitForTimeout(600)
  await startIndustryTap(page)
  await finishSound('muted',['silent'],450)
  assert.equal((await record('muted')).volume,0)
  await key('m')
  await page.waitForTimeout(450)
  assert.equal((await record('restored')).volume,sight.volume)
  return mined.hold.ilmenite
}
async function deliver(mined){
  await key('m')
  await wait(()=>cloudbreakQA.trip.state.sky.shipBay&&cloudbreakQA.trip.state.flight==='park',60000)
  const berth=await record('meridian',true)
  assert.equal(berth.hold.ilmenite,mined)
  assert(berth.volume>0)
  await key('i')
  await page.click('#industry [data-tab="build"]')
  await page.click('#industry [data-yard]')
  const row=page.locator('#industry [data-guide="titanium"]')
  assert((await row.innerText()).includes(mined+' ilmenite'))
  assert.equal(await page.inputValue('#kitHold'),'Kestrel')
  await record('refinery',true)
  await startIndustryTap(page)
  await page.click('#industry [data-order="deliver"]:enabled')
  await wait(()=>document.querySelector('#industry [role=status]')?.textContent.includes('Delivered 8 ingots'),10000)
  await finishSound('delivered',['stardock'],1600)
  const receipt=await record('receipt',true)
  assert.equal(receipt.hold.ilmenite,mined-8)
  assert.equal(receipt.paid.titanium,8)
  assert.equal(receipt.pack.ilmenite,undefined)
  const saved=await page.evaluate(async()=>{
    const s=await cloudbreakQA.saves.load(),yard=s.industry.yard
    return {paid:yard.paid,active:yard.active,hold:yard.ships[0].hold,pack:s.industry.stock}
  })
  assert.deepEqual(saved,{paid:receipt.paid,active:0,hold:receipt.hold,pack:receipt.pack})
  steps.push({name:'checkpoint',saved})
  await log()
}
async function mixer(){
  for(const on of [true,false]){
    await key('Escape')
    await page.waitForSelector('#menu[open]')
    await page.waitForTimeout(550)
    assert.equal((await record('paused')).active,false)
    if(!await page.locator('#mix-music').isVisible())await page.click('#mixer summary')
    await page.focus('#mix-music')
    await key(on?'End':'Home')
    await page.click('#resume')
    await wait(()=>cloudbreakQA.audioReport().active,7000)
    if(on)await wait(()=>!!cloudbreakQA.audioReport().theme,12000)
    await page.waitForTimeout(1700)
    const mix=await record(on?'music-on':'music-off')
    assert.equal(mix.music,on?1:0)
    assert.equal(mix.loops.some(lunarLoop),cockpit)
    assert.equal(!!mix.theme,on)
    if(cockpit)assert(mix.cockpit&&mix.leg)
  }
}
async function cameraFlight(){
  await key('k')
  await wait(()=>!document.querySelector('#cockpit').hidden,4000)
  await startIndustryTap(page)
  await key('f')
  await wait(()=>cloudbreakQA.trip.state.lunar?.leg==='climb',9000)
  await page.waitForTimeout(1900)
  const first=await record('bridge',true)
  assert(first.cockpit&&first.loops.includes('moon-pilot'))
  assert(first.speed>0&&Math.abs(first.speed-first.dial)<=1,'assisted speed on cockpit dial')
  await key('k')
  await wait(()=>document.querySelector('#cockpit').hidden,4000)
  const chase=await record('chase',true)
  assert(!chase.cockpit&&chase.loops.includes('moon-pilot'))
  await key('k')
  await finishSound('views',['lunarLock','lunarBurn','lunarIgnite','click'])
  await mixer()
  await startIndustryTap(page)
  await key('f')
  await wait(()=>cloudbreakQA.trip.state.flight==='hover',4000)
  await finishSound('breakaway',['lunarArrive'])
  const stopped=await record('breakaway',true)
  assert(stopped.cockpit&&!stopped.loops.some(lunarLoop))
  assert.equal(stopped.dial,0)
}

try{
  await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true,volume:.5}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.5}))
  },QUALITY)
  await page.goto(GAME+'?qa&renderer='+RENDERER)
  await wait(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await page.click('#play')
  const sky=lunarAim(0,{x:0,y:0,z:0},0,0)
  await point(sky.yaw,sky.pitch)
  await wait(()=>document.querySelector('#lunar-range')?.innerText.includes('MOON'),10000)
  const ground=await record('home',!cockpit)
  assert.equal(ground.planet,0)
  assert.deepEqual(ground.hold,{})
  assert.deepEqual(ground.pack,{})
  assert.equal(ground.music,0)
  await key('y')
  await wait(()=>cloudbreakQA.trip.state.ride==='ship',9000)
  await page.keyboard.down('Space')
  await wait(()=>cloudbreakQA.trip.state.flight==='hover',9000)
  await page.waitForTimeout(330)
  await page.keyboard.up('Space')
  await point(sky.yaw,sky.pitch)
  if(cockpit)await cameraFlight()
  else{
    await cross(true)
    const mined=await mine()
    await point(0,1.55)
    await page.waitForTimeout(450)
    assert.match((await record('return-lock',true)).hud,/HOME/)
    const back=await cross(false)
    assert.equal(back.hold.ilmenite,mined)
    await deliver(mined)
    await key('Escape')
    await page.waitForSelector('#industry[open]',{state:'hidden'})
    await mixer()
    console.log('Kestrel delivered 8 titanium from',mined,'natural lunar ilmenite and retained',mined-8)
  }
  assert.deepEqual(steps.flatMap(s=>s.failed??[]),[])
  assert.deepEqual(errors,[])
}catch(e){
  console.log(errors.slice(0,4),await record('failure',true).catch(()=>{}))
  throw e
}finally{await browser.close()}
