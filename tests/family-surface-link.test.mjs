import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cell} from '../src/flow.ts'
import {surfaceLink} from '../server/water-link.mjs'

function view(){
  const send=surfaceLink(),pilot={x:0,z:0}
  const flow={ticks:1,cells:[],nearby:()=>({cells:flow.cells,ticks:flow.ticks})}
  const changes=[],land={flow,p:{changes},spills:[]}
  function read(tick,fast=false){
    const frame={tick}
    send(frame,land,pilot,false,fast)
    return frame.flood?.cells??[]
  }
  return {flow,pilot,changes,read}
}

test('partial rows forget departed cells, including the sign bit, but keep delivered zero',()=>{
  const {flow,changes,read}=view()
  const a=cell(-128,0),b=cell(-4,0),c=cell(0,0)
  flow.cells=[a,0,b,0,c,.003]
  assert.deepEqual(read(0),[b,0,c,.003,a,0])
  flow.cells=[a,0]
  assert.deepEqual(read(40),[])
  flow.cells=[a,0,b,0,c,.003]
  assert.deepEqual(read(80),[b,0,c,.003])
  changes.push({x:-128,z:0,radius:4})
  assert.deepEqual(read(81),[a,0])
  flow.cells=[a,.0001,b,0,c,.0031]
  assert.deepEqual(read(121),[c,.0031,a,.0001])
})

const close=Array.from({length:240},(_,i)=>cell((i%16-8)*4,((i>>4)-7)*4))

test('a distant bank waiting since tick zero wins a distance tie in journal order',()=>{
  const {flow,read}=view(),far=cell(512,0)
  for(const tick of [0,40,80]){
    const near=close.flatMap(k=>[k,tick+1])
    flow.cells=[far,3,...near]
    assert.deepEqual(read(tick),tick===80?flow.cells.slice(0,480):near)
  }
  assert.deepEqual(read(81),flow.cells.slice(-2))
})

test('after a large move unsent banks lose their age while overlapping baselines survive',()=>{
  const {flow,pilot,read}=view(),far=cell(1152,0)
  flow.cells=[far,1,...close.flatMap(k=>[k,1])]
  read(0)
  pilot.x=768
  const near=close.flatMap(k=>[k+192,2])
  flow.cells.push(...near)
  assert.deepEqual(read(80),near)
  assert.deepEqual(read(81),[far,1])
  assert.deepEqual(read(82),[])
})

test('pending cells own their sampled depth unless the live flow supplies a newer value',()=>{
  for(const mode of ['legacy','fast stub','live']){
    const {flow,read}=view(),far=cell(1200,0),fast=mode!=='legacy'
    flow.cells=[...close.flatMap(k=>[k,1]),far,2]
    if(mode==='live')flow.depthAt=k=>k===far?flow.cells.at(-1):undefined
    const prior=read(0,fast)
    flow.cells[flow.cells.length-1]=0
    assert.deepEqual(read(1,fast),[far,mode==='live'?0:2])
    assert.deepEqual(prior,flow.cells.slice(0,480))
  }
})
