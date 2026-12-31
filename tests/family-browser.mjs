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
const updates=new Map(),salvos=new Map(),otherSuit=new Map()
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
    // Headless Chromium leaves both tabs visible. Pace the two software
    // renderers independently after each has drawn its first scene. Leave
    // the CPU free for socket heartbeats while the other pilot is acting.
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
        },!document.querySelector('canvas').dataset.fps?1200:
          window.backgroundPilot?9000:3000))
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
        if(f.error)console.log('Rejected action',f.error)
        if(f.map){
          // Observe actual cuts even when rain or a cave-only update arrives
          // before the next browser poll. Edit offsets include both kinds.
          const seen=updates.get(page)?.changes??[]
          const changes=f.editOffset===undefined?[]:seen.slice(0,f.editOffset)
          changes.push(...f.map.changes??[])
          updates.set(page,{...updates.get(page),...f.map,changes})
        }
        if(f.pilots)otherSuit.set(page,f.pilots.find(q=>q.name!==name))
        const pair=f.bombs?.filter(b=>b.family==='wingorb'&&b.source==='Kestrel')
        if(pair?.length===2)salvos.set(page,pair.map(b=>b.id))
      })
      socket.on('close',()=>console.log('Socket closed',name))
    })
    page.on('pageerror',e=>{errors.push(e.message);console.log('browser error',e.message.slice(0,160))})
    page.on('response',r=>{if(!r.ok())console.log('HTTP',r.status(),new URL(r.url()).pathname)})
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))})
    await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||'webgl')+(process.env.CI?'&quality=low':''))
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
    console.log('Pilot in Home',name,await page.evaluate(()=>{const {backend,low}=window.crewReport();return {backend,low}}))
    if(process.env.CI)await page.evaluate(()=>{window.backgroundPilot=true})
  }
  const [a,b]=pages
  const focus=async page=>{
    if(process.env.CI){
      await Promise.all(pages.map(p=>p.evaluate(background=>{window.backgroundPilot=background},p!==page)))
    }
    await page.bringToFront()
  }
  await focus(a)
  await a.waitForFunction(()=>document.querySelector('#crew').textContent.includes('Vesper'))
  await b.waitForFunction(()=>document.querySelector('#crew').textContent.includes('Atlas'))
  await snapshot(a,'deck')
  const until=async (fn,timeout=10000)=>{
    const end=Date.now()+timeout
    while(!fn()&&Date.now()<end)await a.waitForTimeout(50)
    assert.ok(fn(),String(fn))
  }
  if(!process.env.CI){
    await a.keyboard.press(',')
    const quality=a.locator('#weatherQuality')
    for(const [value,steps] of [['low',6],['high',22],['medium',13]]){
      await quality.selectOption(value)
      await a.waitForFunction(n=>crewReport().samples===n,steps)
      assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem('crew-settings')).weatherQuality),value)
      assert.equal(await b.evaluate(()=>crewReport().samples),13)
    }
    await a.click('#done')
    const pilot=Object.values(server.game.s.players)[0]
    await a.click('#preferences')
    await a.locator('#suit-colour').fill('#ffdc34')
    await a.selectOption('#flame','gas')
    await until(()=>otherSuit.get(b)?.color==='#ffdc34'&&otherSuit.get(b)?.flame==='gas')
    await snapshot(a,'appearance')
    await a.click('#done')
    await a.keyboard.press('Tab')
    await a.locator('#options button').filter({hasText:'Recall'}).hover()
    await snapshot(a,'recall')
    await a.keyboard.press('Escape')
    await a.mouse.click(540,330)
    await a.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
    await a.keyboard.down('Shift')
    await a.keyboard.down('w')
    await until(()=>pilot.y>=23.5)
    await a.keyboard.up('w')
    await snapshot(a,'upper-deck')
    await a.keyboard.down('s')
    await until(()=>pilot.y===16&&pilot.z>42)
    await a.keyboard.up('s')
    await a.keyboard.up('Shift')
    await a.keyboard.press('Escape')
    await a.waitForFunction(()=>!document.pointerLockElement)
    await a.waitForTimeout(350)
    const heading=pilot.yaw
    await a.mouse.move(200,200)
    await a.waitForTimeout(200)
    assert.equal(pilot.yaw,heading)
    await a.keyboard.press('c')
    await a.waitForFunction(()=>document.querySelector('canvas').dataset.view==='chase')
    await a.keyboard.down('c');await a.waitForTimeout(620);await a.keyboard.up('c')
    await a.waitForSelector('#hail-screen')
    assert.equal(await a.locator('#hail-screen strong').textContent(),'Kestrel')
    await a.keyboard.press('e')
    await until(()=>server.game.s.fleet[pilot.id+'-Kestrel'].recalled)
    console.log('Climbed and descended, Escape released mouse, ship recalled')
  }
  if(process.env.CI){
    await a.keyboard.press('h')
    await a.waitForFunction(()=>document.querySelector('#help').textContent.includes('My Kestrel'),null,{timeout:90000})
  }
  await a.keyboard.press('g')
  await received(b,m=>m?.changes.filter(e=>!e.drift).length===1,'dig on passenger screen')
  await focus(b)
  // This scenario isolates the old quick-build action. Mining has its own two-client rehearsal.
  const builder=Object.values(server.game.s.players).find(p=>p.name==='Vesper')
  // A permanent slab must not occupy the moving fortress deck.
  const prior={x:builder.x,y:builder.y,z:builder.z,yaw:builder.yaw}
  Object.assign(builder,{x:360,z:0,y:server.game.world(0).floor(360,0),yaw:0})
  builder.stock.stone=1
  await b.waitForFunction(()=>window.crewReport().industry.stock.stone===1)
  await b.keyboard.press('Tab')
  await b.locator('#options button').filter({hasText:'Build'}).click()
  await b.waitForFunction(()=>document.querySelector('#wheel').hidden)
  await received(a,m=>m?.buildings.length===1,'foundation on pilot screen')
  assert.equal(builder.stock.stone,undefined)
  Object.assign(builder,prior)
  await focus(a)
  await a.keyboard.press('e')
  await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Pilot'))
  await focus(b)
  await b.keyboard.press('Tab')
  await b.locator('#options button').filter({hasText:'Board'}).click()
  await b.locator('#options button').filter({hasText:'Atlas'}).click()
  await b.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Passenger'))
  await focus(a)
  await a.mouse.wheel(0,112)
  await a.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
  assert.equal(await a.locator('#wheel').isVisible(),false)
  await a.keyboard.press('1')
  await a.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Plasma')
  await a.keyboard.press('Tab')
  await a.locator('#options button').filter({hasText:'Seabed'}).hover()
  await snapshot(a,'kestrel')
  await a.keyboard.press('Enter')
  await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('seabed'))
  assert.equal(server.game.s.bombs.length,0)
  const ground=server.game.s.planets[0]
  assert.equal(ground.changes.filter(e=>!e.drift).length,1)
  assert.equal(ground.changes.filter(e=>e.drift).length,ground.geology.revision)
  assert.equal(server.game.s.planets[0].buildings.length,1)
  if(!process.env.CI){
    // Run the captured-mouse sequence on a desktop browser. The CI container
    // uses two background tabs with throttled software rendering.
    const ship=Object.values(server.game.s.fleet).find(v=>v.driver)
    await a.mouse.click(540,330)
    await a.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
    assert.equal(server.game.s.bombs.length,0)
    assert.equal(await a.locator('#alwaysRun').isChecked(),true)
    assert.ok(!ship.shield)
    await a.keyboard.press('y')
    await until(()=>ship.shield)
    await a.waitForTimeout(850)
    const heard=async(...keys)=>a.waitForFunction(wanted=>{
      const {events,failed}=window.crewReport().audio
      return !failed.length&&wanted.every(key=>events.some(e=>e.key===key))
    },keys,{timeout:6000})
    await heard('fieldrise','fieldhold')
    await snapshot(a,'shield')
    await a.keyboard.down('Space')
    await until(()=>ship.spool>0)
    assert.ok(!ship.shield)
    await until(()=>ship.y>55)
    await heard('fielddrop','fanstart','fanhover','vectorwash')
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
    await until(()=>salvos.has(a)&&salvos.has(b))
    assert.deepEqual(salvos.get(a),salvos.get(b))
    await a.waitForFunction(()=>window.crewReport().feedback?.op==='fire'&&window.crewReport().feedback.drawn)
    assert.equal(await b.evaluate(()=>window.crewReport().feedback?.op),undefined,'remote pilot cannot predict another pilot’s input')
    await a.waitForTimeout(950)
    await a.mouse.click(510,345,{button:'right'})
    await until(()=>server.game.s.bombs.some(b=>b.mode==='surface'))
    await a.waitForFunction(()=>window.crewReport().feedback?.op==='drop'&&window.crewReport().feedback.drawn)
    console.log('Pointer lock, flight, roll, wheel recapture and both weapons OK')
    // Clear the blast radius and the fortress before landing.
    const drop={x:ship.x,z:ship.z}
    await a.keyboard.down('w')
    await until(()=>Math.hypot(ship.x-drop.x,ship.z-drop.z)>120)
    await a.keyboard.up('w')
    // A clear sky miss can now travel 26 km at 930 m/s.
    await until(()=>server.game.s.bombs.length===0,36000)
    await a.waitForTimeout(250)
    await a.keyboard.press('l')
    await a.waitForFunction(()=>document.querySelector('#torch').getAttribute('aria-pressed')==='true')
    await a.keyboard.press('l')
    await a.keyboard.press('v')
    const w=server.game.world(0)
    await until(()=>!ship.task&&ship.y<=Math.max(w.floor(ship.x,ship.z),w.water(ship.x,ship.z))+1)
    await a.keyboard.press('e')
    const pilot=Object.values(server.game.s.players)[0]
    await until(()=>!pilot.seat)
    // The pilot leaving advances the seat epoch. Wait for the passenger's
    // own display to acknowledge the handover before sending another action.
    await b.bringToFront()
    await b.waitForFunction(()=>/Take controls|Held /.test(document.querySelector('#seat').textContent))
    await b.keyboard.press('e')
    await until(()=>!Object.values(server.game.s.players)[1].seat)
    await a.bringToFront()
    // Place the disposable test pilot just outside pickup range. Only walk
    // input crosses the boundary.
    const item=server.game.items(0)[0]
    Object.assign(pilot,{x:item.x,z:item.z+8,y:server.game.world(0).floor(item.x,item.z+8),vy:0})
    await a.waitForTimeout(300)
    await a.keyboard.down('w')
    await until(()=>pilot.discoveries.includes(item.id))
    await a.keyboard.up('w')
    await a.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Relic collected'))
    assert.deepEqual(ship.items,[item.id])
    await snapshot(a,'pickup')
    console.log('Landed, exited, walked to a relic and collected it')
    await a.keyboard.press('j')
    await until(()=>pilot.jet)
    await a.keyboard.down('Space')
    await until(()=>pilot.y>item.y+4)
    await a.keyboard.up('Space')
    await heard('lampswitch','packfire','packburn')
    await snapshot(a,'jetpack')
    await a.keyboard.press('j')
    await until(()=>!pilot.jet)
    await a.keyboard.press('h')
    await until(()=>ship.task?.kind==='recall')
    await until(()=>!ship.task)
    await heard('fanstop','rampdrive','flyby')
    await a.waitForFunction(()=>document.querySelector('#help').textContent.includes('My Kestrel'))
    await a.keyboard.press('e')
    await until(()=>ship.driver===pilot.id)
    await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Pilot'))
    await a.keyboard.press('k')
    await a.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
    await a.waitForSelector('#kestrel-panel:not([hidden])')
    const gauges=a.locator('#kestrel-panel .digits')
    assert.equal(await gauges.count(),2)
    assert.ok((await gauges.allTextContents()).every(v=>/^-?\d+$/.test(v)))
    await snapshot(a,'cabin')
    await a.keyboard.press('k')
    await a.waitForSelector('#kestrel-panel',{state:'hidden'})
    // Stage the hover above a dry patch outside the blast area.
    Object.assign(ship,{x:5,z:134,y:31,yaw:0})
    server.game.carry(ship)
    await a.keyboard.press('h')
    await a.locator('#options button').filter({hasText:'Sol'}).click()
    await a.locator('#options button').filter({hasText:'Deploy & enter'}).click()
    await until(()=>ship.task?.kind==='deploy')
    await a.waitForTimeout(1530)
    await snapshot(a,'beam')
    const sol=server.game.s.fleet[pilot.id+'-Sol']
    await until(()=>pilot.seat===sol.id)
    await a.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Sol'))
    await a.keyboard.down('Space')
    await until(()=>sol.air)
    await a.keyboard.up('Space')
    await a.waitForTimeout(400)
    await snapshot(a,'sol')
    await a.keyboard.press('k')
    await a.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
    await a.keyboard.press('l')
    await a.waitForFunction(()=>document.querySelector('#torch').getAttribute('aria-pressed')==='true')
    await a.keyboard.press('l')
    await a.keyboard.press('v')
    await until(()=>sol.task?.kind==='land')
    await until(()=>!sol.task)
    assert.equal(sol.air,false)
    const start=sol.z
    await a.keyboard.down('w')
    await until(()=>Math.abs(sol.z-start)>1)
    await a.keyboard.up('w')
    await a.keyboard.up('w')
    console.log('Jetpack, cabin, bays, beam and Sol flight, landing and walking OK')
  }
  if(process.env.FAMILY_GROUND){
    // Stage two disposable test pilots on a dry Home trail. From this point
    // use the browser controls and real WebSocket acknowledgements.
    const g=server.game,[pilot,rider]=Object.values(g.s.players)
    for(const p of [pilot,rider])if(p.seat)g.exit(p,g.s.fleet[p.seat],true)
    const seat=(page,label)=>page.waitForFunction(label=>document.querySelector('#seat').textContent.includes(label),label)
    const option=(page,label)=>page.locator('#options button').filter({hasText:label}).click()
    const stage=(p,x)=>Object.assign(p,{x,y:g.world(0).floor(x,100),z:100,yaw:0,planet:0,vy:0,swim:false,jet:false})
    const sky=g.world(0).p.sky
    Object.assign(sky,{hour:0,paused:true})
    const beam=(page,on)=>page.waitForFunction(on=>{
      const {roadLights,subBeam}=crewField().scene.userData
      return !!roadLights[3]===on&&!subBeam.on
    },on)
    const rollout=async (kind,x)=>{
      stage(pilot,x);stage(rider,x+5)
      await a.bringToFront()
      await seat(a,'On foot')
      await a.keyboard.press('Tab')
      await option(a,'Ground fleet')
      if(kind==='Kudu')await snapshot(a,'garage')
      await option(a,kind)
      await option(a,'Call')
      await until(()=>g.s.groundCalls?.[pilot.id]?.kind===kind)
      const id=pilot.id+'-'+kind
      await until(()=>g.s.fleet[id]&&!g.s.groundCalls?.[pilot.id],25000)
      const car=g.s.fleet[id]
      if(kind==='Kudu')await snapshot(a,'delivered')
      await a.waitForFunction(kind=>document.querySelector('#help').textContent.includes(kind),kind)
      await a.keyboard.press('e')
      await seat(a,kind+' · Pilot')
      await b.bringToFront()
      await b.waitForFunction(kind=>document.querySelector('#help').textContent.includes(kind),kind)
      await b.keyboard.press('e')
      await seat(b,kind+' · Passenger')
      assert.equal(rider.seat,id)
      assert.equal(rider.chair,1)
      await beam(b,true)
      assert.ok(await b.locator('#torch').isHidden())
      await a.bringToFront()
      await beam(a,true)
      assert.ok((await a.locator('#torch').innerText()).includes('Auto'))
      await a.keyboard.press('l')
      const high=page=>page.waitForFunction(()=>{
        const f=crewField().scene.userData.roadLights
        return f[3]===1&&f[18]>0
      })
      await high(a)
      assert.ok((await a.locator('#torch').innerText()).includes('Roof flood'))
      await snapshot(a,kind+'-roof-flood')
      await b.bringToFront()
      await high(b)
      await a.bringToFront()
      await until(()=>g.s.tick>=g.active.get(pilot.id).roadLights.next)
      await a.keyboard.press('l')
      await beam(a,false)
      await b.bringToFront()
      await beam(b,false)
      await b.keyboard.press('l')
      await a.bringToFront()
      assert.equal(g.roadLamps.read(car)&1,0)
      await until(()=>g.s.tick>=g.active.get(pilot.id).roadLights.next)
      await a.keyboard.press('l')
      await beam(a,true)
      assert.equal(await a.evaluate(()=>crewField().scene.userData.roadLights[18]),0)
      await a.waitForFunction(()=>crewReport().audio.events.some(e=>e.key==='roadlight'))
      await a.keyboard.down('w')
      await until(()=>car.road?.speed>4)
      const yaw=car.yaw
      await a.keyboard.down('d')
      await until(()=>Math.abs(yaw-car.yaw)>.22)
      await a.keyboard.up('d')
      await a.keyboard.up('w')
      await a.keyboard.down('Space')
      await until(()=>Math.abs(car.road.speed)<.1)
      await a.waitForFunction(()=>crewField().scene.userData.roadLights[11]===1)
      await snapshot(a,kind+'-night-braking')
      await a.keyboard.up('Space')
      await a.waitForFunction(()=>{const red=crewField().scene.userData.roadLights[11];return red>0&&red<.2})
      assert.equal(rider.x,car.x)
      assert.equal(rider.z,car.z)
      // The camera mode persists between vehicles, including the prior Sol ride.
      if(await a.locator('canvas').first().getAttribute('data-view')==='cabin')await a.keyboard.press('k')
      await a.waitForFunction(()=>document.querySelector('canvas').dataset.view==='chase')
      await a.waitForTimeout(500)
      await snapshot(a,kind+'-chase')
      await a.keyboard.press('k')
      await a.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
      await beam(a,true)
      await snapshot(a,kind+'-cabin')
      await a.keyboard.press('k')
      await a.keyboard.press('e')
      await seat(a,'On foot')
      await b.bringToFront()
      await b.keyboard.press('e')
      await seat(b,'On foot')
      await b.waitForFunction(()=>crewField().scene.userData.roadLights.every(n=>!n))
      assert.equal(car.driver,null)
      assert.equal(g.occupants(car).length,0)
      console.log(kind,'Kestrel delivery, two seats, steering, braking, views and exits OK')
    }
    await rollout('Kudu',252)
    await rollout('Springbok',325)
    await rollout('Pangolin',512)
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
