process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const url=(process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=webgl'
 try{
 const files=['phase2-save','phase3-home','phase3-ice','flight52']
 // A clean build has no Classic files. Exercise the original launcher
 // separately when the private installation is available on this host.
 const probe=await browser.newContext()
 const archive=await probe.request.get(new URL('/classic/index.html',url).href)
 const installed=archive.ok()
 if(!installed){
  assert.equal(archive.status(),404)
  console.log('Classic archive absent, testing backup-only migration')
 }
 await probe.close()
 for(const classic of installed?[false,true]:[false])for(const file of files){
  const ctx=await browser.newContext({viewport:{width:1000,height:620},acceptDownloads:true}),p=await ctx.newPage()
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  const qa=(f,a)=>p.evaluate(f,a)
  const ready=()=>p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:50000})
  await p.goto(url);await ready()
  const parsed=await qa(async({data,classic})=>{
    const q=cloudbreakQA
    const obj=data?JSON.parse(data,(_,v)=>Array.isArray(v?.float32)?Float32Array.from(v.float32,n=>n??NaN):v):structuredClone(q.snapshot())
    if(!data){
     // Version 4 predates both the reserve fleet and planetary seas.
     obj.version=4;delete obj.expedition.sea;delete obj.expedition.reserve
     obj.fortress.position=[730,14,5710];obj.player=[730,30,5710];obj.world.count=684
     obj.world.edits['5,44']=new Float32Array(1024).fill(NaN);obj.world.edits['5,44'][100]=9
    }
    const issue=q.checkpointIssue(obj)
    if(issue)throw Error('Invalid legacy fixture: '+issue)
    await new Promise((res,rej)=>{
     const db=indexedDB.open('cloudbreak-playgrounds',2)
     // Modern builds open a separate database. An empty browser profile
     // needs the store a Classic install would have created.
     db.onupgradeneeded=()=>{
      if(!db.result.objectStoreNames.contains('checkpoints'))db.result.createObjectStore('checkpoints')
     }
     db.onerror=()=>rej(db.error)
     db.onsuccess=()=>{
      const tx=db.result.transaction('checkpoints','readwrite')
      tx.objectStore('checkpoints').put({version:-1},'current')
      tx.objectStore('checkpoints').put(obj,'backup')
      // An installed Classic launcher reads its own preserved copy.
      // The other profile must recover from the backup alone.
      if(classic)tx.objectStore('checkpoints').add(obj,'original-52')
      tx.oncomplete=()=>{db.result.close();res()}
      tx.onabort=()=>{db.result.close();rej(tx.error)}
     }
    })
    return [obj.version,obj.seed,obj.world.count,obj.expedition?.visit?.seed??0]
  },{classic,data:file==='flight52'?null:fs.readFileSync('tests/'+file+'.json','utf8')})
  await p.reload();await ready()
  const result=await qa(async()=>{
    const q=cloudbreakQA,base=await q.saves.classic()
    if(!base)throw Error('No protected copy')
    const first=await q.save(),second=await q.save()
    const snap=q.snapshot()
    return {values:[base.version,base.seed,base.world.count,base.expedition?.visit?.seed??0],first,second,newVersion:snap.version,fort:snap.fortress.position,seed:snap.seed,planet:q.trip.planet,edits:snap.world.count}
  })
  console.log(file,parsed,result);assert.deepEqual(result.values,parsed);assert(result.first&&result.second);assert.equal(result.edits,parsed[2])
  const dl=p.waitForEvent('download')
  await qa(()=>cloudbreakQA.saves.export(cloudbreakQA.snapshot()))
  const path=await (await dl).path()
  const restored=await qa(async text=>{const q=cloudbreakQA,r=await q.saves.import(new File([text],'copy.json'));q.restore(r);return q.snapshot().world.count},fs.readFileSync(path,'utf8'))
  assert.equal(restored,parsed[2])
  if(file==='flight52'){
   assert(result.fort[2]<5300||result.fort[0]!==730)
   const second=await ctx.newPage();await second.goto(url)
   await second.waitForFunction(()=>document.querySelector('#render-error').textContent.includes('another tab'));await second.close()
   const ok=await qa(async()=>{
     const put=IDBObjectStore.prototype.put
     let interrupted=false
     IDBObjectStore.prototype.put=function(v,k){
      if(k==='sky-current'){interrupted=true;this.transaction.abort();return}
      return put.call(this,v,k)
     }
     const q=cloudbreakQA
     try{return !await q.save()&&interrupted&&(await q.saves.load()).world.count===684}
     finally{IDBObjectStore.prototype.put=put}
   })
   assert(ok);console.log('Interrupted transaction and writer exclusion PASS')
   const quota=await qa(async()=>{
     const put=IDBObjectStore.prototype.put,q=cloudbreakQA
     IDBObjectStore.prototype.put=function(){throw new DOMException('test full','QuotaExceededError')}
     const failed=!(await q.save());IDBObjectStore.prototype.put=put
     return failed&&(await q.saves.load()).world.count===684&&(await q.saves.classic()).version===4&&await q.save()
   });assert(quota);console.log('Full storage and retry PASS')
  }
  if(classic){
   await p.goto(new URL('/classic/index.html?qa&renderer=webgl',url).toString());await ready()
   assert.equal(await qa(()=>cloudbreakQA.snapshot().world.count),parsed[2])
   if(file==='flight52'){await p.click('#play');await p.waitForTimeout(750);await p.screenshot({path:process.env.WWQA+'/rollback.jpg'})}
   console.log('Reopened classic '+file)
  }
  assert.deepEqual(errors,[]);await ctx.close()
 }
 }finally{await browser.close()}
})()
