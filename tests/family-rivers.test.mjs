import {test} from 'node:test'
import assert from 'node:assert/strict'
import {network,cellId} from '../src/cave-water.ts'
import {cell} from '../src/flow.ts'
import {Basalt} from '../src/basalt.js'
import {HeadChanges} from '../server/cave-runs.mjs'
import {firstWorld,Game,waterJobs} from '../dist-server/index.mjs'

const dry=-10000
const close=(a,b)=>assert(Math.abs(a-b)<1e-5,`${a} vs ${b}`)
const surface={height:x=>x===2?-3:8}
const rock={height:()=>32,raw:()=>32}
const waterVolume=rows=>rows.reduce((v,[,y,,h])=>v+16*Math.max(0,Math.min(4,h-4*y)),0)
test('a wide Home breach reaches the last shaft without borrowing more inlet water',()=>{
 const rows=[]
 for(let x=0;x<=50;x++)for(let z=-2;z<=2;z++)
  for(let y=-2;y<(z===0&&x&&x%10===0?2:0);y++)rows.push([x,y,z,dry])
 const graph=network(rows,surface,[])
 let input=0,arrived,filled
 const exchange=(x,z,q)=>{input+=q;return q}
 for(let t=0;t<50;t++)graph.tick(()=>dry,exchange)
 assert.equal(waterVolume(rows),0)
 for(let t=1;t<=400;t++){
  graph.tick(x=>x===2?.6:dry,exchange)
  const v=waterVolume(rows)
  assert(Math.abs(v-input)<.001,`conservation error ${v-input} m³`)
  if(!arrived&&graph.at(202,-7,2)>=-7.9)arrived=t/5
  if(arrived)assert(graph.at(202,-7,2)>=-7.9)
  if(!filled&&v>=32640*.9)filled=t/5
 }
 assert(arrived>=5&&arrived<=10,String(arrived))
 assert(filled>arrived&&filled<=80,String(filled))
})

test('a compact wet chamber releases across pumps, new openings and overlapping sloped floors',()=>{
 const rows=Array.from({length:512},(_,i)=>[i,0,0,2])
 const ramps=new Map()
 const g=network(rows,rock,[],undefined,ramps)
 g.tick(()=>dry,()=>0)
 assert.equal(g.transfer(6,1,2,1),1)
 g.tick(()=>dry,()=>0)
 close(waterVolume(rows),512*32-1)
 g.append([512,0,0,dry])
 for(let i=0;i<10;i++)g.tick(()=>dry,()=>0)
 assert(rows[512][3]>0)
 close(waterVolume(rows),512*32-1)
 const id=cellId(1,0,0)
 ramps.set(id,[1,0,0,.035])
 g.regrade(id)
 g.tick(()=>dry,()=>0)
 close(waterVolume(rows)-.035*16,512*32-1)
 g.append([1,-1,0,dry])
 g.tick(()=>dry,()=>0)
 close(waterVolume(rows),512*32-1)
})

test('a saturated compact chamber keeps exact storage through pressure, pumping and a changed floor count',()=>{
 const rows=Array.from({length:256},(_,x)=>[x,0,0,6])
 const ramps=new Map(rows.map(([x])=>[cellId(x,0,0),[x,0,0,(x%8)/8,0,0]]))
 let open=true
 const graph=network(rows,{height:x=>open&&x===2?0.5:8},[],undefined,ramps)
 function check(head,removed){
  let volume=0
  for(const [x,y,z,h] of rows){
   close(h,head)
   const floor=ramps.get(cellId(x,y,z))[3]
   volume+=16*Math.min(4,h-floor)
  }
  close(volume,256*64-removed)
 }
 // Warm all eight floor bands in one compact volume. Raising or lowering
 // the head above the highest ceiling changes pressure but moves no water.
 for(const head of [6,7,6]){
  graph.tick(()=>head,()=>assert.fail('unexpected exchange at full capacity'))
  check(head,0)
 }
 open=false
 graph.refresh(new Set(['0,0']))
 assert.equal(graph.transfer(255*4+2,1,2,8),8)
 graph.tick(()=>dry)
 // Only the highest 32 ceilings can expose air. The missing 8 m³ must
 // spread across their 16 m² footprints, then across 31 after regrading.
 check(4+7/8-8/(32*16),8)
 const key=cellId(7,0,0)
 ramps.set(key,[7,0,0,6/8,0,0])
 graph.regrade(key)
 graph.tick(()=>dry)
 check(4+7/8-8/(31*16),8)
})

test('changing a graded chamber invalidates its area profile without changing debit or publication order',()=>{
 const rows=Array.from({length:24},(_,i)=>[i,0,0,2])
 const ramps=new Map(rows.map(([x])=>[cellId(x,0,0),[x,0,0,(x%12)/64,0,0]]))
 const changes=[],bed={height:x=>x===2||x===94?0.4:8}
 const graph=network(rows,bed,[],i=>changes.push(i),ramps)
 for(let step=0;step<14;step++){
  if(step===4||step===7){
   // The same number of unique elevations, but a different count at two
   // of them. Later substitute a new elevation without changing the count.
   const x=step===4?5:17,key=cellId(x,0,0)
   ramps.set(key,[x,0,0,(step===4?6:13)/64,0,0])
   graph.regrade(key)
  }
  if(step===9)graph.append([24,0,0,rows[23][3]])
  if(step===11)graph.transfer(42,1,2,.25)
  const reference=structuredClone(rows),dirty=[]
  const cold=network(reference,bed,[],i=>dirty.push(i),ramps)
  changes.length=0
  const solve=g=>{
   const debits=[]
   const moved=g.tick(x=>1.5+((step+x)%7)*.25,(...args)=>{debits.push(args);return args[2]*.75})
   return {moved,debits}
  }
  assert.deepEqual(solve(graph),solve(cold))
  assert.deepEqual(rows,reference)
  assert.deepEqual(changes,dirty)
 }
})

test('stacked mouths sample once per column and wake when outside levels fall',()=>{
 const cells=[]
 for(let x=0;x<100;x++)for(let y=-3;y<0;y++)cells.push([x,y,0,.6])
 const g=network(cells,{height:()=>-20},[])
 let calls=0
 const source=()=>{calls++;return .6}
 for(let i=0;i<3;i++)g.tick(source,(x,z,q)=>q)
 assert.equal(calls,300)
 g.tick(()=>-2,(x,z,q)=>q)
 assert(cells[0][3]<0)
 const before=waterVolume(cells)
 g.tick(()=>.6,(x,z,q)=>q)
 assert(waterVolume(cells)>before)
})

test('pressure sites read live depths, new slots and reordered flood journals after a restore',()=>{
 const land=new Game(firstWorld()).world(0)
 const sites=[[102,202],[662,-3202],[602,4050],[11302,9002]].map(([x,z])=>({x,z}))
 const sample=()=>{
  for(const col of sites){
   const {x,z}=col
   assert.equal(land.water(x,z,true,col),land.water(x,z,true))
  }
 }
 sample()
 assert(sites[0].site)
 assert(!sites[3].site)
 const a=cell(102,202),b=cell(662,-3202)
 land.flow.restore({version:1,ticks:1,cells:[a,5,b,42],sources:[]})
 sample()
 const wet=land.water(102,202,true,sites[0])
 land.flow.restore({version:1,ticks:2,cells:[b,3,a,9],sources:[]})
 land.p.hydro.stored/=3
 sample()
 assert.equal(land.water(102,202,true,sites[0]),wet+4)
 land.flow.restore({version:1,ticks:3,cells:[b,1],sources:[]})
 sample()
 land.flow.exchange(102,202,-32)
 sample()
})

test('worker ranges survive bit 31, repeated writes and dry transitions',()=>{
 const changes=new HeadChanges(),rows=Array.from({length:200},()=>[0,0,0,3])
 for(const i of [30,61,31,32,32])changes.add(i)
 rows[61][3]=dry
 assert.deepEqual([...changes.pack(rows)],[30,3,3,61,1,dry])
 assert.equal(changes.pack(rows).length,0)
})

test('a cold worker keeps distinct water and pressure steps and publishes the actual edit cursors',async t=>{
 const state=firstWorld()
 state.planets[0].caves=[[160,-1,953,dry]]
 const w=new Game(state).world(0)
 w.solver=waterJobs(w,1)
 t.after(()=>w.solver.close())
 for(let n=0;n<32;n++){
  if(n&&n%12===0)await w.solver.idle()
  if(n===16)w.dig(642,3814,24,28)
  if(n===24)w.append([[160,-2,953,dry]])
  w.step(2*n)
 }
 await w.solver.idle()
 const {steps,pressureSteps,seconds,rows,edits}=w.waterSample
 assert.deepEqual([steps,pressureSteps,seconds,rows,edits],[32,16,3.1,w.p.caves.length,w.p.changes.length])
})

const volume=r=>r.layers.reduce((v,s)=>v+16*(s.depth+s.rock),r.mined)
test('a 200 m Inferno river transports heat, grows banks, cools after shutoff and remains mineable',()=>{
 const r=new Basalt(rock),end=[]
 for(let i=0;i<=51;i++)for(let k=-1;k<=1;k++){
  const s=r.add(i*4+2,k*4+2,i===51?-80:12-.16*i,Infinity,i===0)
  if(i===50)end.push(s)
 }
 let first
 for(let i=1;i<=2400;i++){
  r.step(.1,undefined,undefined,(x,z)=>x===6&&z===2)
  if(i===20)assert(r.layers[4].depth>0)
  if(!first&&end[1].depth>=.1)first=i/10
  if(first&&i/10<=first+180)assert(end[1].u>0&&end[1].depth>.09)
 }
 assert(first>0&&first<=60)
 assert(end[0].rock>0&&end[1].depth>0)
 close(volume(r),r.injected)
 const closed=(a,b)=>a.source||b.source
 for(let i=0;i<100;i++)r.step(.1,null,closed)
 const saved=new Basalt(rock)
 saved.restore(JSON.parse(JSON.stringify(r.rows())))
 for(let i=0;i<3000;i++)saved.step(.1,null,closed)
 assert(saved.layers[4].rock>0)
 assert(saved.mine(6,12,2,3))
 close(volume(saved),r.injected)
 assert.equal(saved.injected,0)
})

test('a regrade without new cells opens a real link and a fork shares its source',()=>{
 const r=new Basalt({height:()=>15,raw:x=>x<4?8:30})
 r.cut([[1,3,0]],[[1,3,0,16]])
 assert.equal(r.layers.length,0)
 r.cut([],[[1,3,0,12]])
 r.step(.1)
 assert(r.layers.find(s=>s.x===6).depth>0)
 const fork=new Basalt(rock)
 fork.add(2,2,0,Infinity,true)
 const a=fork.add(6,2,4,Infinity),b=fork.add(2,6,4,Infinity)
 fork.step(.1)
 close(a.depth,b.depth)
 close(volume(fork),fork.injected)
 assert(a.u>0&&b.v>0)
})

test('a supplied hot channel keeps moving for 15 minutes with room for outflow',()=>{
 const r=new Basalt(rock)
 let centre,bank
 for(let i=0;i<=62;i++)for(let k=-1;k<=1;k++){
  const s=r.add(i*4+2,k*4+2,i>50?-80:12-.16*i,Infinity,i===0)
  if(i===50){if(!k)centre=s;else bank=s}
 }
 for(let i=1;i<=9000;i++){
  r.step(.1)
  if(i>=300)assert(centre.u>0&&centre.depth>.09,'interrupted at '+i/10+' s')
 }
 assert(bank.rock>0&&centre.heat>.56)
 close(volume(r),r.injected)
})
