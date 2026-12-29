// Disposable family user journey. Move the fixture to each work spot and to
// the arrival hover. All building, payments, cargo settings, refinements and
// V manoeuvres go through the shipped controls and authoritative server.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {WWQA,FAMILY_RENDERER='webgl',FAMILY_PRESET=process.env.FAMILY_QUALITY||'balanced',OUTPOST_PORT='4874'}=process.env
assert(WWQA,'Use WWQA for temporary evidence')
mkdirSync(WWQA,{recursive:true})
const prefix='family-post-'+FAMILY_RENDERER+'-'+FAMILY_PRESET
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-post-')),origin='http://127.0.0.1:'+OUTPOST_PORT
const initial=new Game(firstWorld()),w=initial.world(7)
const p=initial.create('Walker','#6688aa',0),v=initial.s.fleet[p.id+'-Kestrel']
Object.assign(p,{x:48,z:60,y:w.floor(48,60),planet:7,yaw:0,stock:{stone:24,iron:18,copper:8,titanium:12}})
Object.assign(v,{planet:7,x:25,z:60,y:w.floor(25,60),air:false,yaw:0})
initial.s.industry.yard={version:1,orders:{},holds:{[v.id]:{ilmenite:13,ironOre:20}}}
const device=token(),pin=String(1000+Math.floor(Math.random()*9000)),samples=[],errors=[]
let game,server,browser,page,pilot,ship,moon
const check=()=>{if(errors.length)throw Error(errors[0])}
async function until(ready,what,timeout=20000){
  const limit=Date.now()+timeout
  while(!ready()){
    check()
    if(Date.now()>limit)throw Error('Timeout at '+what)
    await page.waitForTimeout(75)
  }
  check()
}
async function capture(name){
  await page.waitForTimeout(500)
  check()
  const record=await page.evaluate(()=>{
    const r=window.crewReport(),f=window.crewField()
    return {tick:r.tick,backend:r.backend,planet:f.planet,quality:f.preset,pixelRatio:f.pixelRatio,render:f.render,geometry:f.memory,
      fps:document.querySelector('canvas').dataset.fps,eye:r.eye,ray:r.ray,position:r.position}
  })
  assert.equal(record.planet,7)
  assert.equal(record.quality,FAMILY_PRESET==='low'?'low':'balanced')
  assert.ok([...record.eye,...record.ray].every(Number.isFinite))
  await page.screenshot({path:join(WWQA,prefix+'-'+name+'.png')})
  samples.push({name,...record})
  console.log(name,record.tick,record.backend,record.fps)
}
async function at(x,z){
  Object.assign(pilot,{x,z,y:moon.floor(x,z),yaw:0})
  await page.waitForFunction(([x,z])=>{
    const q=window.crewReport().position
    return q&&Math.hypot(q[0]-x,q[2]-z)<.05
  },[x,z])
  check()
}
async function kit(tab){
  await page.keyboard.press('i')
  await page.click('#industry nav [data-tab="'+tab+'"]')
}
async function build(k,x,z){
  await at(x,z)
  await kit('build')
  await page.click('[data-build="'+k+'"]')
  await page.click('#kitDeploy')
  await page.waitForFunction(k=>{
    const h=window.crewField().world.baseworks
    return h.enabled&&h.target?.k===k
  },k)
  await page.mouse.click(640,400)
  await until(()=>moon.p.modules?.some(m=>m.k===k),'build '+k)
  await page.keyboard.press('5')
  return moon.p.modules.find(m=>m.k===k)
}
async function post(action,attrs=''){
  const rev=game.s.industry.rev
  await page.click('[data-post="'+action+'"]'+attrs)
  await until(()=>game.s.industry.rev>rev,action)
  await page.waitForFunction(rev=>window.crewReport().industry.rev>rev,rev)
}
async function record(label,keys){
  const mix=await stopIndustryTap(page,prefix+'-'+label,keys)
  if(keys.includes('kilnRun'))assert.ok(!mix.loops.some(k=>k.startsWith('kiln')),'refinery still running')
  console.log(label,'peak',mix.peak,'events',[...new Set(mix.events.map(e=>e.key))])
}
try{
  const db=store(dir,{world:initial.snapshot(),admin:await pinHash(token())})
  try{
    db.approve(device,'Disposable')
    db.save(initial.snapshot(),{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,Number(OUTPOST_PORT),origin,{dist:process.env.FAMILY_DIST||'dist'})
  game=server.game;moon=game.world(7);pilot=game.s.players[p.id];ship=game.s.fleet[v.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({viewport:{width:1280,height:800}})
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>{if(errors.length<5)errors.push(e.stack?.slice(0,300)??e.message)})
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const frame=JSON.parse(payload)
    if(frame.error&&errors.length<5)errors.push(frame.error)
  }))
  await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.52}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.52}))
  },FAMILY_PRESET)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+FAMILY_RENDERER+'&quality='+FAMILY_PRESET)
  await page.getByRole('button',{name:'Walker',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&Number(document.querySelector('canvas')?.dataset.fps)>0,null,{timeout:120000})
  await capture('arrival')
  await kit('oasis')
  await page.waitForSelector('#industry nav [data-tab="oasis"][aria-pressed="true"]')
  await page.waitForSelector('#industry nav [data-tab="outpost"]')
  await page.click('#kitClose')
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.crewField().world.baseworks.enabled)
  await page.keyboard.press('5')
  await page.waitForFunction(()=>!window.crewField().world.baseworks.enabled)
  await startIndustryTap(page)
  const mill=await build(11,48,60)
  await at(mill.x,mill.z+4)
  await page.waitForFunction(()=>window.crewReport().industry.use?.k===11)
  await page.keyboard.press('e')
  await page.click('[data-recipe="ilmenite"]:not([data-boost])')
  await until(()=>pilot.stock.titanium===13,'hand smelt')
  assert.equal(game.s.industry.yard.holds[ship.id].ilmenite,12)
  await page.click('#kitClose')
  const crate=await build(12,54,60)
  const beacon=await build(13,60,60)
  await at(54,74)
  await capture('workshop')
  await record('construct',['postBuild'])
  await at(beacon.x,beacon.z+4)
  await page.waitForFunction(()=>window.crewReport().industry.use?.k===13)
  await startIndustryTap(page)
  await page.keyboard.press('e')
  await page.fill('#postName','Horizon')
  await post('rename')
  await post('select','[data-id="'+beacon.uid+'"]')
  await post('industrial')
  await post('link','[data-part="'+crate.uid+'"][data-mode="output"]')
  await post('filter','[data-item="ilmenite"]')
  await capture('manage')
  await page.click('#kitClose')
  await record('commission',['postBeacon','postUpgrade'])
  const pad=await build(14,90,74)
  await capture('deck')
  const site=game.s.industry.outposts.sites[0]
  assert.equal(site.name,'Horizon')
  assert.equal(site.mill,mill.uid)
  assert.ok(site.members.includes(pad.uid))
  // Start this leg just after assisted flight hands over at the beacon.
  Object.assign(ship,{x:beacon.x,z:beacon.z,y:beacon.y+1500,air:true,yaw:0})
  Object.assign(pilot,{x:ship.x,y:ship.y,z:ship.z})
  game.board(pilot,ship);game.carry(ship)
  await page.waitForFunction(()=>window.crewField().at?.y>1400)
  await page.waitForFunction(()=>document.getElementById('contextHint').textContent.includes('V Land'))
  await startIndustryTap(page)
  await page.keyboard.press('v')
  await until(()=>ship.task?.pad===pad.uid,'V pad reservation')
  await until(()=>ship.pad===pad.uid&&!ship.air,'pad touchdown',30000)
  await until(()=>site.processed>=1,'kiln start')
  await capture('touchdown')
  await until(()=>site.processed===12,'kiln queue')
  await record('unload',['padAim','padTouch','padCargo','kilnStart','kilnLoad','kilnRun','kilnStop'])
  assert.deepEqual(game.s.industry.stores[crate.uid].stock,{titanium:12})
  assert.deepEqual(game.s.industry.yard.holds[ship.id],{ironOre:20})
  // Move closer to verify the environmental loop separately from the
  // touchdown and compare its level with the same kiln at the landing pad.
  await page.keyboard.press('e')
  await until(()=>!pilot.seat,'leave the Kestrel')
  await at(54,58)
  await kit('outpost')
  await startIndustryTap(page)
  await post('batch','[data-item="ironOre"][data-amount="20"]')
  await page.click('#kitClose')
  await until(()=>site.processed>=13,'manual batch start')
  await capture('refining')
  await until(()=>site.processed===22,'manual batch finish')
  await record('kiln',['kilnStart','kilnLoad','kilnRun','kilnStop'])
  assert.deepEqual(game.s.industry.stores[crate.uid].stock,{titanium:12,iron:10})
  assert.deepEqual(game.s.industry.yard.holds[ship.id],{})
  check()
  console.log('Family workshop, linked crate, pad arrival and automatic refining passed')
}catch(error){
  console.log('Workshop failed',errors,moon?.p.modules?.map(m=>[m.k,m.x,m.y,m.z]))
  await page?.screenshot({path:join(WWQA,prefix+'-failed.png'),timeout:5000}).catch(()=>{})
  throw error
}finally{
  writeFileSync(join(WWQA,prefix+'.json'),JSON.stringify({samples,errors},null,2))
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
