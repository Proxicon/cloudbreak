// Runs against the staged solo build in isolated Edge contexts. Set GAME to
// the loopback index URL and WWQA to an empty evidence directory. FULL=1
// leaves the crossing entirely on the game clock instead of seeking ahead.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {BELT,CROSSING,lunarAim} from '../src/lunar.js'

const {GAME,WWQA,ORBIT_RENDERER,ORBIT_QUALITY='balanced',FULL}=process.env
assert(GAME&&WWQA&&new URL(GAME).hostname==='127.0.0.1')
await mkdir(WWQA,{recursive:true})
const browser=await chromium.launch({channel:'msedge'})
const miner=process.argv.includes('miner')
try{
 for(const backend of ORBIT_RENDERER?[ORBIT_RENDERER]:['native','compat','webgl']){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const tag=join(WWQA,[backend,ORBIT_QUALITY,miner?'miner':'kestrel'].join('-'))
  const errors=[],report=[]
  page.on('pageerror',e=>{if(!errors.includes(e.message)){errors.push(e.message);console.error(e.stack?.slice(0,600))}})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,300));console.error(errors.at(-1))}})
  await page.addInitScript(quality=>{
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.52}))
  },ORBIT_QUALITY)
  const wait=(fn,timeout=120000)=>page.waitForFunction(fn,null,{timeout})
  async function shot(pose,quality=ORBIT_QUALITY){
    const data=await page.evaluate(async()=>{
      const q=cloudbreakQA,t=q.trip,ms=[]
      let prev=performance.now()
      for(let i=0;i<15;i++){
        await new Promise(requestAnimationFrame)
        const now=performance.now()
        ms.push(now-prev);prev=now
      }
      ms.sort((a,b)=>a-b)
      const state=q.state()
      const bodies=q.scene.children.filter(o=>o.name.startsWith('Moon •')||o.name.startsWith('Home •')||o.name.startsWith('Lunar transit')).map(o=>({
        name:o.name,visible:o.visible,width:o.material.map?.image?.width,alpha:o.material.opacity,
        heading:o.position.clone().sub(q.camera.position).normalize().dot(q.camera.getWorldDirection(o.position.clone()))
      }))
      const label=document.getElementById('lunar-range')
      return {backend:state.backend,adapter:state.adapter,quality:state.quality,at:state.at,planet:t.planet,leg:t.state.lunar?.leg,
        camera:state.camera,pitch:t.state.pitch,yaw:t.state.yaw,median:ms[7],p95:ms[14],bodies,resources:state.memory,
        shadowRefreshes:state.pacing.shadowRefreshes,hud:label.hidden?'':label.innerText}
    })
    console.log(backend,pose,data.backend,data.at.map(Math.round),data.hud.split('\n')[0])
    report.push({pose,...data})
    await page.screenshot({path:tag+'-'+pose+'.jpg',quality:93,timeout:60000})
    await writeFile(tag+'.json',JSON.stringify({report,errors},null,2))
    assert.equal(data.quality,quality)
    assert.equal(data.backend,{native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'}[backend])
    return data
  }
  await page.goto(GAME+'?qa&renderer='+backend)
  await wait(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await page.click('#play')
  const aim=lunarAim(0,{x:0,y:0,z:0},0,0)
  await page.evaluate(({yaw,pitch})=>{
    const q=cloudbreakQA
    document.querySelector('#run-clock').checked=false
    q.setTime(22)
    q.jumpTo(34,q.bed(34,42)+2,42,yaw,pitch)
  },aim)
  await wait(()=>cloudbreakQA.scene.children.some(o=>o.visible&&o.name.startsWith('Moon •')))
  const sky=await shot('ground')
  assert(sky.bodies[0].heading>.99&&sky.hud.includes('MOON'))
  await page.evaluate(({yaw,pitch,miner,BELT})=>{
    const q=cloudbreakQA,t=q.trip
    if(miner){
      q.industry.spawnMiner()
      const saved=q.industry.snapshot()
      saved.yard.active=1
      q.industry.restore(saved)
    }
    q.setTime(13)
    document.querySelector('#run-clock').checked=true
    t.board()
    Object.assign(t.state,{flight:'hover',pitch,view:yaw,yaw,velocity:0,dock:-1})
    t.ship.set(5100,BELT,0)
  },{...aim,miner,BELT})
  await shot('belt')
  await page.keyboard.press('f')
  await wait(()=>cloudbreakQA.trip.state.lunar?.meters>1800,18000)
  const cross=async meters=>{
    if(!FULL)await page.evaluate(m=>{cloudbreakQA.trip.state.lunar.meters=m},meters)
    else await page.waitForFunction(m=>cloudbreakQA.trip.state.lunar?.meters>=m,meters,{timeout:160000})
  }
  await cross(CROSSING*.58)
  const burn=await shot('burn')
  assert(burn.bodies[0].heading>.99&&burn.bodies[2].visible)
  await cross(CROSSING-6400)
  await shot('inbound')
  await wait(()=>cloudbreakQA.trip.planet===7,35000)
  await shot('descent')
  await wait(()=>cloudbreakQA.trip.planet===7&&!cloudbreakQA.trip.state.lunar,65000)
  const hover=await shot('hover')
  assert.equal(hover.planet,7)
  assert(!hover.bodies[0].visible&&!hover.bodies[2].visible)
  if(process.argv.includes('presets')){
    for(const quality of [...['low','balanced','high','ultra'].filter(v=>v!==ORBIT_QUALITY),ORBIT_QUALITY]){
      await page.keyboard.press('Escape')
      await page.waitForSelector('#menu[open]')
      await page.selectOption('#quality',quality)
      await page.click('#resume')
      await page.evaluate(q=>{
        document.querySelector('#run-clock').checked=q==='balanced'||q==='ultra'
        cloudbreakQA.setTime(q==='high'?5:13)
      },quality)
      await shot('crater-'+quality,quality)
    }
    await page.evaluate(()=>{cloudbreakQA.setTime(13);document.querySelector('#run-clock').checked=true})
  }
  await page.evaluate(()=>{
    const q=cloudbreakQA
    Object.assign(q.trip.state,{yaw:0,view:0,pitch:1.54})
  })
  const home=await shot('home')
  assert(home.bodies[1].visible&&home.bodies[1].heading>.99)
  await page.evaluate(()=>{Object.assign(cloudbreakQA.trip.state,{yaw:0,view:0,pitch:-.4})})
  await page.keyboard.press('v')
  await wait(()=>cloudbreakQA.trip.state.flight==='park',65000)
  await shot('landing')
  if(process.argv.includes('return')){
    await page.evaluate(()=>{
      const t=cloudbreakQA.trip
      Object.assign(t.state,{flight:'hover',view:0,yaw:0,pitch:1.55})
      t.ship.set(0,1564,0)
    })
    await page.keyboard.press('f')
    await wait(()=>cloudbreakQA.trip.planet===0&&cloudbreakQA.trip.state.lunar?.to===0,60000)
    await shot('return')
    if(!FULL)await page.evaluate(()=>{cloudbreakQA.trip.state.lunar.meters=2400})
    await wait(()=>!cloudbreakQA.trip.state.lunar,170000)
    const stop=await shot('arrival')
    assert.equal(stop.planet,0)
    assert(Math.abs(stop.at[1]-BELT)<1)
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close()}
