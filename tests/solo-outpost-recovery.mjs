// Used by solo-moon-bases.mjs. Exercise the built game and its actual save
// writer in a new disposable context, without touching a player's profile.
import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {BELT,MOON,lunarAim} from '../src/lunar.js'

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
    const profile=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:900}}),page=await profile.newPage(),errors=[]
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
    console.log('Loaded earlier lunar terrain and blocked a second writer')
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
    console.log('Built and exported a filled lunar workshop')
    await install(portable(complete))
    await reload()
    const home=await read()
    assert.equal(home.planet,0)
    assert.equal(home.target,'Tycho')
    assert.deepEqual(home.stores[key],complete.industry.stores[key])
    await install(exported)
    await reload();assert.deepEqual(await read(),filled)
    assert.equal(await page.evaluate(async()=>(await window.cloudbreakQA.saves.previous()).version),10)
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
    console.log('Recovered workshop after inventory page loss')
    const visit=await workshopVisit(page,complete)
    assert.deepEqual(errors,[])
    const report={backend:await page.evaluate(()=>window.cloudbreakQA.state().backend),migratedFrom:old,
      savedVersion:filled.version,returnedTo:home.target,recoveredTitanium:filled.stores[upgraded].titanium,
      retainedPrevious:true,duplicateBlocked:true,exportImported:true,brokenImportRejected:true,saveAfterRecovery:true,...visit}
    if(process.env.WWQA){
      await writeFile(join(process.env.WWQA,'solo-outpost-recovery.json'),JSON.stringify(report,null,2))
    }
    console.log('IndexedDB migration and recovery passed',report)
  }finally{await browser.close()}
}

export async function workshopVisit(page,home){
  // Step the real flight and landing controllers while the title screen
  // holds the render loop. Enter gameplay on foot beside the landed ship.
  const aim=lunarAim(0,{x:0,y:BELT,z:0},0,0,null,MOON)
  const visit=await page.evaluate(async({text,alt,yaw,pitch})=>{
    const q=window.cloudbreakQA,t=q.trip,keys=new Set()
    q.restore(await q.saves.import(new File([text],'home.json')))
    const site=q.industry.outpostFlight()
    t.board()
    t.ship.set(0,alt,0)
    Object.assign(t.state,{view:yaw,yaw,pitch,flight:'hover',dock:-1})
    t.key('KeyF')
    if(t.state.lunar?.beacon!==site.id)throw Error('Beacon failed to lock')
    const step=()=>{t.step(.05,keys);q.syncBay()}
    for(let n=0;n<2200&&t.state.lunar;n++)step()
    const height=t.ship.y-q.bed(site.x,site.z)
    if(t.planet!==7||t.ship.x!==site.x||t.ship.z!==site.z||Math.abs(height-1500)>.1)throw Error('Incorrect beacon arrival')
    t.key('KeyV')
    for(let n=0;n<1800&&t.descending;n++)step()
    if(t.state.lunarPad!==site.pads[0].id)throw Error('Pad touchdown failed')
    t.key('KeyE')
    if(t.state.ride)throw Error('Pilot could not leave the ship')
    q.jumpTo(site.x,q.bed(site.x,site.z+8),site.z+8)
    q.setTime(11.6)
    q.frameView([96,69,12,80,65.7,-3,55])
    return {arrivalBeacon:site.name,hoverMetres:Math.round(height),touchdown:true}
  },{text:portable(home),alt:BELT,yaw:aim.yaw,pitch:Math.min(1.55,aim.pitch)})
  console.log('Reached the named workshop',visit)
  await page.click('#play')
  await page.waitForFunction(()=>window.cloudbreakQA.state().started&&!window.cloudbreakQA.state().paused)
  const capture=async name=>{
    if(!process.env.WWQA)return
    const start=await page.evaluate(()=>window.cloudbreakQA.state().renderCount)
    await page.waitForFunction(n=>window.cloudbreakQA.state().renderCount>=n+8,start,{timeout:60000})
    await page.screenshot({path:join(process.env.WWQA,'solo-'+name+'.png')})
  }
  await capture('workshop')
  await page.evaluate(()=>window.cloudbreakQA.frameView([39,82,37,84,65,0,60]))
  await capture('outpost')
  await page.keyboard.press('i')
  await page.locator('[data-tab="outpost"]').click()
  await page.locator('#postName').fill('Tycho Ridge')
  await page.locator('[data-post="rename"]').click()
  const normal=page.locator('[data-post="select"][data-id=""]')
  await normal.click()
  assert.equal(await page.evaluate(()=>window.cloudbreakQA.industry.outpostFlight()),undefined)
  await page.locator('[data-post="select"]').filter({hasText:'Tycho Ridge'}).click()
  const selected=await page.evaluate(async()=>{
    const q=window.cloudbreakQA
    if(!await q.save())throw Error('Could not persist the renamed outpost')
    const state=(await q.saves.load()).industry.outposts
    return state.sites.find(s=>s.id===state.selected.solo)?.name
  })
  assert.equal(selected,'Tycho Ridge')
  await capture('outpost-controls')
  return {...visit,selected}
}
