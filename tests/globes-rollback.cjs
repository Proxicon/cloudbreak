// Serve two untouched trees on the same, isolated Edge origin. Verify separate checkpoints on the same origin.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const base=process.env.GAME, prior=process.env.BASELINE||'http://127.0.0.1:4817/index.html'
assert(base&&base!==prior&&['4818','4819','4820','4835'].includes(new URL(base).port)&&new URL(base).hostname==='127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'}),errors=[]
 const context=await browser.newContext({serviceWorkers:'block'}),p=await context.newPage()
 let old=true
 await context.route('**/*',async r=>{
  const url=r.request().url()
  if(!old||!url.startsWith(new URL(base).origin+'/'))return r.continue()
  try{await r.fulfill({response:await r.fetch({url:url.replace(new URL(base).origin,new URL(prior).origin)})})}
  catch(e){if(!p.isClosed())await r.abort().catch(()=>{})}
 })
 p.on('pageerror',e=>errors.push(e.message))
 const ev=(f,arg)=>p.evaluate(f,arg)
 const visit=async useOld=>{
  await p.goto('about:blank');old=useOld
  await p.goto(base+'?qa&renderer=webgl')
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  const v=await ev(()=>{const q=cloudbreakQA,t=q.trip
   return {bundle:document.querySelector('script[src]').src,ver:q.snapshot().version,planet:t.planet,
    cargo:t.state.cargo,craft:t.state.sea.craft.map(v=>v.place),assigned:t.state.carrier.slot,stowed:t.state.carrier.stowed}})
  console.log(JSON.stringify(v))
  assert.equal(v.ver,6)
  await p.click('#play');return v
 }
 const save=async()=>assert(await ev(()=>cloudbreakQA.save()))
 try{
  await visit(true)
  await ev(()=>{const q=cloudbreakQA;q.reset(2841);const s=q.trip.state
   s.cargo=[1,5,7];Object.assign(s.carrier,{slot:4,stowed:true})})
  await save()
  const v=await visit(false)
  assert.deepEqual(v.cargo,[1,5,7]);assert(v.assigned===4&&v.stowed)
  await ev(()=>{const t=cloudbreakQA.trip;t.board();t.state.flight='hover';t.ship.y=1605;t.key('KeyT');t.key('Digit7')})
  assert.equal(await ev(()=>cloudbreakQA.trip.planet),6)
  await save()
  const isolated=await ev(async()=>{
    const q=cloudbreakQA,value=structuredClone(q.snapshot())
    const save=q.saves.save(value)
    value.expedition.cargo.length=0
    if(!await save)return []
    return (await q.saves.load()).expedition.cargo
  })
  console.log('Snapshot captured before mutation',isolated)
  assert.deepEqual(isolated,[1,5,7])
  const interrupted=await ev(async()=>{
   const q=cloudbreakQA,candidate=structuredClone(q.snapshot()),prior=await q.saves.load()
   candidate.expedition.cargo=[3,4]
   const original=IDBObjectStore.prototype.put
   let aborts=0
   try{
    IDBObjectStore.prototype.put=function(v,key){
     const request=original.call(this,v,key)
     if(key==='sky-current'){this.transaction.abort();aborts++}
     return request
    }
    const ok=await q.saves.save(candidate)
    const after=await q.saves.load()
    return {ok,aborts,unchanged:after.savedAt===prior.savedAt,cargo:after.expedition.cargo}
   }finally{IDBObjectStore.prototype.put=original}
  })
  console.log('Interrupted transaction',interrupted)
  assert.deepEqual(interrupted,{ok:false,aborts:1,unchanged:true,cargo:[1,5,7]})
  if(process.env.WATER_UPGRADE){
   // Frontier shares this DB. Exercise the retained, self-contained copy on
   // the other staging origin so rollback cannot overwrite the new journey.
   const original=await ev(async()=>new Promise((resolve,reject)=>{
    const db=indexedDB.open('cloudbreak-frontier-v1')
    db.onerror=()=>reject(db.error)
    db.onsuccess=()=>{
     const read=db.result.transaction('checkpoints').objectStore('checkpoints').get('frontier-before-water')
     read.onerror=()=>reject(read.error)
     read.onsuccess=()=>{resolve(read.result);db.result.close()}
    }
   }))
   assert(original&&original.version===6&&!original.world.waterVersion)
   assert.deepEqual(original.expedition.cargo,v.cargo)
   assert(!original.expedition.visit)
   await p.goto(prior+'?qa')
   await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
   const priorState=await ev(async saved=>{
    const q=cloudbreakQA;q.restore(saved)
    return [q.trip.planet,q.trip.state.cargo,await q.save()]
   },original)
   assert.deepEqual(priorState,[0,v.cargo,true])
   const z=await visit(false)
   assert.equal(z.planet,6);assert.deepEqual(z.cargo,v.cargo);assert.equal(z.assigned,v.assigned)
   assert.deepEqual(errors,[])
   console.log('Frontier recovery copy reopened, live journey preserved PASS')
   return
  }
  const w=await visit(true)
  assert.equal(w.planet,0);assert.equal(w.assigned,v.assigned);assert.deepEqual(w.cargo,v.cargo);assert.deepEqual(w.craft,v.craft)
  const z=await visit(false)
  assert.equal(z.planet,6);assert.equal(z.assigned,v.assigned);assert.deepEqual(z.cargo,v.cargo);assert.deepEqual(z.craft,v.craft)
  assert.deepEqual(errors,[]);console.log('Upgrade, old checkpoint rollback and resuming upgraded journey PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
