// Exercise region paging and recovery only in a disposable Edge origin.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=new URL(process.env.GAME)
assert.equal(base.hostname,'127.0.0.1')
base.search='?qa&renderer=webgl'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:960,height:550}})
  const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.goto(base.href)
  await ready()
  assert(await page.evaluate(()=>cloudbreakQA.save()))
  await page.reload()
  await ready()
  const before=await page.evaluate(async()=>{
   const q=cloudbreakQA,t=q.trip
   t.board();t.travel(2)
   const snow=q.fluids(),c=snow.ensure(2,2)
   snow.precipitation=.16;c.pack=.01
   snow.thaw(c,.005)
   const save=q.snapshot()
   if(!await q.saves.save(save))throw Error(q.checkpointIssue(save))
   if(!await q.saves.save(save))throw Error('backup failed')
   const put=IDBObjectStore.prototype.put
   let failed
   try{
    IDBObjectStore.prototype.put=function(){throw new DOMException('test','QuotaExceededError')}
    failed=!await q.saves.save(save)
   }finally{IDBObjectStore.prototype.put=put}
   return [save.version,failed,c.h,c.pack]
  })
  assert.deepEqual(before,[8,true,.005,.005])
  await page.reload()
  await ready()
  const proof=await page.evaluate(async()=>{
   const q=cloudbreakQA,ice=q.fluids().lookup(2,2)
   const original=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('cloudbreak-frontier-v1',2)
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
     const db=open.result,tx=db.transaction('checkpoints','readwrite'),s=tx.objectStore('checkpoints')
     const prior=s.get('before-planet-fluids'),v=s.get('sky-current')
     v.onsuccess=()=>{
      const part=v.result.parts.find(p=>p.path.includes('fluids'))
      if(!part)return tx.abort()
      s.delete(part.key)
     }
     tx.oncomplete=()=>{db.close();resolve(prior.result)}
     tx.onabort=()=>reject(Error('Missing water page'))
    }
   })
   const recovered=await q.saves.load()
   const sum=recovered.expedition.visit.fluids.water.reduce((a,c)=>a+c[3]+c[4],0)
   return [q.trip.planet,ice.pack,sum,original.version,await q.saves.save(recovered)]
  })
  assert.deepEqual(proof,[2,.005,.01,6,true])
  console.log('Upgraded a v6 checkpoint, preserved original, recovered v8 storm after quota failure and missing page',proof)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
