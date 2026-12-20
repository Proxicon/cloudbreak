import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {run,firstWorld} from '../dist-server/index.mjs'
import {token,pinHash,store} from '../server/storage.mjs'
const dist=process.env.FAMILY_DIST||'dist',out=process.env.FAMILY_EVIDENCE
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-e2e-')),password=token(),port=+process.env.FAMILY_PORT||4291
const origin='http://127.0.0.1:'+port
const db=store(dir,{admin:await pinHash(password),world:firstWorld()});db.close()
const server=await run(dir,port,origin,{dist})
let browser
const errors=[],pages=[]
const updates=new Map()
async function received(page,check,label){
  const end=Date.now()+(process.env.CI?90000:15000)
  while(Date.now()<end){
    if(check(updates.get(page)))return
    await page.waitForTimeout(100)
  }
  throw Error('Missing server update: '+label)
}
async function snapshot(page,file){
  if(out){mkdirSync(out,{recursive:true});await page.screenshot({path:join(out,file+'.png'),timeout:30000})}
}
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium'),args:['--enable-unsafe-swiftshader']})
  for(const [i,name] of ['Atlas','Vesper'].entries()){
    const page=await browser.newPage({deviceScaleFactor:process.env.CI?.5:1,viewport:{width:1100,height:680}})
    pages.push(page)
    page.setDefaultTimeout(process.env.CI?90000:60000)
    // The builder renders both tabs on the CPU. Pace animation frames there so
    // SwiftShader cannot queue unbounded draws ahead of input and network events.
    // The server clock, WebSockets, keyboard and pointer remain real-time.
    if(process.env.CI)await page.addInitScript(()=>{
      const next=window.requestAnimationFrame.bind(window)
      const cancel=window.cancelAnimationFrame.bind(window)
      const delayed=new Map()
      let id=0
      window.requestAnimationFrame=callback=>{
        if(!document.querySelector('canvas'))return next(callback)
        const key=--id
        delayed.set(key,setTimeout(()=>{
          delayed.delete(key)
          next(callback)
        },1200))
        return key
      }
      window.cancelAnimationFrame=key=>{
        if(key>=0)return cancel(key)
        clearTimeout(delayed.get(key))
        delayed.delete(key)
      }
    })
    page.on('websocket',socket=>{
      socket.on('framereceived',({payload})=>{
        const f=JSON.parse(payload)
        if(f.map)updates.set(page,f.map)
      })
      socket.on('close',()=>console.log('Socket closed',name))
    })
    page.on('pageerror',e=>{errors.push(e.message);console.log('browser error',e.message.slice(0,160))})
    page.on('response',r=>{if(!r.ok())console.log('HTTP',r.status(),new URL(r.url()).pathname)})
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))})
    await page.goto(origin+'/?renderer='+(process.env.FAMILY_RENDERER||'webgl')+(process.env.CI?'&quality=low':''))
    await page.click('#manage')
    await page.fill('#pass',password)
    await page.fill('#callsign','Station '+i)
    await page.click('#parent .launch')
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Ready')
    await page.selectOption('#command','create')
    await page.fill('#callsign',name)
    await page.fill('#newpin','0782')
    await page.selectOption('#cut',String(i))
    if(i)await page.fill('#paint','#ee7744')
    await page.click('#parent .launch')
    await page.waitForFunction(name=>document.querySelector('#records').textContent.includes(name),name)
    await page.click('#back')
    await page.getByRole('button',{name,exact:true}).click()
    if(i)await snapshot(page,'pilots')
    await page.fill('#pin','0782')
    await page.click('#join')
    await page.waitForSelector('#hud:visible')
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps,null,{polling:500})
    console.log('Pilot in Home',name)
  }
  const [a,b]=pages
  await a.waitForFunction(()=>document.querySelector('#crew').textContent.includes('Vesper'))
  await b.waitForFunction(()=>document.querySelector('#crew').textContent.includes('Atlas'))
  await snapshot(a,'deck')
  await a.bringToFront()
  await a.keyboard.press('g')
  await received(b,m=>m?.changes.length===1,'dig on passenger screen')
  await b.bringToFront()
  await b.keyboard.press('Tab')
  await b.locator('#options button').filter({hasText:'Build'}).click()
  await b.waitForFunction(()=>document.querySelector('#wheel').hidden)
  await received(a,m=>m?.buildings.length===1,'foundation on pilot screen')
  await a.bringToFront()
  await a.keyboard.press('e')
  await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Pilot'))
  await b.bringToFront()
  await b.keyboard.press('Tab')
  await b.locator('#options button').filter({hasText:'Board'}).click()
  await b.locator('#options button').filter({hasText:'Atlas'}).click()
  await b.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Passenger'))
  await a.bringToFront()
  await a.mouse.wheel(0,112)
  await a.locator('#options button').filter({hasText:'Seabed'}).hover()
  await snapshot(a,'kestrel')
  await a.keyboard.press('Enter')
  await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('seabed'))
  assert.equal(server.game.s.bombs.length,0)
  assert.equal(server.game.s.planets[0].changes.length,1)
  assert.equal(server.game.s.planets[0].buildings.length,1)
  if(!process.env.CI){
    // Run the captured-mouse sequence on a desktop browser. The CI container
    // uses two background tabs with throttled software rendering.
    const ship=Object.values(server.game.s.fleet).find(v=>v.driver)
    const until=async fn=>{
      const end=Date.now()+8000
      while(!fn()&&Date.now()<end)await a.waitForTimeout(50)
      assert.ok(fn(),String(fn))
    }
    await a.mouse.click(540,330)
    await a.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
    assert.equal(server.game.s.bombs.length,0)
    await a.keyboard.down('Space')
    await until(()=>ship.y>55)
    await a.keyboard.up('Space')
    await a.keyboard.press('f')
    await until(()=>ship.cruise)
    await a.mouse.move(660,244,{steps:8})
    await until(()=>ship.yaw<-.1&&ship.pitch>.08&&ship.velocity>80)
    await a.keyboard.press('c')
    await until(()=>ship.rollDirection===-1&&ship.rollStart!=null)
    // Leave the protected Home landing zone before testing either weapon.
    await until(()=>Math.hypot(ship.x-15,ship.z-33)>120)
    await snapshot(a,'cruise')
    await a.keyboard.press('Tab')
    await a.waitForFunction(()=>!document.pointerLockElement&&!document.querySelector('#wheel').hidden)
    await until(()=>!ship.cruise)
    await a.locator('#options button').filter({hasText:'Surface'}).click()
    await a.waitForFunction(()=>!!document.pointerLockElement)
    await until(()=>ship.mode==='surface')
    await a.mouse.click(510,345)
    await until(()=>server.game.s.bombs.some(b=>b.mode==='plasma'))
    await a.waitForTimeout(950)
    await a.mouse.click(510,345,{button:'right'})
    await until(()=>server.game.s.bombs.some(b=>b.mode==='surface'))
    console.log('Pointer lock, flight, roll, wheel recapture and both weapons OK')
  }
  assert.deepEqual(errors,[])
  console.log('Two sessions, synchronized edits, crew, wheel OK')
}catch(error){
  for(const p of pages)console.log('Last crew state',await p.evaluate(()=>({
    fps:document.querySelector('canvas')?.dataset.fps,
    visible:!document.hidden,station:document.querySelector('#seat')?.textContent,
    wheel:!document.querySelector('#wheel')?.hidden,options:document.querySelector('#options')?.childElementCount
  })).catch(()=>null))
  throw error
}finally{
  for(const p of pages)if(!p.isClosed())await snapshot(p,'last-'+pages.indexOf(p)).catch(()=>{})
  await browser?.close()
  await server.close()
  rmSync(dir,{recursive:true,force:true})
}
