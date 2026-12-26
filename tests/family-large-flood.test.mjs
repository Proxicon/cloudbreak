import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {basin,cell} from '../src/flow.ts'

// Same arithmetic and order as the old solver, including across edits.
// The cold wet prefix puts the ocean mouths far from the first slot.
function mixed(){
  let breached=false
  const water=basin((x,z)=>{
    if(x>=1200&&x<1600&&z>=-800&&z<0)return -2+((x+z)/4%13)/32
    if(x>=2200&&x<2300&&z>=4040&&z<4220)return z===4120&&!breached?3:-2
    return 12
  },undefined,(x,z,t)=>((x+z+Math.round(10*t))%9)/64)
  const cells=[],sources=[]
  for(let z=-800;z<0;z+=4)for(let x=1200;x<1600;x+=4){
    const k=cell(x,z)
    cells.push(k,k%11===0?0:k%17===0?.000003:1+(k%5)/8)
  }
  for(let x=2200;x<2300;x+=4){
    sources.push(cell(x,4040))
    for(let z=4044;z<4120;z+=4)cells.push(cell(x,z),.25+(x%7)/32)
  }
  water.restore({version:1,ticks:450,inflow:17,outflow:5,cells,sources})
  return {water,breach(){breached=true;water.breach(2250,4120,54)}}
}

test('ordered inland, coastal and cave transfers match the pre-optimization solver',()=>{
  const {water,breach}=mixed()
  const hash=createHash('sha256')
  for(let i=0;i<12;i++){
    if(i===3)breach()
    if(i===5)water.exchange(1352,-376,2.5)
    if(i===6)water.exchange(1364,-380,-3)
    if(i===7)water.push(1260,-400,0,.07)
    if(i===9)water.restore(water.snapshot())
    const spills=[]
    water.step(spills,i/10)
    const p=water.packet()
    hash.update(Float64Array.of(p.ticks,p.inflow,p.outflow,water.supplied))
    hash.update(p.cells).update(Float64Array.from(p.sources)).update(Float64Array.from(spills))
  }
  // Float64 bytes from 59bf7dd for this fixed synthetic sequence.
  assert.equal(hash.digest('hex'),'6d9c0e660b9e0366e0cb50b4267d7e66152269582318bf913f2556c24eefdf84')
})

test('a visual spill limit preserves the exact prefix, depth, budget and next tick',()=>{
  const a=mixed(),b=mixed()
  for(const limit of [1280,0,7,undefined]){
    const all=[],first=[]
    a.water.step(all)
    b.water.step(first,undefined,limit)
    if(limit===1280)assert(all.length>limit)
    assert.deepEqual(first,all.slice(0,limit))
    assert.deepEqual(b.water.packet(),a.water.packet())
    assert.equal(b.water.supplied,a.water.supplied)
  }
})

test('a settled interior resumes after surface and cave changes just like a fresh reload',()=>{
  for(const change of ['cut','drain','discharge','wake','mirror']){
    let cut=false
    const bed=(x,z)=>Math.abs(x)>64||Math.abs(z)>64?8:cut&&!x&&!z?-2:0
    const pool=basin(bed,()=>false),cells=[]
    for(let x=-64;x<=64;x+=4)for(let z=-64;z<=64;z+=4)cells.push(cell(x,z),1)
    pool.restore({version:1,ticks:0,cells,sources:[]})
    pool.step();pool.step()
    if(change==='cut'){cut=true;pool.breach(0,0,4)}
    if(change==='drain')pool.exchange(0,0,4)
    if(change==='discharge')pool.exchange(0,0,-4)
    if(change==='wake')pool.push(0,0,0,.1)
    if(change==='mirror')pool.receive({ticks:2,inflow:0,outflow:0,cells:Float64Array.of(cell(0,0),.5)})
    const replay=basin(bed,()=>false)
    replay.restore(pool.snapshot())
    const start=pool.depthAt(cell(0,0))
    for(let i=0;i<8;i++){
      pool.step();replay.step()
      assert.deepEqual(pool.packet(),replay.packet(),change)
    }
    assert.notEqual(pool.depthAt(cell(0,0)),start,change)
  }
})

test('worker mirrors accept shifted ordinals, new cells, subset packets and a later restore',()=>{
  const a=mixed().water,b=mixed().water
  const first=a.mirrorPacket()
  assert.equal(first.sources,undefined)
  const complete=a.packet()
  assert(complete.sources.length)
  assert.deepEqual(complete.cells,first.cells)
  b.receive(first)
  assert.deepEqual(b.packet(),complete)
  a.step()
  const next=a.mirrorPacket(first.cells)
  assert.equal(next.cells,first.cells)
  b.receive(next)
  assert.deepEqual(b.snapshot(),a.snapshot())
  const fresh=cell(1772,-400)
  b.exchange(1772,-400,-16)
  a.exchange(1776,-400,-8)
  const grown=a.mirrorPacket(first.cells)
  assert.notEqual(grown.cells,first.cells)
  assert.equal(grown.cells.buffer,first.cells.buffer)
  assert.equal(grown.cells.length,first.cells.length+2)
  b.receive(grown)
  assert.equal(b.depthAt(fresh),1)
  assert.equal(b.depthAt(cell(1776,-400)),.5)
  const x=cell(1220,-560),y=cell(1540,-760)
  for(const pairs of [[y,1,x,2],[x,3,y,4],[y,0],[fresh,0,y,3,x,7]]){
    b.receive({...next,cells:Float64Array.from(pairs)})
    for(let j=0;j<pairs.length;j+=2)assert.equal(b.depthAt(pairs[j]),pairs[j+1])
  }
  b.restore(a.snapshot())
  b.receive(grown)
  assert.deepEqual(b.packet(),a.packet())
})

test('pilot bounds follow appends, current depth, exact edges and replacement saves',()=>{
  const flow=basin(()=>-4,()=>false)
  const cells=[]
  for(let i=0;i<2351;i++)cells.push(cell(4000+4*(i%200),-6000+4*Math.floor(i/200)),i/4096)
  cells.push(cell(-1600,0),1,cell(0,1600),2,cell(1596,-1596),3)
  flow.restore({version:1,ticks:5,cells,sources:[]})
  assert.deepEqual(flow.nearby(0,0).cells,[cell(1596,-1596),3])
  assert.equal(flow.nearby(-1,0).cells[0],cell(-1600,0))
  const view=flow.nearby(4300,-6000)
  assert.deepEqual(view.cells,cells.slice(0,2351*2))
  flow.exchange(0,0,-8)
  flow.exchange(1596,-1596,32)
  assert.deepEqual(flow.nearby(0,0).cells,[cell(1596,-1596),1,cell(0,0),.5])
  flow.restore({version:1,ticks:7,cells:[cell(0,0),4],sources:[]})
  assert.deepEqual(flow.nearby(0,0).cells,[cell(0,0),4])
  assert.deepEqual(flow.nearby(4300,-6000).cells,[])
})
