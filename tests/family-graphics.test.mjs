import {test} from 'node:test'
import assert from 'node:assert/strict'
import {graphicsChoice,familyGraphics} from '../src/crew-graphics.js'
import {terrainStream,horizonIndices} from '../src/terrain-stream.ts'

test('all four family presets select independent detail, foliage and pixel budgets',()=>{
  const names=['low','balanced','high','ultra']
  const tiers=names.map(name=>familyGraphics(name,1280*720,2))
  assert.deepEqual(tiers.map(t=>t.detail),[0,1,2,3])
  assert.deepEqual(tiers.map(t=>t.world),['low','balanced','high','high'])
  assert.deepEqual(tiers.map(t=>t.low),[true,false,false,false])
  assert.deepEqual(tiers.map(t=>t.shadowSide),[0,1536,2048,2560])
  assert.ok(tiers[3].foliage>tiers[2].foliage&&tiers[2].foliage>tiers[1].foliage)
  assert.ok(tiers[3].density>tiers[2].density&&tiers[2].density>tiers[1].density)
  assert.ok(familyGraphics('ultra',9000000,2).density**2*9000000<=4700001)
  assert.equal(graphicsChoice('bad'),'balanced')
  assert.equal(graphicsChoice(null,'high'),'high')
  assert.equal(graphicsChoice('low','ultra'),'low')
})

function streamFixture(count){
  const stream=terrainStream(count),wanted=new Map(),loaded=new Map(),redraw=new Set(),sent=[]
  function tile(x,z,step=4){wanted.set(x+','+z,{cx:x,cz:z,step})}
  const fill=()=>stream.fill(wanted,loaded,redraw,64,64,{x:0,z:-1},job=>sent.push(job))
  const reply=job=>stream.receive(job.cx+','+job.cz,job)
  const drain=()=>stream.drain(wanted,redraw,m=>loaded.set(m.cx+','+m.cz,m))
  return {stream,wanted,loaded,redraw,sent,tile,fill,reply,drain}
}

test('flight prioritises local and forward terrain, with bounded dispatch and installation',()=>{
  const {stream,sent,loaded,tile,fill,reply,drain}=streamFixture(4)
  for(const z of [2,1,0,-1,-2,-3])tile(0,z)
  fill();fill()
  assert.equal(sent.length,4)
  assert.deepEqual(sent.slice(0,2).map(m=>m.cz),[0,-1])
  sent.forEach(reply)
  drain()
  assert.ok(loaded.size>=1&&loaded.size<=3)
  for(let i=0;i<3;i++)drain()
  assert.equal(stream.pending,0)
  fill()
  assert.equal(sent.length,6)
})

test('a local edit rejects just the affected terrain, before or after the worker reply',()=>{
  const {stream,sent,loaded,redraw,tile,fill,reply,drain}=streamFixture(3)
  tile(0,0);tile(0,-1);tile(0,1)
  fill()
  stream.invalidate('0,0')
  sent.forEach(reply)
  stream.invalidate('0,1')
  drain()
  assert.deepEqual([...loaded.keys()],['0,-1'])
  redraw.add('0,-1')
  fill()
  assert.equal(stream.pending,3)
  sent.slice(3).forEach(reply)
  for(let i=0;i<3;i++)drain()
  assert.equal(loaded.size,3)
  assert.equal(redraw.size,0)
  assert.notEqual(loaded.get('0,0').generation,sent[0].generation)
})

test('obsolete LOD and previous-planet results cannot clear fresh edits',()=>{
  const {stream,sent,loaded,redraw,tile,fill,reply,drain}=streamFixture(1)
  tile(0,0,16);redraw.add('0,0')
  fill()
  tile(0,0,4)
  reply(sent[0]);drain()
  assert.equal(redraw.size,1)
  fill()
  stream.reset()
  fill()
  reply(sent[1]);drain()
  assert.equal(loaded.size,0)
  reply(sent[2]);drain()
  assert.equal(loaded.get('0,0').step,4)
  assert.equal(redraw.size,0)
})

test('returning to a section before its old reply arrives requests the new snapshot',()=>{
  const {stream,sent,loaded,wanted,tile,fill,reply,drain}=streamFixture(1)
  tile(0,0);fill()
  wanted.clear();stream.retarget(wanted)
  tile(0,0);stream.retarget(wanted)
  reply(sent[0]);drain()
  assert.equal(loaded.size,0)
  fill()
  assert.equal(sent.length,2)
})

test('only complete resident sections replace the coarse horizon across a recenter',()=>{
  const width=192,grid=Uint16Array.from({length:width*width*6},(_,i)=>i%37249)
  const target=grid.slice(),loaded=new Map([['-4,8',1],['-3,8',1],['-1,5',1],['-8,9',1]])
  const count=horizonIndices(grid,target,width,-512,1024,loaded)
  let i=0
  for(let z=0;z<width;z++)for(let x=0;x<width;x++){
    const cx=Math.floor((x-width/2)/4)-4,cz=Math.floor((z-width/2)/4)+8
    if(loaded.has(cx+','+cz))continue
    for(let n=0;n<6;n++)assert.equal(target[i++],grid[(z*width+x)*6+n])
  }
  assert.equal(i,count)
})
