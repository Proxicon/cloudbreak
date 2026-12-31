// Old and new bundles share the supported origin inside one disposable
// browser context. Intercept all app requests. Nothing calls the installed host.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const origin='http://127.0.0.1:4173'
const check=path=>{
 const url=new URL(path)
 assert.equal(url.hostname,'127.0.0.1')
 assert.notEqual(url.origin,origin)
 return url.origin
}
const old=check(process.env.PREVIOUS_GAME),current=check(process.env.GAME)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const context=await browser.newContext({serviceWorkers:'block'})
  let source=old
  await context.route(origin+'/**',async route=>{
    const url=new URL(route.request().url())
    const response=await context.request.get(source+url.pathname+url.search,{failOnStatusCode:true})
    await route.fulfill({response})
  })
  const start=async()=>{
    const p=await context.newPage()
    await p.goto(origin+'/index.html?qa&renderer=native')
    await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
    return p
  }
  let page=await start()
  await page.click('#play')
  const fixture=await page.evaluate(async()=>{
    const q=cloudbreakQA
    q.damage(1324,1608,37,28)
    if(!await q.save())throw Error('old write')
    return {height:q.bedAt(1324,1608),count:q.snapshot().world.count,seed:q.snapshot().seed}
  })
  assert.equal(fixture.count,1)
  await page.close()
  source=current
  page=await start()
  await page.click('#play')
  const upgraded=await page.evaluate(async()=>{
    const q=cloudbreakQA,s=q.snapshot()
    if(s.world.geology.version!==1||!s.world.geology.preserved.length)throw Error('migration')
    const db=await new Promise((ok,no)=>{
      const r=indexedDB.open('cloudbreak-frontier-v1')
      r.onsuccess=()=>ok(r.result)
      r.onerror=()=>no(r.error)
    })
    const prior=await new Promise((ok,no)=>{
      const r=db.transaction('checkpoints').objectStore('checkpoints').get('before-geology')
      r.onsuccess=()=>ok(r.result)
      r.onerror=()=>no(r.error)
    })
    if(!prior||prior.world.geology||prior.world.count!==1)throw Error('missing original')
    if(!await q.save()||!await q.save())throw Error('new write')
    // Interrupt a write, then simulate a damaged primary and exercise the
    // backup path. Only the synthetic save in this process is accessible.
    const damage=abort=>new Promise((ok,no)=>{
      const tx=db.transaction('checkpoints','readwrite')
      tx.oncomplete=()=>abort?no(Error('abort failed')):ok()
      tx.onabort=()=>abort?ok():no(tx.error)
      tx.objectStore('checkpoints').put({version:999},'sky-current')
      if(abort)tx.abort()
    })
    await damage(true)
    if((await q.saves.load()).world.count!==1)throw Error('interrupted checkpoint')
    await damage(false)
    const recovery=await q.saves.load()
    if(recovery.world.geology.version!==1||recovery.world.count!==1)throw Error('backup')
    if(!await q.saves.save(recovery))throw Error('repair')
    db.close()
    return {height:q.bedAt(1324,1608),count:s.world.count,seed:s.seed}
  })
  assert.deepEqual(upgraded,fixture)
  const download=page.waitForEvent('download')
  await page.evaluate(()=>cloudbreakQA.saves.export(cloudbreakQA.snapshot()))
  const file=await download,txt=fs.readFileSync(await file.path(),'utf8')
  const imported=await page.evaluate(async text=>{
    const q=cloudbreakQA,s=await q.saves.import(new File([text],'roundtrip.json'))
    return [s.world.geology.version,s.world.count,q.checkpointIssue(s)]
  },txt)
  assert.deepEqual(imported,[1,1,''])
  await page.close()
  page=await start()
  assert.deepEqual(await page.evaluate(()=>[cloudbreakQA.bedAt(1324,1608),cloudbreakQA.snapshot().world.count]),[fixture.height,1])
  console.log('Isolated 4173 origin, old save, protected backing copy, aborted transaction, backup recovery, export, import and reload passed',fixture)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
