// Run with WWQA on a staged build alongside the two browser fixtures in
// listening mode. This is a second operator near a real multiplayer listener.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,pinHash,token} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

assert(process.env.WWQA,'Use a private WWQA directory')
const port=Number(process.env.FAMILY_PORT??5391),origin='http://127.0.0.1:'+port
const dir=mkdtempSync(join(tmpdir(),'oasis-listening-'))
const fixture=new Game(firstWorld()),site=fixture.world(7)
const p=fixture.create('Listener','#32cccb',0),q=fixture.create('Irrigator','#55ccaa',1)
const place=(p,x,z)=>Object.assign(p,{planet:7,x,z,y:site.floor(x,z),yaw:0})
place(p,0,20)
place(q,-3,13)
q.roots={oak:1}
q.stock.stone=6
const tank={id:'tanker-'+fixture.s.nextId++,feet:[0,0,0,0],open:false,waterL:1300}
place(tank,0,10.5)
fixture.s.tankers.push(tank)
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
let server,browser
try{
  const db=store(dir,{admin:await pinHash(token()),world:fixture.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(fixture.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  const g=server.game,remote=g.s.players[q.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await installIndustryTap(page)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.addInitScript(()=>localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0})))
  await page.goto(origin+'/?qa&quality=balanced&renderer='+(process.env.FAMILY_RENDERER||'native'))
  await page.getByRole('button',{name:p.name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  g.connect(q.id)
  let seq=0
  const action=(action,data={})=>g.action(q.id,{op:'oasis',seq:++seq,planet:7,action,yaw:0,...data})
  g.action(q.id,{op:'resume',seq:++seq,planet:7})
  const wait=ms=>page.waitForTimeout(ms)
  // The first displayed frame can still be compiling actor, fleet and grove
  // shaders. Begin the listening pass once the rendered view is moving.
  await page.waitForFunction(()=>Number(document.querySelector('canvas')?.dataset.fps)>12,null,{timeout:90000})
  await wait(1500)
  await startIndustryTap(page)
  for(let i=0;i<5;i++){action('refill',{target:tank.id});await wait(235)}
  assert.ok(remote.packL>0)
  place(remote,0,12.5)
  action('valve',{target:tank.id,open:true})
  await wait(1100)
  action('valve',{target:tank.id,open:false})
  place(remote,4,22)
  action('plant',{species:'oak'})
  await wait(650)
  for(let i=0;i<5;i++){action('spray',{pitch:-.52});await wait(230)}
  assert.ok(g.world(7).p.grove.trees[0].litres>0)
  place(remote,-9,22)
  for(let i=0;i<3;i++){action('restore',{pitch:-.19});await wait(245)}
  console.log('Listener view',await page.evaluate(()=>({eye:crewReport().eye,fps:document.querySelector('canvas').dataset.fps})))
  const report=await stopIndustryTap(page,'remote',['oasisdraw','oasisvalve','oasisflow','oasisplant','oasishose','oasisearth'])
  assert.equal(report.levels.music,0)
  for(const key of ['oasisdraw','oasishose','oasisearth'])
    assert.equal(report.events.filter(e=>e.key===key).length,1,'restarted loop '+key)
  assert.ok(report.loops.every(k=>!k.includes(q.id)&&!k.includes(tank.id)))
  assert.deepEqual(errors,[])
  console.log('Remote actions, parked outlet and loop retirement verified',report.peak)
  g.disconnect(q.id)
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
