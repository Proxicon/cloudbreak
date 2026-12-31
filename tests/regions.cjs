const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1280,height:620}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:180000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')




 const test=await qa(async()=>{
   const q=cloudbreakQA
   const copy=q.snapshot()
   const db=await new Promise((ok,no)=>{const r=indexedDB.open('cloudbreak-frontier-v1');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
   const read=()=>new Promise(ok=>{const r=db.transaction('checkpoints').objectStore('checkpoints').get('sky-current');r.onsuccess=()=>ok(r.result)})
   copy.savedAt=1001;copy.expedition.cargo=[2];await q.saves.save(copy)
   const first=await read()
   copy.savedAt=1002;copy.expedition.cargo=[5];await q.saves.save(copy)
   const second=await read()
   const unchanged=first.parts.filter((p,i)=>second.parts[i]?.key===p.key).length
   copy.savedAt=1003;copy.expedition.cargo=[6]
   copy.vehicles[0].yaw+=.5
   await q.saves.save(copy)
   const third=await read()
   const updated=third.parts.filter((p,i)=>p.key!==second.parts[i]?.key)
   const original=IDBObjectStore.prototype.put
   IDBObjectStore.prototype.put=function(v,k){if(k==='sky-current')throw new DOMException('Simulated full disk','QuotaExceededError');return original.call(this,v,k)}
   const denied=await q.saves.save(copy)
   IDBObjectStore.prototype.put=original
   const preserved=(await q.saves.load()).savedAt
   await new Promise(ok=>{const t=db.transaction('checkpoints','readwrite');t.objectStore('checkpoints').delete(updated[0].key);t.oncomplete=ok})
   const recovered=await q.saves.load()
   const stored=await q.saves.save(recovered)
   const last=(await q.saves.load()).expedition.cargo
   const reads=[]
   for(let n=1;n<=6;n++){
     copy.savedAt=2000+n;copy.vehicles[0].yaw=n*.1
     q.saves.save(copy)
     reads.push(q.saves.load().then(v=>[v.savedAt,v.vehicles[0].yaw]))
   }
   const ordered=await Promise.all(reads)
   const shared=(await read()).parts.find(p=>p.path.includes('edits'))
   await new Promise(ok=>{const t=db.transaction('checkpoints','readwrite');t.objectStore('checkpoints').delete(shared.key);t.oncomplete=ok})
   const fallback=await q.saves.load()
   db.close()
   return {ordered,fallback:fallback.savedAt,pages:second.parts.length,unchanged,updated,denied,preserved,old:recovered.savedAt,last,stored}
 })
 console.log(test);assert.equal(test.fallback,2005);assert.deepEqual(test.ordered,Array.from({length:6},(_,i)=>[2001+i,(i+1)*.1]));assert.equal(test.pages,test.unchanged);assert.ok(test.pages>10&&test.updated.length===1)
 assert.ok(!test.denied&&test.preserved===1003&&test.old===1002&&test.last[0]===5&&test.stored)
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
