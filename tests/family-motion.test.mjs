import {test} from 'node:test'
import {extendOwners} from '../server/pressure-pool.mjs'
import assert from 'node:assert/strict'
import {motionClock,recordPose,samplePose} from '../src/crew-motion.js'
import {applyCaveDelta,caveDelta} from '../server/cave-runs.mjs'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'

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
  const wet=new Set()
  const update=()=>{
    const batch=caveDelta(rows,copy.length,wet)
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
      assert.deepEqual(a.wetRows,b.wetRows)
      assert.equal(a.flow.snapshot().ticks,b.flow.snapshot().ticks)
      assert.deepEqual(a.spills,b.spills)
    }
  }
  assert(b.wetRows.size>0)
})

test('parallel pressure agrees with one solver after two islands merge and a sill changes',async t=>{
  const data=firstWorld()
  const cells=data.planets[0].caves=[]
  for(const x of [160,162,190])for(let y=-7;y<=0;y++)cells.push([x,y,953,-10000])
  const a=new Game(data).world(0),b=new Game(structuredClone(data)).world(0)
  b.solver=waterJobs(b,3)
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
      assert.deepEqual(b.wetRows,a.wetRows)
      assert.deepEqual(b.spills,a.spills)
    }
  }
  assert.equal(b.solver.stats().completed,16)
  assert.equal(b.solver.stats().coalesced,0)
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
    land.waterTick++
    land.solver.step()
  }
  const stats=land.solver.stats()
  assert(stats.pending<=17&&stats.coalesced>81970)
  await land.solver.idle()
  const done=land.solver.stats()
  assert.equal(done.pending,0)
  assert.equal(done.completed+done.coalesced,82000)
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
