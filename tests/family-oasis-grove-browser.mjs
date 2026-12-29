// Disposable lunar grove. WWQA is a private evidence directory. Use the
// staged client and matching dedicated server on an unused loopback port.
import './fixture.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'
const listening=process.argv.includes('listen')
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
const {water}=await import('../server/oasis-water.mjs')
const base=resolve(process.env.WWQA??'planning/oasis-browser')
mkdirSync(base,{recursive:true})
const dir=mkdtempSync(join(base,'grove-disposable-'))
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
const port=Number(process.env.FAMILY_PORT??4875),origin='http://127.0.0.1:'+port
const renderer=process.env.FAMILY_RENDERER??'webgl',quality=process.env.GROVE_QUALITY??'balanced'
const prefix=renderer+'-'+quality+'-'
let server,browser,page
const errors=[]
try{
  const init=new Game(firstWorld()),w=init.world(7)
  const p=init.create('Planter','#287b89',0)
  init.connect(p.id)
  init.active.get(p.id).held=false
  Object.assign(p,{planet:7,yaw:0,roots:{oak:5,royalPalm:1,dragon:1},packL:250})
  Object.assign(w.p.sky,{paused:true,hour:12})
  assert.ok(w.dig(102,102,7,2.3))
  assert.equal(water.transfer(init,7,102,100,102,5000,'pipe'),5000)
  for(const [x,species] of [[96,'royalPalm'],[102,'oak'],[108,'dragon']]){
    Object.assign(p,{x,z:109,y:w.terrain.height(x,109)})
    init.s.tick+=6
    init.action(p.id,{op:'oasis',action:'plant',species,yaw:0,planet:7,seq:init.s.tick})
  }
  for(const t of w.p.grove.trees)t.litres=48
  Object.assign(p,{x:102,z:113,y:w.terrain.height(102,113)})
  init.disconnect(p.id)
  const db=store(dir,{world:init.snapshot(),admin:await pinHash(token())})
  try{db.approve(device,'Disposable');db.save(init.s,{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST??'dist'})
  const game=server.game,sites=game.world(7).p.grove.trees
  const pilot=game.s.players[p.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??(process.platform==='win32'?'msedge':'chromium'),args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({viewport:{width:1280,height:760},deviceScaleFactor:Number(process.env.GROVE_SCALE??1)})
  page.setDefaultTimeout(70000)
  page.on('pageerror',e=>{console.log('Browser error',e.stack?.slice(0,300));errors.push(e.message)})
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240))})
  page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const f=JSON.parse(payload)
    if(f.error)console.log('Action rejected',f.error)
  }))
  if(listening)await installIndustryTap(page)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer+'&quality='+quality)
  await page.getByRole('button',{name:'Planter',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForSelector('#hud:visible')
  await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps)
  await page.waitForFunction(()=>crewField().scene.children.some(m=>m.name.startsWith('Forest / oak')&&m.count))
  const capture=async name=>{
    await page.waitForTimeout(450)
    await page.screenshot({path:join(base,prefix+name+'.jpg'),quality:93})
    console.log(name,await page.evaluate(()=>({
      backend:crewReport().backend,frames:document.querySelector('canvas').dataset.fps,
      visible:crewField().scene.children.filter(m=>m.visible&&m.name.startsWith('Oasis ·')).length
    })))
  }
  await page.waitForTimeout(1200)
  await capture('seedlings')
  await page.mouse.click(640,380)
  await page.waitForFunction(()=>document.pointerLockElement)
  console.log('Captured pointer')
  await page.keyboard.down('4')
  await page.waitForSelector('#toolModes:visible')
  console.log('Choosing water')
  await page.keyboard.press('2')
  await page.keyboard.up('4')
  await page.waitForFunction(()=>crewField().scene.userData.oasisMode==='spray')
  await page.waitForFunction(()=>document.pointerLockElement)
  if(listening)await startIndustryTap(page)
  const before=sites[1].litres
  await page.mouse.down({button:'right'})
  await page.waitForFunction(()=>crewField().scene.children.some(m=>m.name==='Oasis · spray and refill'&&m.count>0))
  await capture('hose')
  await page.mouse.up({button:'right'})
  assert.ok(pilot.packL<250&&sites[1].litres>=before+10,'spray reaches the centre oak')
  await page.keyboard.press('1')
  // Centre the canopies instead of looking down at the planting point.
  await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{movementY:-199})))
  await page.keyboard.press('c')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='chase')
  Object.assign(pilot,{z:138,y:game.world(7).terrain.height(102,138)})
  // Stage the ageing snapshots on the disposable server. The simulation
  // tests check real water use and elapsed hours independently.
  for(const t of sites)Object.assign(t,{litres:500,age:90000,stress:0})
  await page.waitForTimeout(900)
  await capture('veterans')
  if(listening)await stopIndustryTap(page,'grove',['oasishose','oasisgreen'])
  for(const t of sites)t.stress=.92
  await capture('wilting')
  for(const t of sites)t.stress=0
  await capture('recovery')
  for(const t of sites){t.dead=true;t.stress=1}
  await capture('dead')
  assert.deepEqual(errors,[])
} catch(e){
  if(page)await page.screenshot({path:join(base,prefix+'error.jpg'),timeout:8000}).catch(()=>{})
  throw e
} finally{
  await browser?.close()
  await server?.close()
  if(dirname(dir)===base)rmSync(dir,{recursive:true,force:true})
}
