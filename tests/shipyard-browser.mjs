// Test just the dock-to-berth transaction. Supply a full flight's raw ore
// on a disposable Kestrel, then use the real inventory buttons and saves.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const out=process.env.WWQA
assert(out,'Use an isolated WWQA folder')
mkdirSync(out,{recursive:true})
const renderer=process.env.RENDERER||'webgl'
const family=process.argv.includes('family'),mode=family?'family':'solo'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium'),
  args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1350,height:850}})
page.setDefaultTimeout(45000)
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message)})
page.on('console',m=>{if(m.type()==='error')console.log('Browser error',m.text().slice(0,160))})
page.on('websocket',s=>s.on('close',()=>console.log('Socket closed')))
const click=selector=>page.locator(selector).first().click()
const shot=name=>page.screenshot({path:join(out,mode+'-'+name+'.png')})
const cargo={ironOre:57,copperOre:34,titaniumOre:16,vanadium:2}
const stock={iridium:1,vanadium:1}
const query='?qa&quality=low&renderer='+renderer
let server,dir,owner
async function startFamily(){
  const {Game,run,firstWorld}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  const g=new Game(firstWorld()),p=g.create('Survey','#6599aa',0),v=g.s.fleet[p.id+'-Kestrel']
  owner=p.id
  Object.assign(v,{x:42,y:18000,z:-1606,yaw:0,docked:'meridian',dockPilot:p.id})
  g.carry(v)
  Object.assign(p,{x:42,y:18000,z:-1594,yaw:0,stock})
  g.s.industry.yard={version:1,orders:{},holds:{[v.id]:cargo}}
  const port=Number(process.env.FAMILY_PORT)||4768,origin='http://127.0.0.1:'+port
  dir=mkdtempSync(join(out,'yard-test-'))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  try{
    db.approve(device,'Disposable')
    db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/'+query)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin).catch(()=>{throw Error('Login unavailable')})
  await click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:120000})
  // Allow startup uploads to settle before opening a modal. A slow first
  // frame may trigger a reconnect, which closes the field kit.
  await page.waitForTimeout(2500)
}
async function startSolo(){
  const url=new URL(process.env.GAME||'http://127.0.0.1:4173/index.html')
  assert.equal(url.hostname,'127.0.0.1')
  url.search=query
  await page.goto(url.href)
  console.log('Solo build loaded')
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
  await click('#play')
  console.log('Solo started')
  await page.evaluate(({cargo,stock})=>{
    const q=cloudbreakQA,t=q.trip,s=t.state
    q.jumpTo(42,18000,-1594)
    t.ship.set(42,18000,-1606);s.sky.shipBay=true;s.flight='park';s.dock=-1;s.ride=''
    Object.assign(q.industry.hold,cargo)
    Object.assign(q.industry.stock,stock)
    q.industry.markChanged()
  },{cargo,stock})
}
async function confirm(op,key){
  await startIndustryTap(page)
  await click('[data-order="'+op+'"]:enabled')
  const receipt=op==='deliver'?'ready to construct':'Miner 1'
  await page.waitForFunction(text=>document.querySelector('#industry [role=status]')?.textContent.includes(text),receipt)
  const info=await stopIndustryTap(page,mode+'-'+op,[key],2000)
  assert.equal(info.events.filter(e=>e.key===key).length,1)
  console.log(mode,op,key,'peak',info.peak.toFixed(3),'RMS',info.left.toFixed(3),info.right.toFixed(3))
}
try{
  await installIndustryTap(page)
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'low',drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'low',master:.56,drag:true}))
  })
  if(family)await startFamily()
  else await startSolo()
  console.log(mode,'ready',await page.evaluate(()=>window.crewReport?.().backend??window.cloudbreakQA?.state().backend))
  await page.keyboard.press('i')
  await click('#industry [data-tab="build"]')
  await click('#industry [data-yard]')
  await click('#industry [data-guide="titanium"]')
  assert.match(await page.innerText('.kitGuide'),/Ember/)
  assert.match(await page.innerText('#industry'),/53 ingots/)
  await shot('order')
  await confirm('deliver','stardock')
  await confirm('construct','starforge')
  await page.selectOption('#kitHull',{label:'Miner 1'})
  await click('[data-order="fit"][data-key="scan"]:enabled')
  await page.waitForSelector('[data-key="scan"]:disabled')
  await shot('berth')
  await click('[data-order="boardHull"][data-ship$="Miner-1"]:enabled')
  await page.waitForSelector('#industry[open]',{state:'hidden'})
  if(family){
    const {fleet,industry,players}=server.game.s
    assert.equal(players[owner].seat,owner+'-Miner-1')
    assert.deepEqual(industry.yard.holds[owner+'-Kestrel'],{ironOre:1,vanadium:2})
    assert.equal(fleet[players[owner].seat].gear.scan,true)
  }else{
    await page.waitForFunction(()=>{
      const q=cloudbreakQA
      const pods=q.trip.hull.getObjectByName('Miner • twin ore gondolas')
      return q.industry.miner&&pods?.visible&&pods.children.length>0
    })
    const saved=await page.evaluate(async()=>{
      const q=cloudbreakQA
      if(!await q.save())throw Error('Solo save failed')
      return (await q.saves.load()).industry.yard
    })
    assert.equal(saved.active,1)
    assert.equal(saved.ships[1].gear.scan,true)
    assert.deepEqual(saved.ships[0].hold,{ironOre:1,vanadium:2})
  }
  await page.waitForTimeout(600)
  await shot('aboard')
  assert.deepEqual(errors,[])
  console.log(mode,'shipyard order, delivery, construction, equipment, boarding and cargo verified')
}catch(error){
  console.log('Browser errors',errors)
  console.log('Field kit',await page.locator('#industry').textContent({timeout:2000}).catch(()=>null))
  await shot('failure').catch(()=>{})
  throw error
}finally{
  await browser.close()
  await server?.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
