import {test} from 'node:test'
import {extendOwners} from '../server/pressure-pool.mjs'
import assert from 'node:assert/strict'
import {motionClock,recordPose,samplePose} from '../src/crew-motion.js'
import {applyCaveDelta,caveDelta,CheckpointCaves,HeadChanges,packCaves} from '../server/cave-runs.mjs'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'
import {channel,cell} from '../src/flow.ts'

// Publication timing can change buffer capacity, but never which rows
// have changed since this world's initial snapshot.
const changedRows=w=>w.p.caves.flatMap((_,i)=>w.knownHeads[i]?[i]:[])

test('a river wake survives checkpoint, later terrain packets and reload',async t=>{
  const state=firstWorld()
  state.planets[0].caves=[]
  const direct=new Game(state),background=new Game(structuredClone(state))
  const a=direct.world(0),b=background.world(0)
  b.solver=waterJobs(b,1)
  t.after(()=>b.solver.close())
  const reach=z=>Math.round(channel(z)/4)*4
  let z=-2000
  while(z<2500&&(a.terrain.vertex(reach(z)/4,z/4)>=-.1||a.flow.depthAt(cell(reach(z),z))!==undefined))z+=4
  assert(z<2500)
  const x=reach(z)
  a.flow.push(x,z,0,.04)
  b.solver.wake(x,z,0,.04)
  a.step();b.step()
  await b.solver.idle()
  const expected=direct.snapshot().planets[0].flood
  const saved=structuredClone(background.snapshot())
  assert(expected.sources.length>0)
  assert.deepEqual(saved.planets[0].flood,expected)
  const resumed=new Game(saved).world(0)
  for(let i=0;i<6;i++){
    for(const w of [a,b,resumed]){
      if(i===0||i===3){
        if(w.solver)w.solver.wake(x,z+4*(i+2),0,.04)
        else w.flow.push(x,z+4*(i+2),0,.04)
      }
      if(i===1)w.dig(x+12,z+32,10,12)
      w.step(2*i+2)
    }
  }
  await b.solver.idle()
  for(const w of [b,resumed]){
    assert.deepEqual(w.flow.snapshot().sources,a.flow.snapshot().sources)
    assert.deepEqual(w.flow.wet,a.flow.wet)
  }
})

test('straight cruise moves on every display frame through 30/170ms bursts and repeated ticks',()=>{
  const clock=motionClock()
  const ship={kind:'Kestrel',id:'ship',epoch:1,air:true,cruise:true}
  let pilot,craft,last
  const events=[]
  for(let i=0;i<64;i+=4){
    events.push([i*50+20,i],[i*50+50,i+1],[i*50+64,i+1])
  }
  for(let now=25;now<3050;now+=1000/60){
    while(events.length&&events[0][0]<=now){
      const [at,tick]=events.shift()
      clock.observe(tick,at)
      const q={x:0,y:200,z:-185*tick/20,yaw:0}
      pilot=recordPose(pilot,{...q,seat:'ship'},ship,tick)
      craft=recordPose(craft,{...ship,...q},null,tick)
    }
    const time=clock.time(now)
    samplePose(pilot,time,1/60)
    samplePose(craft,time,1/60)
    assert.deepEqual(pilot.pos,craft.pos)
    if(now>300)assert(Math.abs((last-pilot.pos.z)*60-185)<9)
    last=pilot.pos.z
  }
})

test('movement has bounded loss recovery, collision clearance and discontinuity resets',()=>{
  const q={kind:'Kestrel',x:0,y:5,z:0,yaw:0,air:true,cruise:true}
  let m
  for(let n=0;n<=3;n++)m=recordPose(m,{...q,x:10*n},null,n)
  samplePose(m,500,1/60,{solid:x=>x>=38})
  assert(m.pos.x<38&&m.pos.x>=36)
  samplePose(m,9000,1/60)
  assert(m.pos.x<=110)
  m=recordPose(m,{...q,x:30},null,4)
  samplePose(m,800,1/60)
  assert.equal(m.pos.x,30)
  m=recordPose(m,{...q,x:6000},null,5)
  assert.equal(m.pos.x,6000)
  m=recordPose(m,{...q,x:6100,epoch:2},null,5)
  assert.equal(m.pos.x,6100)
  const clock=motionClock()
  clock.observe(92000,1234)
  clock.time(1240)
  clock.observe(1,1300)
  assert(clock.time(1340)<50)
})

test('checkpoint batches retain exact water heads, appended cells and dry transitions',()=>{
  const rows=Array.from({length:5000},(_,i)=>[0,i,1,-10000])
  let copy=[]
  const compact=new CheckpointCaves()
  const wet=new Set()
  const update=()=>{
    const batch=caveDelta(rows,copy.length,wet)
    assert.deepEqual(compact.apply(batch),{runs:packCaves(rows)})
    copy=applyCaveDelta(copy,structuredClone(batch,{transfer:[batch.heads.buffer,batch.runs.buffer]}))
    assert.deepEqual(copy,rows)
  }
  update()
  rows[109][3]=500.125;wet.add(109)
  rows.push([0,5000,1,-10000]);wet.add(5000)
  update()
  rows[109][3]=-10000;rows[5000][3]=20001
  update()
  assert.throws(()=>applyCaveDelta([],caveDelta(rows,5,wet)),/sequence/)
})

test('compact checkpoint keeps small saves, column boundaries and ranged pressure edits exact',()=>{
  const compact=new CheckpointCaves(),wet=new HeadChanges()
  const rows=Array.from({length:1024},(_,i)=>[4,i-2000,3,1.5])
  assert.deepEqual(compact.apply(caveDelta(rows,0,wet)),rows)
  rows.push([4,-976,3,1.5],[5,-975,3,1.5])
  for(let i=3;i<=1024;i++){rows[i][3]=.5;wet.add(i)}
  assert.deepEqual(compact.apply(caveDelta(rows,1024,wet)),{runs:packCaves(rows)})
  for(let i=3;i<=1024;i++){rows[i][3]=1.5;wet.add(i)}
  assert.deepEqual(compact.apply(caveDelta(rows,rows.length,wet)),{runs:packCaves(rows)})
  assert.throws(()=>compact.apply(caveDelta(rows,0,wet)),/sequence/)
})

test('background water matches synchronous exchange across queued explosions and new passages',async t=>{
  const world=firstWorld()
  const cells=world.planets[0].caves=[]
  for(let x=160;x<166;x++)for(let z=950;z<954;z++)for(let y=-9;y<=0;y++)cells.push([x,y,z,-10000])
  const a=new Game(world).world(0),b=new Game(structuredClone(world)).world(0)
  b.solver=waterJobs(b)
  t.after(()=>b.solver.close())
  for(let i=0;i<20;i++){
    for(const w of [a,b]){
      if(i===1||i===10)w.dig(645,3804,33,21)
      if(i===5)w.append([[160,-10,950,-10000]])
      if(i===9)w.p.modules=[{k:0,r:0,x:642,z:3802,y:-8,hp:100,open:false}]
      if(i===9)w.graph=undefined
      w.step();w.cavesStep()
    }
    if(i===7||i===19){
      await b.solver.idle()
      assert.deepEqual(a.p.caves,b.p.caves)
      assert.deepEqual(a.flow.wet,b.flow.wet)
      assert.deepEqual(changedRows(a),changedRows(b))
      assert.equal(a.flow.snapshot().ticks,b.flow.snapshot().ticks)
      assert.deepEqual(a.spills,b.spills)
    }
  }
  assert(changedRows(b).length>0)
})

test('queued surface steps wait for every pressure debit and publish both passes together',async t=>{
  const data=firstWorld(),rows=data.planets[0].caves=[]
  for(let i=0;i<36;i++)for(let j=0;j<12;j++)rows.push([160+i,-1,970+j,-2])
  rows.push([196,-1,975,-10000],[222,-1,975,-10000])
  const a=new Game(data).world(0),b=new Game(structuredClone(data)).world(0)
  b.solver=waterJobs(b,3,false)
  t.after(()=>b.solver.close())
  for(const count of [26,7,17]){
    for(let i=0;i<count;i++){
      if(i&&i%12===0)await b.solver.idle()
      for(const w of [a,b]){
        if(w.waterTick===14)w.append([[196,-1,976,-10000]])
        if(w.waterTick===21)w.dig(650,3882,12,6)
        w.step();w.cavesStep()
      }
    }
    await b.solver.idle()
    assert.deepEqual(b.p.caves,a.p.caves)
    assert.deepEqual(b.flow.snapshot(),a.flow.snapshot())
    assert.deepEqual(changedRows(b),changedRows(a))
    assert.equal(b.solver.stats().pending,0)
  }
  assert.equal(b.solver.stats().pressureSteps,25)
  assert.equal(b.solver.stats().completed,50)
})

test('parallel pressure agrees with one solver after two islands merge and a sill changes',async t=>{
  const data=firstWorld()
  const cells=data.planets[0].caves=[]
  for(const x of [160,162,190])for(let y=-7;y<=0;y++)cells.push([x,y,953,-10000])
  const a=new Game(data).world(0),b=new Game(structuredClone(data)).world(0)
  // Asking for a shore worker before any offshore cell exists stays serial.
  b.solver=waterJobs(b,3,true)
  t.after(()=>b.solver.close())
  for(let i=0;i<16;i++){
    for(const w of [a,b]){
      if(i===2)w.dig(647,3810,24,28)
      if(i===6)w.append([[161,-6,953,-10000]])
      if(i===9){w.p.modules=[{k:0,r:0,x:646,z:3814,y:-12,hp:80,open:false}];w.graph=undefined}
      w.step();w.cavesStep()
    }
    if(i%4===3){
      await b.solver.idle()
      assert.deepEqual(b.flow.wet,a.flow.wet)
      assert.deepEqual(b.p.caves,a.p.caves)
      assert.deepEqual(changedRows(b),changedRows(a))
      assert.deepEqual(b.spills,a.spills)
    }
  }
  assert.equal(b.solver.stats().completed,16)
  assert.equal(b.solver.stats().coalesced,0)
})

for(const parallelShore of [false,true])test('parallel Home pressure debits the finite offshore grid across wakes, edits and reload, shore worker '+parallelShore,async t=>{
  const seed=new Game(firstWorld()),home=seed.world(0)
  home.dig(10002,9002,14,4)
  home.append([[2500,-29,2250,-10000],[2500,-28,2250,-10000],[160,-1,953,-10000]])
  const world=seed.snapshot()
  const a=new Game(structuredClone(world)).world(0),b=new Game(structuredClone(world)).world(0)
  b.solver=waterJobs(b,3,parallelShore)
  t.after(()=>b.solver.close())
  for(let i=0;i<10;i++){
    for(const w of [a,b]){
      if(i===2){
        if(w.solver)w.solver.wake(10002,9002,0,.08)
        else w.local.disturb(10002,9002,2)
      }
      if(i===3)w.dig(10006,9002,8,4)
      if(i===5)w.append([[2501,-29,2250,-10000]])
      w.step();w.cavesStep()
    }
    if(i===3||i===9){
      await b.solver.idle()
      assert.deepEqual(b.p.caves,a.p.caves)
      assert.deepEqual(b.local.save(),a.local.save())
      assert.deepEqual(b.flow.wet,a.flow.wet)
    }
  }
  assert.ok(b.p.caves[0][3]>-10000)
  b.snapshot()
  const recovered=new Game({...world,planets:{0:structuredClone(b.p)}})
  assert.deepEqual(recovered.world(0).local.save(),a.local.save())
})

test('rain moves both beds through queued shore solves, reconnect and a migrated Home restart',async t=>{
  const state=firstWorld(),p=state.planets[0]
  delete p.geology
  p.changes.push({x:11000,z:-560,radius:14,depth:3})
  p.caves=[[160,-1,953,-10000]]
  // Home seed 2841 gets rain here at 530 s. Queue four earlier surface
  // solves so their replies contain the old beds when the pair arrives.
  state.tick=10591
  const direct=new Game(state),a=direct.world(0)
  const {id}=direct.create('Survey','#7799bb',0)
  const preserved=[...p.geology.preserved]
  assert.ok(a.terrain.retained(10900,-600))
  p.geology.sites=[[11000,-928]]
  a.local.patch(10952,-972,16)
  a.local.exchange(10950,-970,-8)
  const bank=a.local.lookup(10950,-970).bed,bar=a.local.lookup(10950,-974).bed
  function start(saved){
    const game=new Game(structuredClone(saved)),w=game.world(0)
    w.solver=waterJobs(w,3,true)
    t.after(()=>w.solver?.close())
    return game
  }
  function advance(game,steps){
    for(let i=0;i<2*steps;i++){direct.step();game.step()}
  }
  function parity(w){
    assert.equal(w.p.seed,p.seed)
    assert.deepEqual(w.p.geology.preserved,preserved)
    assert.deepEqual(w.p.geology,p.geology)
    assert.deepEqual(w.p.changes,p.changes)
    assert.deepEqual(w.terrain.edits,a.terrain.edits)
    assert.deepEqual(w.local.save(),a.local.save())
    assert.deepEqual(w.flow.snapshot(),a.flow.snapshot())
    assert.deepEqual(w.p.caves,p.caves)
  }
  async function completed(w,steps){
    await w.solver.idle()
    const stats=w.solver.stats()
    assert.equal(stats.pending,0)
    assert.equal(stats.completed,steps)
    assert.equal(stats.pressureSteps,steps/2)
    assert.equal(stats.coalesced,0)
    assert.deepEqual(stats.processed,{seconds:w.seconds,edits:p.changes.length,rows:1,grades:0})
    parity(w)
  }
  const background=start(direct.snapshot()),b=background.world(0)
  for(const game of [direct,background]){game.connect(id);game.disconnect(id)}
  advance(background,4)
  assert.equal(b.solver.stats().pending,4)
  assert.equal(b.p.changes.length,1)
  advance(background,1)
  const wash=b.p.changes[1]
  assert.ok(wash.volume>0&&b.solver.busy)
  assert.deepEqual([wash.x,wash.z,...wash.drift.slice(0,2)],[10952,-972,10952,-976])
  for(const game of [direct,background])game.connect(id)
  advance(background,7)
  await b.solver.idle()
  advance(background,8)
  await completed(b,20)
  assert.ok(b.local.lookup(10950,-970).bed<bank&&b.local.lookup(10950,-974).bed>bar)
  assert.ok(b.p.caves[0][3]>-10000)

  await b.solver.close()
  b.solver=undefined
  const resumed=start(background.snapshot()),c=resumed.world(0)
  resumed.connect(id)
  parity(c)
  advance(resumed,2)
  // Refresh neighbouring preserved ground to exercise the restarted
  // worker's geology map, even where no stored water bed existed.
  for(const w of [a,c])assert.ok(w.dig(10900,-600,10,3))
  advance(resumed,8)
  await completed(c,10)
  assert.equal(c.flow.snapshot().ticks,30)
  assert.equal(c.local.tick,30)
})

test('background Frostfall water follows observations and a delayed ice breach',async t=>{
  const world=firstWorld()
  world.planets[2]={id:2,seed:-84477232,changes:[],ice:structuredClone(world.planets[0].ice),
    buildings:[],revision:0,caves:[[48,-1,55,-10000]]}
  const a=new Game(world).world(2),b=new Game(structuredClone(world)).world(2)
  for(const w of [a,b]){
    w.local.ensure(194,222).pack=.01
    w.p.ice.waves.push([194,222,.05])
  }
  b.solver=waterJobs(b)
  t.after(()=>b.solver.close())
  for(let i=0;i<12;i++)for(const w of [a,b]){
    w.step(2000+i*2,[{planet:2,x:194,z:222,y:12}])
    w.cavesStep()
  }
  await b.solver.idle()
  assert.ok(!a.local.lookup(194,222).lid)
  assert.deepEqual(b.local.save(),a.local.save())
  assert.deepEqual(b.p.caves,a.p.caves)
})

test('dry planets defer pressure setup only until a water source appears',()=>{
  const w=new Game(firstWorld()).world(3)
  w.append([[10,-30,20,-10000]])
  w.step();w.cavesStep()
  assert.equal(w.graph,undefined)
  w.append([[11,-30,20,-118]])
  w.step();w.step();w.cavesStep()
  assert.ok(w.graph)
  assert.ok(w.p.caves[0][3]>-10000)
})

test('a stalled worker keeps a bounded queue including last edits, cave additions and water',async t=>{
  const data=firstWorld()
  data.planets[0].caves=[[160,-1,953,-10000]]
  const land=new Game(data).world(0)
  land.solver=waterJobs(land,2)
  t.after(()=>land.solver.close())
  // No worker replies are delivered on this turn of the event loop.
  for(let i=0;i<82000;i++){
    if(i===81000)land.dig(642,3814,24,28)
    if(i===81999)land.append([[160,-2,953,-10000]])
    // The actual game always advances the clock, even when a worker
    // has already missed its 100 ms deadline. A frozen timestamp hides
    // a queue that coalesces duplicates but accepts every real step.
    land.step(i*2)
  }
  const stats=land.solver.stats()
  assert(stats.pending<=13&&stats.coalesced>81970)
  await land.solver.idle()
  const done=land.solver.stats()
  assert.equal(done.pending,0)
  assert.equal(done.completed+done.coalesced,82000)
  assert.equal(land.p.hydro.ticks,82000)
  assert.equal(done.processed.seconds,8199.9)
  assert.equal(done.processed.edits,land.p.changes.length)
  assert.equal(done.processed.rows,land.p.caves.length)
  assert(land.flow.wet.size>0)
  assert(land.p.caves.at(-1)[3]>-10000)
})

test('a wide cut stays on its pressure worker even when its leading edge arrives first',()=>{
  const rows=[]
  for(let i=-12;i<=0;i++)for(let z=-11;z<=0;z++)for(let y=0;y<6;y++)rows.push([i,y,z,-10000])
  for(const batch of [rows,rows.slice().reverse()]){
    const owners=new Map([[1,2]])
    assert.equal(extendOwners(owners,batch,0),true)
    assert.equal(owners.size,157)
    assert.deepEqual(new Set(owners.values()),new Set([2]))
  }
  assert.equal(extendOwners(new Map([[1,2],[-12,1]]),rows,0),false,'joining two real basins still repartitions')
})

test('steady Kestrel cutting bridges late poses but stops at the uncut wall',()=>{
  let m
  for(let i=0;i<5;i++)m=recordPose(m,{x:0,y:31,z:-.7*i,air:true,kind:'Kestrel'},null,i,true)
  samplePose(m,365,.016,{solid:()=>false})
  assert.ok(m.pos.z< -5&&m.pos.z> -6)
  samplePose(m,365,.016,{solid:(x,y,z)=>z< -4.2})
  assert.ok(m.pos.z>=-4.2)
})

test('wheel spin crosses the wrap in the direction of travel on a delayed frame',()=>{
 const first={kind:'Springbok',x:0,y:1,z:0,yaw:0,epoch:4,drive:{
   pitch:.2,roll:0,steer:.28,spin:2.9,speed:34.4,load:.9,slip:.04,wet:0,powder:false,
   travel:[0,0,.13,-.12],contacts:13,grounded:true,land:2,bump:0}}
 const later={...first,z:-3.44,drive:{...first.drive,spin:6.9-Math.PI*2,
   pitch:0,steer:.12,travel:[.21,-.1,.07,-.04],contacts:15,powder:true}}
 let m=recordPose(null,first,null,0)
 m=recordPose(m,later,null,2)
 samplePose(m,50,1/60)
 assert(Math.abs(m.drive.spin-4.9)<1e-6)
 assert(Math.abs(m.drive.steer-.2)<1e-6)
 assert(Math.abs(m.drive.travel[3]+.08)<1e-6)
 assert.equal(m.drive.pitch,.1)
 assert.equal(m.drive.contacts,15)
 assert.equal(m.drive.powder,true)
 assert.equal(first.drive.travel[0],0)
 // A recall must start a new interpolation history even if the owner
 // summoned the truck right next to its previous parking spot.
 m=recordPose(m,{...first,epoch:5},null,3)
 samplePose(m,115,1/60)
 assert.equal(m.path.length,1)
 assert.equal(m.drive.spin,2.9)
 assert.equal(m.drive.contacts,13)
})
