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
const errors=[],matrix=[]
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
  for(const kind of ['Pangolin','Springbok','Kudu']){
    await press('ArrowLeft')
    assert.equal(await page.innerText('#hail-screen strong'),kind)
    await page.waitForFunction(()=>document.querySelector('#hail-screen img').naturalWidth>0)
  }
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
  if(process.env.MATRIX){
    for(const preset of ['low','balanced','high','ultra',QUALITY]){
      await page.evaluate(quality=>{
        const el=document.querySelector('#quality')
        el.value=quality
        el.dispatchEvent(new Event('change'))
        document.querySelector('#run-clock').checked=false
        cloudbreakQA.setTime(12)
      },preset)
      await waitFrames(5)
      if(matrix.length===4)break
      await view(preset+'-sun',24,14,-34)
      await page.evaluate(()=>cloudbreakQA.frames(true))
      await waitFrames(45)
      const measures=await page.evaluate(()=>{
        const times=cloudbreakQA.frames().sort((a,b)=>a-b)
        const q=cloudbreakQA,{quality,backend,pacing}=q.state(),lamps=[]
        q.scene.traverse(o=>{if(o.isDirectionalLight)lamps.push(o.castShadow)})
        return {quality,backend,pacing,lamps,count:times.length,
          median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)]}
      })
      assert.equal(measures.quality,preset)
      if(preset==='low')assert(!measures.lamps.includes(true),'Low must keep shadows off')
      matrix.push(measures)
      console.log('matrix',JSON.stringify(measures))
      await page.evaluate(()=>cloudbreakQA.setTime(17.7))
      await waitFrames(10)
      await view(preset+'-dusk',-26,16,35)
      await view(preset+'-far',80,37,93)
    }
    await page.evaluate(()=>{document.querySelector('#run-clock').checked=true;cloudbreakQA.setTime(10)})
  }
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
  if(process.env.DELIVERY){
    await page.waitForFunction(()=>!cloudbreakQA.trip.pickup)
    const deliver=async (phase,x)=>{
      await page.evaluate(x=>{const q=cloudbreakQA;q.jumpTo(x,q.sample(x,100),100,Math.PI,0)},x)
      await waitFrames(8)
      if(process.env.CLIP)await page.screencast.start({path:join(WWQA,label+'-'+phase+'.webm'),
        size:{width:1360,height:768},quality:86,fps:24})
      await open()
      for(let i=0;i<2;i++)await press('ArrowRight')
      await verifyChoice('Kudu')
      await shot('kudu-'+phase)
      await press('e')
      await page.waitForFunction(stage=>cloudbreakQA.roads.state().pending?.stage===stage,phase,{timeout:5000})
      if(phase==='fetch'){
        await page.waitForFunction(()=>cloudbreakQA.roads.state().pending?.stage==='approach')
        assert.equal(await page.evaluate(()=>cloudbreakQA.roads.fleet()[0].place),-1)
      }
      if(AUDIO==='1')await startIndustryTap(page)
      await page.waitForFunction(()=>{
        const p=cloudbreakQA.roads.state().pending
        return p?.stage==='deploy'&&p.elapsed>1.98
      },null,{timeout:25000})
      assert(await page.evaluate(()=>{
        const {camera,at}=cloudbreakQA.state()
        return Math.hypot(...camera.map((x,i)=>x-at[i]))>15
      }))
      await shot('beam-'+phase)
      await page.waitForFunction(()=>!cloudbreakQA.roads.state().pending)
      if(AUDIO==='1')await stopIndustryTap(page,label+'-'+phase,['baylink','liftbeam'])
      await page.waitForFunction(()=>{
        const {camera,at}=cloudbreakQA.state()
        return Math.hypot(...camera.map((x,i)=>x-at[i]))<3
      })
      const row=await page.evaluate(()=>cloudbreakQA.roads.fleet()[0])
      assert.equal(row.place,0)
      assert(row.body&&Math.hypot(row.body.x-x,row.body.z-100)<34)
      console.log('Kudu delivered',phase,Math.round(row.body.x),Math.round(row.body.z))
      if(process.env.CLIP&&phase==='approach')await page.screencast.stop()
    }
    await deliver('approach',252)
    await deliver('fetch',370)
    // Land outside the door sweep. Walk the last couple of metres.
    await page.keyboard.down('w')
    await page.waitForFunction(()=>document.getElementById('interaction').textContent.includes('Drive Kudu'),null,{timeout:5000})
    await page.keyboard.up('w')
    await press('e')
    await page.waitForFunction(()=>cloudbreakQA.roads.state().rider==='Kudu',null,{timeout:5000})
    await shot('driving')
    if(process.env.CLIP){
      await page.waitForTimeout(820)
      await page.screencast.stop()
    }
  }
  assert.deepEqual(errors,[])
  const report={backend,quality,pointerLocked,pacing,result,errors,matrix}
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
