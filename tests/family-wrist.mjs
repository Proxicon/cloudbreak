// A disposable Home fleet. Only the starting position, ownership and sky
// are staged. The real controls must dispatch, approach and board the miner.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {WWQA:out,RENDERER='native',QUALITY='balanced',AUDIO='1'}=process.env
assert(out,'Set WWQA to an isolated evidence directory')
mkdirSync(out,{recursive:true})
const dir=mkdtempSync(join(tmpdir(),'ford-wrist-'))
const port=Number(process.env.FAMILY_PORT||4782),origin='http://127.0.0.1:'+port
const label='family-wrist-'+RENDERER+'-'+QUALITY
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
let server,browser
try{
  const g=new Game(firstWorld()),w=g.world(0),pilot=g.create('Survey','#3c93a3',0)
  const id=pilot.id,miner=id+'-Miner-1',ship=g.s.fleet[id+'-Kestrel']
  Object.assign(pilot,{x:5,z:134,y:w.floor(5,134),yaw:0})
  Object.assign(ship,{x:2800,z:120,y:w.floor(2800,120)})
  g.carry(ship)
  g.s.fleet[miner]={...ship,id:miner,x:3000,y:w.floor(3000,120),miner:true,serial:1}
  const db=store(dir,{admin:await pinHash(token()),world:g.s})
  try{
    db.approve(device,'Disposable')
    db.save(g.s,{id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const {game}=server,p=game.s.players[id],m=game.s.fleet[miner],k=game.s.fleet[ship.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1360,height:768}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[],calls=[]
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
  page.on('console',e=>{
    if(e.type()==='error'||/INVALID_|WebGPU unavailable|GPUValidationError|Error while parsing/.test(e.text())){
      errors.push(e.text().slice(0,420));console.log(errors.at(-1))
    }
  })
  page.on('websocket',ws=>{
    ws.on('framesent',({payload})=>{
      const msg=JSON.parse(payload)
      if(msg.op==='recall')calls.push(msg.target)
    })
    ws.on('framereceived',({payload})=>{
      const f=JSON.parse(payload)
      if(f.error){errors.push(f.error);console.log(f.error)}
    })
  })
  const snap=name=>page.screenshot({path:join(out,label+'-'+name+'.jpg'),quality:93})
  const press=key=>page.keyboard.press(key)
  const choose=async()=>{
    await page.keyboard.down('c')
    await page.waitForSelector('#hail-screen')
    await page.keyboard.up('c')
    await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
    await page.waitForTimeout(580)
  }
  const selection=page.locator('#hail-screen strong')
  const record=async name=>{
    if(process.env.CLIP)await page.screencast.start({path:join(out,label+'-'+name+'.webm'),
      size:{width:1360,height:768},quality:86,fps:24})
  }
  const stopRecording=async()=>{if(process.env.CLIP)await page.screencast.stop()}
  if(AUDIO==='1')await installIndustryTap(page)
  await page.addInitScript(()=>localStorage.setItem('crew-settings',JSON.stringify({drag:true})))
  await page.goto(origin+'/?qa&renderer='+RENDERER+'&quality='+QUALITY)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  const backend=await page.evaluate(()=>crewReport().backend)
  console.log(label,backend)
  if(RENDERER==='native')assert.match(backend,/WebGPU/)
  await choose()
  await snap('kestrel')
  assert.equal(await selection.innerText(),'Kestrel')
  for(const kind of ['Pangolin','Springbok','Kudu']){
    await press('ArrowLeft')
    assert.equal(await page.innerText('#hail-screen strong'),kind)
    await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
  }
  await press('ArrowLeft')
  assert.equal(await selection.innerText(),'Miner 1')
  await press('ArrowLeft')
  assert.equal(await selection.innerText(),'Kestrel')
  await press('Escape')
  await page.waitForSelector('#hail-screen',{state:'hidden'})
  assert.deepEqual(calls,[])
  assert(!p.seat&&!k.task&&!m.task)
  if(process.env.DELIVERY){
    await record('drop')
    const labelCar=label+'-delivery'
    await choose()
    for(const kind of ['Pangolin','Springbok','Kudu']){
      await press('ArrowLeft')
      await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
      await page.waitForTimeout(220)
      await snap(kind)
    }
    assert.equal(await selection.innerText(),'Kudu')
    await press('e')
    await page.waitForFunction(()=>document.querySelector('#contextHint').textContent.includes('retrieving'))
    assert.equal(k.task.stage,'fetch')
    await page.waitForFunction(()=>crewReport().shot?.kind==='delivery')
    if(AUDIO==='1')await startIndustryTap(page)
    await page.waitForFunction(()=>{
      const s=crewReport().shot
      return s?.beam&&s.cargo&&s.scale>.95&&s.ship[1]-s.cargo[1]>6
    },null,{timeout:12000})
    await snap('tractor')
    const middle=await page.evaluate(()=>crewReport().shot)
    console.log('Beam',middle)
    const car=game.s.fleet[id+'-Kudu']
    assert.equal(car.carrier,k.id)
    assert.equal(car.lock,k.id)
    await page.waitForFunction(()=>!crewReport().shot)
    await snap('touchdown')
    if(AUDIO==='1')await stopIndustryTap(page,labelCar,['baylink','liftbeam'],200)
    assert(!game.s.groundCalls[id]&&!car.carrier&&!car.lock)
    assert.equal(await page.locator('canvas').first().getAttribute('data-view'),'eyes')
    await press('e')
    await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Kudu'))
    assert.equal(p.seat,car.id)
    console.log('Kudu delivery and boarding passed')
    await page.waitForTimeout(820)
    await stopRecording()
    await press('e')
    await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('On foot'))
    // Stay clear of the parked Kudu's boarding radius for the ship test.
    Object.assign(p,{x:205,z:134,y:game.world(0).floor(205,134),yaw:0})
    await page.waitForFunction(()=>crewReport().position[0]>190)
  }
  await record('ship')
  await choose()
  if(AUDIO==='1')await startIndustryTap(page)
  await press('ArrowRight')
  await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
  await page.waitForTimeout(420)
  await snap('miner')
  assert.deepEqual(calls,[])
  await press('e')
  await page.waitForTimeout(280)
  await snap('press')
  if(AUDIO==='1'){
    const clip=await stopIndustryTap(page,label,['wristselect','wristcall'])
    for(const key of ['wristselect','wristcall'])
      assert.equal(clip.events.filter(e=>e.key===key&&e.bus==='interface').length,1)
  }
  await page.waitForFunction(()=>document.querySelector('#tags').textContent.includes('Miner 1 inbound'))
  assert.deepEqual(calls,[miner])
  assert(!p.seat&&!k.task&&!k.recalled)
  await snap('approach')
  await page.waitForFunction(()=>!crewReport().shot&&document.querySelector('#contextHint').textContent.includes('Miner 1'),null,{timeout:50000})
  assert(m.recalled)
  await snap('landed')
  await press('e')
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Miner 1'))
  assert.equal(p.seat,miner)
  await page.keyboard.down('Space')
  await page.waitForFunction(()=>crewReport().position[1]>40)
  await page.keyboard.up('Space')
  // Tilt down into a normal rear-quarter flight view.
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(215)
  await page.keyboard.up('ArrowDown')
  await stopRecording()
  const sky=game.world(0).p.sky
  for(const [key,hour] of [['noon',12],['sunset',17.75],['night',0]]){
    Object.assign(sky,{paused:true,hour})
    await page.waitForFunction(h=>Math.abs(crewReport().hour-h)<.04||Math.abs(crewReport().hour-h)>23.96,hour)
    await page.waitForTimeout(450)
    await snap(key)
    const stats=await page.evaluate(async()=>{
      const frames=[]
      let then=performance.now()
      for(let i=0;i<36;i++){
        await new Promise(requestAnimationFrame)
        const now=performance.now()
        frames.push(now-then);then=now
      }
      frames.sort((a,b)=>a-b)
      const {scene}=crewField()
      return {hour:crewReport().hour,median:frames[18],p95:frames[34],lighting:[...scene.userData.surfaceLight]}
    })
    console.log(key,JSON.stringify(stats))
    assert(stats.lighting.every(Number.isFinite))
  }
  assert.deepEqual(errors,[])
  console.log(label,'passed')
}finally{
  await browser?.close()
  if(server)await server.close()
  rmSync(dir,{force:true,recursive:true})
}
