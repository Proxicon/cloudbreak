// Real family client and disposable checkpoint. The UI is driven entirely
// with in-page events, including changing quality during a flight.
import {chromium} from 'playwright'
import {randomInt} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'

const out=process.env.WWQA
assert(out,'Choose a fresh WWQA evidence directory')
mkdirSync(out,{recursive:true})
const port=Number(process.env.FAMILY_PORT||4975),origin='http://127.0.0.1:'+port
const url=origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||'webgl')
const dir=mkdtempSync(join(tmpdir(),'family-graphics-'))
const device=token(),pin=String(randomInt(1000,10000))
const report={checks:[],errors:[]}
const save=()=>writeFileSync(join(out,'graphics.json'),JSON.stringify(report,null,2))
let browser,server
try{
  const game=new Game(firstWorld()),pilot=game.create('Survey','#489db7',0)
  game.connect(pilot.id)
  const ship=game.s.fleet[pilot.id+'-Kestrel']
  const pose={x:-384.17,z:255.7,y:game.world(0).terrain.height(-384,256)+65,yaw:0,pitch:-.42}
  Object.assign(ship,pose,{air:true,cruise:false})
  Object.assign(pilot,pose)
  game.board(pilot,ship);game.carry(ship)
  game.world(0).p.sky={hour:9,paused:true,wind:1,tick:0,cycle:120}
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(game.snapshot(),{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  browser=await chromium.launch({headless:true,executablePath:process.env.HEADLESS_CHROMIUM,
    args:process.env.SOFTWARE_GL?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[]})
  const deviceScaleFactor=process.env.CI?.5:1.75
  const page=await browser.newPage({viewport:{width:960,height:650},deviceScaleFactor})
  page.setDefaultTimeout(150000)
  page.on('pageerror',e=>report.errors.push(e.message.slice(0,240)))
  page.on('console',m=>{if(/GPUValidationError|shader error|Terrain worker unavailable/i.test(m.text()))report.errors.push(m.text().slice(0,240))})
  await page.addInitScript(()=>{
    if(!localStorage.getItem('crew-settings'))
      localStorage.setItem('crew-settings',JSON.stringify({drag:true,master:0,quality:'balanced'}))
    window.arrival=[]
    function check(){
      if(window.crewReport?.().position){
        const {terrain,scene}=crewField()
        window.arrival.push({tiles:terrain.tiles,pending:terrain.pending,trees:scene.userData.forestStats.tiles})
      }
      if(window.arrival.length<8)requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(url)
  await page.waitForFunction(()=>document.querySelector('#roster button'))
  await page.evaluate(pin=>{
    document.querySelector('#roster button').click()
    document.querySelector('#pin').value=pin
    document.querySelector('#join').click()
  },pin)
  await page.waitForFunction(()=>window.arrival.length>0)
  const shot=tag=>page.screenshot({path:join(out,tag+'.jpg'),type:'jpeg',quality:90,scale:'css'})
  async function check(name,detail){
    const state=await page.evaluate(name=>{
      const control=document.querySelector('#quality')
      if(control.value!==name){
        control.value=name
        control.dispatchEvent(new Event('input',{bubbles:true}))
      }
      const {preset,density,shadows,shadowSize}=crewField()
      return {preset,density,shadows,shadowSize,saved:JSON.parse(localStorage.getItem('crew-settings')).quality}
    },name)
    assert.equal(state.preset,name)
    assert.equal(state.saved,name)
    assert.equal(state.shadows,detail>0)
    const side=[0,1536,2048,2560][detail]
    await page.waitForFunction(({detail,side})=>{
      const field=crewField()
      if(field.detail!==detail)return false
      if(crewReport().backend!=='WebGL 2')return true
      const sun=field.scene.getObjectByName('Clouds, canyon haze and sky').children.find(o=>o.userData.sun)
      return (sun.shadow.map?.width??0)===side
    },{detail,side})
    const frame=await page.evaluate(()=>{
      const {scene,detail,terrain}=crewField()
      const {backend,position}=crewReport()
      return {backend,position,detail,terrain,trees:scene.userData.forestStats}
    })
    assert.ok(!frame.terrain.fallback)
    assert.ok(frame.terrain.pending<=4)
    if(frame.backend==='WebGL 2')assert.equal(state.shadowSize??0,side)
    report.checks.push({...state,...frame})
    save()
    console.log(name,frame.backend,state.density,frame.terrain.tiles,frame.trees.tiles)
  }
  await check('balanced',1)
  await shot('join')
  await page.evaluate(()=>document.querySelector('#preferences').click())
  await check('low',0)
  await check('high',2)
  await check('ultra',3)
  assert.equal(report.checks[2].density,Math.min(1.55,deviceScaleFactor))
  assert.equal(report.checks[3].density,Math.min(1.65,deviceScaleFactor))
  await page.evaluate(()=>document.querySelector('#quality').scrollIntoView({block:'center'}))
  await shot('options')
  report.arrival=await page.evaluate(()=>window.arrival)
  save()
  // Keep Options open until the relocation arrives. Wind starts drifting the
  // Kestrel as soon as the pilot resumes, even without steering.
  const next=server.game.s.fleet[ship.id]
  next.z-=261
  server.game.carry(next)
  console.log('Relocation target',next.z)
  await page.waitForFunction(z=>Math.abs(crewReport().position[2]-z)<1,next.z)
  report.flight=await page.evaluate(()=>({position:crewReport().position,terrain:crewField().terrain}))
  await page.evaluate(()=>document.querySelector('#done').click())
  await shot('flight')
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('#roster button'))
  report.reload=await page.evaluate(()=>document.querySelector('#quality').value)
  assert.equal(report.reload,'ultra')
  // The socket checkpoint already contains the immediate footprint. This
  // observer can run before the game's animation callback. That callback
  // should prepare trees and dispatch terrain by the next observation.
  assert.ok(report.arrival[0].tiles>=4)
  const firstTick=report.arrival.slice(0,2).find(sample=>sample.pending>0)
  assert.ok(firstTick&&firstTick.tiles>=4&&firstTick.trees>=4)
  assert.deepEqual(report.errors,[])
  console.log('Landing sections, live presets, shadows, flight and persistence passed')
  report.passed=true
}finally{
  save()
  if(browser)await browser.close()
  if(server)await server.close()
  rmSync(dir,{recursive:true,force:true})
}
