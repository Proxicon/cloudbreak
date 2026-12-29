import assert from 'node:assert/strict'
import {test} from 'node:test'
import {packCaves,unpackCaves,wireCaves} from '../server/cave-runs.mjs'
import {surfaceLink,waterBudget,waterStream} from '../server/water-link.mjs'
import {caveColumns,expandColumns} from '../src/crew-caves.js'
import {fleetLink,receiveFleet} from '../src/crew-fleet.js'
import {receiveWater} from '../src/crew-water.js'
import {cell} from '../src/flow.ts'

test('fleet updates keep earlier poses, changed cargo, seat epochs and planet membership',()=>{
  const send=fleetLink(),other=fleetLink()
  const ship={id:'a',epoch:0,items:[],task:{tick:20}},boat={id:'b',x:4}
  const packet=(fleet=[ship,boat],reset=false,link=send)=>{
    const frame={planet:0,fleet}
    link(frame,reset)
    return JSON.parse(JSON.stringify(frame))
  }
  const initial=packet()
  assert.deepEqual(initial.fleet,[ship,boat])
  const idle=packet()
  assert.deepEqual(idle,{planet:0})
  assert(receiveFleet(idle,initial))
  assert.equal(idle.fleet,initial.fleet)
  ship.items.push(1);ship.epoch++;delete ship.task
  const changed=packet()
  assert.deepEqual(changed.fleetChanges,[0,ship])
  assert(!receiveFleet(changed,{planet:1,fleet:[ship,boat]}))
  assert(!receiveFleet(changed,{planet:0,fleet:[boat,ship]}))
  assert(receiveFleet(changed,idle))
  assert.deepEqual(changed.fleet,[ship,boat])
  assert.deepEqual(idle.fleet[0].items,[])
  assert.equal(idle.fleet[0].task.tick,20)
  assert.deepEqual(packet(undefined,false,other).fleet,[ship,boat])
  assert.deepEqual(packet(undefined,true).fleet,[ship,boat])
  assert.deepEqual(packet([boat,ship]).fleet,[boat,ship])
  assert.deepEqual(packet([boat]).fleet,[boat])
})

test('column encoding preserves cave order, negative coordinates and exact pressure',()=>{
  const rows=Array.from({length:12000},(_,i)=>[Math.floor(i/7)-600,i%7-8,17-i%2,i%3===0?-10000:1.23456789012345])
  rows.push([11,-2,-40,6],[11,-1,-40,6])
  const runs=packCaves(rows)
  const wire=JSON.stringify(caveColumns(runs))
  assert(wire.length<JSON.stringify(runs).length)
  assert.deepEqual(unpackCaves(expandColumns(JSON.parse(wire))),rows)
  assert.deepEqual(wireCaves(rows).caveColumns,caveColumns(runs))
  assert.deepEqual(wireCaves(rows,127).caveColumns,caveColumns(packCaves(rows,127)))
  const distinct=rows.map((c,i)=>[...c.slice(0,3),i])
  assert.deepEqual(wireCaves(distinct),{caveRuns:packCaves(distinct)})
  assert.equal(caveColumns(packCaves(rows.map((c,i)=>[...c.slice(0,3),i]))),null)
})

test('large pressure transfers fit the packed runs without reserving five doubles per cell',()=>{
  const rows=Array.from({length:262144},(_,i)=>[i>>8,i&255,0,-10000])
  const packed=packCaves(rows,0,true)
  assert.equal(packed.buffer.byteLength,1024*5*8)
  assert.deepEqual([...packed],packCaves(rows))
})

test('surface changes accumulate from last sent depth and preserve wet boundaries and bed edits',()=>{
  const a=cell(0,0),b=cell(40,40),c=cell(1100,50)
  let cells=[a,.0029,b,2,c,5]
  const land={p:{changes:[]},flow:{nearby:()=>({cells,ticks:10})},spills:[a,b,1,1,c,c+1,1,1]}
  const send=surfaceLink(),other=surfaceLink()
  const update=(tick,link=send)=>{
    const f={tick};link(f,land,{x:0,z:0});return f
  }
  const first=update(0)
  assert.deepEqual(first.flood.cells,cells)
  assert.deepEqual(first.spills,[a,b,1,1])
  land.spills=[]
  cells=[a,.0031,b,2.0006,c,5]
  const wet=update(40)
  assert.deepEqual(wet.spills,[])
  assert.deepEqual(wet.flood.cells,[a,.0031])
  assert.deepEqual(update(40,other).flood.cells,cells)
  cells[3]=2.0012
  assert.deepEqual(update(80).flood.cells,[b,2.0012])
  assert.deepEqual(update(120),{tick:120})
  land.p.changes.push({x:40,z:40,radius:8})
  assert.deepEqual(update(121).flood.cells,[b,2.0012])
  cells[1]=.00012
  assert.deepEqual(update(161).flood.cells,[a,.00012])
  cells[1]=0
  assert.deepEqual(update(201).flood.cells,[a,0])
  cells=[c,5];update(241)
  cells=[a,0,c,5]
  assert.deepEqual(update(281).flood.cells,[a,0])
})

test('a crowded join prioritizes visible water and eventually covers the full patch without resending it',()=>{
  const pilot={x:0,z:0},cells=[]
  for(let i=35939;i>=0;i--)cells.push(cell(i%190*4,Math.floor(i/190)*4),2+i/1e5)
  const land={p:{changes:[]},spills:[],flow:{nearby:()=>({cells,ticks:5})}}
  const send=surfaceLink(),seen=new Map()
  for(let tick=0;tick<400;tick+=2){
    const f={tick}
    send(f,land,pilot,tick===0)
    if(!f.flood)continue
    const a=f.flood.cells
    if(!tick){
      assert(a.includes(cell(0,0)))
      assert(!a.includes(cell(700,700)))
      assert(a.length<=8192)
    }else assert(a.length<=480)
    for(let i=0;i<a.length;i+=2){
      assert(!seen.has(a[i]))
      seen.set(a[i],a[i+1])
    }
  }
  assert.equal(seen.size,cells.length/2)
  for(let i=0;i<cells.length;i+=2)assert.equal(seen.get(cells[i]),cells[i+1])
})

test('busy near water does not starve distant banks on a slow connection',()=>{
  const cells=[]
  for(let i=0;i<1200;i++)cells.push(cell(i%40*4,Math.floor(i/40)*4),1)
  const far=cell(1400,0)
  cells.push(far,1)
  const land={p:{changes:[]},spills:[],flow:{nearby:()=>({cells,ticks:1})}}
  const send=surfaceLink()
  for(let tick=0;tick<600;tick+=40){
    for(let i=1;i<2400;i+=2)cells[i]++
    const f={tick}
    send(f,land,{x:0,z:0})
    if(f.flood.cells.includes(far))return
  }
  assert.fail('A busy foreground starved the outer bank')
})

test('descent interleaves small nearby patches with atomic cave updates and clears partial data on reset',()=>{
  const pilot={x:0,y:150,z:0}
  const caves=Array.from({length:12000},(_,i)=>[0,0,0,i%2+.2])
  const knownHeads=new Uint8Array(caves.length).fill(1)
  const cells=[]
  for(let i=2999;i>=0;i--)cells.push(cell(i%250*4,Math.floor(i/250)*4),i+.245)
  const land={p:{changes:[],caves},wetRevision:1,knownHeads,spills:[],flow:{nearby:()=>({cells,ticks:5})}}
  const send=waterStream(),read=receiveWater(),seen=new Map()
  let layout,parts=0,surfaces=0,at=0
  for(;at<100&&!layout;at++){
    const f={tick:at}
    send(f,land,pilot,false)
    if(f.flood){
      const values=f.flood.cells
      if(!surfaces)assert(values.includes(cell(0,0)))
      assert(values.length<=480)
      for(let i=0;i<values.length;i+=2)seen.set(values[i],values[i+1])
      surfaces++
    }
    if(f.waterPart){
      assert(f.waterPart.length<=waterBudget)
      parts++
    }
    read(f,pilot)
    if(!f.waterEnd)assert(!f.waterRuns&&!f.waterHeads)
    else{
      layout=f.waterRuns
      assert.deepEqual(f.waterHeads,[.2,1.2])
    }
  }
  assert(parts>2&&surfaces>2)
  assert.equal(seen.size,3000)
  assert.equal(layout.length,caves.length*3)
  for(let j=0;j<caves.length;j++)assert.deepEqual(layout.slice(j*3,j*3+3),[j,1,j%2])
  land.wetRevision++
  for(const row of caves)row[3]+=2
  const levels={tick:at+10}
  send(levels,land,pilot,false)
  assert.deepEqual(levels.waterHeads,[2.2,3.2])
  assert.equal(levels.waterRuns,undefined)
  for(const clear of [{map:{}},{altitude:8000}]){
    read({waterPart:'incomplete'},pilot)
    read(clear,{y:clear.altitude??0})
    const end={waterPart:'{"waterHeads":[4]}',waterEnd:true}
    read(end,pilot)
    assert.deepEqual(end.waterHeads,[4])
  }
})

test('a held cut transmits changed poses without losing cargo or deleted fields',()=>{
  const send=fleetLink(),ship={id:'K',epoch:1,x:555,items:[],task:{tick:345}}
  function packet(reset=false){
    const f={planet:0,cutters:[{id:'K'}],fleet:[ship]}
    send(f,reset)
    return JSON.parse(JSON.stringify(f))
  }
  const initial=packet()
  ship.x++;ship.items.push('ore')
  const delta=packet()
  assert.deepEqual(delta.fleetPatches,[0,'K',{x:556,items:['ore']}])
  assert(!receiveFleet(delta,{planet:0,fleet:[{id:'other'}]}))
  assert(receiveFleet(delta,initial))
  assert.deepEqual(initial.fleet[0].items,[])
  assert.deepEqual(delta.fleet,[ship])
  ship.epoch++;delete ship.task
  const removed=packet()
  assert(receiveFleet(removed,delta))
  assert.deepEqual(removed.fleet,[ship])
  assert.deepEqual(packet(true).fleet,[ship])
})
