// New private Edge context for every invocation, including checks on the release origin.
const assert=require('node:assert/strict'),{chromium}=require('playwright')
const game=process.env.GAME||'http://127.0.0.1:4194/index.html'
const old=process.env.BASELINE||'http://127.0.0.1:4192/index.html'
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 const ctx=await b.newContext({serviceWorkers:'block',acceptDownloads:true})
 const p=await ctx.newPage(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,230));console.error(errors.at(-1))}})
 const run=(fn,arg)=>p.evaluate(fn,arg)
 const save=async()=>assert(await run(()=>cloudbreakQA.save()))
 const fingerprint=()=>run(async()=>{
  const db=await new Promise(resolve=>{let r=indexedDB.open('cloudbreak-playgrounds');r.onsuccess=()=>resolve(r.result)})
  try{
   const values=await new Promise(resolve=>{let r=db.transaction('checkpoints').objectStore('checkpoints').getAll();r.onsuccess=()=>resolve(r.result)})
   return JSON.stringify([values,localStorage.getItem('cloudbreak-mix-v1'),localStorage.getItem('cloudbreak-preferences-v1')])
  }finally{db.close()}
 })
 let previous=false;const prefix=new URL('/',game).href
 await ctx.route(prefix+'**',async route=>{
   if(!previous||route.request().url().endsWith('/inspect.html'))return route.fallback()
   try{await route.fulfill({response:await route.fetch({url:route.request().url().replace(prefix,new URL('.',old).href)})})}
   catch{await route.abort().catch(()=>{})}
 })
 const visit=async legacy=>{
   await p.goto('about:blank')
   previous=legacy
   await p.goto((legacy?prefix+'index.html':game)+'?qa')
   await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled||!document.querySelector('#render-error').hidden,null,{timeout:65000})
   if(!await run(()=>!!window.cloudbreakQA))throw Error(await p.innerText('#render-error'))
   const state=await run(()=>{const q=cloudbreakQA,s=q.snapshot(),a=s.expedition
    return {planet:q.trip.planet,cargo:a.cargo,ship:a.carrier,edits:s.world.count,backend:q.state().pacing.graphics,water:a.sea.hydro.streams?.supplied}})
   console.log(legacy?'original':'copy',state)
   return state
 }
 try{
  await visit(true)
  await p.click('#play')
  await run(()=>{const q=cloudbreakQA;q.reset(2841);q.damage(1576,-3300,66,90);const a=q.trip.state
    a.cargo=[1,5,7];Object.assign(a.carrier,{slot:4,stowed:true})})
  await save();await save()
  await p.goto('about:blank')
  await ctx.route('**/inspect.html',route=>route.fulfill({contentType:'text/html',body:'empty'}))
  previous=false;await p.goto(new URL('/inspect.html',game).href)
  const initial=await fingerprint()
  const copy=await visit(false)
  assert.match(copy.backend,/Gelatin WebGPU/)
  assert.equal(copy.edits,1);assert.deepEqual(copy.cargo,[1,5,7]);assert(copy.ship.stowed)
  await p.click('#play')
  await run(()=>{const q=cloudbreakQA,t=q.trip;q.damage(1436,-3280,88,140)
    t.board();t.state.flight='hover';t.ship.y=1605;t.key('KeyT');t.key('Digit7')})
  await p.waitForFunction(()=>cloudbreakQA.trip.planet===6)
  await p.waitForTimeout(600);await save()
  const download=p.waitForEvent('download')
  await run(()=>cloudbreakQA.saves.export(cloudbreakQA.snapshot()))
  const file=await download,buffer=await require('node:fs/promises').readFile(await file.path())
  const away=await visit(false)
  assert.equal(away.planet,6);assert.equal(away.edits,2);assert(away.water>copy.water)
  await run(()=>{cloudbreakQA.trip.state.cargo=[]})
  await p.setInputFiles('#save-file',{name:'copy.json',mimeType:'application/json',buffer})
  await p.waitForFunction(()=>cloudbreakQA.trip.state.cargo.length===3)
  assert.equal(await run(()=>cloudbreakQA.trip.planet),6)
  assert((await fingerprint())===initial,'The original checkpoints or preferences changed')
  const original=await visit(true)
  assert.equal(original.planet,0);assert.equal(original.edits,1)
  assert.deepEqual(original.cargo,copy.cargo)
  const reloaded=await visit(false)
  assert.equal(reloaded.planet,6);assert.equal(reloaded.edits,2)
  assert.deepEqual(errors,[])
  console.log('Independent upgrade, original rows + settings unchanged, export, restore, rollback and return PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
