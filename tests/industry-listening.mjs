// Real input through the browser, with a private profile and (in family mode)
// a fresh disposable server. Nothing from the family installation is loaded.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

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
const opening='#industry[open]'
const click=selector=>page.locator(selector).first().click({timeout:6500})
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
  return r
}
async function open(tab){
  if(!await page.locator(opening).count())await press('i')
  await page.locator(opening).waitFor({timeout:5000})
  await click('#industry [data-tab="'+tab+'"]')
}
async function close(){
  if(await page.locator(opening).count())await press('Escape')
  await page.locator(opening).waitFor({state:'hidden',timeout:4000})
}
async function focus(){
  if(family&&!await page.evaluate(()=>!!document.pointerLockElement)){
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>!!document.pointerLockElement,null,{timeout:4000})
  }
}
async function site(x,z,pitch=0){
  if(family){
    const w=server.game.world(0)
    Object.assign(pilot,{x,y:w.terrain.height(x,z),z,vy:0,yaw:0})
    await page.waitForFunction(([x,z])=>{
      const p=crewReport().position
      return p&&Math.hypot(p[0]-x,p[2]-z)<.1
    },[x,z],{timeout:10000})
  }else await page.evaluate(([x,z,pitch])=>{
    const q=cloudbreakQA
    q.jumpTo(x,q.sample(x,z),z,0,pitch)
  },[x,z,pitch])
  await delay(700)
}
async function cut(label,x,z,pitch){
  await site(x,z,pitch)
  await focus()
  await press('4')
  await delay(340)
  const tree=label==='timber'
  const keys=tree?['woodstrike','woodfall','oregrab']:['orestrike','oreload','orecrack','oregrab']
  const item=label==='iron'?'ironOre':label
  const r=await listen(label,keys,async()=>{
    await page.mouse.down()
    try{
      await page.waitForFunction(id=>{
        const state=window.crewReport?.().industry??window.cloudbreakQA.industry.read()
        return state.stock[id]>=5
      },item,{polling:35,timeout:4800})
    }finally{await page.mouse.up()}
  },tree?3000:1750)
  assert.equal(r.events.filter(e=>e.key==='oregrab').length,1,'Expected one award')
}
async function survey(label){
  const r=await listen(label,['kitclick','oreping'],async()=>{
    await open('scan')
    await click('#kitScan')
  })
  assert.equal(r.events.filter(e=>e.key==='oreping').length,1,'Expected one scan')
  await shot(label)
}
async function place(action){
  const part=action==='bench'||action==='dismantle'?11:1
  const preview=action==='bench'||action==='wall'
  await open('build')
  await click('#industry [data-build="'+part+'"]')
  if(part===1)await page.selectOption('#kitMaterial','timber')
  if(preview)await shot(action+'-choice')
  if(await page.locator(opening).count())await click('#kitDeploy')
  await page.locator(opening).waitFor({state:'hidden',timeout:5000})
  await delay(550)
  await focus()
  if(preview)await shot(action+'-preview')
  await listen(action,[action==='repair'?'panelmend':'panelset'],async()=>{
    if(action==='dismantle')return press('x')
    await page.mouse.down()
    try{await delay(125)}finally{await page.mouse.up()}
  })
  await press('5')
}
async function remote(){
  const g=server.game,w=g.world(0)
  const other=g.create('Ridge','#447766',1)
  g.connect(other.id)
  let seq=0
  const act=(op,args={})=>g.action(other.id,{op,planet:0,seq:++seq,...args})
  try{
    const x=29.217587,z=-83.939440
    Object.assign(other,{x,y:w.terrain.height(x,z),z,yaw:0})
    act('resume')
    // Both distances receive the world event. Only the near listener should
    // hear the tool. Neither should receive someone else's collection chime.
    for(const near of [false,true]){
      await site(x+(near?5:130),z+2)
      await delay(1700)
      const r=await listen(near?'remote-near':'remote-far',near?['orestrike','oreload']:[],async()=>{
        const input={move:0,strafe:0,lift:0,yaw:0,pitch:-.073260}
        const start=g.s.tick
        act('input',{...input,cut:true})
        act('input',{...input,cut:false})
        await delay(410)
        assert(g.industryEvents.some(e=>e.tick>=start&&e.actor===other.id&&e.action==='mine'))
      })
      assert(!r.events.some(e=>e.key==='oregrab'))
      if(!near)assert(!r.events.some(e=>['orestrike','oreload'].includes(e.key)))
    }
  }finally{g.disconnect(other.id)}
}
async function aboard(){
  if(family){
    const g=server.game,v=g.s.fleet.alpha
    Object.assign(pilot,{x:v.x,y:v.y+23.5,z:v.z})
    g.board(pilot,v)
    await page.waitForFunction(()=>crewReport().industry?.station)
  }else await page.evaluate(()=>cloudbreakQA.fortress())
  await delay(1400)
  await open('pack')
  const locker=await page.locator('#kitStore option').evaluateAll(nodes=>
    nodes.find(n=>n.textContent.includes('Alpha'))?.value)
  assert(locker,'Fortress locker unavailable')
  await page.selectOption('#kitStore',locker)
  const moved=await listen('locker',['oregrab'],async()=>{
    await click('[data-move="iron"][data-take="0"]')
    await delay(680)
    await click('[data-move="iron"][data-take="1"]')
  })
  assert.equal(moved.events.filter(e=>e.key==='oregrab').length,2,'Store and take')
  await open('craft')
  await shot('onboard')
  await listen('onboard',['oreforge'],()=>click('[data-recipe="iron"]'),1900)
  if(family){
    await listen('copper',['oreforge'],()=>click('[data-recipe="copper"]'),1900)
    await listen('workshop',['panelmend'],()=>click('[data-recipe="vehicleScanner"]'))
    assert.equal((await stock()).vehicleScanner,1)
  }
  await close()
}
async function movingDeck(){
  // Opening the kit releases the throttle. Smelt while Alpha coasts.
  await listen('moving',['trackload','oreforge'],async()=>{
    await page.keyboard.down('w')
    try{
      await page.waitForFunction(()=>cloudbreakQA.carrierDeck.speed()>5,null,{timeout:9000})
      await open('craft')
      await click('[data-recipe="iron"]')
      const speed=await page.evaluate(()=>cloudbreakQA.carrierDeck.speed())
      assert(speed>0,'Alpha stopped before smelting')
      console.log('After smelting, Alpha is moving at',speed.toFixed(1),'m/s')
    }finally{await page.keyboard.up('w')}
  },1900)
  await close()
}
async function travel(){
  const before=await stock()
  // Stage Kestrel at chart altitude. Use the player's chart to cross to Ember.
  await page.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip
    q.park()
    t.board()
    t.state.flight='hover'
    t.ship.y=1660
  })
  await press('t')
  await page.waitForFunction(()=>cloudbreakQA.trip.menu==='space')
  await press('2')
  await page.waitForFunction(()=>cloudbreakQA.trip.planet===1&&cloudbreakQA.audioReport().world===1,
    null,{timeout:30000})
  await audioReady()
  assert.deepEqual(await stock(),before)
  assert(!(await report()).loops.includes('fort-tracks'),'Home tracks continued on Ember')
  await survey('arrival')
  await close()
}
async function reload(rejoin){
  const before=await stock(),{world,levels}=await report()
  if(family){
    await press('Escape')
    await page.waitForFunction(()=>!document.pointerLockElement)
    await Promise.all([page.waitForEvent('load'),click('#leave')])
    await rejoin()
  }else{
    assert(await page.evaluate(()=>cloudbreakQA.save()),'Could not save on Ember')
    await page.reload({timeout:90000})
    await startSolo()
  }
  await audioReady()
  assert.deepEqual(await stock(),before)
  const r=await report()
  assert.equal(r.world,world)
  assert.deepEqual(r.levels,levels)
  assert(!r.events.some(e=>['oreforge','oregrab','orestrike','panelmend'].includes(e.key)),
    'Replayed an old action after loading')
  await survey('reload')
  await close()
}
async function loadFamily(){
  const {run,firstWorld,Game}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  dir=mkdtempSync(join(tmpdir(),'cloudbreak-listen-'))
  const origin='http://127.0.0.1:'+(Number(process.env.FAMILY_PORT)||4896)
  const g=new Game(firstWorld()),p=g.create('Survey','#6599aa',0)
  // Supply the family workbench ingredients and copper for the upgrade.
  // Iron is earned in both modes. Solo starts with an empty pack.
  Object.assign(p,{x:-38,y:g.world(0).terrain.height(-38,-96),z:-96,yaw:0,
    stock:{timber:8,stone:8,copperOre:2}})
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,Number(new URL(origin).port),origin,{dist:'dist'})
  pilot=server.game.s.players[p.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  async function joinPilot(){
    await page.getByRole('button',{name:'Survey',exact:true}).click()
    await page.fill('#pin',pin).catch(()=>{throw Error('Disposable login unavailable')})
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,
      null,{timeout:90000})
  }
  await joinPilot()
  return joinPilot
}
async function loadSolo(){
  const url=new URL(process.env.GAME||'http://127.0.0.1:4895/index.html')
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
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',master:.56}))
  },musicLevel)
  const rejoin=family?await loadFamily():await loadSolo()
  await audioReady()
  console.log(prefix,await page.evaluate(()=>window.crewReport?.().backend??cloudbreakQA.state().backend))
  await cut('iron',-38,-96,-.238743)
  if(!family){
    await cut('stone',29.217587,-83.939440,-.073260)
    await cut('timber',-384.171665,280.978258,.016928)
  }
  await survey('scan')
  await open('pack')
  await shot('pack')
  await close()
  await site(240,96)
  await place('bench')
  await site(240,87)
  await open('craft')
  await shot('craft')
  await listen('smelt',['oreforge'],()=>click('#industry [data-recipe="iron"]'),1900)
  await close()
  await site(240,96)
  await place('wall')
  if(family){
    await page.keyboard.down('ArrowUp')
    try{await page.waitForFunction(()=>crewReport().ray[1]>=.04,null,{timeout:2000})}
    finally{await page.keyboard.up('ArrowUp')}
  }
  await shot('built')
  if(!family){
    const parts=await page.evaluate(()=>cloudbreakQA.habitat.save())
    const wall=parts.find(m=>m.k===1&&m.material==='timber')
    assert(wall&&parts.some(m=>m.k===11),'Expected bench and wall')
    // Trigger actual damage and destruction on a disposable wall.
    await listen('impact',['woodstrike'],()=>page.evaluate(p=>cloudbreakQA.habitat.damage(p,3),wall))
    await place('repair')
    await place('dismantle')
    assert(!await page.evaluate(()=>cloudbreakQA.habitat.save().some(m=>m.k===11)))
    await listen('breach',['panelbreak'],()=>page.evaluate(p=>cloudbreakQA.habitat.damage(p,18),wall),2600)
    await press('m')
    await delay(420)
    await listen('mute',['silent'],()=>open('pack'),650)
    await close()
    await press('m')
    await delay(500)
    await listen('resume',['kitclick'],()=>open('pack'))
    await close()
    await press('Escape')
    await delay(380)
    assert.equal((await report()).active,false)
    await click('#resume')
  }else{
    assert(pilot.stock.iron>=1)
    const parts=server.game.world(0).p.modules
    assert(parts.some(m=>m.k===11)&&parts.some(m=>m.k===1&&m.material==='timber'))
    await remote()
  }
  await aboard()
  if(!family){
    await movingDeck()
    await travel()
  }
  await reload(rejoin)
  assert.deepEqual(errors,[])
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
  if(dir&&dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-listen-'))
    rmSync(dir,{recursive:true,force:true})
}
