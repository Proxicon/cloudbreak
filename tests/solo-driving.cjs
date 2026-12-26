// Run on a throwaway origin via GAME. Optional BASELINE runs the same ATV
// route in the pre-upgrade game. No existing user profile or export is read.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const game=process.env.GAME||'http://127.0.0.1:4173/index.html'
const output=process.env.WWQA
const report={}
if(output)fs.mkdirSync(output,{recursive:true})

async function run(browser,url,baseline=false){
  const context=await browser.newContext({viewport:{width:1120,height:700}})
  const page=await context.newPage(),errors=[]
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await page.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'low',drag:true})))
  const qa=new URL(url)
  qa.searchParams.set('qa','')
  if(!qa.searchParams.has('renderer'))qa.searchParams.set('renderer',process.env.RENDERER||'webgl')
  const waitFrames=async count=>{
    const n=await page.evaluate(()=>cloudbreakQA.state().renderCount)
    await page.waitForFunction(before=>cloudbreakQA.state().renderCount>=before,n+count)
  }
  const play=async()=>{
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
    await page.locator('#play').click()
    await waitFrames(4)
  }
  const capture=async name=>{
    if(output)await page.screenshot({path:path.join(output,name+'.png')})
  }
  const key=async k=>page.keyboard.press(k)
  const jump=async()=>{
    await page.evaluate(()=>cloudbreakQA.jumpTo(36,cloudbreakQA.sample(36,88),88))
    await waitFrames(5)
  }
  try{
    await page.goto(qa.href)
    await play()
    await jump()
    const backend=await page.evaluate(()=>cloudbreakQA.state().backend)
    console.log(baseline?'baseline':'upgrade',backend)
    // The same 2841 Home slope, from rest. Integrate over observed browser
    // frames, preserving both clocks and reporting the actual wall duration.
    await page.evaluate(()=>{
      const q=cloudbreakQA
      q.jumpTo(245,q.sample(245,69),69)
      q.mount(0)
      const o=q.atvs[0].root
      o.position.set(245,q.sample(245,69),69)
      o.rotation.y=Math.PI/2
      q.roads?.move(245,o.position.y,69,Math.PI/2)
    })
    await waitFrames(5)
    const drive=await page.evaluate(async()=>{
      const q=cloudbreakQA,o=q.atvs[0].root
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      const start=await frame(),initial=o.position.toArray(),samples=[]
      const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
      key('KeyW',true)
      let time=0,brake=0
      while(time<4200||!brake||time-brake<1500||time-brake<8000&&Math.abs(q.state().speed)>.25){
        time=(await frame())-start
        if(!brake&&time>=2100){key('KeyW',false);key('Space',true);brake=time}
        samples.push([time,...o.position.toArray(),q.state().speed,o.rotation.x,o.rotation.z])
      }
      key('Space',false)
      return {initial,brake,samples}
    })
    const {initial,brake,samples}=drive
    const summary={backend,initial,brake,frames:samples.length,finish:samples.at(-1),
      peak:Math.max(...samples.map(s=>s[4])),pitch:Math.max(...samples.map(s=>Math.abs(s[5])))}
    console.log('ATV',summary)
    report[baseline?'baseline':'upgrade']={...summary,samples}
    assert(samples.every(s=>s.every(Number.isFinite)))
    assert(summary.peak>4)
    assert.deepEqual(errors,[])
    if(baseline)return
    assert(summary.pitch>.005)
    assert(Math.abs(summary.finish[4])<1)
    assert.equal(await page.evaluate(()=>cloudbreakQA.save()),true)
    await page.reload()
    await play()
    assert.equal(await page.evaluate(()=>cloudbreakQA.roads.active()?.kind),'ATV')
    await key('e')
    await waitFrames(2)
    assert.equal(await page.evaluate(()=>cloudbreakQA.state().mode),'explore')
    for(const [index,kind] of ['Kudu','Springbok','Pangolin'].entries()){
      await jump()
      await key('Tab')
      await key('g')
      await page.waitForFunction(()=>document.querySelector('#book-title')?.textContent==='Ground fleet')
      if(!index)await capture('ground-fleet')
      await key(String(index+1))
      await page.waitForFunction(i=>!!cloudbreakQA.roads.fleet()[i].body||!cloudbreakQA.roads.state().pending,index)
      const body=await page.evaluate(i=>cloudbreakQA.roads.fleet()[i].body,index)
      assert(body,kind+' · '+await page.locator('#notice').textContent()+' / '+await page.locator('#save-status').textContent())
      assert.equal(body.kind,kind)
      await page.evaluate(({x,y,z,yaw})=>cloudbreakQA.jumpTo(x+Math.cos(yaw)*3,y,z-Math.sin(yaw)*3),body)
      await waitFrames(3)
      await key('e')
      await waitFrames(3)
      assert.equal(await page.evaluate(()=>cloudbreakQA.roads.active()?.kind),kind)
      await key('k')
      await waitFrames(2)
      if(!index)await capture('ground-seat')
      await key('k')
      const check=await page.evaluate(()=>{
        const q=cloudbreakQA
        const s=q.snapshot()
        return [s.version,s.garage.rider,s.expedition.carrier.rider,q.checkpointIssue(s)]
      })
      assert.deepEqual(check,[9,kind,-1,''])
      if(!index){
        assert(await page.evaluate(()=>cloudbreakQA.save()))
        await page.reload()
        await play()
        assert.equal(await page.evaluate(()=>cloudbreakQA.roads.active()?.kind),kind)
      }
      await page.keyboard.down('w')
      await page.waitForFunction(()=>cloudbreakQA.state().speed>2)
      await page.keyboard.up('w')
      await page.keyboard.down('Space')
      await page.waitForFunction(()=>Math.abs(cloudbreakQA.state().speed)<.3)
      await page.keyboard.up('Space')
      await key('p')
      await waitFrames(3)
      assert.equal(await page.evaluate(()=>cloudbreakQA.state().mode),'explore')
      console.log(kind,'called, boarded, seat toggled, driven, parked')
    }
    const saved=await page.evaluate(async()=>{
      const q=cloudbreakQA
      if(!await q.save()||!await q.save())return null
      const ok=await q.saves.load()
      const bad=structuredClone(ok)
      bad.garage.vehicles[0].id=bad.garage.vehicles[1].id
      if(await q.saves.save(bad))return null
      const loaded=await q.saves.load()
      return loaded.garage.vehicles.map(v=>[v.id,v.place,!!v.body])
    })
    assert.deepEqual(saved,[['solo-Kudu',0,true],['solo-Springbok',0,true],['solo-Pangolin',0,true]])
    report.garage=saved
    // Only this disposable browser context sees this origin's writer lock.
    const duplicate=await context.newPage()
    await duplicate.goto(qa.href)
    await duplicate.getByText(/already open in another tab/).waitFor({timeout:90000})
    await duplicate.close()
    await page.bringToFront()
    // Damage only this context's current copy, then use the normal reader
    // to confirm recovery from the previous atomic generation.
    const recovered=await page.evaluate(async()=>{
      const q=cloudbreakQA
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('cloudbreak-frontier-v1')
        req.onsuccess=()=>resolve(req.result)
        req.onerror=()=>reject(req.error)
      })
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('checkpoints','readwrite')
        tx.objectStore('checkpoints').put({malformed:true},'sky-current')
        tx.oncomplete=()=>resolve()
        tx.onabort=()=>reject(tx.error)
      })
      db.close()
      const old=await q.saves.load()
      return old.garage.vehicles.map(v=>[v.id,v.place,!!v.body])
    })
    assert.deepEqual(recovered,saved)
    assert.deepEqual(errors,[])
    console.log('Solo driving, save, reload, duplicate tab, invalid save and backup recovery PASS')
    report.pass=true
  }finally{
    if(errors.length)console.error('Browser errors',errors.slice(0,6))
    await context.close()
    if(output)fs.writeFileSync(path.join(output,'driving.json'),JSON.stringify(report,null,2))
  }
}
async function main(){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  try{
    if(process.env.BASELINE)await run(browser,process.env.BASELINE,true)
    await run(browser,game)
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
