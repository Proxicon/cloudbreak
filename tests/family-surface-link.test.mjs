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

test('a fresh breach gets every water step while a full bank and the pilot keep moving',()=>{
  const send=surfaceLink(),pilot={x:0,z:0},depths=new Map(),seen=new Set()
  const pilotCell=cell(0,0),target=cell(164,0),edge=cell(176,12)
  const flow={ticks:0,depthAt:k=>depths.get(k),nearby:()=>({cells:[...depths].flat(),ticks:flow.ticks})}
  const changes=[],land={flow,p:{changes},spills:[target,target+1,1,1]}
  // Keep a large queue ahead of the target. A new wet cell can appear
  // after the full scan, then become dry again before the next scan.
  for(let i=0;i<5000;i++)depths.set(cell(320+i%100*4,(i/100|0)*4),1)
  for(let tick=0;tick<=200;tick+=2){
    const f={tick}
    flow.ticks=tick/2
    if(tick===2)changes.push({x:164,z:0,radius:15})
    if(tick===6)changes.push({x:-60,z:0,radius:10,drift:true},{x:900,z:10,radius:30})
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)depths.set(cell(i*4,j*4),1+tick)
    if(tick>=4)for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)depths.set(cell(164+i*4,j*4),tick===12?0:tick/100)
    send(f,land,pilot,tick===0,true)
    const cells=f.flood.cells,arrived=new Map()
    if(tick)assert(cells.length<=(f.spills?.length?370:480))
    for(let i=0;i<cells.length;i+=2){
      assert(!arrived.has(cells[i]))
      arrived.set(cells[i],cells[i+1]);seen.add(cells[i])
    }
    assert.equal(arrived.get(pilotCell),depths.get(pilotCell))
    if(tick>=4){
      assert.equal(arrived.get(target),depths.get(target))
      assert.equal(arrived.get(edge),depths.get(edge))
    }
  }
  assert.equal(seen.size,depths.size,'older bank cells must still arrive')
})

test('only a recent nearby cutter hit advances a distant surface between full scans',()=>{
  const target=cell(144,-40)
  function readPair(confirmed,move=0,delay=2){
    const send=surfaceLink(),pilot={x:0,z:0}
    const flow={ticks:0,depthAt:k=>k===target?flow.ticks:undefined,nearby:()=>({cells:[target,flow.ticks],ticks:flow.ticks})}
    const land={flow,p:{changes:[]},spills:[]}
    send({tick:0,confirmed},land,pilot,false,true)
    if(delay>2)send({tick:delay-2},land,pilot,false,true)
    pilot.x=move
    flow.ticks++
    const frame={tick:delay}
    send(frame,land,pilot,false,true)
    return frame.flood?.cells
  }
  const hit={strike:[144,0,-40],contact:true,hitTick:0}
  assert.deepEqual(readPair(hit),[target,1])
  assert.equal(readPair({...hit,contact:false}),undefined)
  assert.equal(readPair({...hit,harvest:{}}),undefined)
  assert.equal(readPair(hit,-400),undefined)
  assert.equal(readPair(hit,0,602),undefined)
})

test('odd-tick admission does not turn regular solver updates into 50/150 ms pairs',()=>{
  const send=surfaceLink(),pilot={x:0,z:0},k=cell(144,0),received=[]
  const flow={ticks:0,depthAt:key=>key===k?flow.ticks:undefined,nearby:()=>({cells:[k,flow.ticks],ticks:flow.ticks})}
  const land={flow,p:{changes:[]},spills:[]}
  for(let tick=1;tick<=22;tick++){
    if(tick===3)land.p.changes.push({x:144,z:0,radius:24})
    flow.ticks=tick>>1
    const f={tick}
    send(f,land,pilot,tick===1,true)
    if(tick>3&&f.flood)received.push(tick)
  }
  assert.deepEqual(received,[4,6,8,10,12,14,16,18,20,22])
})
