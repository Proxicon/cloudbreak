// Exercise held strafe against a real rock wall in a fresh Home gallery.
// Set GAME (loopback index), WWQA (evidence folder), optional RENDERER.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const out=process.env.WWQA,renderer=process.env.RENDERER||'native'
assert(out,'Set WWQA to an isolated evidence folder')
mkdirSync(out,{recursive:true})
const port=Number(process.env.FAMILY_PORT||4865),origin='http://127.0.0.1:'+port
const rows=[]
for(let x=520;x<536;x++)for(let z=248;z<280;z++)
  for(let y=-52;y<-41;y++)rows.push([x,y,z,-10000])
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-wing-'))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
let server

async function joinFamily(page){
  const game=new Game(firstWorld()),pilot=game.create('Survey','#6599aa',0)
  const ship=game.s.fleet[pilot.id+'-Kestrel']
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  Object.assign(ship,{x:2112,z:1056,y:-195,yaw:0,air:true,ramp:false})
  Object.assign(pilot,{x:2112,y:-195,z:1056,yaw:0})
  game.world(0).append(rows)
  game.board(pilot,ship)
  game.carry(ship)
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{db.approve(device,'Disposable');db.save(game.snapshot(),{id:pilot.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(n=>window.crewReport?.().cells>=n&&document.querySelector('canvas')?.dataset.fps,rows.length,{timeout:90000})
}

async function joinSolo(page){
  const url=new URL(process.env.GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+renderer
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  await page.evaluate(rows=>{
    const q=cloudbreakQA
    q.caves.receive(rows)
    q.jumpTo(2112,-195,1056)
    q.trip.ship.set(2112,-195,1056)
    Object.assign(q.trip.state,{flight:'hover',yaw:0})
    q.trip.board()
    q.frameView([2138,-184,1075,2141,-192,1054,52])
  },rows)
}

async function exercise(family){
  const label=(family?'family':'solo')+'-scrape-'+renderer,errors=[]
  const page=await browser.newPage({viewport:{width:1360,height:768}})
  const snap=name=>page.screenshot({path:join(out,label+'-'+name+'.png')})
  page.on('pageerror',e=>errors.push(e.message))
  await installIndustryTap(page)
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,reducedFlash:false,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',drag:true,flashes:false,master:.56}))
  })
  const report=()=>page.evaluate(()=>{
    const c=window.crewReport?.(),s=c??cloudbreakQA.state()
    return {backend:s.backend,contact:s.wingContact,x:c?c.position?.[0]:cloudbreakQA.trip.ship.x,
      cells:c?c.cells:cloudbreakQA.caves.save().length}
  })
  try{
    if(family)await joinFamily(page)
    else await joinSolo(page)
    await page.waitForFunction(()=>{
      const a=window.crewReport?.().audio??window.cloudbreakQA?.audioReport()
      return a?.active&&a.state==='running'&&a.world>=0
    })
    await page.waitForTimeout(1000)
    assert.equal((await report()).contact.contacts,0)
    await startIndustryTap(page)
    await page.keyboard.down('d')
    await page.waitForFunction(()=>(window.crewReport?.()??cloudbreakQA.state()).wingContact.active>0,null,{timeout:15000})
    await snap('contact')
    await page.waitForTimeout(750)
    await page.waitForFunction(()=>(window.crewReport?.()??cloudbreakQA.state()).wingContact.active===0)
    const stop=await report()
    await page.keyboard.up('d')
    assert.equal(stop.contact.contacts,1,'one burst per continuous contact')
    assert.ok(Math.abs(stop.contact.x-2144)<1.5,'sparks on the right wall')
    assert.ok(stop.x>=2121&&stop.x<2127,'wing stopped before penetrating wall')
    assert.equal(stop.cells,rows.length)
    await page.keyboard.down('a')
    await page.waitForFunction(()=>(window.crewReport?.().position?.[0]??cloudbreakQA.trip.ship.x)<2117)
    await page.keyboard.up('a')
    const mix=await stopIndustryTap(page,label,['wingbump'],400)
    assert.deepEqual(mix.events.filter(e=>e.key==='wingbump').map(e=>e.bus),['vehicles'])
    assert.deepEqual(errors,[])
    console.log(label,JSON.stringify({...stop,peak:mix.peak}))
  }catch(error){
    await snap('failure').catch(()=>{})
    console.error(label,errors,await report().catch(()=>null))
    throw error
  }finally{await page.close()}
}

try{
  if(!process.argv.includes('family'))await exercise(false)
  if(!process.argv.includes('solo'))await exercise(true)
}finally{
  await browser.close()
  if(server)await server.close()
  if(dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-wing-'))rmSync(dir,{recursive:true,force:true})
}
