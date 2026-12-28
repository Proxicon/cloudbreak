import assert from 'node:assert/strict'
import {test} from 'node:test'
import {on,once} from 'node:events'
import {createServer} from 'node:net'
import {mkdtempSync,rmSync} from 'node:fs'
import {randomInt} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import WebSocket from 'ws'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {packCaves,unpackCaves} from '../server/cave-runs.mjs'
import {expandColumns} from '../src/crew-caves.js'
import {receiveWater} from '../src/crew-water.js'

test('a bounded packet can stop inside a shaft or at the sparse run limit',()=>{
  const rows=Array.from({length:52000},(_,i)=>[3,i-60000,7,-10000])
  rows.push([4,-7,7,1.75],[4,-6,7,2.25])
  const start=packCaves(rows,0,false,49152,4096)
  assert.deepEqual(start,[3,-60000,7,-10000,49152])
  const next=packCaves(rows,49152,false,rows.length,2)
  assert.deepEqual(next,[3,-10848,7,-10000,2848,4,-7,7,1.75,1])
  assert.deepEqual(unpackCaves([...start,...next,...packCaves(rows,52001)]),rows)
})

test('orbit skips the journal and descent restores its exact prefix before pressure',{timeout:30000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'family-orbit-stream-'))
  let server,ws
  t.after(async()=>{
    ws?.terminate()
    await server?.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const portProbe=createServer().listen(0,'127.0.0.1')
  await once(portProbe,'listening')
  const {port}=portProbe.address(),origin='http://127.0.0.1:'+port
  await new Promise(resolve=>portProbe.close(resolve))
  const seed=firstWorld(),device=token(),pin=String(randomInt(1000,10000))
  const {id}=new Game(seed).create('Orbit','#4488cc',0)
  const db=store(dir,{admin:await pinHash(token()),world:seed})
  db.approve(device,'Test')
  db.save(seed,{id,pin:await pinHash(pin)})
  db.close()
  server=await run(dir,port,origin)
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,cookie:'device='+device,'content-type':'application/json'},
    body:JSON.stringify({id,pin,version:'local'})})
  assert.equal(login.status,200)
  const cookie='device='+device+'; '+login.headers.get('set-cookie').split(';')[0]
  const pilot=server.game.s.players[id],land=server.game.world(0)
  Object.assign(pilot,{y:18500,jet:true})
  const rows=Array.from({length:4300},(_,i)=>[100+i%100,-50,45+Math.floor(i/100),-10000])
  land.append(rows)
  land.p.ramps=[[100,-50,45,-199,.1,0]]
  land.noteHead(rows.length-1)
  land.wetRevision++
  ws=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers:{cookie}})
  const messages=on(ws,'message',{signal:AbortSignal.timeout(20000)}),water=receiveWater()
  let received=[],grades=[]
  async function until(check){
    for(;;){
      const {value:[data]}=await messages.next(),f=JSON.parse(data)
      const self=f.pilots.find(p=>p.id===id),ack=water(f,self)
      assert(ack,'Invalid receipt base')
      if(f.map){
        if(f.editOffset===undefined){received=[];grades=[]}
        assert.equal(f.offset,received.length)
        const runs=f.caveColumns?expandColumns(f.caveColumns):f.caveRuns
        for(const row of runs?unpackCaves(runs):f.excavations)received.push(row)
        grades.push(...f.map.ramps??[])
      }
      if(f.waterUpdate||f.fluidUpdate)ws.send(JSON.stringify({op:'waterAck',protocol:2,update:f.waterUpdate,fluid:f.fluidUpdate,...ack}))
      if(check(f,self))return f
    }
  }
  const initial=await until(f=>f.map)
  assert.equal(initial.offset,0)
  assert.deepEqual(received,[])
  assert.deepEqual(grades,[])
  assert(!initial.waterUpdate)
  ws.send(JSON.stringify({op:'sync',protocol:2}))
  const full=await until(f=>f.map&&f.editOffset===undefined)
  assert.equal(received.length,0)
  pilot.y=5000
  const first=await until(f=>f.map)
  assert(first.caveOnly&&first.streamReset&&first.flood)
  assert(!first.waterPart&&!first.waterHeads)
  assert.equal(first.map.revision,full.map.revision)
  assert.equal(received.length,4096)
  const complete=await until(f=>f.waterHeads)
  assert.equal(complete.waterRevision,land.p.revision)
  assert.deepEqual(complete.waterRuns,[rows.length-1,1,0])
  assert.deepEqual(received,rows)
  assert.deepEqual(grades,land.p.ramps)

  // Normal ascent keeps the acknowledged prefix. Only new cuts wait.
  pilot.y=18000
  await until((f,p)=>f.streamReset&&p.y>=6000)
  const tail=[[111,-51,45,-10000]]
  land.append(tail)
  land.p.ramps.push([111,-51,45,-203,.1,0])
  const update=await until(f=>f.map?.revision===land.p.revision)
  assert(update.caveOnly&&!update.map.ramps)
  assert.equal(received.length,rows.length)
  pilot.y=5000
  const caught=await until(f=>f.map)
  assert.equal(caught.offset,rows.length)
  assert.deepEqual(received,[...rows,...tail])
  assert.deepEqual(grades,land.p.ramps)

  // A rescue can skip the entire approach. The first pose at ground level
  // must include the complete outstanding journal, even over the run cap.
  pilot.y=18000
  await until((f,p)=>f.streamReset&&p.y>=6000)
  const rescue=rows.map(([x,y,z,h])=>[x+200,y,z,h])
  land.append(rescue)
  await until(f=>f.map?.revision===land.p.revision)
  assert.equal(received.length,rows.length+tail.length)
  pilot.y=30
  const ground=await until((f,p)=>p.y<=1000)
  assert.equal(ground.offset,rows.length+tail.length)
  assert.deepEqual(received,[...rows,...tail,...rescue])

  // Travel cannot carry Home's row offsets to another planet.
  const away=server.game.world(1)
  away.append([[110,-42,48,-10000]])
  Object.assign(pilot,{planet:1,y:18000})
  const arrival=await until(f=>f.planet===1&&f.map)
  assert.equal(arrival.editOffset,undefined)
  assert.deepEqual(received,[])
  assert.deepEqual(grades,[])
  pilot.y=5000
  await until(f=>f.map)
  assert.deepEqual(received,away.p.caves)
})
