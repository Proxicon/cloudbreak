// Disposable game, real input, camera changes and post-limiter game audio.
import {randomInt} from 'node:crypto'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const renderer=process.env.FAMILY_RENDERER||'native',quality=process.env.QUALITY||'balanced'
const out=process.env.WWQA
assert(out,'Set WWQA to a disposable evidence directory')
mkdirSync(out,{recursive:true})
const port=Number(process.env.FAMILY_PORT||4951),url='http://127.0.0.1:'+port
const dir=mkdtempSync(join(tmpdir(),'ford-flight-deck-'))
const device=token(),pin=String(randomInt(1000,10000))
let browser,server
const errors=[],checks=[]
try{
  const s=firstWorld()
  s.planets[0].sky={hour:4.8,paused:renderer==='compat',wind:1,tick:0,cycle:120}
  const game=new Game(s),world=game.world(0),pilot=game.create('Survey','#db5937',0)
  const y=4*Math.floor(world.floor(854,486)/4)-20,cells=[]
  for(let i=212;i<=215;i++)for(let k=119;k<=124;k++)for(let j=y/4;j<y/4+3;j++)cells.push([i,j,k,-10000])
  world.append(cells)
  Object.assign(pilot,{x:854,z:486,y,yaw:0})
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,url,{dist:'dist'})
  const g=server.game,p=g.s.players[pilot.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  page.setDefaultTimeout(55000)
  page.on('pageerror',e=>errors.push(e.message.slice(0,250)))
  page.on('console',m=>{if(/GPUValidationError|shader error|WebGPU unavailable/i.test(m.text()))errors.push(m.text().slice(0,250))})
  await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('crew-settings',JSON.stringify({drag:false,fog:24,quality,weatherQuality:'medium'}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0}))
  },quality)
  await page.context().addCookies([{name:'device',value:device,url,httpOnly:true,sameSite:'Strict'}])
  await page.goto(url+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps&&window.crewReport?.().position)
  async function snap(name){
    const frame=await page.evaluate(()=>{
      const {backend,hour,low,eye,position}=crewReport(),panel=document.getElementById('fleet-panel')
      return {backend,hour,low,eye,position,fps:document.querySelector('canvas').dataset.fps,
        dials:panel.hidden?[]:Array.from(panel.querySelectorAll('text'),n=>n.textContent)}
    })
    await page.screenshot({path:join(out,name+'.jpg'),quality:92})
    checks.push({name,...frame})
    console.log(name,frame.backend,frame.fps,frame.dials.join(' '))
    assert.equal(frame.low,quality==='low')
    assert.equal(frame.backend,renderer==='native'?'Gelatin WebGPU':'WebGL 2')
    return frame
  }
  const key=k=>page.keyboard.press(k)
  await page.mouse.click(646,358)
  await key('k')
  await page.waitForTimeout(850)
  await snap('dark')
  await startIndustryTap(page)
  await key('j')
  await page.waitForTimeout(1150)
  assert.ok(p.jet)
  await snap('glow')
  Object.assign(p,{x:1102,y:1.09,z:3999,yaw:0})
  await page.evaluate(()=>document.querySelector('canvas').dispatchEvent(
    new MouseEvent('mousemove',{bubbles:true,buttons:1,movementY:230})))
  await page.waitForTimeout(1900)
  await snap('water')
  await key('j')
  const report=await stopIndustryTap(page,'hover',['jetsurge','packburn'])
  assert.ok(!report.loops.some(key=>key.startsWith('jetcore')))
  const sub=g.s.fleet[p.id+'-Bubble']
  Object.assign(sub,{x:1102,y:-6,z:3999,yaw:0,carrier:null})
  Object.assign(p,{x:sub.x,y:sub.y,z:sub.z})
  g.board(p,sub)
  await page.waitForFunction(()=>document.getElementById('seat').textContent.includes('Bubble'))
  await key('k')
  await page.waitForSelector('#fleet-panel[data-vehicle=Bubble]:visible')
  await page.waitForTimeout(900)
  const frame=await snap('bubble')
  assert.ok(frame.dials.includes('TO FLOOR')&&frame.dials.includes('DEPTH'))
  await key('k')
  await page.waitForSelector('#fleet-panel',{state:'hidden'})
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(join(out,'flight.json'),JSON.stringify({renderer,quality,checks,errors},null,2))
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
