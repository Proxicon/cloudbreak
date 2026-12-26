import test from 'node:test'
import assert from 'node:assert/strict'
import {basin,cell} from '../src/flow.ts'
import {distributor,pressureSurface,pressureIndex} from '../server/pressure-pool.mjs'

const lanes=n=>Array.from({length:n},()=>({ids:[]}))

test('pressure lanes sample one inland basin key per column, including negative half cells',()=>{
  const send=distributor(lanes(2))
  const rows=[[-2,0,-3,1],[-2,1,-3,1],[2303,0,2111,1],[2304,0,2111,1]]
  const {surfaceKeys,owners}=send(rows)
  const first=owners.get(-2*160001-3),last=owners.get(2303*160001+2111)
  assert.notEqual(first,last)
  assert.deepEqual(surfaceKeys[first],[cell(-4,-8)])
  assert.deepEqual(surfaceKeys[last],[cell(9216,8448)])
  const reads=[]
  const flow={ticks:3,depthAt(k){reads.push(k);return 1.25}}
  for(const keys of surfaceKeys){
    const packet=pressureSurface(flow,keys)
    assert.deepEqual([...packet.cells],[keys[0],1.25])
    assert.equal(packet.cells.buffer.byteLength,16)
  }
  assert.deepEqual(reads.sort(),[cell(-4,-8),cell(9216,8448)].sort())
  assert.deepEqual(distributor(lanes(2),false)(rows).surfaceKeys,[[],[]])
})

test('a growing tunnel and a bridge update only the current owners’ samples',()=>{
  const send=distributor(lanes(2))
  const rows=[[-2,0,0,1],[1,0,0,1]]
  send(rows)
  rows.push([-2,1,0,1],[-1,0,0,1])
  const before=send(rows)
  assert.deepEqual(before.surfaceKeys,[[cell(-6,2),cell(-2,2)],[cell(6,2)]])
  rows.push([0,0,0,1])
  const after=send(rows)
  assert.deepEqual(after.surfaceKeys,[[cell(-6,2),cell(-2,2),cell(2,2),cell(6,2)],[]])
  assert.deepEqual(send(rows).updates.map(u=>u.reset),[false,false])
})

test('a sparse pressure mirror follows the initial flood, edits, depletion and refill exactly',()=>{
  let bed=-5
  const flow=basin(()=>bed),mirror=basin(()=>bed)
  const x=-22,z=4006,k=cell(x,z),other=cell(x+4,z)
  const {surfaceKeys:[keys]}=distributor(lanes(1))([[-6,0,1001,1],[-5,0,1001,1]])
  assert.equal(pressureSurface(flow,keys),undefined)
  assert.equal(mirror.waterline(x,z),.6)
  flow.restore({version:1,ticks:3,sources:[],cells:[cell(0,0),2,other,3.125]})
  function sync(){
    const packet=pressureSurface(flow,keys)
    mirror.receive(structuredClone(packet,{transfer:[packet.cells.buffer]}))
    assert.equal(mirror.ticks,flow.ticks)
    for(const u of [x,x+4]){
      assert.equal(mirror.depthAt(cell(u,z)),flow.depthAt(cell(u,z)))
      assert.equal(mirror.waterline(u,z),flow.waterline(u,z))
      assert.equal(mirror.levelAt(u,z),flow.levelAt(u,z))
    }
    assert.equal(mirror.depthAt(cell(0,0)),undefined)
  }
  sync()
  // A newly reached cell precedes the existing one in lane order.
  flow.receive({ticks:4,inflow:0,outflow:0,cells:new Float64Array([k,2.25])})
  sync()
  bed=-8
  for(const surface of [flow,mirror])surface.breach(x,z,10,[k,5.6,other,5.6])
  sync()
  assert.equal(mirror.waterline(x,z),-5.75)
  assert.equal(flow.exchange(x,z,80),36)
  sync()
  assert.equal(mirror.waterline(x,z),-8)
  assert.equal(mirror.exchange(x,z,80),0)
  assert.equal(flow.exchange(x,z,-8),-8)
  sync()
  assert.equal(mirror.exchange(x,z,16),flow.exchange(x,z,16))
})

test('incremental pressure samples follow dry columns, new wet cells and reassignment',()=>{
  const index=pressureIndex(),flow=basin(()=>-10)
  const a=cell(0,0),b=cell(4,0),c=cell(-4,0),keys=[a,b]
  flow.restore({version:1,ticks:0,cells:[b,2,c,5],sources:[]})
  const read=columns=>new Map(Array.from(index(flow,columns)?.cells??[]).reduce((pairs,v,i)=>{
    if(i%2)pairs.at(-1).push(v)
    else pairs.push([v])
    return pairs
  },[]))
  assert.deepEqual(read(keys),new Map([[b,2]]))
  assert.equal(flow.exchange(0,0,-4),-4)
  keys.push(c)
  assert.deepEqual(read(keys),new Map([[a,.25],[b,2],[c,5]]))
  flow.exchange(4,0,32)
  assert.equal(read(keys).get(b),0)
  flow.exchange(4,0,-8)
  const next=[b]
  assert.deepEqual(read(next),new Map([[b,.5]]))
  const d=cell(0,4)
  next.push(d)
  flow.exchange(0,4,-12)
  assert.deepEqual([...index(flow,next).cells],[b,.5,d,.75])
})
