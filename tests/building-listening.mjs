// Usage after build: set GAME to the disposable index and WWQA to an
// evidence folder. Pass "family" to start an isolated loopback server.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {WWQA,GAME,RENDERER='native',FAMILY_PORT='4954',MUSIC}=process.env
assert(WWQA&&GAME&&new URL(GAME).hostname==='127.0.0.1')
mkdirSync(WWQA,{recursive:true})
const family=process.argv.includes('family')
const prefix=(family?'family':'solo')+(MUSIC==='1'?'-score':'')+'-'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const press=()=>page.keyboard.press('e')
const wait=ms=>page.waitForTimeout(ms)
const shot=name=>page.screenshot({path:join(WWQA,prefix+name+'.png')})
const hint=label=>page.locator(family?'#contextHint':'#interact-button').filter({hasText:label}).waitFor({timeout:12000})
let dir,server,pilot,seq=0
const command=(g,p,op,data)=>g.action(p.id,{op,planet:p.planet,seat:p.seat,seq:++seq,
  rev:g.s.industry.rev,cmd:'workshop-'+seq,...data})

async function load(){
  const g=new Game(firstWorld()),p=g.create('Builder','#557799',0)
  g.connect(p.id)
  p.stock={stone:60,timber:10,iron:6,ironOre:4}
  for(const [k,x,y,z] of [[4,360,2,0],[11,372.1,2.35,.05],[12,384.15,3.05,-.05],[9,336,2,0],[6,348,2,0],[11,-1319.8,93.6,351.3]]){
    Object.assign(p,{x,y,z:z+4})
    command(g,p,'placeModule',{x,y,z,k,r:0})
  }
  Object.assign(p,{x:372.1,y:2.35,z:4,yaw:0})
  g.disconnect(p.id)
  if(family){
    const origin='http://127.0.0.1:'+FAMILY_PORT
    dir=mkdtempSync(join(tmpdir(),'cloudbreak-workshop-'))
    const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
    const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
    try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
    finally{db.close()}
    server=await run(dir,Number(FAMILY_PORT),origin,{dist:'dist'})
    pilot=server.game.s.players[p.id]
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.goto(origin+'/?qa&renderer='+RENDERER)
    await page.getByRole('button',{name:'Builder',exact:true}).click()
    await page.fill('#pin',pin).catch(()=>{throw Error('Disposable login unavailable')})
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  }else{
    const url=new URL(GAME)
    url.search='?qa&renderer='+RENDERER
    await page.goto(url.href)
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
    await page.click('#play')
    await page.evaluate(({stock,parts})=>{
      const q=cloudbreakQA
      q.industry.restore({stock,time:0,stores:{}})
      q.habitat.restore(parts.map(({owner,base,uid,...m})=>m.k>=11?{...m,uid:crypto.randomUUID()}:m))
    },{stock:p.stock,parts:g.world(0).p.modules})
  }
  await page.waitForFunction(()=>{
    const r=window.crewReport?.().audio??window.cloudbreakQA.audioReport()
    return r.state==='running'&&r.active&&r.world>=0
  },null,{timeout:30000})
  console.log(prefix,await page.evaluate(()=>window.crewReport?.().backend??cloudbreakQA.state().backend))
}

async function visit(x,y,z,label){
  if(family)Object.assign(pilot,{x,y,z,vy:0,yaw:0})
  else await page.evaluate(([x,y,z])=>cloudbreakQA.jumpTo(x,y,z,0,-.16),[x,y,z])
  await hint(label)
  await wait(500)
}
async function record(label,expected,act,tail=1350){
  await startIndustryTap(page)
  await act()
  const r=await stopIndustryTap(page,prefix+label,expected,tail)
  assert.deepEqual(errors,[])
  console.log(label,'peak',r.peak.toFixed(3),'RMS',r.left.toFixed(3),r.right.toFixed(3),r.events.map(e=>e.key).join(' '))
}
async function kit(section,name){
  await record(name,['kitclick'],async()=>{
    await press()
    await page.locator('#industry[open] [data-tab="'+section+'"][aria-pressed="true"]').waitFor({timeout:5000})
    if(section==='pack')assert.match(await page.locator('#kitStore').inputValue(),/^(crate|part)-/)
    await shot(name)
    await press()
    await page.locator('#industry[open]').waitFor({state:'hidden',timeout:5000})
  },650)
}
try{
  await installIndustryTap(page)
  await page.addInitScript(music=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',master:.56,drag:true}))
  },MUSIC==='1'?.52:0)
  await load()
  await visit(372.1,2.35,4,'Use workbench')
  await shot('bench-prompt')
  await kit('craft','bench')
  await visit(384.15,3.05,4,'Open storage crate')
  await kit('pack','storage')
  await visit(360,2,-3,'Open blast door')
  await shot('closed')
  await record('open',['irisopen'],async()=>{await press();await hint('Close blast door')})
  await shot('opened')
  await record('close',['irisclose'],async()=>{await press();await hint('Open blast door')})
  await visit(336,2,1,'Ride lift up')
  await record('up',['hoistride'],async()=>{await press();await hint('Ride lift down')})
  await record('down',['hoistride'],async()=>{await press();await hint('Ride lift up')})
  await visit(348,2,-3,'Open airlock')
  await press()
  await hint('Close airlock')
  await wait(1250)
  await visit(348,2,-6,'Cycle airlock')
  await record('cycle',['irisclose','irisopen'],async()=>{await press();await hint('Airlock cycling');await hint('Cycle airlock')})
  if(family){
    const g=server.game,w=g.world(0),gate=w.p.modules.find(m=>m.k===4)
    const other=g.create('Operator','#998877',1)
    g.connect(other.id)
    Object.assign(other,{x:360,y:2,z:-9})
    g.s.industry.bases[gate.base].owner=other.id
    await visit(360,2,-3,'Blast door locked')
    await shot('locked')
    await record('locked',['denied'],press)
    assert.equal(gate.open,false)
    await record('remote',['irisopen'],()=>command(g,other,'useModule',{target:gate.uid}))
    assert.equal(gate.open,true)
  }
  await visit(-1319.8,93.6,356.65,'Use workbench')
  await wait(2500)
  await shot('trees')
}catch(error){
  await shot('error').catch(()=>{})
  console.error(errors,await page.locator(family?'#contextHint':'#interact-button').textContent({timeout:1000}).catch(()=>''))
  throw error
}finally{
  await browser.close()
  if(server)await server.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
