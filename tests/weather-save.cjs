// All IndexedDB operations run inside a throwaway Edge context.
// Set PREVIOUS_DIST to the prior build to rehearse a same-origin downgrade.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const base=new URL(process.env.GAME)
assert.equal(base.hostname,'127.0.0.1')
base.search='?qa&renderer=webgl'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const context=await browser.newContext({viewport:{width:920,height:560}})
  const page=await context.newPage()
  const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.goto(base.href)
  await ready()
  const report=await page.evaluate(async()=>{
   const q=cloudbreakQA,legacy=q.snapshot()
   delete legacy.weatherTime
   const text=JSON.stringify(legacy,(_,v)=>v instanceof Float32Array?{float32:Array.from(v)}:v)
   q.restore(await q.saves.import(new File([text],'old.json')))
   const restored=q.weatherTime()
   q.weatherTime(150)
   q.damage(768,-781,16,24)
   if(!await q.save())throw Error(q.checkpointIssue(q.snapshot()))
   const first=q.bedAt(768,-781)
   q.weatherTime(175)
   if(!await q.save())throw Error('second save')
   const current=await q.saves.load()
   return {restored,first,time:current.weatherTime,edits:current.world.count,seed:current.seed}
  })
  assert.equal(report.restored,0)
  assert.equal(report.time,175)
  assert.equal(report.edits,1)
  await page.reload()
  await ready()
  const state=()=>page.evaluate(()=>{
   const q=cloudbreakQA,s=q.snapshot()
   return [s.seed,s.world.count,q.bedAt(768,-781),s.weatherTime]
  })
  const after=await state()
  assert.deepEqual(after.slice(0,3),[report.seed,1,report.first])
  assert.ok(after[3]>=175&&after[3]<180)
  const duplicate=await context.newPage()
  await duplicate.goto(base.href)
  await duplicate.waitForFunction(()=>document.querySelector('#render-error').textContent.includes('another tab'))
  await duplicate.close()
  const backup=await page.evaluate(async()=>{
   await new Promise((resolve,reject)=>{
    const open=indexedDB.open('cloudbreak-frontier-v1',2)
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
     const db=open.result,tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints')
     const prior=store.get('sky-backup')
     prior.onsuccess=()=>prior.result?store.put({version:-1},'sky-current'):tx.abort()
     tx.oncomplete=()=>{db.close();resolve()}
     tx.onabort=()=>reject(Error('no backup'))
    }
   })
   const q=cloudbreakQA,recovered=await q.saves.load()
   if(!await q.save())throw Error('failed to restore clean checkpoint')
   return [recovered.world.count,recovered.weatherTime]
  })
  assert.equal(backup[0],1)
  assert.ok(backup[1]>=150&&backup[1]<180)
  console.log('Legacy import, duplicate writer, current reload and backup recovery passed',after,backup)
  if(process.env.PREVIOUS_DIST){
   const root=path.resolve(process.env.PREVIOUS_DIST)
   await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    const file=path.resolve(root,'.'+url.pathname)
    assert.equal(url.origin,base.origin)
    assert.ok(file.startsWith(root+path.sep))
    return route.fulfill({path:file})
   })
   await page.reload()
   await ready()
   const restored=await state()
   assert.deepEqual(restored.slice(0,3),after.slice(0,3))
   // Older builds predate the weather clock. A downgrade to another
   // weather-capable build must retain the exact saved storm time.
   const hasClock=await page.evaluate(()=>typeof cloudbreakQA.weatherTime==='function')
   assert.equal(restored[3],hasClock?after[3]:undefined)
   await page.click('#play')
   await page.waitForFunction(()=>cloudbreakQA.state().renderCount>1)
   console.log('Previous build continued the new checkpoint on the same origin')
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
