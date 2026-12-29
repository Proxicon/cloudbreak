import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {Worker} from 'node:worker_threads'
import {basin,cell} from '../src/flow.ts'
import {network} from '../src/cave-water.ts'
import {packCaves} from '../server/cave-runs.mjs'
import {distributor,pressureSurface,pressureIndex} from '../server/pressure-pool.mjs'
import {firstWorld} from '../dist-server/index.mjs'

const lanes=n=>Array.from({length:n},()=>({ids:[]}))

test('a focus starting at the rounded surface tile wakes the exchanging cave',()=>{
  const send=distributor(lanes(2))
  const rows=[[15,0,-1,1]] // centre (62, -2), sampled basin cell (64, 0)
  assert.equal(send(rows,[[364,300]]).active,1)
  assert.equal(send(rows,[[428,300]]).active,0)
})

test('focus selects entire connected lanes after growth and a bridge',()=>{
  const send=distributor(lanes(3))
  const rows=Array.from({length:300},(_,x)=>[x,-10,0,-38])
  rows.push([-2,-10,0,-38],[-600,-10,0,-38])
  const near=[[2,2]],end=[[1198,2]],remote=[[-2398,2]]
  assert.equal(send(rows).active,7)
  assert.equal(send(rows,near).active,3)
  assert.equal(send(rows,end).active,1)
  assert.equal(send(rows,[...end,...remote]).active,5)
  assert.equal(send(rows,[[2,3000]]).active,0)
  assert.equal(send(rows,[[Infinity,2]]).active,7)
  // Extend the distant lane to the edge of a new pilot's 300 m radius.
  const pilot=[[-2066,2]]
  assert.equal(send(rows,pilot).active,0)
  for(let x=-599;x<=-592;x++)rows.push([x,-10,0,-38])
  assert.equal(send(rows,pilot).active,4)
  rows.push([-1,-10,0,-38])
  const joined=send(rows,near)
  assert.equal(joined.active,1)
  assert.equal(joined.owners.get(-2*160001),joined.owners.get(299*160001))
  assert.equal(send(rows,remote).active,2,'Old tile owners must not survive a repartition')
  assert.equal(send(rows).active,7)
  assert.equal(distributor(lanes(3),false)(rows,near).active,7,'Only Home supports focus')
})

test('overlapping pressure jobs publish sleeping heads and resume full disjoint exchanges',async t=>{
  const worker=new Worker(new URL('../dist-server/hydrology.mjs',import.meta.url))
  t.after(async()=>{
    if(worker.threadId<0)return
    const exit=once(worker,'exit')
    worker.postMessage(null)
    await exit
  })
  const initial=firstWorld().planets[0]
  worker.postMessage({initial,lanes:2})
  // Deep, sealed galleries cannot borrow from the surface. Compare each
  // with an independent graph ticked exactly when that lane is active.
  const gallery=x=>Array.from({length:10},(_,j)=>[x+j,-100,0,j?-10000:-396])
  const a=gallery(-200),b=gallery(200),rows=structuredClone([...a,...b])
  const graphs=[a,b].map(list=>network(list,{height:()=>10},[]))
  const left=[[-798,2]],right=[[802,2]]
  let step=0
  function job(focus){
    return {focus,cave:true,seconds:++step/10,hour:12,wind:1,gates:[],lockHeight:initial.hydro.lock.height}
  }
  async function advance(jobs,expected){
    const response=once(worker,'message',{signal:AbortSignal.timeout(30000)})
    worker.postMessage({jobs})
    const [{heads,parallel}]=await response
    assert(parallel)
    for(let i=0;i<heads.length;i+=3)
      for(let j=heads[i];j<heads[i]+heads[i+1];j++)rows[j][3]=heads[i+2]
    assert.deepEqual(rows,expected)
    const volume=rows.reduce((sum,c)=>sum+Math.max(0,c[3]+400)*16,0)
    assert(Math.abs(volume-128)<1e-8)
  }
  function run(...centres){
    const jobs=centres.map(focus=>{
      const next=job(focus)
      if(step===1){next.runs=packCaves(rows);next.parts=[]}
      if(focus!==right)graphs[0].tick(()=>-10000,()=>0)
      if(focus!==left)graphs[1].tick(()=>-10000,()=>0)
      return next
    })
    return advance(jobs,[...a,...b])
  }
  await run(left)
  assert(a[1][3]>-400)
  assert.equal(b[1][3],-10000)
  await run(left,right)
  await run(undefined,left)
  await run(right,right)
  assert.deepEqual(a.map(c=>c[3]),b.map(c=>c[3]))
  await run(undefined,undefined)
  // Focus stays at the left end. Once the new passage joins these lanes
  // the far end must advance too, even 1.6 km away across the bridge.
  const bridge=Array.from({length:390},(_,i)=>[i-190,-100,0,-10000])
  rows.push(...structuredClone(bridge))
  const request={...job(left),runs:packCaves(bridge)}
  const joined=[...a,...b,...bridge]
  network(joined,{height:()=>10},[]).tick(()=>-10000,()=>0)
  await advance([request],joined)
})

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
