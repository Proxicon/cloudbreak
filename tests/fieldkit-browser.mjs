// Exercise the actual multiplayer UI against a disposable pilot and world.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {run,firstWorld,Game} from '../dist-server/index.mjs'
import {store,pinHash,token} from '../server/storage.mjs'

const port=Number(process.env.FAMILY_PORT||4983),origin='http://127.0.0.1:'+port
const out=process.env.WWQA,renderer=process.env.FAMILY_RENDERER||'gelatin'
const game=new Game(firstWorld()),p=game.create('Gardener','#75e9c6',0)
p.stock={stone:2245,basalt:865,granite:930,obsidian:78,tungstenOre:1,hardwood:1148,timber:939,ironOre:612,iron:13,copper:6,titanium:3,helios:3}
p.roots={oak:4,scotsPine:3,jacaranda:5,datePalm:1}
p.packL=210
if(out)mkdirSync(out,{recursive:true})
const dir=mkdtempSync(join(out??tmpdir(),'kit-test-'))
let server,browser
try{
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{db.approve(device,'Temporary');db.save(game.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium'),
    args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:1360,height:768},deviceScaleFactor:Number(process.env.KIT_SCALE??1)})
  page.setDefaultTimeout(45000)
  const shot=async id=>{
    if(out)await page.screenshot({path:join(out,'fieldkit-'+renderer+'-'+id+'.png')})
  }
  const errors=[],events=[]
  page.on('pageerror',err=>{console.error(err.message);errors.push(err.message)})
  page.on('websocket',socket=>socket.on('framesent',({payload})=>{
    const m=JSON.parse(payload)
    if(m.op==='oasis'||m.op==='drop'||m.op==='fire'||m.op==='input'&&m.cut)events.push(m.action??m.op)
  }))
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&quality=low&renderer='+renderer)
  await page.getByRole('button',{name:p.name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:120000})
  console.log('Field kit',await page.evaluate(()=>window.crewReport().backend))
  const press=k=>page.keyboard.press(k)
  const click=selector=>page.locator(selector).first().click()
  const slot=i=>page.locator('#industry [data-slot="'+(i-1)+'"]')
  const current=id=>page.waitForFunction(id=>document.querySelector('.equipment [aria-current=true] b')?.textContent===id,id)
  const mode=async key=>{
    await page.keyboard.down(key)
    try{await page.waitForSelector('#toolModes:visible')}
    finally{await page.keyboard.up(key)}
  }
  await press('i')
  await page.waitForSelector('#industry[open] [data-item="root:oak"]')
  assert.equal(await page.locator('#industry [data-slot]').count(),7)
  assert.equal(await page.locator('[data-item="stone"] b').textContent(),'×2,245')
  await shot('start')
  await page.locator('[data-item="excavator"]').dragTo(slot(2))
  assert.equal(await slot(2).getAttribute('data-shortcut'),'excavator')
  await click('[data-item="root:oak"]')
  await press('7')
  assert.equal(await slot(7).getAttribute('data-shortcut'),'root:oak')
  await click('[data-item="root:jacaranda"]')
  await shot('pack')
  await click('[data-bag="hold"]')
  assert.equal(await page.locator('button[data-item="stone"]').count(),0)
  await click('nav [data-tab="build"]')
  await click('[data-build="1"]')
  await click('[data-material="granite"]')
  assert.equal(await page.locator('#kitMaterial').inputValue(),'granite')
  await shot('build')
  await page.setViewportSize({width:956,height:474})
  await click('nav [data-tab="pack"]')
  await click('[data-bag="pack"]')
  await shot('compact')
  assert.ok(await page.locator('#industry').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight))
  await page.setViewportSize({width:1360,height:768})
  await click('nav [data-tab="oasis"]')
  await click('[data-oasis="start"]')
  await click('[data-step="3"]')
  await click('[data-oasis="pin"]')
  await page.waitForSelector('[data-index=""]')
  await shot('activity')
  await press('i')
  await page.waitForSelector('#industry',{state:'hidden'})
  await press('7')
  await current('Oak root')
  await shot('plant')
  await press('2')
  await current('Excavator')
  await shot('slots')
  await mode('2')
  await shot('modes')
  await press('2')
  await page.waitForFunction(()=>document.querySelector('.equipment small').textContent.includes('Spray'))
  await page.mouse.click(680,384)
  await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
  await page.mouse.down({button:'right'})
  await page.waitForTimeout(500)
  await page.mouse.up({button:'right'})
  assert.ok(events.includes('spray'))
  await mode('2')
  await press('1')
  await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
  await page.mouse.click(680,384,{button:'right'})
  await page.mouse.click(680,384)
  await page.waitForTimeout(250)
  assert.ok(events.includes('restore')&&events.includes('input'),JSON.stringify(events))
  await press(',')
  await page.check('#drag')
  await click('#done')
  await page.waitForSelector('#logbook',{state:'hidden'})
  events.length=0
  await press('p')
  await page.mouse.click(680,384,{button:'right'})
  await page.waitForTimeout(250)
  assert.ok(events.includes('input')&&events.includes('restore'),JSON.stringify(events))
  assert.ok(!events.some(e=>e==='drop'||e==='fire'))
  assert.deepEqual(errors,[])
  console.log('Field kit, slots, drag, mode and primary input checks passed')
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
