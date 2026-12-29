// Run after pnpm run build. CAUSEWAY_SMALL=1 keeps the same two ships,
// gallery and server topology with less history. No live service or saves.
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import WebSocket from 'ws'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {receiveFleet} from '../src/crew-fleet.js'
import {receiveWater} from '../src/crew-water.js'
import {causewayState,causewayWorld} from './causeway-world.mjs'

const small=process.env.CAUSEWAY_SMALL==='1'
const interrupt=process.env.CAUSEWAY_INTERRUPT==='1'
const rejoins=Number(process.env.CAUSEWAY_REJOINS??0)
assert(Number.isInteger(rejoins)&&rejoins>=0&&rejoins<=50)
const seconds=Number(process.env.CAUSEWAY_SECONDS||(small?35:90))
assert(seconds>=30&&seconds<=1800)
const log=data=>console.log(JSON.stringify(data))
const round=n=>Math.round(n*100)/100
const stats=a=>{
  const sorted=a.toSorted((l,r)=>l-r)
  return {n:a.length,p50:round(sorted[a.length>>1]),p95:round(sorted[Math.floor(a.length*.95)]),max:round(sorted.at(-1))}
}

// Seed and host in separate processes, so setup memory is gone by the
// time the pressure graph, checkpoints and two compressed sockets overlap.
async function seed(dir){
  const game=new Game(causewayState(firstWorld())),crew=[]
  game.s.schema=7
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    for(let i=0;i<2;i++){
      const p=game.create('Rig '+i,'#4488cc',i),v=game.s.fleet[p.id+'-Kestrel']
      Object.assign(v,{x:642+i*80,z:3720,y:65,yaw:Math.PI,air:true,last:p.id})
      Object.assign(p,{x:v.x,y:v.y,z:v.z,seat:v.id})
      const pin=String(randomInt(1000,10000)),device=token()
      db.approve(device,'Test')
      db.save(game.s,{id:p.id,pin:await pinHash(pin)})
      crew.push({id:p.id,device,pin})
    }
    const {state,...fixture}=causewayWorld(game,small)
    db.save(state)
    process.send({crew,fixture})
  }finally{db.close()}
}

async function host(dir,origin,gauges){
  const server=await run(dir,+new URL(origin).port,origin),g=server.game,w=g.world(0)
  // The saved tick can also advance on a small action commit. Count actual
  // full checkpoints through the writer's atomic slot switch.
  const db=new DatabaseSync(join(dir,'family.sqlite'),{readOnly:true})
  const latest=db.prepare('SELECT checksum FROM latest WHERE id=1')
  let checksum,checkpoints=0
  // Only the two original courses contribute. New cuts and extra head
  // space in the five air shafts cannot inflate the reference volume.
  const gallery=w.p.caves.slice(0,gauges.at(-1)+10).filter(([,y])=>y===-3||y===-2)
  assert.equal(gallery.length,510)
  const sample=()=>{
    if(db.isOpen){
      const head=latest.get()?.checksum
      if(head&&head!==checksum){checksum=head;checkpoints++}
    }
    let volume=0
    for(const [,y,,h] of gallery)volume+=Math.min(4,Math.max(0,h-y*4))*16
    const {saved,failed,saveMs,late}=JSON.parse(readFileSync(join(dir,'status.json')))
    const solver=w.solver?.stats()
    // The disk heartbeat can still describe a cold graph after the first
    // reply. Check progress and elapsed age from the same live sample.
    const stalled=Array.from(g.land.values()).some(land=>{
      const s=land.solver?.stats()
      return s?.pending&&Date.now()-s.lastProgress>30000
    })
    return {at:Date.now(),tick:g.s.tick,players:g.active.size,rows:w.cells.size,
      heads:gauges.map(i=>w.p.caves[i][3]),rssMiB:Math.round(process.memoryUsage().rss/1048576),
      saved,saveMs:round(saveMs),checkpoints,fill:round(100*volume/32640),late,failed,stalled,
      completed:solver?.completed,pending:solver?.pending,coalesced:solver?.coalesced,
      pressure:solver?.pressureSteps,batchMs:solver?.batchMs,oldestMs:solver?.oldestMs,
      regional:solver?.regional??0,regionalPressure:solver?.regionalPressure??0,
      processed:solver?.processed,cost:solver?.cost,lanes:solver?.lanes}
  }
  const timer=setInterval(()=>process.send({sample:sample()}),500)
  try{
    await once(process,'message')
  }finally{
    clearInterval(timer);db.close()
    await server.close()
    process.send({closed:sample()})
  }
}

async function connect(origin,{id,pin,device},gauges){
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,cookie:'device='+device,
    'content-type':'application/json'},body:JSON.stringify({id,pin,version:'local'})})
  assert.equal(login.status,200)
  const cookie='device='+device+'; '+login.headers.get('set-cookie').split(';')[0]
  return openPilot(origin,id,cookie,gauges)
}

async function openPilot(origin,id,cookie,gauges){
  const ws=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers:{cookie}})
  const water=receiveWater(),peer={ws,rows:0,frames:[],publications:[],hits:new Set(),travel:0,receipts:0}
  // Follow the browser on transport loss. Logging in on each dropped
  // socket would exercise the six PIN attempts per minute limit instead.
  peer.reconnect=()=>openPilot(origin,id,cookie,gauges)
  let previous,seq=0,runs=[],first
  function act(op,data){
    const v=peer.ship
    ws.send(JSON.stringify({op,protocol:2,seq:++seq,seat:v.id,epoch:v.epoch,...data}))
  }
  peer.fly=(cut=false,strafe=0,pitch=-.84)=>act('input',{move:0,strafe,lift:0,yaw:Math.PI,pitch:0,
    cut,cutPitch:pitch,cutYaw:Math.PI,planet:0})
  function receive(raw){
    const at=Date.now(),f=JSON.parse(raw)
    assert(!f.error,'Server rejected command')
    const self=f.pilots.find(p=>p.id===id)
    assert(receiveFleet(f,previous),'Fleet continuity')
    peer.ship=f.fleet.find(v=>v.id===self.seat)
    assert.equal(peer.ship?.driver,id,'Pilot lost control')
    first??=peer.ship
    peer.travel=Math.max(peer.travel,Math.hypot(peer.ship.x-first.x,peer.ship.z-first.z))
    if(!previous)act('resume')
    previous=f
    const ack=water(f,self)
    assert(ack,'Water continuity')
    peer.applied=ack.applied
    if(f.waterUpdate||f.fluidUpdate){
      ws.send(JSON.stringify({op:'waterAck',protocol:2,update:f.waterUpdate,fluid:f.fluidUpdate,...ack}))
      peer.receipts++
    }
    if(f.map){
      assert.equal(f.offset,peer.rows,'Cave sequence')
      if(f.caveColumns)for(const n of f.caveColumns.counts)peer.rows+=n
      else if(f.caveRuns)for(let i=4;i<f.caveRuns.length;i+=5)peer.rows+=f.caveRuns[i]
      else peer.rows+=f.excavations.length
    }
    if(f.waterRuns)runs=f.waterRuns
    if(f.waterHeads){
      peer.pressureVersion=f.waterVersion
      peer.pressureRevision=f.waterRevision
      const heads=gauges.map(k=>{
        for(let i=0;i<runs.length&&runs[i]<=k;i+=3)if(k<runs[i]+runs[i+1])return f.waterHeads[runs[i+2]]
        return -10000
      })
      if(heads.some((h,i)=>h!==peer.publications.at(-1)?.heads[i]))peer.publications.push({at,heads})
    }
    for(const c of f.cutters??[])if(c.id===peer.ship.id&&c.contact&&c.strike)peer.hits.add(c.hitTick)
    peer.frames.push(at)
  }
  ws.on('message',raw=>{
    try{receive(raw)}catch(e){peer.failure=e;ws.terminate()}
  })
  ws.on('error',e=>{peer.failure=e})
  await once(ws,'message',{signal:AbortSignal.timeout(120000)})
  if(peer.failure)throw peer.failure
  assert.equal(ws.extensions,'permessage-deflate')
  return peer
}

async function trial(){
  const dir=mkdtempSync(join(tmpdir(),'causeway-')),peers=[],samples=[]
  let child,exit,roster,closed,timer
  const launch=(...args)=>{
    child=fork(import.meta.filename,args,{execArgv:[]})
    exit=once(child,'exit')
    child.on('message',m=>{
      if(m.crew)roster=m
      if(m.closed)closed=m.closed
      if(m.sample){
        samples.push(m.sample)
        if(samples.length%20===0)log({progress:m.sample})
      }
    })
  }
  const check=()=>{
    for(const p of peers)if(p.failure)throw p.failure
    assert(child.exitCode===null&&child.signalCode===null,'Host exited '+(child.signalCode??child.exitCode))
    assert(peers.every(p=>p.ws.readyState===1),'Socket interrupted')
    const state=samples.at(-1)
    // On a cold start the very first pressure pass builds the graph. It
    // can follow an initial surface-only pass. Bound startup separately.
    assert(!state?.failed&&(!peers.length||!state.stalled),'Server failed or solver stalled for 30 s')
  }
  async function until(fn,label,timeout=120000){
    const end=Date.now()+timeout
    while(!fn()){
      check()
      assert(Date.now()<end,'Timed out waiting for '+label)
      await wait(50)
    }
  }
  try{
    launch('seed',dir)
    assert.equal((await exit)[0],0,'Seed process')
    const {crew,fixture}=roster,{gauges,target}=fixture
    log({fixture})
    const listener=createServer().listen(0,'127.0.0.1')
    await once(listener,'listening')
    const origin='http://127.0.0.1:'+listener.address().port
    await new Promise(done=>listener.close(done))
    launch('host',dir,origin,gauges.join(','))
    await until(()=>samples.at(-1)?.completed>=16&&!samples.at(-1).stalled,'pressure warmup',240000)
    const ready=samples.at(-1)
    log({ready})
    assert.equal(ready.rows,target)
    assert(ready.heads.every(h=>h===-10000),'Gallery must start dry')
    peers.push(await connect(origin,crew[0],gauges))
    const cutAt=Date.now()
    peers[0].fly(true)
    peers[0].fly(false)
    await until(()=>peers[0].rows>target&&samples.at(-1).heads[0]>-12,'first pilot opening the ocean')
    const joining=Date.now(),priorFrame=peers[0].frames.length-1
    peers.push(await connect(origin,crew[1],gauges))
    const begin=Date.now(),start=samples.at(-1)
    log({inletMs:joining-cutAt,joinMs:begin-joining,start})
    // Parallel flight lanes alongside the gallery. Continue excavating
    // the seabed without creating extra inlets near the inland gauges.
    timer=setInterval(()=>{
      const elapsed=(Date.now()-begin)/1000
      for(const [i,p] of peers.entries())if(p.ws.readyState===1){
        const targetX=642+i*80+(i?1:-1)*(45+35*Math.sin(elapsed*.6-1.2))
        p.fly(elapsed<seconds-10&&elapsed%8<2,Math.max(-.6,Math.min(.6,(p.ship.x-targetX)/40)),-.83-.06*Math.sin(elapsed))
      }
    },50)
    await until(()=>Date.now()-begin>=seconds*1000,'flight',seconds*1000+5000)
    clearInterval(timer)
    for(const p of peers)p.fly()
    await until(()=>samples.at(-1).at>begin+seconds*1000+1000&&peers.every(p=>p.rows===samples.at(-1).rows)
      &&samples.at(-1).processed?.rows===samples.at(-1).rows,'all cuts simulated and replicated')
    const end=samples.at(-1),active=samples.filter(s=>s.at>begin&&s.at<=end.at)
    const hz=k=>round((end[k]-start[k])*1000/(end.at-start.at))
    const gaugesAt=positions=>gauges.map((_,i)=>(positions.find(s=>s.heads[i]>-11.9)?.at??NaN)-cutAt)
    const gaps=times=>stats(times.slice(1).map((t,i)=>t-times[i]))
    const result={tickHz:hz('tick'),waterHz:hz('completed'),pressureHz:hz('pressure'),
      fullWaterHz:round(hz('completed')-hz('regional')),fullPressureHz:round(hz('pressure')-hz('regionalPressure')),
      coalesced:end.coalesced-start.coalesced,peakMiB:Math.max(...active.map(s=>s.rssMiB)),
      batchMs:stats(active.map(s=>s.batchMs)),oldestMs:stats(active.map(s=>s.oldestMs)),
      saveMs:stats(active.map(s=>s.saveMs)),checkpoints:end.checkpoints-start.checkpoints,
      gaugeArrivalMs:gaugesAt(samples),fill90Ms:(samples.find(s=>s.fill>=90)?.at??NaN)-cutAt,
      firstPilotMaxGapAtJoinMs:gaps(peers[0].frames.slice(priorFrame,peers[0].frames.findIndex(t=>t>begin)+1)).max,
      end,clients:peers.map(p=>({poseMs:gaps(p.frames.filter(t=>t>=begin)),rows:p.rows,travel:round(p.travel),
        hits:p.hits.size,receipts:p.receipts,applied:p.applied,pressureVersion:p.pressureVersion,
        pressureRevision:p.pressureRevision,gaugeArrivalMs:gaugesAt(p.publications),
        pressureMs:gaps(p.publications.map(s=>s.at)),heads:p.publications.at(-1)?.heads}))}
    log({result})
    check()
    // Keep the measured window comparable. Then overlap additional
    // compressed map transfers with active pressure and periodic saves.
    // One pilot stays connected throughout, alternating between seats.
    for(let i=0;i<rejoins;i++){
      const index=(i+1)%2
      const [leaving]=peers.splice(index,1)
      leaving.ws.terminate()
      await until(()=>samples.at(-1).players===1,'pilot departure')
      const observer=peers[0],before=samples.at(-1),frames=observer.frames.length
      const returning=await leaving.reconnect()
      peers.splice(index,0,returning)
      await until(()=>samples.at(-1).players===2&&samples.at(-1).pressure>before.pressure&&
        observer.frames.length>frames&&returning.receipts>=3&&returning.rows===before.rows&&
        returning.publications.at(-1)?.heads.every((h,j)=>Math.abs(h-samples.at(-1).heads[j])<.1),
        'resumed controls and pressure after rejoin')
      log({rejoin:i+1,elapsedMs:Date.now()-before.at,applied:returning.applied,
        pressureRevision:returning.pressureRevision,rows:returning.rows,rssMiB:samples.at(-1).rssMiB})
    }
    if(interrupt){
      // Exercise the same SQLite recovery path as an abrupt native exit,
      // without manufacturing a native fault or touching a real service.
      // Only stop our child, after the last terrain edit is durable.
      await until(()=>samples.at(-1).saved>=end.tick,'durable cut before interruption')
      const before=samples.at(-1)
      assert(child.kill('SIGKILL'))
      const [code,signal]=await exit
      assert(signal==='SIGKILL'||process.platform==='win32'&&code!==0)
      for(const p of peers.splice(0))p.ws.terminate()
      samples.length=0
      launch('host',dir,origin,gauges.join(','))
      await until(()=>samples.at(-1)?.completed>=16&&!samples.at(-1).stalled,'recovered pressure warmup',240000)
      const restart=samples.at(-1)
      assert(restart.tick>=before.saved&&restart.rows===before.rows)
      for(const pilot of crew)peers.push(await connect(origin,pilot,gauges))
      await until(()=>peers.every(p=>p.receipts>3&&p.rows===restart.rows)&&
        samples.at(-1).pressure>restart.pressure&&samples.at(-1).checkpoints>restart.checkpoints,
        'rejoined pilots, water and full save after interruption')
      log({interruption:{saved:before.saved,reloaded:restart.tick,rows:restart.rows,
        rejoined:peers.length,checkpoints:samples.at(-1).checkpoints}})
    }
    for(const p of peers)p.ws.close()
    child.send('close')
    assert.equal((await exit)[0],0,'Server shutdown')
    const db=store(dir)
    const saved=db.read()
    db.close()
    const land=saved.planets[0]
    log({recovered:{tick:saved.tick,rows:land.caves.length,heads:gauges.map(i=>land.caves[i][3])}})
    assert.equal(saved.tick,closed.tick)
    assert.equal(land.caves.length,end.rows)
    assert.deepEqual(gauges.map(i=>land.caves[i][3]),closed.heads)
    assert(end.saved>start.tick&&result.checkpoints>0,'Checkpoint did not advance')
    assert(end.rows>start.rows&&Number.isFinite(result.fill90Ms)&&end.heads.every(h=>h>-4),'Gallery did not flood')
    for(const p of result.clients){
      assert(p.travel>8&&p.hits>0&&p.receipts>5,'Flight and excavation required')
      assert(p.pressureMs.n>=5&&p.heads.every((h,i)=>Math.abs(h-end.heads[i])<.1),'Missing gallery water')
    }
    assert(result.tickHz>=18&&result.waterHz>=9&&result.pressureHz>=4.5,'Sustained cadence fell below 90%')
    assert(result.fullPressureHz>=1&&result.fullWaterHz>=1,'Whole-planet work starved')
  }finally{
    clearInterval(timer)
    for(const p of peers)p.ws.terminate()
    if(child?.exitCode===null&&child.signalCode===null){child.kill();await exit}
    rmSync(dir,{recursive:true,force:true})
  }
}
if(process.send&&process.argv[2]==='seed')await seed(process.argv[3])
else if(process.send&&process.argv[2]==='host')await host(process.argv[3],process.argv[4],process.argv[5].split(',').map(Number))
else await trial()
