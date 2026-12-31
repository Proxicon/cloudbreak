// Exercise real weapon, extractor, HUD, audio mixer and checkpoint data on
// disposable saves. Do not launch this against the persistent family service.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnRock} from '../src/space-mining.js'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {GAME,WWQA,ORBIT_RENDERER='native'}=process.env
assert(WWQA)
mkdirSync(WWQA,{recursive:true})
const family=process.argv.includes('family'),miner=process.argv.includes('miner')
const prefix=(family?'crew':'solo')+'-'+ORBIT_RENDERER+(miner?'-miner':'')
const browser=await chromium.launch({channel:'msedge'})
const page=await browser.newPage({viewport:{width:1360,height:768}})
let dir,server,ship
const errors=[]
const shot=name=>page.screenshot({path:join(WWQA,prefix+'-'+name+'.png')})
page.on('pageerror',e=>errors.push(e.message))
const wait=ms=>page.waitForTimeout(ms)
const fire=()=>family?page.keyboard.press('p'):page.mouse.click(680,384)
const rock={x:5100,y:30014,z:0}
const pose={x:5100,y:30000,z:74,yaw:0,pitch:0}
async function loadCrew(){
  const {Game,firstWorld,run}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  const port=+(process.env.FAMILY_PORT||4898),origin='http://127.0.0.1:'+port
  const g=new Game(firstWorld()),p=g.create('Sampler','#78cdbc',0),starter=g.s.fleet[p.id+'-Kestrel']
  const k=miner?{...starter,miner:true,id:p.id+'-Miner-1',serial:1}:starter
  if(miner)g.s.fleet[k.id]=k
  const device=token(),pin=String(1000+Math.floor(9000*Math.random()))
  g.connect(p.id)
  Object.assign(k,pose,{air:true});Object.assign(p,pose);g.board(p,k)
  spawnRock(g.s.asteroids,0,rock,'small')
  dir=mkdtempSync(join(tmpdir(),'orbital-test-'))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  ship=server.game.s.fleet[k.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+ORBIT_RENDERER)
  await page.getByRole('button',{name:'Sampler',exact:true}).click()
  await page.fill('#pin',pin);await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:120000})
}
async function loadSolo(){
  const url=new URL(GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+ORBIT_RENDERER
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
  await page.click('#play')
  const belt=(await import('../src/asteroids.js')).newBelt()
  spawnRock(belt,0,rock,'small')
  await page.evaluate(({pose,belt,miner})=>{
    const q=window.cloudbreakQA,t=q.trip
    if(miner){
      q.industry.spawnMiner()
      const saved=q.industry.snapshot()
      saved.yard.active=1
      q.industry.restore(saved)
    }
    t.board()
    Object.assign(t.state,{flight:'hover',yaw:0,view:0,pitch:0,velocity:0,dock:-1})
    t.state.sky.asteroids=belt
    t.ship.set(pose.x,pose.y,pose.z)
  },{pose,belt,miner})
}
try{
  await installIndustryTap(page)
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.52}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,volume:.52}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',drag:true,master:.52}))
  })
  await (family?loadCrew():loadSolo())
  await wait(1500)
  await startIndustryTap(page)
  await page.keyboard.press('u')
  await wait(380)
  await shot('scan')
  await fire()
  await wait(1000)
  await shot('fracture')
  await page.keyboard.press('4')
  await wait(340)
  await fire()
  await wait(650)
  await shot('beam')
  await page.waitForFunction(miner=>document.getElementById('orbital-survey').textContent.includes('Hold   '+(miner?10:4)+' '),miner,{timeout:15000})
  const bag=family?server.game.s.industry.yard.holds[ship.id]:await page.evaluate(()=>cloudbreakQA.industry.hold)
  assert.equal(bag.ironOre,miner?10:4)
  await stopIndustryTap(page,prefix+'-extraction',['starsonar','starcrack','starlock','starrelease',...miner?['starcannon']:[]])
  if(!miner){
    await startIndustryTap(page)
    const before={x:550,y:26200,z:8500,yaw:0,pitch:0,velocity:190}
    if(family){
      Object.assign(ship,before,{cruise:true})
    }else await page.evaluate(q=>{
      const t=cloudbreakQA.trip
      Object.assign(t.state,q,{flight:'cruise',view:0})
      t.ship.set(q.x,q.y,q.z)
    },before)
    const until=Date.now()+26000
    const amount=()=>family?ship.orbit:page.evaluate(()=>cloudbreakQA.trip.state.sky.afterburner)
    while(await amount()<.85&&Date.now()<until)await wait(120)
    assert.ok(await amount()>=.85,'boost active')
    await shot('boost')
    while(await amount()>.1&&Date.now()<until)await wait(120)
    assert.ok(await amount()<=.1,'automatic braking')
    await stopIndustryTap(page,prefix+'-boost',['starignite','starbrake'])
  }
  assert.deepEqual(errors,[])
  console.log(prefix,'actual plasma, scan, cutter and hull credit passed',bag)
}catch(e){
  await shot('failure').catch(()=>{})
  console.log(prefix,errors.slice(0,4),await page.evaluate(()=>({
    survey:document.querySelector('#orbital-survey')?.textContent,
    tool:document.querySelector('.equipment')?.textContent,
    at:window.crewReport?.().position??window.cloudbreakQA?.trip.ship.toArray(),
    events:(window.crewReport?.().audio??window.cloudbreakQA?.audioReport())?.events.slice(-14).map(e=>e.key),
    sites:window.cloudbreakQA?.trip.state.sky.asteroids?.sites
  })).catch(()=>{}),server?.game?.s.asteroids.sites)
  throw e
}finally{
  await browser.close();await server?.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
