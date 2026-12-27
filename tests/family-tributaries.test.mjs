import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'
import {mountainFlow,validStreams} from '../src/headwaters.ts'
import {tributaryLink,waterBudget} from '../server/water-link.mjs'

// A terrace of the first Beacon stream. Leave all four terrain vertices
// intact, as a mineral cut or a bore does, and open the actual cave rows.
const x=1464,z=-2672,dry=-10000
function cut(w,width,span,layers,sealed=false){
  const rows=[]
  for(let i=-width;i<=width;i++)for(let j=-span;j<=span;j++){
    const a=x+4*i,b=z+4*j,h=Math.floor(w.terrain.height(a+2,b+2)/4)
    for(let y=h-layers;y<=h-(sealed?2:0);y++)rows.push([a/4,y,b/4,dry])
  }
  w.append(rows);w.collapse(rows)
}
function step(w,n){
  for(let j=0;j<n;j++){w.step();w.cavesStep()}
}
function volume(w){
  return w.p.caves.reduce((sum,[,y,,head])=>sum+Math.max(0,Math.min(4,head-4*y)),0)
}
function balance(w){
  const s=w.streams.save()
  const held=s.cells.reduce((sum,d,i)=>i%2?sum+d:sum,0)
  assert.ok(Math.abs(s.supplied-s.escaped-s.delivered-held-volume(w))<1e-5)
}

test('a mineral shaft fills from its spring, rejoins the surface and never floods a sealed roof',()=>{
  for(const sealed of [true,false]){
    const w=new Game(firstWorld()).world(0)
    step(w,400)
    const bed=w.terrain.height(x+2,z+2)
    cut(w,0,0,4,sealed)
    step(w,2)
    if(!sealed){
      assert.ok(w.water(x+2,z+2)<bed-10)
      assert.ok(volume(w)>0&&volume(w)<4)
    }
    step(w,118)
    balance(w)
    assert.ok(w.water(x+2,z+2)>bed)
    if(sealed)assert.equal(volume(w),0)
    else assert.ok(w.p.caves.every(c=>c[3]>=bed))
  }
})

test('a severed tributary drains downstream and fills the cut across worker lanes and reload',async t=>{
  const state=firstWorld(),a=new Game(state).world(0)
  step(a,500)
  cut(a,3,5,8)
  a.snapshot()
  const variants=[1,3].map(n=>{
    const w=new Game(structuredClone(state)).world(0)
    w.solver=waterJobs(w,n,false)
    t.after(()=>w.solver.close())
    return w
  })
  let previous=0
  for(let n=0;n<12;n++){
    // Start full, change the gate mid-batch, then breach while a pump
    // runs. Arrival after release would change both spill and wave height.
    for(const w of [a,...variants]){
      const d=w.p.hydro
      if(n===0){d.gate=1;d.gateTime=1.2}
      if(n===2){d.pump=0;w.pumpEpoch=1}
      if(n===4){d.repair=51;d.breachWidth=70}
    }
    step(a,8)
    for(const w of variants)step(w,8)
    for(const w of variants){
      await w.solver?.idle()
      if(w.solver)assert.deepEqual(w.p.caves,a.p.caves)
      else{
        // Rebuilding a compact pressure volume can change summation
        // order. Compare every head, including transitions to dry.
        assert.equal(w.p.caves.length,a.p.caves.length)
        w.p.caves.forEach((row,i)=>assert.ok(Math.abs(row[3]-a.p.caves[i][3])<1e-9))
      }
      assert.deepEqual(w.streams.save(),a.streams.save())
      assert.deepEqual(w.p.hydro,a.p.hydro)
    }
    if(n===3){
      a.snapshot()
      assert.ok(a.p.streams.drains?.length&&validStreams(a.p.streams))
      variants.push(new Game(structuredClone(state)).world(0))
    }
    balance(a)
    assert.ok(volume(a)>previous)
    previous=volume(a)
  }
  assert.ok(a.water(x+24,z)>a.terrain.height(x+24,z))
  assert.ok(a.water(x-40,z)<a.terrain.height(x-40,z))
  assert.ok(a.water(x+2,z+2)>50&&a.water(x+2,z+2)<65)
})

test('a viewer receives bounded real depths after a cut, drain, travel and reconnect',()=>{
  const w=new Game(firstWorld()).world(0)
  step(w,300)
  assert.ok(w.dig(x,z,35,24))
  const mirror=mountainFlow((a,b)=>w.terrain.height(a,b),()=>0,undefined,undefined,true)
  let send=tributaryLink(),tick=0
  function sync(origin){
    const f={tick:tick+=4}
    send(f,w.streams,origin)
    if(f.tributaries){
      assert.ok(JSON.stringify(f.tributaries).length<=waterBudget)
      mirror.view(f.tributaries)
    }
  }
  sync({x,z})
  assert.ok(Math.abs(mirror.sample(x,z)-w.streams.sample(x,z))<.001)
  assert.ok(mirror.sample(x,z)<72)
  step(w,24);sync({x,z})
  assert.ok(Math.abs(mirror.sample(x,z)-w.streams.sample(x,z))<.001)
  sync({x:0,z:100})
  assert.equal(mirror.sample(x,z),-1000)
  send=tributaryLink()
  sync({x,z})
  assert.ok(Math.abs(mirror.sample(x,z)-w.streams.sample(x,z))<.001)
})
