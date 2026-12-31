import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {randomInt} from 'node:crypto'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import WebSocket from 'ws'
import {run,firstWorld} from '../dist-server/index.mjs'
import {token,pinHash,store} from '../server/storage.mjs'
import {cell} from '../src/flow.ts'

test('device permissions, live crew, drain, save and restart',{timeout:60000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'family-transport-'))
  const parent=token(),version='check1',port=Number(process.env.TEST_CREW_PORT||4294)
  const origin='http://127.0.0.1:'+port
  const initial=firstWorld()
  initial.tick=198
  const db=store(dir,{admin:await pinHash(parent),world:initial})
  const world=db.read().id
  db.save({...initial,tick:150},null,true)
  assert.equal(db.read().tick,198)
  db.close()
  let server=await run(dir,port,origin,{version})
  const sessions=[]
  const flow=server.game.world(0).flow
  let nearbyWater,distantWater,distantPosition
  t.after(async()=>{
    for(const s of sessions)s.ws?.terminate()
    await server?.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const status=()=>JSON.parse(readFileSync(join(dir,'status.json'),'utf8'))
  async function closeAndCheck(expectedSnapshots){
    const tick=server.game.s.tick
    const capture=t.mock.method(server.game,'snapshot')
    await server.close()
    server=undefined
    assert.equal(capture.mock.callCount(),expectedSnapshots,'Full snapshots during shutdown')
    // A restart can also read the live tables after a crash. Check that a
    // clean stop actually retired them and restored the portable layout.
    const disk=new DatabaseSync(join(dir,'family.sqlite'),{readOnly:true})
    try{
      const tables=disk.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('world','world_base','latest','blocks','actions')").all()
      assert.deepEqual(tables.map(r=>r.name),['world'])
      assert.equal(disk.prepare("SELECT json_extract(data,'$.tick') AS tick FROM world WHERE id=1").get().tick,tick)
    }finally{disk.close()}
  }
  async function post(s,path,data={},code=200){
    const response=await fetch(origin+'/api/'+path,{method:'POST',
      headers:{origin,'content-type':'application/json',cookie:s.cookie||''},body:JSON.stringify(data)})
    assert.equal(response.status,code)
    const cookie=response.headers.get('set-cookie')?.split(';')[0]
    if(cookie)s.cookie=(path==='login'?s.device+'; ':'')+cookie
    return response.json()
  }
  const admin=(s,params)=>post(s,'admin',{password:parent,...params})
  function open(s,v=version){
    return new WebSocket(origin.replace('http:','ws:')+'/play?v='+v,{origin,headers:{cookie:s.cookie}})
  }
  const blocked=async ws=>{
    const result=await Promise.race([once(ws,'error').then(()=>true),once(ws,'open').then(()=>false,()=>true)])
    ws.terminate()
    assert(result)
  }
  for(let i=0;i<3;i++){
    const s={},pin=String(randomInt(1000,10000)),name='Test '+i
    sessions.push(s)
    assert.deepEqual((await post(s,'status')).pilots,[])
    const devices=await admin(s,{op:'approve',name})
    s.deviceId=devices.devices.find(x=>x.name===name).id
    s.device=s.cookie
    const result=await admin(s,{op:'create',pin,name,color:'#4488cc',suit:i%2})
    s.id=result.pilots.find(x=>x.name===name).id
    await post(s,'login',{id:s.id,pin,version:'stale'},400)
    await post(s,'login',{id:s.id,pin,version})
    await blocked(open(s,'stale'))
    if(i===0){
      const {x,z}=server.game.s.players[s.id]
      distantPosition={x:x+3200,z}
      nearbyWater=cell(x+160,z)
      distantWater=cell(distantPosition.x+160,distantPosition.z)
      flow.restore({version:1,ticks:0,sources:[],cells:[nearbyWater,3,distantWater,3]})
    }
    s.ws=open(s)
    const [message]=await once(s.ws,'message')
    const initial=JSON.parse(message)
    assert.equal(initial.map.prospect,undefined)
    assert.equal(initial.industry.prospect.seed,2841)
    assert.deepEqual(initial.industry.stock,{})
    assert.ok(initial.pilots.every(p=>!Object.hasOwn(p,'stock')))
    s.waterUpdate=initial.waterUpdate
    if(i===0){
      assert.ok(initial.flood.cells.includes(nearbyWater))
      assert.ok(!initial.flood.cells.includes(distantWater))
      assert.ok(flow.snapshot().cells.includes(distantWater))
    }
    assert.equal(s.ws.extensions,'permessage-deflate')
    assert.ok(s.waterUpdate>0)
    await blocked(open(s))
  }
  assert(status().saved>=200)
  const [a,b,c]=sessions
  const act=async(s,seq,op,data)=>{
    const frame=new Promise((resolve,reject)=>{
      const receive=data=>{
        const f=JSON.parse(data)
        if(f.error||f.ack===seq||op==='sync'&&f.map){
          s.ws.off('message',receive)
          if(f.error)reject(Error(f.error))
          else resolve(f)
        }
      }
      s.ws.on('message',receive)
    })
    s.ws.send(JSON.stringify({op,seq,...data}))
    return frame
  }
  const dig=await act(a,1,'dig')
  assert.equal(dig.editOffset,0)
  assert.equal(dig.map.changes.length,1)
  assert.equal(dig.waterUpdate,undefined)
  a.ws.send(JSON.stringify({op:'waterAck',update:a.waterUpdate+1}))
  const stale=await act(a,2,'sync')
  assert.ok(stale.map)
  assert.equal(stale.waterUpdate,undefined)
  const batches=[]
  const recordWater=payload=>{
    const f=JSON.parse(payload)
    if(f.waterUpdate)batches.push(f)
  }
  a.ws.on('message',recordWater)
  a.ws.send(JSON.stringify({op:'waterAck',update:a.waterUpdate}))
  await act(a,3,'sync')
  assert.equal(batches.length,1)
  assert.ok(batches[0].waterUpdate>a.waterUpdate&&batches[0].flood)
  const pilot=server.game.s.players[a.id],height=pilot.y
  pilot.y=18000
  a.ws.send(JSON.stringify({op:'waterAck',update:batches[0].waterUpdate}))
  const orbit=await act(a,4,'sync')
  assert.ok(orbit.map)
  assert.equal(orbit.waterUpdate,undefined)
  assert.equal(orbit.flood,undefined)
  assert.equal(orbit.waterHeads,undefined)
  // Descent can start on a regular pose before the throttled sync. Read
  // successive small patches just like the browser, one receipt at a time.
  async function expectPatch(wanted,excluded){
    for(let i=0;i<64;i++){
      const last=batches.at(-1)
      const cells=last.flood?.cells??[]
      assert.ok(!cells.includes(excluded))
      if(cells.includes(wanted))return last.waterUpdate
      const count=batches.length
      a.ws.send(JSON.stringify({op:'waterAck',update:last.waterUpdate}))
      while(batches.length===count)await once(a.ws,'message',{signal:AbortSignal.timeout(3000)})
      assert.equal(batches.length,count+1)
      assert.ok(batches.at(-1).waterUpdate>last.waterUpdate)
    }
    assert.fail('Nearby surface cell missing from streamed patches')
  }
  pilot.y=height;pilot.vy=0
  await act(a,5,'sync')
  assert.equal(batches.length,2)
  const receipt=await expectPatch(nearbyWater,distantWater)
  const count=batches.length
  const priorPosition={x:pilot.x,z:pilot.z}
  Object.assign(pilot,distantPosition)
  a.ws.send(JSON.stringify({op:'waterAck',update:receipt}))
  await act(a,6,'sync')
  assert.equal(batches.length,count+1)
  await expectPatch(distantWater,nearbyWater)
  Object.assign(pilot,priorPosition)
  a.ws.off('message',recordWater)
  const builder=server.game.s.players[b.id]
  Object.assign(builder,{x:360,z:0,y:server.game.world(0).floor(360,0),stock:{stone:1}})
  const build=await act(b,1,'build',{cmd:'build-slab',planet:0,rev:server.game.frame(b.id).industry.rev})
  assert.deepEqual(build.industry.stock,{})
  assert.equal(build.industry.receipt.cmd,'build-slab')
  const replay=await act(b,2,'build',{cmd:'build-slab',planet:0,rev:build.industry.rev-1})
  assert.equal(replay.industry.rev,build.industry.rev)
  assert.equal(replay.industry.prospect,undefined)
  assert.equal(replay.map,undefined)
  const survey=await act(b,3,'scanOre',{planet:0})
  assert.ok(survey.industry.scan.length>0)
  const repeat=await act(b,4,'hold')
  assert.equal(repeat.industry.scanTick,survey.industry.scanTick)
  assert.equal(repeat.industry.scan,undefined)
  assert.equal(repeat.industry.guide,undefined)
  assert.equal(build.editOffset,1)
  assert.deepEqual(build.map.changes,[])
  await act(c,1,'sync')
  const view=await act(c,2,'sync')
  assert.equal(view.pilots.length,3)
  assert.equal(view.editOffset,undefined)
  assert.deepEqual(view.map.changes,dig.map.changes)
  assert.equal(server.game.s.planets[0].changes.length,1)
  assert.equal(server.game.s.planets[0].buildings.length,1)
  assert.throws(()=>server.game.action(a.id,{op:'dig',seq:1}),/Old/)
  // Simulate a socket delivering several seconds of samples together after
  // a stall. The last steering sample and a jet toggle must still be usable.
  for(const session of [a,b]){
    const pilot=server.game.s.players[session.id]
    pilot.y+=40
    await act(session,10,'resume')
    for(let seq=11;seq<112;seq++)session.ws.send(JSON.stringify({
      op:'input',seq,move:-1,lift:0,strafe:0,yaw:0
    }))
    await act(session,112,'jet')
    assert(pilot.jet)
    const y=pilot.y
    await act(session,113,'input',{move:0,lift:1,strafe:0,yaw:0})
    assert(pilot.y>y)
    await act(session,114,'hold')
  }
  const revoked=once(c.ws,'close')
  await admin(a,{op:'revoke',id:c.deviceId})
  await revoked
  await blocked(open(c))
  assert.deepEqual((await post(c,'status')).pilots,[])
  writeFileSync(join(dir,'pending'),'')
  // A non-driver can lose the socket before the logout POST arrives.
  // The other pilot stays connected while the departure is committed.
  await delay(120)
  const departed=server.game.s.tick
  const end=once(a.ws,'close')
  a.ws.close()
  await end
  for(let i=0;i<50&&server.game.active.size!==1;i++)await delay(40)
  assert.equal(server.game.active.size,1)
  await post(a,'logout')
  const disk=store(dir)
  try{
    const after=disk.read()
    assert.ok(after.tick>=departed)
    assert.equal(after.players[a.id].jet,true)
  }finally{disk.close()}
  assert.equal((await act(b,115,'sync')).queued,true)
  const last=once(b.ws,'close')
  b.ws.close()
  await last
  // The client's close event can precede the server's last disconnect.
  // Wait for it to finish before substituting a draining-only solver.
  for(let i=0;i<50&&server.game.active.size;i++)await delay(40)
  assert.equal(server.game.active.size,0)
  const land=server.game.world(0)
  // An empty world must keep reporting and serving the pilot chooser even
  // when a slow surface worker has a full queue. No simulated step is lost.
  let pending=12
  land.solver={get busy(){return pending>0},step(){},climate(){},async close(){},
    stats:()=>({pending,completed:12-pending,lastProgress:Date.now()})}
  const pausedAt=server.game.s.tick,reported=status().at
  for(let i=0;i<60&&status().at===reported;i++)await delay(50)
  assert.ok(status().at>reported)
  assert.equal(server.game.s.tick,pausedAt)
  assert.equal((await post({},'status')).maintenance,false)
  pending=0
  for(let i=0;i<40&&server.game.s.tick===pausedAt;i++)await delay(50)
  assert.ok(server.game.s.tick>pausedAt)
  pending=4
  const closed=join(dir,'closed')
  writeFileSync(closed,'')
  for(let i=0;i<100&&!status().closed;i++)await delay(50)
  const start=status()
  assert(start.closed&&!start.frozen)
  assert.equal(start.water.pending,4)
  pending=2
  for(let i=0;i<80&&status().water.pending!==2;i++)await delay(50)
  const draining=status()
  assert.equal(draining.water.pending,2)
  assert(draining.at>start.at&&draining.water.elapsedMs>=900)
  assert.equal(draining.tick,start.tick)
  assert.equal((await post({},'status')).stage,'draining')
  pending=0
  for(let i=0;i<100&&!status().frozen;i++)await delay(50)
  const final=status()
  assert(final.frozen&&final.emptySince&&final.tick===final.saved)
  await blocked(open(b))
  await closeAndCheck(0)
  server=await run(dir,port,origin,{version:'check2'})
  for(let i=0;i<100&&!status().frozen;i++)await delay(50)
  assert(status().frozen)
  assert.equal(server.game.s.id,world)
  assert.equal(server.game.s.tick,final.tick)
  assert.equal(server.game.s.planets[0].buildings.length,1)
  assert.equal(server.game.s.planets[0].changes.length,1)
  unlinkSync(closed)
  for(let i=0;i<30&&server.game.s.tick===final.tick;i++)await delay(50)
  assert(server.game.s.tick>final.tick)
  await closeAndCheck(1)
  // Admission closes immediately. Until the drain runs there is no
  // frozen checkpoint to reuse, even if the controller has signalled.
  writeFileSync(closed,'')
  server=await run(dir,port,origin,{version:'check3'})
  assert(status().closed&&!status().frozen)
  await closeAndCheck(1)
})
