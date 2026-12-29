// Used by solo-moon-bases.mjs. Exercise the built game and its actual save
// writer in a new disposable context, without touching a player's profile.
import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from 'playwright'

const portable=value=>JSON.stringify(value,(_,v)=>v instanceof Float32Array?{float32:Array.from(v)}:v)

export async function browserRecovery(legacy,workshop,complete,key){
  const url=new URL(process.env.GAME)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  url.searchParams.set('qa','')
  if(!url.searchParams.has('renderer'))url.searchParams.set('renderer','webgl')
  if(process.env.WWQA){
    await mkdir(process.env.WWQA,{recursive:true})
    // Disposable checkpoints from the deterministic test only. They also
    // let a failed browser drill be repeated against the same terrain.
    const cases={legacy,workshop,complete,key}
    await writeFile(join(process.env.WWQA,'solo-outpost-cases.json'),portable(cases))
  }
  const browser=await chromium.launch({channel:'msedge'})
  try{
    const profile=await browser.newContext({acceptDownloads:true}),page=await profile.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
    const reload=async()=>{await page.reload();await ready()}
    const read=()=>page.evaluate(()=>{
      const q=window.cloudbreakQA,s=q.snapshot()
      return {version:s.version,planet:q.trip.planet,stores:s.industry?.stores,
        issue:q.checkpointIssue(s),target:q.industry.outpostFlight()?.name}
    })
    const install=async text=>assert.equal(await page.evaluate(async text=>{
      const {saves}=window.cloudbreakQA
      const imported=await saves.import(new File([text],'workshop.json'))
      return saves.save(imported)
    },text),true)
    await page.goto(url.href)
    await ready()
    await install(portable(legacy))
    await reload()
    assert.deepEqual(await read(),{version:10,planet:7,stores:{},issue:'',target:undefined})
    await page.evaluate(()=>window.cloudbreakQA.saves.preserve())
    const duplicate=await profile.newPage()
    await duplicate.goto(url.href)
    await duplicate.waitForFunction(()=>/already open in another tab/.test(document.querySelector('#render-error').textContent),null,{timeout:90000})
    await duplicate.close()
    // Actually build the first refinery on the previous version's terrain.
    const upgraded=await page.evaluate(async()=>{
      const q=window.cloudbreakQA,h=q.habitat,i=q.industry,p=q.trip.ship.clone().fromArray(q.state().at)
      function place(k,x){
        h.configure(k,'stone')
        h.update(p,p.clone().set(x,0,0),q.caves.floor);h.begin()
        let receipt=''
        h.place(p,text=>receipt=text)
        if(h.save().at(-1)?.k!==k)throw Error('Placement failed '+receipt)
      }
      place(11,1)
      for(const recipe of ['iron','ilmenite']){
        const message=i.execute('craft',{recipe})
        if(!message.startsWith('Made'))throw Error(message)
      }
      place(12,-1)
      const id='crate-7-'+h.save().at(-1).uid
      i.execute('transferStock',{container:id,item:'titanium',amount:1,take:false})
      if(!await q.save())throw Error('Could not save new workshop')
      return id
    })
    const filled={version:11,planet:7,stores:{[upgraded]:{titanium:1}},issue:'',target:undefined}
    await reload();assert.deepEqual(await read(),filled)
    const download=page.waitForEvent('download')
    await page.evaluate(()=>{const q=window.cloudbreakQA;q.saves.export(q.snapshot())})
    const file=await download,exported=await readFile(await file.path(),'utf8')
    assert.deepEqual(JSON.parse(exported).industry.stores,filled.stores)
    await install(portable(complete))
    await reload()
    const home=await read()
    assert.equal(home.planet,0)
    assert.equal(home.target,'Tycho')
    assert.deepEqual(home.stores[key],complete.industry.stores[key])
    await install(exported)
    await reload();assert.deepEqual(await read(),filled)
    assert.equal(await page.evaluate(async()=>await window.cloudbreakQA.saves.previous().then(v=>v.version)),10)
    const bad=structuredClone(workshop)
    bad.expedition.visit.modules.pop()
    await assert.rejects(()=>install(portable(bad)),/not a supported Cloudbreak/)
    // Write a new primary over the imported workshop, then remove just the
    // live inventory page. The spare copy and prior root must still open.
    await install(portable(complete))
    const old=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('cloudbreak-frontier-v1',2)
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints')
        const primary=store.get('sky-current'),saved=store.get('before-moon-bases')
        primary.onsuccess=()=>{
          const part=primary.result.parts.find(p=>p.path.join('.')==='industry')
          if(!part){tx.abort();return}
          store.delete(part.key)
        }
        tx.onabort=()=>reject(tx.error??Error('Missing inventory page'))
        tx.oncomplete=()=>{db.close();resolve(saved.result?.version)}
      }
    }))
    assert.equal(old,10)
    await reload();assert.deepEqual(await read(),filled)
    assert.equal(await page.evaluate(()=>window.cloudbreakQA.save()),true)
    await reload();assert.deepEqual(await read(),filled)
    assert.deepEqual(errors,[])
    const report={backend:await page.evaluate(()=>window.cloudbreakQA.state().backend),migratedFrom:old,
      savedVersion:filled.version,returnedTo:home.target,recoveredTitanium:filled.stores[upgraded].titanium,
      retainedPrevious:true,duplicateBlocked:true,exportImported:true,brokenImportRejected:true,saveAfterRecovery:true}
    if(process.env.WWQA){
      await writeFile(join(process.env.WWQA,'solo-outpost-recovery.json'),JSON.stringify(report,null,2))
    }
    console.log('IndexedDB migration and recovery passed',report)
  }finally{await browser.close()}
}
