// Exercise the live workshop, jetpack and both directions of the switch.
// Only the starting raw materials, gallery and boarding pose are seeded.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const out=process.env.WWQA
assert(out,'Set WWQA to an isolated evidence folder')
mkdirSync(out,{recursive:true})
const family=process.argv.includes('family'),renderer=process.env.RENDERER||'native'
const mode=family?'family':'solo',prefix=mode+'-'+renderer+'-helios'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const key=k=>page.keyboard.press(k),click=s=>page.locator(s).first().click()
const shot=s=>page.screenshot({path:join(out,prefix+'-'+s+'.png')})
const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:70000})
const count=n=>wait(n=>(window.crewReport?.().industry??window.cloudbreakQA.industry.read()).stock.helios===n,n)
const site={x:366,y:-96,z:10,yaw:0},stock={iron:2,copper:1}
const rows=[]
for(let i=86;i<=96;i++)for(let j=-24;j<=-18;j++)for(let k=0;k<=25;k++)rows.push([i,j,k,-10000])
let dir,server,pilot

async function startFamily(){
  const {run,firstWorld,Game}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  dir=mkdtempSync(join(tmpdir(),'cloudbreak-helios-'))
  const port=Number(process.env.FAMILY_PORT)||4876,origin='http://127.0.0.1:'+port
  const g=new Game(firstWorld()),p=g.create('Test Light','#5599aa',0)
  p.stock={...stock}
  g.world(0).append(rows)
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  pilot=server.game.s.players[p.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Test Light',exact:true}).click()
  await page.fill('#pin',pin).catch(()=>{throw Error('Fixture sign-in unavailable')})
  await click('#join')
  await wait(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps)
  const v=server.game.s.fleet.alpha
  Object.assign(pilot,{x:v.x,y:v.y+23.5,z:v.z})
  server.game.board(pilot,v)
  // The initial on-foot snapshot can already be within forge range.
  // Opening the kit before the seat arrives races the boarding reset.
  await wait(()=>document.querySelector('#seat').textContent.includes('Alpha · Pilot')&&crewReport().industry.station)
}
async function play(){
  await wait(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await click('#play')
}
async function startSolo(){
  const url=new URL(process.env.GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+renderer
  await page.goto(url.href)
  await play()
  await page.evaluate(stock=>{
    cloudbreakQA.industry.restore({stock,stores:{},time:0})
    cloudbreakQA.fortress()
  },stock)
}
async function visit(){
  if(family){
    server.game.exit(pilot,server.game.s.fleet.alpha)
    Object.assign(pilot,site)
    await wait(()=>crewReport().position[1]<-90)
  }else await page.evaluate(({rows,site})=>{
    const s=cloudbreakQA.snapshot()
    s.world.caves=rows;s.world.count++
    s.player=[site.x,site.y,site.z]
    cloudbreakQA.restore(s)
    cloudbreakQA.jumpTo(site.x,site.y,site.z,0,0)
  },{rows,site})
  await page.waitForTimeout(500)
  await key('j')
  await wait(()=>window.crewReport?document.querySelector('#seat').textContent.includes('Jetpack'):cloudbreakQA.trip.state.sea.pilot===4)
  await page.keyboard.down('Space')
  try{await wait(()=>((window.crewReport?.().position??cloudbreakQA.state().at)[1]>-87))}
  finally{await page.keyboard.up('Space')}
  await page.waitForTimeout(500)
  const eye=await page.evaluate(()=>window.crewReport?.().eye??cloudbreakQA.state().camera)
  assert(eye[1]<-71,'Jetpack camera left the gallery')
}
async function use(action,n,cue){
  await wait(verb=>document.querySelector('#heliosHint')?.textContent.includes('to '+verb),action)
  await page.waitForTimeout(500)
  await startIndustryTap(page)
  await page.mouse.click(640,360)
  await count(n)
  const report=await stopIndustryTap(page,prefix+'-'+action,[cue],1700)
  console.log(action,'peak',report.peak,'RMS',report.left,report.right)
  await shot(action)
}
async function reverseFlight(){
  await key('6')
  if(family)await key('c')
  for(const [button,sign,label] of [['s',-1,'reverse'],['w',1,'forward']]){
    await page.keyboard.down(button)
    try{
      const tilt=await page.waitForFunction(sign=>{
        const scene=window.crewField?.().scene??cloudbreakQA.scene
        const shell=scene.getObjectByName('EVA • pressure shell')
        return shell?.rotation.x*sign>.25&&shell.rotation.x
      },sign,{timeout:12000})
      console.log(label,'jet tilt in radians',await tilt.jsonValue())
      await shot(label)
    }finally{await page.keyboard.up(button)}
  }
  await page.waitForTimeout(800)
}
try{
  await installIndustryTap(page)
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',master:.56}))
  })
  if(family)await startFamily()
  else await startSolo()
  console.log('backend',await page.evaluate(()=>window.crewReport?.().backend??cloudbreakQA.state().pacing.graphics))
  await key('i')
  await click('[data-tab="craft"]')
  await wait(()=>document.querySelector('.kitLampGuide img')?.naturalWidth>100)
  await shot('workshop')
  await click('[data-recipe="helios"]')
  await count(5)
  await key('i')
  await visit()
  await key('i')
  await shot('inventory')
  await click('[data-light]')
  if(family&&!await page.evaluate(()=>!!document.pointerLockElement)){
    await page.mouse.click(640,360)
    await wait(()=>!!document.pointerLockElement)
  }
  await wait(()=>!document.querySelector('#heliosHint').hidden)
  await shot('preview')
  await use('mount',4,'helioson')
  assert(await page.evaluate(()=>{
    const scene=window.crewField?.().scene??cloudbreakQA.scene
    return scene.children.some(o=>o.isInstancedMesh&&o.name==='Helios floodlight'&&o.visible&&o.count===1)
  }))
  await use('recover',5,'heliosoff')
  await key('6')
  await wait(()=>document.querySelector('#heliosHint').hidden)
  await key('6')
  await wait(()=>!document.querySelector('#heliosHint').hidden&&document.querySelector('#heliosHint').textContent.includes('to mount'))
  await page.mouse.click(640,360)
  await count(4)
  await reverseFlight()
  if(family){
    assert.equal(server.game.world(0).p.lights.length,1)
    assert.equal(pilot.stock.helios,4)
  }else{
    assert(await page.evaluate(()=>cloudbreakQA.save()))
    await page.reload()
    await play()
    await count(4)
    await wait(()=>cloudbreakQA.helios.lights.length===1)
    await shot('reload')
  }
  assert.deepEqual(errors,[])
}catch(e){
  console.error(errors,await page.evaluate(()=>({
    hint:document.querySelector('#heliosHint')?.textContent,position:window.crewReport?.().position??window.cloudbreakQA?.state().at,
    notice:document.querySelector('#notice')?.textContent
  })).catch(()=>null))
  throw e
}finally{
  await browser.close()
  if(server)await server.close()
  if(dir&&dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-helios-'))rmSync(dir,{recursive:true,force:true})
}
