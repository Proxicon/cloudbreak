// After pnpm run build, use node tests/family-flood-perf.mjs [single|dual|beam|twin|twin-dual].
// Dual renders both pilots. Beam holds the on-screen excavator while the
// second network pilot uses G. Single and dual use paired G presses.
// Twin keeps both excavators running while pilot two also cuts the bank.
// Twin-dual renders the second pilot too. Both twin runs require 1920x1080.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from 'playwright'
import WebSocket from 'ws'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {receiveFleet} from '../src/crew-fleet.js'
import {receiveWater} from '../src/crew-water.js'
import {expandColumns} from '../src/crew-caves.js'
import {unpackCaves} from '../server/cave-runs.mjs'
import {cell,channel} from '../src/flow.ts'

const mode=process.argv[2]??'single',out=process.env.WWQA
assert.ok(['single','dual','beam','twin','twin-dual'].includes(mode),'Unknown flood mode')
const twin=mode==='twin'||mode==='twin-dual',dual=mode==='dual'||mode==='twin-dual'
const beam=mode==='beam'||twin,gaugeZ=beam?488:480,cutsPerRound=beam?1:2
const port=Number(process.env.FAMILY_PORT||4898),origin='http://127.0.0.1:'+port
const viewport=twin||process.env.FULL_HD?{width:1920,height:1080}:{width:1528,height:685}
const rounds=10,gauge=cell(796,gaugeZ),seedRows=16384
const dir=mkdtempSync(join(tmpdir(),'ford-flood-'))
const now=()=>performance.timeOrigin+performance.now()
const pages=[],errors=[]
let browser,server,peer,heartbeat

async function seed(){
  const g=new Game(firstWorld()),w=g.world(0)
  // An older chain of west-bank cuts, plus enough sealed, buried bores
  // to start the dedicated pressure workers on the normal server path.
  for(let z=144;z<=816;z+=48)assert.ok(w.dig(Math.round(channel(z))-42,z,46,10))
  w.p.caves=Array.from({length:seedRows},(_,i)=>[800+(i>>8),-350+(i%256),800,-10000])
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()}),crew=[]
  try{
    for(const [i,name] of ['Larch','Pine'].entries()){
      const p=g.create(name,i?'#ee7744':'#6599aa',i),x=807,z=480+8*i
      Object.assign(p,{x,z,y:w.floor(x,z),yaw:Math.PI/2})
      const pin=String(randomInt(1000,10000)),device=token()
      db.approve(device,'Disposable')
      db.save(g.s,{id:p.id,pin:await pinHash(pin)})
      crew.push({id:p.id,name,pin,device})
    }
    return crew
  }finally{db.close()}
}

// Hit ticks can coincide across operators. Attribute unique new cells by
// matching each reported rock strike to the actual appended 4 m voxel.
const cellKey=([x,y,z])=>x+','+y+','+z
function twinTrace(ids){
  const cells=[],hits=[new Map(),new Map()],overlap=[]
  return {cells,receive(f,rows){
    if(f.map&&rows>seedRows){
      const offset=f.offset??0
      const add=f.caveColumns?unpackCaves(expandColumns(f.caveColumns)):
        f.caveRuns?unpackCaves(f.caveRuns):f.excavations??[]
      if(!offset)cells.length=0
      if(offset&&offset!==seedRows+cells.length)errors.push('Excavation sequence gap')
      for(let i=Math.max(0,seedRows-offset);i<add.length;i++)cells.push(cellKey(add[i]))
    }
    let mask=0
    for(const c of f.cutters??[]){
      const i=ids.indexOf(c.id)
      if(i<0||!c.contact||!c.strike||c.hitTick===undefined)continue
      mask|=1<<i
      hits[i].set(c.hitTick,cellKey(c.strike.map(v=>Math.floor(v/4))))
    }
    if(mask===3)overlap.push(now())
  },report(depths){
    assert.ok(overlap.length>=2,'Both operators must cut during the same server frames')
    const fresh=new Set(cells)
    assert.equal(fresh.size,cells.length,'Duplicate excavation cells')
    const operators=hits.map((contact,i)=>{
      // Static yaw keeps each pilot within its own pair of z columns.
      const lanes=[119+2*i,120+2*i]
      const removed=new Set([...contact.values()].filter(k=>fresh.has(k)&&lanes.includes(+k.split(',')[2])))
      assert.ok(removed.size>0,'No new rock cell confirmed for operator '+(i+1))
      return {contacts:contact.size,confirmedCells:removed.size}
    })
    const during=depthRange(depths,overlap[0],overlap.at(-1))
    return {operators,concurrentFrames:overlap.length,concurrentFlood: during}
  }}
}

// Record only aggregate delivery data. The same gauge must change on the
// server and in the actual surface updates received by each pilot.
function trace(ids){
  let tick,edits=0,rows=0
  const poses=[],depths=[],strikes=new Map(),pair=twin?twinTrace(ids):null
  return {poses,depths,strikes,pair,get rows(){return rows},get edits(){return edits},receive(f){
    if(f.error){errors.push(f.error);return}
    if(f.tick!==tick){poses.push(now());tick=f.tick}
    if(f.map){
      if(f.editOffset===undefined)edits=0
      edits+=(f.map.changes??[]).filter(e=>!e.drift).length
      if(beam){
        rows=f.offset??0
        if(f.caveColumns)for(const count of f.caveColumns.counts)rows+=count
        else if(f.caveRuns)for(let i=4;i<f.caveRuns.length;i+=5)rows+=f.caveRuns[i]
        else rows+=f.excavations?.length??0
      }
    }
    pair?.receive(f,rows)
    if(beam)for(const c of f.cutters??[])if(c.id===ids[0]&&c.contact&&c.hitTick!==undefined&&!strikes.has(c.hitTick))
      strikes.set(c.hitTick,now())
    const cells=f.flood?.cells
    if(cells)for(let i=0;i<cells.length;i+=2)if(cells[i]===gauge)depths.push([now(),cells[i+1]])
  }}
}
const wire={pitch:-.24,tilt:0,cut:false}
async function networkPilot({id,pin,device},log){
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,cookie:'device='+device,
    'content-type':'application/json'},body:JSON.stringify({id,pin,version:'local'})})
  assert.equal(login.status,200)
  const cookie='device='+device+'; '+login.headers.get('set-cookie').split(';')[0]
  peer=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers:{cookie}})
  let seq=0,previous
  const water=receiveWater()
  const send=(op,data={})=>peer.send(JSON.stringify({op,protocol:2,seat:null,seq:++seq,...data}))
  peer.on('error',()=>errors.push('Socket error'))
  peer.on('close',()=>errors.push('Socket closed'))
  peer.on('message',raw=>{
    const f=JSON.parse(raw)
    log.receive(f)
    if(f.error)return
    const receipt=water(f,f.pilots.find(p=>p.id===id))
    if(!receipt||!receiveFleet(f,previous)){errors.push('Network pilot lost stream continuity');return}
    previous=f
    if(f.waterUpdate||f.fluidUpdate)send('waterAck',{update:f.waterUpdate,fluid:f.fluidUpdate,...receipt})
  })
  await once(peer,'message',{signal:AbortSignal.timeout(30000)})
  send('resume')
  heartbeat=setInterval(()=>{
    wire.pitch=Math.max(-1.5,Math.min(1.5,wire.pitch+.07*wire.tilt))
    if(peer.readyState===1)send('input',{move:0,strafe:0,lift:0,yaw:Math.PI/2,pitch:wire.pitch,cut:wire.cut,planet:0})
  },50)
  return ()=>send('dig')
}
async function renderPilot({name,pin,device},log){
  const page=await browser.newPage({viewport,deviceScaleFactor:1})
  pages.push(page)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  page.on('pageerror',e=>errors.push(e.message))
  page.on('websocket',ws=>{
    ws.on('framereceived',({payload})=>log.receive(JSON.parse(payload)))
    ws.on('close',()=>errors.push('Browser socket closed'))
  })
  await page.addInitScript(()=>{
    const frames=window.floodFrames=[]
    const acquire=GPUCanvasContext.prototype.getCurrentTexture,submit=GPUQueue.prototype.submit
    const configure=GPUCanvasContext.prototype.configure
    GPUCanvasContext.prototype.configure=function(options){
      const info=options.device.adapterInfo
      if(info)window.floodAdapter={vendor:info.vendor,architecture:info.architecture,description:info.description}
      configure.call(this,options)
    }
    let dimensions
    GPUCanvasContext.prototype.getCurrentTexture=function(){
      const texture=acquire.call(this)
      if(this.canvas.isConnected)dimensions=[texture.width,texture.height]
      return texture
    }
    // Exclude compute-only submissions and skipped display callbacks.
    GPUQueue.prototype.submit=function(commands){
      submit.call(this,commands)
      if(dimensions){
        frames.push([performance.timeOrigin+performance.now(),...dimensions,document.hidden])
        dimensions=undefined
      }
    }
  })
  await page.goto(origin+'/?qa&quality=balanced&resolution=full')
  await page.getByRole('button',{name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().cells>=16384&&document.querySelector('canvas')?.dataset.fps,
    null,{timeout:90000})
  assert.equal(await page.evaluate(()=>crewReport().backend),'Gelatin WebGPU')
  if(twin){
    // Drag mode lets two independent windows fire without fighting for
    // exclusive pointer lock. Use the normal options and right mouse button.
    await page.click('#preferences')
    await page.check('#drag')
    await page.click('#done')
  }
  return ()=>page.keyboard.press('g')
}

async function tilt(key,down){
  wire.tilt=down?(key==='ArrowUp'?1:-1):0
  await Promise.all(pages.map(p=>down?p.keyboard.down(key):p.keyboard.up(key)))
}
async function prepareTwin(){
  await Promise.all(pages.map(async p=>{
    await p.mouse.move(viewport.width/2,viewport.height/2)
    await p.keyboard.press('4')
    await p.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
  }))
  await tilt('ArrowDown',true)
  await wait(1350)
  await tilt('ArrowDown',false)
  await wait(300)
}
async function holdTwin(down){
  wire.cut=down
  await Promise.all(pages.map(p=>down?p.mouse.down({button:'right'}):p.mouse.up({button:'right'})))
}

async function until(check,label){
  const limit=now()+20000
  while(!check()){
    assert.deepEqual(errors,[])
    assert.ok(now()<limit,'Timed out waiting for '+label)
    await wait(25)
  }
}
const round=n=>Math.round(n*100)/100
function timing(times,start,end){
  const stamps=times.filter(t=>t>=start&&t<end)
  const gaps=stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b)
  assert.ok(gaps.length,'Too few samples')
  return {count:stamps.length,hz:round(stamps.length*1000/(end-start)),
    p50Ms:round(gaps[gaps.length>>1]),p95Ms:round(gaps[Math.ceil(gaps.length*.95)-1]),
    maxGapMs:round(Math.max(stamps[0]-start,gaps.at(-1),end-stamps.at(-1))),
    gapsOver50ms:gaps.filter(d=>d>50).length}
}
function depthRange(rows,start,end){
  const depths=rows.filter(([t])=>t>=start&&t<end).map(([,depth])=>depth)
  assert.ok(depths.length>1&&Math.max(...depths)-Math.min(...depths)>.1,'No measurable flood at breach')
  return {samples:depths.length,minM:round(Math.min(...depths)),maxM:round(Math.max(...depths)),lastM:round(depths.at(-1))}
}
try{
  const crew=await seed(),ids=crew.map(p=>p.id),logs=crew.map(()=>trace(ids))
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const g=server.game,w=g.world(0),edits=()=>w.p.changes.filter(e=>!e.drift)
  browser=await chromium.launch({channel:'msedge'})
  const dig=[await renderPilot(crew[0],logs[0]),await (dual?renderPilot:networkPilot)(crew[1],logs[1])]
  await until(()=>g.active.size===2&&w.solver?.stats().completed>0,'two pilots and pressure workers')
  await wait(5000)
  const initial=edits().length,depths=[],snapshots=[]
  const mark=()=>{
    const {completed,pending,pressureSteps,coalesced,batchMs}=w.solver.stats()
    snapshots.push({time:now(),tick:g.s.tick,edits:edits().length,wetCells:w.flow.wetCount,
      completed,pending,pressureSteps,coalesced,batchMs})
  }
  mark()
  await wait(4000)
  const page=pages[0],initialRows=w.cells.size
  if(twin){
    await prepareTwin()
    assert.ok(initialRows===seedRows&&logs.every(log=>log.rows===initialRows))
  }else if(beam){
    await page.mouse.click(viewport.width/2,viewport.height/2)
    await page.waitForFunction(()=>!!document.pointerLockElement)
    await page.keyboard.press('4')
    await page.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
    await page.keyboard.down('ArrowDown')
    await wait(750)
    await page.keyboard.up('ArrowDown')
    await wait(300)
    assert.ok(logs.every(log=>log.rows===initialRows))
  }
  mark()
  if(twin)await holdTwin(true)
  else if(beam){
    await page.mouse.down()
    await page.keyboard.down('ArrowLeft')
  }
  // Keep the normal seven-tick server cooldown intact.
  for(let i=1;i<=rounds;i++){
    if(twin){
      // Sweep pitch only. A turning operator would move the G crater
      // away from the depth gauge and into the other operator's lane.
      if(i%4===1)await tilt('ArrowUp',true)
      if(i%4===3)await tilt('ArrowDown',true)
      await dig[1]()
    }else if(beam){
      if(i===4)await page.keyboard.up('ArrowLeft')
      if(i===5)await page.keyboard.down('ArrowRight')
      if(i===8)await page.keyboard.up('ArrowRight')
      await dig[1]()
    }else await Promise.all(dig.map(press=>press()))
    await until(()=>edits().length===initial+i*cutsPerRound,'surface digs '+i)
    const tick=g.s.tick
    for(let j=0;j<7;j++){
      await wait(beam&&j===6?225:100)
      if(twin&&j===5&&i%4===1)await tilt('ArrowUp',false)
      const depth=w.flow.depthAt(gauge)
      if(depth!==undefined)depths.push([now(),depth])
    }
    if(twin&&i%4===3)await tilt('ArrowDown',false)
    await until(()=>g.s.tick>=tick+7,'dig cooldown')
  }
  if(twin)await holdTwin(false)
  else if(beam)await page.mouse.up()
  mark()
  await wait(beam?5500:5000)
  mark()
  const expected=initial+rounds*cutsPerRound
  await until(()=>logs.every(l=>l.edits===expected),'both clients receiving all edits')
  assert.equal(g.active.size,2)
  assert.equal(edits().length,expected)
  for(const z of beam?[488]:[480,488])assert.equal(edits().slice(initial).filter(e=>Math.hypot(e.x-796,e.z-z)<.01).length,rounds)
  if(beam){
    assert.ok(w.cells.size>initialRows,'Excavator did not remove rock')
    await until(()=>logs.every(l=>l.rows===w.cells.size),'both clients receiving all excavations')
    await Promise.all(pages.map(p=>p.waitForFunction(n=>crewReport().cells===n,w.cells.size)))
  }
  const [steady,active,flood,end]=snapshots
  assert.ok(flood.completed>active.completed&&flood.pressureSteps>active.pressureSteps)
  const status=JSON.parse(readFileSync(join(dir,'status.json'),'utf8'))
  const results={mode,edge:browser.version(),viewport,rounds,server:{
    samples:snapshots.map(({time,...s})=>({...s,elapsedMs:round(time-steady.time)})),
    bedM:w.terrain.height(796,gaugeZ),gaugeZ,cavernRows:w.cells.size-initialRows,
    tickHz:round(1000*(end.tick-steady.tick)/(end.time-steady.time)),depth:depthRange(depths,active.time,flood.time),
    heartbeat:{late:status.late,maxStepMs:round(status.maxMs),saveMs:round(status.saveMs)}
  },clients:[]}
  const windows=times=>Object.fromEntries(['steady','dig','flood'].map((name,i)=>
    [name,timing(times,snapshots[i].time,snapshots[i+1].time)]))
  for(const [i,log] of logs.entries()){
    const result={edits:log.edits-initial,depth:depthRange(log.depths,active.time,flood.time),poses:windows(log.poses)}
    if(beam){
      result.cavernRows=log.rows-initialRows
      result.cutterContacts=[...log.strikes.values()].filter(t=>t>=active.time&&t<flood.time).length
      assert.ok(result.cutterContacts>0,'No cutter contacts received during excavation')
      assert.equal(result.cavernRows,results.server.cavernRows)
    }
    if(twin){
      assert.deepEqual(log.pair.cells,w.p.caves.slice(initialRows).map(cellKey),'Client excavation coordinates differ')
      result.twin=log.pair.report(log.depths)
    }
    results.clients.push(result)
    if(!pages[i])continue
    const {frames,...view}=await pages[i].evaluate(z=>{
      const {backend,tick}=crewReport(),{preset,pixelRatio,pacing,render,world}=crewField()
      const bedM=world.bedAt(796,z)
      return {frames:window.floodFrames,adapter:window.floodAdapter,backend,preset,pixelRatio,pacing,tick,
        river:render.river,bedM,depthM:world.homeLevel(796,z)-bedM,edits:world.stats().edits}
    },gaugeZ)
    assert.equal(view.backend,'Gelatin WebGPU')
    assert.equal(view.preset,'balanced')
    assert.equal(view.pixelRatio,1)
    assert.ok(view.edits>=expected&&Math.abs(view.bedM-results.server.bedM)<.001,'Client missed a terrain edit')
    assert.ok(view.depthM>.1,'Client has no water over the new bed')
    const visible=frames.filter(([t])=>t>=steady.time&&t<end.time)
    assert.ok(visible.length&&visible.every(([,x,y,hidden])=>!hidden&&x===viewport.width&&y===viewport.height),
      'Expected full-size WebGPU textures in a visible browser on every measured submission')
    const submissions=windows(visible.map(([t])=>t))
    for(const stats of Object.values(submissions)){stats.fps=stats.hz;delete stats.hz}
    Object.assign(result,{view,submissions})
  }
  assert.deepEqual(errors,[])
  results.allDigAtLeast40=results.clients.filter(c=>c.submissions).every(c=>c.submissions.dig.fps>=40)
  console.log(JSON.stringify(results))
  if(out){
    mkdirSync(out,{recursive:true})
    const base=join(out,'family-flood-'+mode)
    writeFileSync(base+'.json',JSON.stringify(results,null,2)+'\n')
    for(const [i,page] of pages.entries())await page.screenshot({path:base+'-'+i+'.png'})
  }
}finally{
  clearInterval(heartbeat)
  peer?.terminate()
  try{await browser?.close()}finally{
    try{await server?.close()}finally{rmSync(dir,{recursive:true,force:true})}
  }
}
