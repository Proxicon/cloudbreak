import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {localPacket,receiveLocal,pressureSurfaces,receivePressure} from '../server/local-water.mjs'
import {swashKernel} from '../server/swash.mjs'
import {PlanetFluids} from '../src/planet-fluids.js'
import {Swash} from '../src/swash.js'

test('combined gather matches a separate tide scan across a dry bed edit and refill',()=>{
  const height=(x,z)=>x<0&&z===2?-2:3
  function create(){
    const s=new PlanetFluids({height,raw:height},6,80000)
    s.ensure(2,2);s.ensure(6,2)
    s.wallKey=()=>1
    s.wall=(a,b)=>a.x===2&&b.x===6&&a.bed>3
    s.samples=[]
    s.shore=function(x,z,t){this.samples.push([x,z,t]);return this.tide}
    return s
  }
  const actual=create(),expected=create()
  for(let tick=1;tick<=4;tick++){
    const time=tick*.1
    for(const s of [actual,expected]){
      s.tide=tick%2===0?1:-4
      s.lookup(2,2).h=tick===2?368:tick===4?.8:0
      s.lookup(6,2).h=0
      if(tick===3)s.lookup(2,2).bed=4
      if(tick===4)s.lookup(2,2).foam=.25
    }
    actual.step(.1,time,12)
    expected.tick++
    if(expected.dirty)expected.connect()
    let max=0
    for(const c of expected.all){
      if(c.sea)c.h=Math.max(0,.6+expected.shore(c.x,c.z,time)-c.bed)
      max=Math.max(max,c.h)
    }
    if(max>0){
      const n=Math.max(1,Math.ceil(.1*(Math.sqrt(9.81*max)+6)/1.5))
      expected.solver.step(expected.all,expected.edges,.1/n,4,.92,expected.wall,n,expected,expected.wallKey())
    }
    assert.deepEqual(actual.save(),expected.save())
    assert.deepEqual(actual.samples,expected.samples)
    assert.equal(actual.samples.length,tick)
    if(tick===1)assert.equal(actual.solver.capacity,0)
    if(tick===4)assert.equal(actual.lookup(2,2).e,0)
  }
})

test('shore pressure reads live depths after adding columns, repartitioning and restoring',()=>{
  const height=()=>-5
  const s=new PlanetFluids({height,raw:height},6,80000)
  const a=s.ensure(2,2),owners=new Map([[0,1]])
  const sample=()=>pressureSurfaces(s,owners,2).map(p=>p&&Array.from(p))
  a.h=4
  assert.deepEqual(sample(),[undefined,[2,2,-5,4]])
  a.h=3;a.bed=-4
  const b=s.ensure(6,2)
  assert.deepEqual(sample(),[undefined,[2,2,-4,3]])
  b.h=1
  owners.set(160001,0)
  assert.deepEqual(sample(),[[6,2,-5,1],[2,2,-4,3]])
  const snap=s.save()
  snap.water[1][3]=2
  s.restore(snap)
  assert.deepEqual(sample(),[[6,2,-5,2],[2,2,-4,3]])
  assert.deepEqual(Array.from(pressureSurfaces(s,new Map([[160001,1]]),2)[1]),[6,2,-5,2])
})

test('cell indices remain local through checkpoints, mirror handoff and pressure sampling',()=>{
  const height=(x,z)=>z===2&&x<=2?x===2?-4:-3:6
  const create=()=>new PlanetFluids({height,raw:height},6,80000)
  const s=create(),mirror=create(),lane=create(),c=s.ensure(2,2)
  assert.equal(c.index,-1)
  assert.deepEqual(s.save().water,[[2,2,-4,4.6,0,1,0,0,0,0,0,0,0,0,0]])
  c.h=2.5
  s.step(.1,.1,12)
  assert.equal(c.index,0)
  assert.equal(s.all.length,2) // one finite cell and a sea boundary
  const packet=localPacket(s)
  assert.deepEqual(Array.from(packet.rows),s.save().water[0])
  receiveLocal(mirror,packet,false)
  assert.deepEqual(mirror.save(),s.save())
  const [heads]=pressureSurfaces(s,new Map([[0,0]]),1)
  assert.deepEqual(Array.from(heads),[2,2,-4,c.h])
  receivePressure(lane,heads)
  assert.equal(lane.level(2,2),s.level(2,2))
  s.restore(s.save())
  assert.equal(s.lookup(2,2).index,-1)
  for(const state of [s,mirror])state.step(.1,.2,12)
  assert.deepEqual(mirror.save(),s.save())
})

test('bundled swash matches JS through dry sills, donor limiting, blocked faces and memory growth',()=>{
  const js=new Swash(),fast=new Swash()
  assert.equal(swashKernel(),undefined) // no embedded bytes in a source import
  fast.kernel=new Game(firstWorld()).world(0).local.solver.kernel
  assert.ok(fast.kernel)
  const blocked=(a,b)=>a.index===9||b.index===13
  for(const count of [5,1200,11,2700]){
    const cells=Array.from({length:count},(_,i)=>({
      h:i===0?1:i<5?0:[0,1e-12,.0001,.63,7.8,168][i%6],
      bed:i<5?0:2*Math.sin(i),foam:i%23/12,wet:i%5/4,sea:i%19===5
    }))
    // Four fast outlets compete for one finite donor. Include reversed
    // pole velocities and a second independent sequence of sea cells.
    const edges=cells.slice(1).map((b,i)=>({
      a:cells[i<4?0:i],b,east:i%3===0,pole:i%3===2,speed:i<4?100:Math.sin(i)*7
    }))
    const a={cells,edges,budget:{input:3.1,output:12.3}},b=structuredClone(a)
    for(const [passes,dx] of [[1,4],[5,4],[3,4],[2,.7]]){
      for(const [solver,state] of [[js,a],[fast,b]]){
        solver.step(state.cells,state.edges,.1/passes,dx,.92,blocked,passes,state.budget)
      }
      assert.deepEqual(b,a)
      if(count===5&&passes===1)assert.equal(a.cells[0].h,0)
    }
  }
})

test('shore limiter accounts for earlier faces, reversed donors and unusual junctions',()=>{
  const wasm=new Swash(),js=new Swash()
  wasm.kernel=new Game(firstWorld()).world(2).local.solver.kernel
  // At dt=.1 the common path covers speeds up to 8 m/s after drag.
  // The last outlet alone can push an otherwise safe group over budget.
  // A six-way junction can exhaust its donor even with six slow outlets.
  for(const [speeds,emptied] of [
    [[8.15,8.15,8.15,8.15],false],
    [[8.15,8.15,8.15,50],true],
    [[8,8,8,8,8,8],true],
    [[.02,.03,.04,.05],false]
  ]){
    const cells=Array.from({length:speeds.length+1},(_,i)=>({
      h:8,bed:-8,foam:i?.05:.4,wet:1,sea:i===2
    }))
    const edges=speeds.map((speed,i)=>({
      a:cells[i%2?i+1:0],b:cells[i%2?0:i+1],east:i<2,pole:i===3,speed:i%2?-speed:speed
    }))
    const expected={cells,edges,budget:{input:1,output:2}},actual=structuredClone(expected)
    for(const passes of [1,5,2]){
      for(const [solver,state] of [[js,expected],[wasm,actual]]){
        solver.step(state.cells,state.edges,.1/passes,4,.92,null,passes,state.budget)
      }
      assert.deepEqual(actual,expected)
      if(passes===1)assert.equal(actual.cells[0].h<1e-12,emptied)
    }
  }
})

test('bundled swash preserves the last units of ageing foam and slow transfers exactly',()=>{
  const fast=new Game(firstWorld()).world(2).local.solver.kernel
  for(const dt of [.01,.02,.0201,.1,.15]){
    const cells=[],edges=[]
    for(const units of [0,1,15,16,149,150,151,255,256,257,4096]){
      for(const speed of [0,.0625,-.06251,.75,-1.6]){
        const donor={h:4,bed:-4,wet:1,foam:units*Number.MIN_VALUE}
        const receiver={h:4,bed:-4,wet:1,foam:0}
        cells.push(donor,receiver)
        edges.push({a:speed>=0?donor:receiver,b:speed>=0?receiver:donor,east:true,speed})
      }
    }
    const js=new Swash(),wasm=new Swash()
    wasm.kernel=fast
    const expected={cells,edges},actual=structuredClone(expected)
    for(const passes of [1,5]){
      js.step(expected.cells,expected.edges,dt,4,.92,null,passes)
      wasm.step(actual.cells,actual.edges,dt,4,.92,null,passes)
      assert.deepEqual(actual,expected)
    }
  }
})

test('dedicated Frostfall and JS keep identical saves across wall changes, melt, polar faces and reload',()=>{
  const fast=new Game(firstWorld()).world(2).local
  assert.ok(fast.solver.kernel)
  const height=(x,z)=>x<0&&z===2?-4:3
  const terrain={height,raw:height,seed:-84477232}
  const js=new PlanetFluids(terrain,2,fast.radius)
  let closed=true
  for(const s of [fast,js]){
    s.land=terrain
    s.lid=()=>-Infinity
    s.shore=(x,z,t)=>4*Math.cos(2*t)
    s.wallKey=()=>closed
    s.wall=(a,b)=>closed&&a.x===2&&b.x===6
    for(let x=2;x<=34;x+=4){
      const c=s.ensure(x,2)
      c.pack=.02
      c.h=x===14?368:0
    }
    for(const sign of [-1,1]){
      s.ensure(2,sign*(s.pole-2)).h=26
      s.ensure(2,sign*(s.pole+2))
    }
  }
  for(let t=1;t<=24;t++){
    if(t===4)closed=false
    for(const s of [fast,js]){
      if(t===6)s.lookup(6,2).bed-=3
      if(t===9)s.disturb(14,2,1.5)
      if(t===13)s.restore(s.save())
      s.step(.1,t*.1,12)
    }
    assert.deepEqual(fast.save(),js.save())
    if(t===1)assert.equal(fast.edges.filter(e=>e.pole&&e.speed).length,2)
  }
  assert.ok(fast.input>0&&fast.output>0)
})
