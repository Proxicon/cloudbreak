import test from 'node:test'
import assert from 'node:assert/strict'
import {basin,cell} from '../src/flow.ts'

// One open sea mouth selects coastal routing but is separated by high
// ground. The surge must come entirely from the finite upstream trench.
// At the dam use a side cut clear of the prescribed reservoir and river.
for(const [name,x,start,sign] of [
  ['coast to inland',0,3380,-1],
  ['inland to coast',0,3376,1],
  ['downstream beside the dam',820,-2048,1],
  ['upstream beside the dam',820,-2048,-1]
])test('a deep finite breach carries water '+name+' without extra supply',()=>{
  const key=m=>cell(x,start+sign*m)
  const bed=(u,z)=>(u===x&&Math.abs(z-start)<=128)||(u===0&&z===3684)?-36:40
  const cells=[]
  for(let m=-128;m<=0;m+=4)cells.push(key(m),36.6)
  const full=basin(bed),local=basin(bed)
  for(const b of [full,local])b.restore({version:1,ticks:0,cells,sources:[cell(0,3684)]})
  const volume=16*36.6*cells.length/2
  for(let tick=1;tick<=20;tick++){
    const a=[],b=[]
    full.step(a)
    local.step(b,undefined,Infinity,[[x,start],[x,start+sign*32]])
    assert.deepEqual(a,b)
    assert.deepEqual(local.packet(),full.packet())
    let stored=0
    for(const depth of full.wet.values()){
      assert.ok(depth>=0)
      stored+=16*depth
    }
    assert.ok(Math.abs(stored-volume)<1e-7)
    assert.equal(full.supplied,0)
    if(tick===1)assert.equal(full.depthAt(key(64)),undefined)
    if(tick===12)assert.ok(full.depthAt(key(32))>.05,'wet front reaches 32 m within 1.2 s')
    if(tick===16)assert.ok(full.depthAt(key(8))>9,'the first 8 m fill to quarter depth within 1.6 s')
  }
})
