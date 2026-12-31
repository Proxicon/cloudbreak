// Open the real field client beside a natural surface lode in a disposable
// world. Setup uses QA hooks only. A normal tool selection and click must
// drive the cutter, pull FX, inventory credit and automatic shutdown.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {WWQA,GAME,RENDERER='native',QUALITY='balanced',AUDIO='1'}=process.env
assert(WWQA,'Use an isolated evidence folder')
mkdirSync(WWQA,{recursive:true})
const family=process.argv.includes('family'),miner=!process.argv.includes('kestrel')
const remote=family&&process.argv.includes('remote')
const label=['moon',remote?'remote':family?'family':'solo',miner?'miner':'kestrel',RENDERER,QUALITY].join('-')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1360,height:768}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const shot=name=>page.screenshot({path:join(WWQA,label+'-'+name+'.png')})
const pose={x:2,y:79,z:-60,yaw:0},pitch=-1.255
const query='?qa&renderer='+RENDERER+'&quality='+QUALITY
let dir,server,shipId='local'

async function crew(){
  const {Game,run,firstWorld}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  const g=new Game(firstWorld()),p=g.create('Survey','#7acabb',0)
  g.world(7)
  const driver=remote?g.create('Driller','#ffaa22',1):p
  const k=g.s.fleet[driver.id+'-Kestrel']
  const ship=miner?{...k,miner:true,id:driver.id+'-Miner-1',serial:1}:k
  shipId=ship.id
  g.s.fleet[shipId]=ship
  g.connect(driver.id)
  Object.assign(ship,pose,{planet:7,air:true})
  Object.assign(driver,pose,{planet:7})
  g.board(driver,ship)
  if(remote)Object.assign(p,{planet:7,x:-25,z:-70,y:78,jet:true,yaw:-.94})
  dir=mkdtempSync(join(WWQA,'moon-test-'))
  const device=token(),pin=String(1000+Math.floor(9000*Math.random()))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  const port=Number(process.env.FAMILY_PORT)||4878,origin='http://127.0.0.1:'+port
  server=await run(dir,port,origin,{dist:'dist'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/'+query)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin);await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:120000})
  if(!remote)await page.locator('canvas').first().dispatchEvent('mousemove',{buttons:1,movementY:Math.round(-pitch/.0025)})
}

function remoteClick(){
  const g=server.game,v=g.s.fleet[shipId]
  g.connect(v.owner)
  const input={yaw:0,pitch:0,strafe:0,move:0,lift:0,planet:7,seat:v.id,epoch:v.epoch}
  g.action(v.owner,{...input,op:'resume',seq:1})
  g.action(v.owner,{...input,op:'input',seq:2,cut:true,cutYaw:0,cutPitch:Math.atan2(64-v.y-6.5,30),
    harvestOnly:true,lockHarvest:'0,-2#0',lockKind:'ore'})
  g.action(v.owner,{...input,op:'input',seq:3})
}

async function solo(){
  const url=new URL(GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search=query
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
  await page.click('#play')
  await page.evaluate(({pose,pitch,miner})=>{
    const q=window.cloudbreakQA,t=q.trip
    if(miner){
      q.industry.spawnMiner()
      const supply=q.industry.snapshot()
      supply.yard.active=1
      q.industry.restore(supply)
    }
    t.board()
    t.travel(7,false,false,true)
    t.ship.set(pose.x,pose.y,pose.z)
    Object.assign(t.state,{flight:'hover',yaw:0,view:0,pitch,velocity:0,dock:-1})
  },{pose,pitch,miner})
}

try{
  if(AUDIO==='1')await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.5}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true,volume:.5}))
    localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.5}))
  },QUALITY)
  if(family)await crew()
  else await solo()
  await page.waitForTimeout(1100)
  if(!remote){
    await page.keyboard.press('4')
    await page.waitForFunction(()=>document.querySelector('.harvest:not([hidden])')?.textContent.includes('Ilmenite'),null,{timeout:10000})
  }
  await shot('sight')
  await page.evaluate(ship=>{
    window.moonProbe={max:0,frames:0,done:false,ship}
    const probe=window.moonProbe
    function frame(){
      const scene=window.crewField?.().scene??window.cloudbreakQA.scene
      const fx=scene.getObjectByName('Excavator · '+probe.ship)
      if(fx?.userData.lunarBeams){
        probe.max=Math.max(probe.max,scene.userData.harvestPulls.size)
        probe.frames++
      }else if(probe.frames)probe.done=true
      if(!probe.done)requestAnimationFrame(frame)
    }
    frame()
  },shipId)
  if(AUDIO==='1')await startIndustryTap(page)
  if(remote)remoteClick()
  else if(family)await page.keyboard.press('p')
  else await page.mouse.click(680,384)
  await page.waitForFunction(()=>moonProbe.frames>0,null,{timeout:10000})
  await page.waitForTimeout(270)
  await shot('beams')
  await page.waitForFunction(()=>moonProbe.done,null,{timeout:40000})
  if(remote){
    const g=server.game,v=g.s.fleet[shipId]
    g.exit(g.s.players[v.owner],v)
    g.disconnect(v.owner)
    assert.equal(g.occupants(v).length,0)
  }
  if(AUDIO==='1'){
    const mix=await stopIndustryTap(page,label,['lunarBeamStart','lunarBeamHit','lunarBeamLoop','lunarBeamStop'])
    assert(!mix.loops.some(s=>s.startsWith('lunar')))
  }
  const stats=await page.evaluate(()=>{
    const q=window.cloudbreakQA,c=window.crewReport?.()
    return {backend:c?.backend??q.state().backend,hold:c?.industry.hold??q?.industry.hold,
      stock:c?.industry.stock??q.industry.stock,...window.moonProbe,ship:undefined}
  })
  assert.equal(stats.max,miner?4:1)
  if(remote)stats.hold=server.game.s.industry.yard.holds[shipId]
  assert.equal(stats.hold.ilmenite,101)
  assert.equal(stats.stock.ilmenite,undefined)
  if(family)assert.equal(server.game.s.industry.yard.holds[shipId].ilmenite,stats.hold.ilmenite)
  if(!remote){
    await page.keyboard.press('i')
    await page.waitForSelector('#industry[open]')
    assert.match(await page.innerText('#industry'),/Ship hold/)
    await shot('hold')
  }else await shot('unoccupied')
  assert.deepEqual(errors,[])
  console.log(label,stats)
}catch(error){
  await shot('failure').catch(()=>{})
  console.log(label,errors.slice(0,3),await page.evaluate(()=>{
    const q=window.cloudbreakQA,c=window.crewReport?.()
    return {probe:window.moonProbe,at:c?.position??q?.state().at,ray:c?.ray??q?.trip.state.pitch,
      tool:document.querySelector('.equipment')?.textContent,
      notice:document.querySelector('#notice')?.textContent,
      focus:document.querySelector('.harvest')?.textContent}
  }).catch(()=>{}))
  throw error
}finally{
  await browser.close()
  await server?.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
