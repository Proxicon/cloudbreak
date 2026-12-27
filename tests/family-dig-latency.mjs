// Run after a production build. DIG_SMALL=1 skips the two large water grids.
// The two socket clocks must remain independent of the game's event loop.
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import WebSocket from 'ws'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {receiveFleet} from '../src/crew-fleet.js'
import {receiveWater} from '../src/crew-water.js'
import {largeWorld} from './large-world.mjs'

const large=process.env.DIG_SMALL!=='1',now=()=>performance.now()
const report=values=>{
  const a=values.toSorted((u,v)=>u-v)
  return {n:a.length,p50:a[a.length>>1],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}
}

// Let this process exit before starting the game so only the active world
// and the actual workers count towards the host memory footprint.
async function seed(dir){
  const s=firstWorld()
  s.planets[2]={id:2,seed:-84477232,changes:[],buildings:[],ice:structuredClone(s.planets[0].ice),revision:0}
  const g=new Game(s),w=g.world(0)
  const db=store(dir,{admin:await pinHash(token()),world:s})
  const crew=[]
  for(let i=0;i<2;i++){
    const pilot=g.create('Test '+i,'#6699ae',i)
    Object.assign(pilot,{x:1102-4*i,z:354,y:-204,yaw:0})
    const pin=String(randomInt(1000,10000)),device=token()
    db.approve(device,'Test')
    db.save(s,{id:pilot.id,pin:await pinHash(pin)})
    crew.push({id:pilot.id,device,pin})
  }
  if(large)largeWorld(w,g.world(2))
  // The ship's rear ramp faces a wall two metres past the dismount.
  const bay=[]
  for(let i=268;i<=282;i++)for(let k=88;k<=99;k++)for(let j=-51;j<=-45;j++)
    bay.push([i,j,k,-10000])
  w.append(bay)
  Object.assign(s.fleet[crew[0].id+'-Kestrel'],{x:1102,y:-204,z:366,yaw:Math.PI})
  db.save(g.snapshot())
  db.close()
  process.send(crew)
}

async function host(dir,origin){
  const server=await run(dir,+new URL(origin).port,origin)
  const g=server.game,w=g.world(0),cold=g.world(2)
  const ready=()=>[w,cold].every(land=>land.solver?.stats().completed>0&&land.solver.stats().pending<12)
  const start=now()
  while(large&&!ready()&&now()-start<90000)await wait(100)
  const status=()=>({tick:g.s.tick,home:w.solver?.stats().pending,frost:cold.solver?.stats().pending,
    rssMiB:Math.round(process.memoryUsage().rss/1048576)})
  process.send({warmed:!large||ready(),...status()})
  await once(process,'message')
  process.send(status())
  await server.close()
}

async function connect(origin,{id,pin,device},subject){
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,cookie:'device='+device,'content-type':'application/json'},
    body:JSON.stringify({id,pin,version:'local'})})
  assert.equal(login.status,200)
  const cookie='device='+device+'; '+login.headers.get('set-cookie').split(';')[0]
  const ws=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers:{cookie}})
  const water=receiveWater(),samples=[]
  let previous,cells=0,seq=0,failure
  const send=data=>ws.send(JSON.stringify(data))
  function receive(raw){
    const at=now(),f=JSON.parse(raw)
    assert(!f.error,'Rejected action')
    assert(receiveFleet(f,previous))
    const self=f.pilots.find(p=>p.id===id),p=f.pilots.find(p=>p.id===subject)
    const ack=water(f,self)
    assert(ack)
    if(f.waterUpdate||f.fluidUpdate)send({op:'waterAck',protocol:2,update:f.waterUpdate,fluid:f.fluidUpdate,...ack})
    if(f.map){
      assert.equal(f.offset,cells)
      if(f.caveColumns)for(const n of f.caveColumns.counts)cells+=n
      else if(f.caveRuns)for(let i=4;i<f.caveRuns.length;i+=5)cells+=f.caveRuns[i]
      else cells+=f.excavations.length
    }
    if(p)samples.push({at,tick:f.tick,ack:f.ack,saved:f.saved,z:p.z,seat:!!p.seat,cells,stone:f.industry.stock.stone??0})
    previous=f
  }
  ws.on('error',e=>{failure=e})
  ws.on('message',raw=>{
    try{receive(raw)}catch(e){failure=e;ws.terminate()}
  })
  await once(ws,'message',{signal:AbortSignal.timeout(90000)})
  if(failure)throw failure
  function act(op,data){
    const p=previous.pilots.find(p=>p.id===id),v=previous.fleet.find(v=>v.id===p.seat)
    send({op,protocol:2,seq:++seq,seat:p.seat,epoch:v?.epoch,...data})
    return seq
  }
  async function until(test){
    if(failure)throw failure
    const end=now()+60000
    while(!test(samples.at(-1))){
      assert(ws.readyState===1&&now()<end,'Socket closed or timed out')
      await once(ws,'message',{signal:AbortSignal.timeout(60000)})
      if(failure)throw failure
    }
    return samples.at(-1)
  }
  return {ws,samples,act,until}
}

// Include the last sample before the walk and the first after releasing W.
// A socket that is already blocked may start with an older pose.
function summarize(frames,held){
  const gaps=[],ticks=[],metres=[]
  for(let i=1;i<frames.length;i++){
    gaps.push(frames[i].at-frames[i-1].at)
    ticks.push(frames[i].tick-frames[i-1].tick)
    metres.push(Math.abs(frames[i].z-frames[i-1].z))
  }
  const first=frames[0],last=frames.at(-1)
  return {gapMs:report(gaps),tickDelta:report(ticks),jumpM:report(metres),walkM:first.z-last.z,
    priorAgeMs:held-first.at,ticks:last.tick-first.tick,cells:last.cells-first.cells,savedThrough:last.saved}
}

async function trial(){
  const dir=mkdtempSync(join(tmpdir(),'family-dig-'))
  let child,timer
  const peers=[]
  const launch=(...args)=>{
    child=fork(import.meta.filename,args,{execArgv:[]})
    return once(child,'exit')
  }
  const message=()=>Promise.race([
    once(child,'message',{signal:AbortSignal.timeout(180000)}).then(([data])=>data),
    once(child,'exit').then(()=>{throw Error('Test process ended before its response')})
  ])
  try{
    const seeded=launch('seed',dir)
    const crew=await message()
    assert.equal((await seeded)[0],0)
    const listener=createServer().listen(0,'127.0.0.1')
    await once(listener,'listening')
    const origin='http://127.0.0.1:'+listener.address().port
    await new Promise(done=>listener.close(done))
    const exit=launch('host',dir,origin)
    const start=await message()
    for(const c of crew)peers.push(await connect(origin,c,crew[0].id))
    const [pilot,observer]=peers
    const {act,until}=pilot
    const resume=act('resume')
    await until(f=>f.ack>=resume)
    const board=now()
    act('board',{target:crew[0].id+'-Kestrel'})
    const boardMs=(await until(f=>f.seat)).at-board
    const leave=now()
    act('exit')
    const off=await until(f=>!f.seat)
    await observer.until(f=>!f.seat&&f.tick>=off.tick)
    assert.equal(off.z,354)
    const input=(cut,move=0)=>act('input',{move,strafe:0,lift:0,yaw:0,pitch:0,cut})
    const tap=now()
    input(true)
    input(false)
    const first=await until(f=>f.cells>off.cells)
    const reward=await until(f=>f.stone>0)
    assert.equal(reward.stone,1)
    await observer.until(f=>f.cells===first.cells)
    await until(f=>f.tick>=first.tick+5)
    const offsets=peers.map(p=>p.samples.length-1)
    const held=now()
    input(true,1)
    timer=setInterval(()=>input(true,1),50)
    await wait(12000)
    clearInterval(timer)
    const stop=input(false)
    const last=await until(f=>f.ack>=stop)
    await observer.until(f=>f.tick>=last.tick&&f.cells===last.cells)
    const both=peers.map((p,i)=>summarize(p.samples.slice(offsets[i]),held))
    const end=message()
    child.send('close')
    const result={large,start,end:await end,boardMs,exitMs:off.at-leave,tapMs:first.at-tap,stoneMs:reward.at-tap,
      stone:last.stone,peers:both}
    console.log(JSON.stringify(result))
    for(const p of peers)p.ws.terminate()
    assert.equal((await exit)[0],0)
    // Reopen with the released reader and reconstitute the same gallery.
    const db=store(dir)
    const restored=new Game(db.read())
    db.close()
    const w=restored.world(0),p=restored.s.players[crew[0].id]
    result.reload={stone:p.stock.stone,cells:w.cells.size,walkM:off.z-p.z}
    console.log(JSON.stringify({reload:result.reload}))
    assert.equal(result.reload.stone,last.stone)
    assert.equal(result.reload.cells,last.cells)
    assert.equal(p.z,last.z)
    assert.equal(p.seat,null)
    assert(!w.solid(p.x,p.y+1.7,p.z))
    assert(result.reload.walkM>45&&last.stone>4)
    assert(start.warmed,'Water workers missed warmup')
  }finally{
    clearInterval(timer)
    for(const p of peers)p.ws.terminate()
    if(child?.exitCode===null&&child.signalCode===null){
      const exit=once(child,'exit')
      child.kill()
      await exit
    }
    rmSync(dir,{recursive:true,force:true})
  }
}
if(process.send&&process.argv[2]==='seed')await seed(process.argv[3])
else if(process.send&&process.argv[2]==='host')await host(process.argv[3],process.argv[4])
else await trial()
