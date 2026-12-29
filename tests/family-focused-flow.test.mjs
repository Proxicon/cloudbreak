import test from 'node:test'
import assert from 'node:assert/strict'
import {basin,cell} from '../src/flow.ts'
import {Game,firstWorld} from '../dist-server/index.mjs'

function stored(flow){
  let volume=0
  for(const d of flow.wet.values()){
    assert.ok(d>=0)
    volume+=16*d
  }
  return volume
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`)

test('both sides of a focused edge trade water and the next cell waits for a moving pilot',()=>{
  // The 64 m tile covering +300 m ends at +316 m. ±4 m beyond the
  // last selected cell is still a real, finite recipient or donor.
  for(const sign of [1,-1]){
    const x=sign===1?316:-320,z=88
    const k=n=>cell(x+4*n*sign,z)
    const bed=(u,v)=>v===z&&(u-x)*sign>=0&&(u-x)*sign<=16?0:9
    for(const start of [0,1]){
      const flow=basin(bed,()=>false)
      flow.restore({version:1,ticks:0,cells:[k(start),4],sources:[]})
      const spills=[]
      for(let n=0;n<12;n++){
        flow.step(spills,n/10,64,[[0,z],[0,z]])
        close(stored(flow),64)
        assert.equal(flow.depthAt(k(2)),undefined)
      }
      assert.ok(flow.depthAt(k(0))>1&&flow.depthAt(k(1))>1)
      assert.ok(spills.length>0)
      flow.step([],1.2,64,[[x,z]])
      assert.ok(flow.depthAt(k(2))>0)
      close(stored(flow),64)
      assert.equal(flow.supplied,0)
    }
  }
})

test('overlapping pilots preserve journal order, spill budgets and the native plan through fresh cuts and reload',()=>{
  let opened=false
  const bed=(x,z)=>z>=-412&&z<=-12&&x>=-1200&&x<=(opened?-784:-800)?((x-z)%17)/20:12
  const source=(x,z)=>x===-1204&&z>=-276&&z<=-236
  const floor=(x,z)=>source(x,z)?-2:bed(x,z)
  const kernel=new Game(firstWorld()).world(0).flow.kernel
  const ref=basin(floor,source),fast=basin(floor,source,undefined,kernel)
  const focus=[[-1040,-220],[-960,-208],[-1040,-220]]
  const cells=[],sources=[]
  for(let z=-236;z>=-276;z-=4)sources.push(cell(-1204,z))
  // Allocate in three passes so slot, journal and spatial orders differ.
  for(let pass=0;pass<3;pass++)for(let n=pass;n<10000;n+=3)
    cells.push(cell(-1200+4*(n%100),-412+4*Math.floor(n/100)),n%13*.4)
  for(const b of [ref,fast])b.restore({version:1,ticks:0,cells,sources})
  for(let n=0;n<17;n++){
    if(n===3)opened=true
    for(const b of [ref,fast]){
      if(n===3)b.breach(-800,-208,18)
      if(n===5)b.push(-1204,-256,0,.04)
      if(n===7)b.exchange(-1000,-152,-2.125)
      if(n===9)b.restore(b.snapshot())
      if(n===12)b.syncSources([...b.sourceKeys()].reverse())
    }
    const a=[],b=[],limit=[1280,0,13][n%3]
    ref.step(a,n/10,limit)
    fast.step(b,n/10,limit,n%4===0?undefined:focus)
    assert.deepEqual(b,a)
    assert.deepEqual(fast.packet(),ref.packet())
    assert.equal(fast.supplied,ref.supplied)
  }
  assert.ok(fast.depthAt(cell(-796,-208))>0)
})

test('focused ocean passes preserve every debit while the tide wets a newly exposed dry reach',()=>{
  const bed=(x,z)=>x>=2400&&x<=2412&&z>=3420&&z<=3560?-3:12
  const swell=(x,z,t)=>.1*Math.sin(x+t)
  const ref=basin(bed,undefined,swell),fast=basin(bed,undefined,swell)
  const cells=[],sources=[]
  for(let x=2412;x>=2400;x-=4){
    sources.push(cell(x,3560))
    for(let z=3556;z>=3500;z-=4)cells.push(cell(x,z),.85)
  }
  for(const b of [ref,fast])b.restore({version:1,ticks:0,cells,sources})
  const start=stored(fast)
  for(let n=0;n<90;n++){
    const a=[],b=[]
    ref.step(a,.1*n,32)
    fast.step(b,.1*n,32,[[2400,3530],[2412,3480]])
    assert.deepEqual(b,a)
    assert.deepEqual(fast.packet(),ref.packet())
    const {inflow,outflow}=fast.snapshot()
    close(stored(fast),start+inflow-outflow)
    close(fast.supplied*16,inflow-outflow)
  }
  assert.ok(fast.depthAt(cell(2404,3472))>.05)
})

test('bounded tidal pressure cannot skip a paused reach or draw from a distant ocean mouth',()=>{
  const z=4100,seen=new Set()
  const flow=basin((u,v)=>v===z?-3:14,undefined,(x,v)=>{if(v===z)seen.add(x);return 0})
  const cells=[]
  for(let x=4;x<=1196;x+=4)cells.push(cell(x,z),.5)
  flow.restore({version:1,ticks:10,cells,sources:[cell(0,z),cell(1200,z)]})
  const start=stored(flow)
  for(let i=0;i<6;i++)flow.step([],undefined,0,[[0,z]])
  assert.deepEqual([...seen],[0])
  assert.ok(flow.depthAt(cell(320,z))>.5)
  for(let x=324;x<=1196;x+=4)assert.equal(flow.depthAt(cell(x,z)),.5)
  close(stored(flow),start+16*flow.supplied)
  flow.step([],undefined,0,[])
  assert.ok(seen.has(1200))
  assert.ok(flow.depthAt(cell(1196,z))>.5)
  close(stored(flow),start+16*flow.supplied)
})

test('a focused pulse wakes a resting basin and resumes across its edge exactly like a fresh solver',()=>{
  const bed=(x,z)=>Math.abs(x)<=800&&z>=0&&z<48?0:9
  const kernel=new Game(firstWorld()).world(0).flow.kernel
  const flow=basin(bed,()=>false,undefined,kernel)
  const cells=[]
  for(let x=-800;x<=800;x+=4)for(let z=0;z<48;z+=4)cells.push(cell(x,z),1)
  flow.restore({version:1,ticks:0,cells,sources:[]})
  for(let i=0;i<4;i++)flow.step()
  const before=stored(flow)
  assert.equal(flow.exchange(316,20,-16),-16)
  flow.step([],undefined,32,[[0,20]])
  assert.ok(flow.depthAt(cell(320,20))>1)
  assert.equal(flow.depthAt(cell(324,20)),1)
  const fresh=basin(bed,()=>false)
  fresh.restore(flow.snapshot())
  for(let i=0;i<6;i++){
    flow.step()
    fresh.step()
    assert.deepEqual(flow.packet(),fresh.packet())
    close(stored(flow),before+16)
  }
  assert.ok(flow.depthAt(cell(324,20))>1)
})
