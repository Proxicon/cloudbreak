// Only touches a disposable browser context, with two deliberately invalid slots.
const assert=require('node:assert/strict'),{chromium}=require('playwright')
const {GAME}=process.env
assert(GAME)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const p=await browser.newPage()
  await p.route('**/inspect.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Disposable copy check</title>'}))
  await p.goto(new URL('/inspect.html',GAME).href)
  const read=(name,seed)=>p.evaluate(async({name,seed})=>{
   const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
   const open=indexedDB.open(name,2)
   open.onupgradeneeded=()=>{if(seed)open.result.createObjectStore('checkpoints')}
   const db=await request(open)
   try{
    const store=db.transaction('checkpoints',seed?'readwrite':'readonly').objectStore('checkpoints')
    if(seed)for(const k of ['sky-current','sky-backup'])store.add({id:k,version:6},k)
    return await request(store.getAll())
   }finally{db.close()}
  },{name,seed})
  const original=await read('cloudbreak-playgrounds',true)
  assert.equal(original.length,2)
  await p.goto(GAME+'?qa')
  await p.waitForSelector('#render-error:not([hidden])')
  assert.match(await p.innerText('#render-error'),/No valid current checkpoint or backup/)
  assert.deepEqual(await read('gelatin-playgrounds-v1',false),[])
  assert.deepEqual(await read('cloudbreak-playgrounds',false),original)
  await p.goto(GAME+'?qa&falls')
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  assert.deepEqual(await read('cloudbreak-playgrounds',false),original)
  console.log('Invalid pair rejected, no partial save, both source slots untouched and practice available PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
