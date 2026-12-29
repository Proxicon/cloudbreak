// Run on a local production build in a fresh browser. QA stages a built
// miner and frames the parked hull. All commands use the normal controls.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {GAME,WWQA,QUALITY='balanced',RENDERER='webgl',AUDIO='1'}=process.env
assert(GAME&&WWQA,'Set GAME to your local index and WWQA to an isolated evidence directory')
const url=new URL(GAME)
assert.equal(url.hostname,'127.0.0.1')
url.search='?qa&renderer='+RENDERER
mkdirSync(WWQA,{recursive:true})
const label='solo-wrist-'+RENDERER+'-'+QUALITY
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1360,height:768}})
page.setDefaultTimeout(120000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{
  if(m.type()==='error'||/GL_INVALID|WebGL: INVALID|WebGL.*context lost/i.test(m.text()))errors.push(m.text().slice(0,350))
})
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
const shot=name=>page.screenshot({path:join(WWQA,label+'-'+name+'.png')})
const press=key=>page.keyboard.press(key)
const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
const waitFrames=async n=>{
  const goal=await page.evaluate(n=>cloudbreakQA.state().renderCount+n,n)
  await page.waitForFunction(goal=>cloudbreakQA.state().renderCount>=goal,goal)
}
const open=async()=>{
  await page.keyboard.down('c')
  await page.waitForSelector('#hail-screen:not([hidden])')
  await page.keyboard.up('c')
  await page.waitForFunction(()=>cloudbreakQA.scene.getObjectByName('Kestrel · hail')?.visible)
  await page.waitForTimeout(550)
}
async function verifyChoice(name){
  assert.equal(await page.innerText('#hail-screen strong'),name)
  await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
  assert.equal(await page.evaluate(()=>!!cloudbreakQA.trip.pickup),false)
}
async function view(name,x,y,z){
  await page.evaluate(([x,y,z])=>{
    const q=cloudbreakQA,t=q.trip,c=t.port(x,z),target=t.port(0,-3)
    c.y+=y;target.y+=4
    q.frameView([...c.toArray(),...target.toArray(),43])
  },[x,y,z])
  await waitFrames(3)
  await shot(name)
}
try{
  if(AUDIO==='1')await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:false,volume:.5}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.5}))
  },QUALITY)
  await page.goto(url.href)
  await ready()
  await page.click('#play')
  await page.evaluate(()=>{
    const q=cloudbreakQA
    q.industry.spawnMiner()
    q.industry.hold.copperOre=7
    q.jumpTo(252,q.sample(252,100),100,Math.PI,.04)
    q.setTime(10)
  })
  await waitFrames(4)
  const {backend,pacing,quality,pointerLocked}=await page.evaluate(()=>cloudbreakQA.state())
  console.log(label,backend,pacing.graphics,'pointer lock',pointerLocked)
  assert.equal(quality,QUALITY)
  await open()
  await verifyChoice('Kestrel')
  await shot('kestrel')
  await press('ArrowLeft')
  await verifyChoice('Miner 1')
  await press('Escape')
  await page.waitForSelector('#hail-screen[hidden]',{state:'attached'})
  assert.equal(await page.evaluate(()=>cloudbreakQA.state().paused),false)
  await open()
  if(AUDIO==='1')await startIndustryTap(page)
  await press('ArrowRight')
  await verifyChoice('Miner 1')
  await shot('miner')
  await press('e')
  await page.waitForFunction(()=>cloudbreakQA.industry.miner&&cloudbreakQA.trip.pickup!==null)
  assert.equal(await page.evaluate(()=>cloudbreakQA.trip.state.ride),'')
  if(AUDIO==='1')await stopIndustryTap(page,label,['wristselect','wristcall'])
  await page.waitForFunction(()=>cloudbreakQA.trip.state.flight==='park'&&!cloudbreakQA.trip.pickup)
  await page.waitForTimeout(500)
  await page.waitForFunction(()=>cloudbreakQA.trip.hull.getObjectByName('Miner • twin ore gondolas')?.visible)
  await view('bow',27,19,-41)
  await view('ramp',25,15,37)
  await page.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip,p=t.port(4,10)
    q.frameView(null)
    q.jumpTo(p.x,q.sample(p.x,p.z),p.z,t.state.yaw)
  })
  await waitFrames(2)
  await press('e')
  await page.waitForFunction(()=>cloudbreakQA.trip.state.ride==='ship')
  await waitFrames(3)
  await shot('aboard')
  await press('k')
  await page.waitForSelector('#cockpit:not([hidden])')
  assert.equal(await page.getAttribute('#fleet-panel','data-vehicle'),'Miner')
  await shot('pilot')
  await press('k')
  await press('e')
  await page.waitForFunction(()=>cloudbreakQA.trip.state.ride==='')
  assert.equal(await page.evaluate(()=>cloudbreakQA.save()),true)
  await page.reload()
  await ready()
  assert.equal(await page.evaluate(()=>cloudbreakQA.industry.miner),true)
  await page.click('#play')
  await open()
  await press('e')
  await page.waitForFunction(()=>!cloudbreakQA.industry.miner&&!!cloudbreakQA.trip.pickup)
  await waitFrames(3)
  const result=await page.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip
    return {hold:q.industry.hold,seat:t.state.ride,checkpoint:q.checkpointIssue(q.snapshot()),
      kestrel:t.hull.getObjectByName('Kestrel • flight surfaces')?.visible,
      miner:t.hull.getObjectByName('Miner • twin ore gondolas')?.visible}
  })
  assert.deepEqual(result,{hold:{copperOre:7},seat:'',checkpoint:'',kestrel:true,miner:false})
  assert.deepEqual(errors,[])
  const report={backend,quality,pointerLocked,pacing,result,errors}
  writeFileSync(join(WWQA,label+'-run.json'),JSON.stringify(report,null,2))
  console.log(label,'PASS',result)
}catch(error){
  await shot('failure').catch(()=>{})
  console.log(errors.slice(0,3),await page.evaluate(()=>({
    notice:document.querySelector('#notice')?.textContent,
    graphics:document.querySelector('#render-error')?.textContent,
    state:window.cloudbreakQA?.state().mode
  })).catch(()=>null))
  throw error
}finally{await browser.close()}
