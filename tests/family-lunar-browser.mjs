// Start at the outer edge of the field. After login, every flight command is
// a real mouse or keyboard event against a disposable 20 Hz family server.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {lunarSoak,repeats} from './lunar-soak.mjs'
import {outpost,flightYard} from './lunar-yard.mjs'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {token,pinHash,store} from '../server/storage.mjs'
import {BELT,MOON,CROSSING,lunarAim} from '../src/lunar.js'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'
import {checkFamilySound} from './family-lunar-sound.mjs'

const {WWQA,FAMILY_RENDERER='webgl',LUNAR_PORT='4897',LUNAR_AUDIO,FAMILY_QUALITY='balanced'}=process.env
assert(WWQA,'Set WWQA to a new evidence directory')
mkdirSync(WWQA,{recursive:true})
const soundCheck=process.argv.includes('--sound-check')
assert(!soundCheck||!repeats,'Use --sound-check separately from LUNAR_SOAK')
const miner=process.argv.includes('miner'),prefix='family-moon-'+FAMILY_RENDERER+(miner?'-miner':'')+(soundCheck?'-sound':'')
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-moon-')),origin='http://127.0.0.1:'+LUNAR_PORT
assert(['low','balanced','high','ultra'].includes(FAMILY_QUALITY))
assert(!outpost||repeats,'Use LUNAR_SOAK=1 or greater for LUNAR_OUTPOST')
const errors=[],samples=[],angles=lunarAim(0,{x:0,y:BELT,z:0},0,0)
let server,browser,page,ship,game
function check(){
  if(errors.length)throw Error(errors[0])
}
async function until(ready,label,timeout=20000){
  const limit=Date.now()+timeout
  while(!ready()){
    check()
    if(Date.now()>limit)throw Error('Timed out waiting for '+label)
    await page.waitForTimeout(100)
  }
}
async function capture(label){
  await page.waitForTimeout(300)
  check()
  const info=await page.evaluate(()=>{
    const {tick,ray,position,eye,backend,audio}=window.crewReport()
    const {preset,pixelRatio}=window.crewField()
    const range=document.querySelector('#lunar-range')
    const deltas=window.lunarFrames.splice(0).sort((a,b)=>a-b)
    const q=value=>deltas[Math.floor(value*deltas.length)]
    const stalls=window.lunarStalls.splice(0)
    return {tick,ray,position,eye,backend,preset,pixelRatio,location:document.querySelector('#location').textContent,
      timing:{count:deltas.length,median:q(.5),p95:q(.95),max:deltas.at(-1),stalls},
      burn:audio.loops.some(key=>key.startsWith('moon-')),
      fps:document.querySelector('canvas').dataset.fps,range:range&&!range.hidden?range.innerText:''}
  })
  assert.ok([...info.ray,...info.position,...info.eye].every(Number.isFinite))
  assert.equal(info.preset,FAMILY_QUALITY==='low'?'low':'balanced')
  assert.ok(Math.abs(Math.hypot(...info.ray)-1)<.001)
  await page.screenshot({path:join(WWQA,prefix+'-'+label+'.png')})
  samples.push({label,...info})
  console.log(label,info.tick,info.location,info.backend,info.range,info.timing)
  return info
}
async function aimUp(pixels){
  await page.mouse.move(605,681)
  await page.mouse.down()
  await page.mouse.move(605,681-pixels)
  await page.mouse.up()
}
try{
  const initial=new Game(firstWorld()),p=initial.create('Traveller','#6599aa',0)
  const yard=outpost?flightYard(initial,p.id):undefined
  const starter=initial.s.fleet[p.id+'-Kestrel']
  const hull=miner?{...starter,miner:true,serial:1,id:p.id+'-Miner-1'}:starter
  initial.s.fleet[hull.id]=hull
  Object.assign(hull,{x:0,y:BELT,z:0,yaw:angles.yaw,air:true})
  Object.assign(p,{x:hull.x,y:hull.y,z:hull.z})
  initial.board(p,hull)
  initial.carry(hull)
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{world:initial.snapshot(),admin:await pinHash(token())})
  try{
    db.approve(device,'Disposable')
    db.save(initial.snapshot(),{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,Number(LUNAR_PORT),origin,{dist:process.env.FAMILY_DIST||'dist'})
  game=server.game
  ship=game.s.fleet[hull.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({viewport:{width:1920,height:1080}})
  page.setDefaultTimeout(45000)
  page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const frame=JSON.parse(payload)
    if(frame.error&&errors.length<5)errors.push(frame.error)
  }))
  page.on('pageerror',e=>{if(errors.length<5)errors.push(e.stack?.slice(0,360)??e.message)})
  if(soundCheck||LUNAR_AUDIO&&!repeats)await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.52}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.52}))
  },FAMILY_QUALITY)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+FAMILY_RENDERER+'&quality='+FAMILY_QUALITY)
  async function login(){
    assert.equal(new URL(page.url()).origin,origin)
    await page.getByRole('button',{name:'Traveller',exact:true}).click()
    await page.fill('#pin',pin)
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:120000})
    check()
  }
  await login()
  if(repeats)await lunarSoak(page,{tag:join(WWQA,prefix),backend:FAMILY_RENDERER,miner,errors,game,ship,pilot:p.id,yard,quality:FAMILY_QUALITY})
  else if(soundCheck)await checkFamilySound({page,game,ship,pilot:p.id,until,check,login,samples,prefix,
    aim:()=>aimUp(Math.round(angles.pitch/.0025))})
  else await flight(p)
}catch(error){
  console.log('Flight failed',errors,{planet:ship?.planet,leg:ship?.lunar?.leg,paused:ship?.lunar?.paused,y:ship?.y})
  if(!repeats)await page?.screenshot({path:join(WWQA,prefix+'-failed.png'),timeout:5000}).catch(()=>{})
  throw error
}finally{
  if(!repeats)writeFileSync(join(WWQA,prefix+'.json'),JSON.stringify({errors,samples},null,2))
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}

async function flight(p){
  await page.evaluate(()=>{
    window.lunarFrames=[]
    window.lunarStalls=[]
    if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
      new PerformanceObserver(list=>{
        for(const frame of list.getEntries()){
          if(frame.duration<120)continue
          const script=frame.scripts.slice().sort((a,b)=>b.duration-a.duration)[0]
          window.lunarStalls.push({at:document.querySelector('#location').textContent,
            elapsed:Math.round(frame.duration),task:script?.invoker,ms:Math.round(script?.duration||0)})
        }
      }).observe({type:'long-animation-frame'})
    }
    let prev
    function measure(now){
      if(prev)window.lunarFrames.push(now-prev)
      prev=now
      requestAnimationFrame(measure)
    }
    requestAnimationFrame(measure)
  })
  await capture('before-aim')
  await aimUp(Math.round(angles.pitch/.0025))
  const target=page.locator('#lunar-range')
  await target.waitFor({state:'visible',timeout:8000})
  const start=await capture('target')
  assert.match(start.range,/MOON.*km/)
  if(LUNAR_AUDIO)await startIndustryTap(page)
  await page.keyboard.press('f')
  await until(()=>ship.lunar?.leg==='cross','F to start the flight')
  const departure=game.s.tick
  await until(()=>ship.lunar?.meters>6000,'afterburner')
  if(LUNAR_AUDIO){
    const mix=await stopIndustryTap(page,prefix+'-departure',['lunarLock','lunarIgnite','lunarBurn'])
    assert(!mix.events.some(e=>['boost','starignite','cruiserush'].includes(e.key)))
  }
  // Look well beyond the old disengage threshold. The camera must stay
  // turned across subsequent packets while the server keeps flying.
  const before=await page.evaluate(()=>crewReport().ray),meters=ship.lunar.meters
  await page.mouse.move(400,250)
  await page.mouse.down()
  await page.mouse.move(760,525,{steps:8})
  await page.mouse.up()
  await page.waitForTimeout(650)
  const side=await capture('look-around')
  assert.ok(before.reduce((sum,d,i)=>sum+d*side.ray[i],0)<.95,'the camera follows mouse look')
  assert.ok(!ship.lunar?.paused&&ship.lunar?.meters>meters,'looking around keeps guidance engaged')
  await page.mouse.down()
  await page.mouse.move(400,250,{steps:8})
  await page.mouse.up()
  await until(()=>ship.lunar?.meters>CROSSING/2,'halfway',55000)
  const middle=await capture('halfway')
  assert.match(middle.range,/m\/s/)
  if(LUNAR_AUDIO)assert.equal(middle.burn,true)
  await until(()=>ship.lunar?.meters>CROSSING-14000,'last 14 km',48000)
  await capture('near')
  if(LUNAR_AUDIO)await startIndustryTap(page)
  await until(()=>ship.planet===MOON,'arrival')
  const seconds=(game.s.tick-departure)/20
  assert.ok(Math.abs(seconds-60)<1,seconds+' seconds to lunar approach')
  await page.waitForFunction(()=>document.querySelector('#location').innerText.includes('Moon'))
  await capture('braking')
  await until(()=>!ship.lunar,'handover')
  const ground=game.world(MOON).floor(ship.x,ship.z)
  assert.equal(ship.y-ground,1500)
  if(LUNAR_AUDIO){
    const mix=await stopIndustryTap(page,prefix+'-arrival',['lunarBrake','lunarArrive'])
    assert(!mix.events.some(e=>['warp','rift','starignite','boost','cruiserush'].includes(e.key)))
    assert(!mix.loops.includes('wind'))
  }
  const hover=await capture('hover')
  if(LUNAR_AUDIO)assert.equal(hover.burn,false)
  await page.keyboard.press('v')
  await until(()=>ship.task?.kind==='land','landing command')
  await until(()=>!ship.task&&!ship.air,'touchdown',30000)
  await capture('touchdown')
  await page.keyboard.down('Space')
  await until(()=>ship.y>ground+16,'lift off')
  await page.keyboard.up('Space')
  await aimUp(560)
  await aimUp(560)
  await target.waitFor({state:'visible',timeout:8000})
  const home=await capture('home')
  assert.match(home.range,/HOME.*km/)
  await page.keyboard.press('f')
  await until(()=>ship.lunar?.to===0,'Home guidance')
  await until(()=>ship.lunar?.leg==='cross','Home crossing')
  await until(()=>!ship.lunar,'return to the belt',96000)
  assert.equal(ship.planet,0)
  assert.equal(ship.y,BELT)
  assert.equal(game.s.players[p.id].seat,ship.id)
  await capture('returned')
  check()
  console.log('Flight, landing, return and crew continuity passed',seconds)
}
