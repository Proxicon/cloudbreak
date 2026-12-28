// Real input through the browser, with a private profile and (in family mode)
// a fresh disposable server. Nothing from the family installation is loaded.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'
import {validGeology} from '../src/geology.js'

assert(process.env.WWQA,'Set WWQA to an isolated evidence directory')
const family=process.argv.includes('family')
const renderer=process.env.RENDERER||'native'
const music=process.env.MUSIC==='1'
const musicLevel=music ? .52 : 0
const prefix=(family?'family':'solo')+(music?'-score':'')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
let dir,server,pilot
const delay=ms=>page.waitForTimeout(ms)
const press=key=>page.keyboard.press(key)
const report=async()=>page.evaluate(()=>window.crewReport?.().audio??window.cloudbreakQA.audioReport())
const shot=label=>page.screenshot({path:join(process.env.WWQA,prefix+'-'+label+'.png')})
const stock=()=>page.evaluate(()=>window.crewReport?.().industry.stock??cloudbreakQA.industry.read().stock)
async function audioReady(){
  await page.waitForFunction(music=>{
    const a=window.crewReport?.().audio??window.cloudbreakQA.audioReport()
    return a.state==='running'&&a.active&&a.world>=0&&(!music||!!a.theme)
  },music,{timeout:30000})
}
async function listen(name,expected,act,tail=1250){
  console.log('Recording',prefix+'-'+name)
  await startIndustryTap(page)
  await act()
  const r=await stopIndustryTap(page,prefix+'-'+name,expected,tail)
  assert.equal(r.levels.music,musicLevel,name+' music level')
  console.log(name,'peak',r.peak.toFixed(3),'RMS',r.left.toFixed(3),r.right.toFixed(3),
    r.events.map(e=>e.key).join(' '))
  assert.deepEqual(errors,[])
  assert(!r.loops.includes('slabslide'),name+' left a sliding loop')
  for(const e of r.events){
    if(mining.includes(e.key))assert.equal(e.bus,'combat')
    if(e.key.startsWith('slab')||runoff.includes(e.key))assert.equal(e.bus,'environment')
  }
  return r
}
const x=-564.7432,z=475.53179,yaw=3.939954565
const angle=(slab,y)=>Math.atan2(15*Math.tan(slab?-.02442042:.40465784)+35.06486-y,15)
const falling=['rockchip','slabcrack','slabslide','slabland','slabsettle']
const mining=['rockchip','rockbreak']
async function watchFall(id){
  await page.evaluate(id=>{
    const scene=window.crewField?.().scene??window.cloudbreakQA.scene
    const track=window.trackedFall={id,frames:0,gaps:0,finished:false}
    function check(){
      const g=scene.getObjectByName('Excavator · '+id)
      if(g?.userData.harvestTarget)track.site??=g.userData.harvestTarget
      if(track.site){
        if(g?.userData.harvestTarget!==track.site||!g.children[0].visible||!g.children[2].visible)track.gaps++
        else track.frames++
        track.finished=!!g?.userData.harvestFinished
      }
      if(!track.finished)requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  },id)
}
async function verifyFall(){
  const trace=await page.evaluate(()=>window.trackedFall)
  assert(trace.finished&&trace.frames>2&&trace.gaps===0,'Lost the slab beam '+JSON.stringify(trace))
  console.log('One slab lock',trace)
}
const runoff=['bankrun','bankmud','bankdrift']
async function soloCut(){
  const y=await page.evaluate(([x,z])=>cloudbreakQA.sample(x,z),[x,z])
  await page.evaluate(args=>cloudbreakQA.jumpTo(...args),[x,y,z,yaw,angle(false,y)])
  await press('4')
  await delay(900)
  await watchFall('local')
  const r=await listen('fall',[...falling,'rockbreak','oregrab','veinfinish'],async()=>{
    await page.mouse.click(620,340)
    for(const [cue,label] of [['slabcrack','falling'],['rockbreak','mined']]){
      await page.waitForFunction(key=>cloudbreakQA.audioReport().events.some(e=>e.key===key),
        cue,{polling:35,timeout:9000})
      await shot(label)
    }
  },1350)
  for(const key of ['linkpulse','slabcrack','rockbreak','oregrab','veinfinish'])
    assert.equal(r.events.filter(e=>e.key===key).length,1,key)
  assert(!r.events.some(e=>e.key==='linkoff'))
  await verifyFall()
}
async function soloWeather(){
  // The Home seed has a rain front around the surveyed gate for these
  // pulses. Only advance time. Terrain and transfer events remain live.
  const weather=()=>page.evaluate(()=>cloudbreakQA.weatherTime())
  const pulse=async t=>{await page.evaluate(t=>cloudbreakQA.weatherTime(t),t);await delay(500)}
  const first=Math.max(20,10*Math.ceil(await weather()/10))
  await listen('runoff',runoff,async()=>{
    const start=await page.evaluate(()=>performance.now())
    for(let t=first;t<=90;t+=10){
      await pulse(t)
      const events=(await report()).events.filter(e=>e.time>=start)
      if(runoff.every(key=>events.some(e=>e.key===key)))return
    }
  },2200)
  await page.evaluate(()=>cloudbreakQA.sound.setVolume(0))
  await delay(800)
  await listen('mute',['silent'],async()=>pulse(150),650)
  await page.evaluate(()=>cloudbreakQA.sound.setVolume(.56))
  await press('Escape')
  await page.waitForFunction(()=>cloudbreakQA.state().paused)
  await delay(650)
  assert(!(await report()).loops.includes('slabslide'))
  await page.click('#resume')
  await audioReady()
  await listen('resumed',runoff,async()=>pulse(160),1950)
}
async function familyCut(){
  const g=server.game,w=g.world(0)
  assert.equal(w.p.seed,2841)
  const other=g.create('Ridge','#447766',1)
  g.connect(other.id)
  let seq=0
  const act=(op,args={})=>g.action(other.id,{op,planet:0,seq:++seq,...args})
  async function site(u,v){
    Object.assign(pilot,{x:u,y:w.terrain.height(u,v),z:v,vy:0,yaw})
    await page.waitForFunction(([x,z])=>{
      const p=crewReport().position
      return p&&Math.hypot(p[0]-x,p[2]-z)<.1
    },[u,v],{timeout:10000})
    await delay(1250)
  }
  async function cut(slab=false){
    const input={move:0,strafe:0,lift:0,yaw,pitch:angle(slab,other.y)}
    const start=g.s.tick
    act('input',{...input,cut:true})
    act('input',{...input,cut:false})
    await delay(430)
    const a=g.industryEvents.find(e=>e.tick>=start&&e.actor===other.id)
    assert(['chipRock','breakRock'].includes(a?.action),'Bad remote strike '+a?.action)
  }
  try{
    Object.assign(other,{x,y:w.terrain.height(x,z),z,yaw})
    act('resume')
    await site(x-135,z)
    const far=await listen('distance',[],()=>cut())
    assert(!far.events.some(e=>e.key==='rockchip'))
    await site(x+4,z-4)
    const {cutterPose}=await import(process.env.QA_SERVER||'../dist-server/index.mjs')
    const pitch=angle(false,other.y)
    const target=w.prospect.target(cutterPose('Pilot',other,yaw,pitch),g.s.tick/20)
    assert.equal(target?.rock,'formation')
    const {eye,ray}=await page.evaluate(()=>crewReport())
    const dx=eye[0]-target.x,dz=eye[2]-target.z
    const movementX=Math.round((Math.atan2(-ray[0],-ray[2])-Math.atan2(dx,dz))/.0025)
    const movementY=Math.round((Math.asin(ray[1])-Math.atan2(target.y-eye[1]-2,Math.hypot(dx,dz)))/.0025)
    await page.locator('canvas').first().dispatchEvent('mousemove',{buttons:1,movementX,movementY})
    await delay(450)
    await watchFall(other.id)
    const mined=await listen('fall',[...falling,...mining,'linkpulse','veinfinish'],async()=>{
      const neutral={move:0,strafe:0,lift:0,yaw,pitch,cut:false}
      act('input',{...neutral,cut:true,harvestOnly:true,lockHarvest:target.id,lockKind:target.kind})
      act('input',neutral)
      const heartbeat=setInterval(()=>act('input',neutral),75)
      try{
        await page.waitForFunction(()=>crewReport().audio.events.some(e=>e.key==='slabcrack'),null,{timeout:9000})
        await shot('falling')
        await page.waitForFunction(()=>window.trackedFall.finished,null,{timeout:9000})
      }finally{clearInterval(heartbeat)}
    },1500)
    await verifyFall()
    for(const key of ['linkpulse','slabland','rockbreak'])assert.equal(mined.events.filter(e=>e.key===key).length,1,key)
    assert(!mined.events.some(e=>e.key==='linkoff'))
    assert(!mined.events.some(e=>e.key==='oregrab'))
    assert(other.stock.stone>0)
    // Advance the rainfall sampler on disposable terrain. The server still
    // chooses and commits both vertices and replicates the change normally.
    await listen('runoff',runoff,async()=>{
      w.terrain.geology.sites=[[Math.round(x/4)*4,Math.round(z/4)*4]]
      const start=g.s.nextId
      for(let i=10;i<=36000;i+=10){
        w.erode(i)
        if(g.events.some(e=>e.id>=start&&e.type==='erosion'&&
          Math.hypot(e.bank.x-pilot.x,e.bank.z-pilot.z)<46))return
      }
      throw Error('Could not find nearby rain')
    },2300)
  }finally{g.disconnect(other.id)}
}
async function familyCabin(){
  const g=server.game,ship=g.s.fleet[pilot.id+'-Kestrel']
  Object.assign(pilot,{x:ship.x,y:ship.y,z:ship.z})
  g.board(pilot,ship)
  const fly=async(x,y,z)=>{
    Object.assign(ship,{x,y,z,yaw:0})
    g.carry(ship)
    await page.waitForFunction(([x,y,z])=>{
      const p=crewReport().position
      return p&&Math.hypot(p[0]-x,p[1]-y,p[2]-z)<4
    },[x,y,z],{timeout:15000})
    await delay(1150)
  }
  await fly(0,15,4000)
  if(!await page.evaluate(()=>document.querySelector('canvas').dataset.view==='cabin'))await press('k')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
  await delay(1800)
  // Natural slides require solid footing. Use controlled server-side falls
  // for uncommon impact materials and check the normal client mixer.
  await listen('cabin',['slabcrack','slabslide','slabwater'],async()=>{
    g.world(0).falls.push({x:8,z:4000,bottom:-4,y:10,height:2,dx:2,dz:0})
  },3400)
  await fly(0,1660,4000)
  await press('t')
  await page.locator('#options button').filter({hasText:'Frostfall'}).click({timeout:9000})
  await page.waitForFunction(()=>crewReport().audio.world===2,null,{timeout:60000})
  await audioReady()
  assert(!(await report()).loops.includes('slabslide'))
  const frost=g.world(2),bottom=frost.terrain.height(0,0)
  await fly(0,bottom+15,8)
  await delay(1800)
  await listen('frost',['slabcrack','slabslide','slabice','slabsettle'],async()=>{
    frost.falls.push({x:-2,z:0,bottom,y:bottom+9,height:2,dx:2,dz:0})
  },3400)
}
async function loadFamily(){
  const {run,firstWorld,Game}=await import(process.env.QA_SERVER||'../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  dir=mkdtempSync(join(tmpdir(),'cloudbreak-geology-'))
  const origin='http://127.0.0.1:'+(Number(process.env.FAMILY_PORT)||4935)
  const g=new Game(firstWorld()),p=g.create('Survey','#6599aa',0)
  assert(validGeology(g.snapshot().planets[0].geology),'Rebuild both clients and server before listening')
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,Number(new URL(origin).port),origin,{dist:process.env.QA_DIST||'dist'})
  pilot=server.game.s.players[p.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin).catch(()=>{throw Error('Disposable login unavailable')})
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,
    null,{timeout:90000})
}
async function loadSolo(){
  const url=new URL(process.env.GAME||'http://127.0.0.1:4934/index.html')
  assert.equal(url.hostname,'127.0.0.1','Only use a disposable local build')
  url.search='?qa&renderer='+renderer
  await page.goto(url.href)
  await startSolo()
  assert.equal(await page.evaluate(()=>cloudbreakQA.state().seed),2841)
}
async function startSolo(){
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  await page.mouse.move(640,360)
}
try{
  await installIndustryTap(page)
  await page.addInitScript(level=>{
    if(localStorage.getItem('gelatin-mix-v1'))return
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:level,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',master:.56,drag:true}))
  },musicLevel)
  family?await loadFamily():await loadSolo()
  await audioReady()
  console.log(prefix,await page.evaluate(()=>window.crewReport?.().backend??cloudbreakQA.state().backend))
  if(family){
    await familyCut()
    await familyCabin()
  }else{
    await soloCut()
    assert((await stock()).stone>0)
    await soloWeather()
    await page.evaluate(()=>cloudbreakQA.save())
    await page.reload()
    await startSolo()
    await audioReady()
    assert((await stock()).stone>0)
    assert(!(await report()).events.some(e=>falling.includes(e.key)))
    await page.evaluate(()=>{
      const q=cloudbreakQA
      q.park()
      q.trip.board()
      q.trip.travel(1)
    })
    await page.waitForFunction(()=>cloudbreakQA.audioReport().world===1,null,{timeout:60000})
    await audioReady()
    assert(!(await report()).loops.includes('slabslide'))
  }
}catch(error){
  // Include only public fixture observations. Never print a login form,
  // socket envelope, session, pilot record or credentials on a failure.
  console.error('Fixture state',await page.evaluate(()=>{
    const crew=window.crewReport?.(),q=window.cloudbreakQA
    const manifest=crew?.industry??q?.industry?.read()
    return {position:crew?.position??q?.state().at,ray:crew?.ray,
      station:manifest?.station,stock:manifest?.stock,dialog:document.querySelector('#industry')?.open,
      cues:(crew?.audio??q?.audioReport())?.events.slice(-20).map(e=>e.key)}
  }).catch(()=>null))
  throw error
}finally{
  await browser.close()
  if(server)await server.close()
  if(dir&&dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-geology-'))
    rmSync(dir,{recursive:true,force:true,maxRetries:5})
}
