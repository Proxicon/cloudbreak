import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const {basin,cell,east,south}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(fs.readFileSync('src/flow.ts','utf8'))).toString('base64'))
let open=false
const bed=(x,z)=>z||x<0||x>180||x===132&&!open?8:-2
const make=()=>basin(bed,(x,z)=>x===0&&!z)
let f=make();f.breach(0,0,6)
f.step();assert(f.wet.get(cell(4,0))<.6&&!f.wet.has(cell(128,0)))
for(let i=0;i<300;i++)f.step()
assert(f.wet.get(cell(128,0))>0&&!f.wet.has(cell(136,0)))
open=true;f.breach(132,0,6)
for(let i=0;i<300;i++)f.step()
assert(f.wet.get(cell(180,0))>0)
assert(Math.abs([...f.wet.values()].reduce((s,n)=>s+n)-f.supplied)<1e-7)
const g=make();g.restore(structuredClone(f.snapshot()))
for(let i=0;i<3000;i++){g.step();f.step()}
assert.deepEqual(g.snapshot(),f.snapshot())
console.log('Wet front, ridge barrier, second cut, cross-tile flow, volume and 300s replay PASS')
const {wall}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(fs.readFileSync('src/flow.ts','utf8'))).toString('base64'))
assert(wall(-48,0,-44,0)&&wall(-40,-16,-40,-12))
assert(!wall(-40,16,-40,12))
assert(wall(-172,2200,-168,2200)&&!wall(-160,1700,-160,1704))
const tunnel=basin((x,z)=>x===-160&&z>=1680&&z<=1792?-28:8)
tunnel.restore({version:1,cells:[cell(-160,1680),28,cell(-160,1684),28],sources:[],ticks:0})
for(let i=0;i<300;i++)tunnel.step()
assert(tunnel.wet.get(cell(-160,1720))>0)
assert(!tunnel.wet.has(cell(-156,1720)))
const garage=basin((x,z)=>x>=-44&&x<=-8&&z>=-12&&z<=16?0:8)
garage.restore({version:1,cells:[cell(-40,16),.6],sources:[],ticks:0})
for(let i=0;i<25;i++)garage.step()
assert(garage.wet.get(cell(-40,8))>0)
assert(!garage.wet.has(cell(-48,8)))
const wake=basin(()=>-2)
wake.push(660,0,0,.15)
assert(wake.wet.get(cell(660,0))<2.6&&wake.wet.get(cell(664,0))>2.6)
assert(Math.abs([...wake.wet.values()].reduce((a,b)=>a+b)-7.8)<1e-6)
console.log('Garage and tunnel openings, displacement PASS')

// A finite pool has no artificial supply. Open its lower outlet and replay the
// same thirty seconds with render callbacks grouped at different frame rates.
function drain(fps){
 let open=false
 const b=basin((x,z)=>z||x<0||x>28||x===8&&!open?8:x>=8?-1:0,()=>false)
 b.restore({version:1,ticks:0,cells:[cell(0,0),1,cell(4,0),1],sources:[]})
 let ticks=0
 const trace=[]
 for(let frame=1;frame<=fps*30;frame++){
  while(ticks<Math.floor(frame*10/fps)){
   if(ticks===10){open=true;b.breach(8,0,4)}
   b.step()
   ticks++
   const depths=[...b.wet.values()]
   assert(Math.min(...depths)>=0)
   assert(Math.abs(depths.reduce((a,n)=>a+n,0)-2)<1e-7)
   if([10,11,15,20,30,100,300].includes(ticks))trace.push([ticks,...[4,8,28].map(x=>+(b.wet.get(cell(x,0))||0).toFixed(5))])
  }
 }
 assert(trace[0][1]===1&&trace[0][2]===0&&trace.at(-1)[1]<.001&&trace.at(-1)[3]>.3)
 return {trace,state:b.snapshot()}
}
const slow=drain(24)
assert.deepEqual(slow,drain(144))
console.log('Finite pool drainage and mass at 24/144 fps PASS. Tick, pool, cut, outlet',slow.trace)

// A deep connected side pool gets spray while flowing, then settles.
// Samples use the same fixed clock as the game worker.
const pit=basin((x,z)=>x>=0&&x<=32&&Math.abs(z)<=8?-6:9,(x,z)=>x===0&&Math.abs(z)<=8)
pit.breach(0,0,20)
let half=0,full=0
for(let tick=1;tick<=1200;tick++){
 const edges=[]
 pit.step(edges)
 if(tick===1){
  assert(edges.some((v,i)=>i%4===2&&v>1))
  assert(!pit.wet.has(cell(32,0)))
 }
 const fraction=[...pit.wet.values()].reduce((s,v)=>s+v,0)/(40*6.6)
 if(!half&&fraction>=.5)half=tick
 if(!full&&fraction>=.9)full=tick
 if(tick===1200)assert.equal(edges.length,0)
}
assert(half>0&&full>half&&full<200)
console.log('Side pool 50% and 90% in seconds',half/10,full/10,'Whitewater onset and settling PASS')

// Worker transfer must never detach the live state, change cell order, or
// round any depth before the next save. Include a fresh edit after restore.
const left=make(),right=make()
open=false
left.breach(0,0,6)
for(let n=0;n<120;n++)left.step()
const msg=left.packet(),copy=structuredClone(msg,{transfer:[msg.cells.buffer]})
assert.equal(msg.cells.byteLength,0)
const restored={...copy,cells:[...copy.cells]}
assert.deepEqual(restored,left.snapshot())
right.restore(restored)
open=true
for(const side of [left,right]){side.breach(132,0,8);side.push(8,0,.25,.15)}
for(let n=0;n<120;n++){
 const a=[],b=[]
 left.step(a);right.step(b)
 assert.deepEqual(a,b)
}
assert.deepEqual(left.snapshot(),right.snapshot())
assert(left.wet.has(cell(136,0)))
console.log('Transferred depth buffer, reload, terrain edit and subsequent spill parity PASS')

// A 2 km U-shaped cut leaves the fast coastal strip, rounds two bends
// and returns inland of the beach. A deeper pocket beyond the last turn
// must keep receiving seawater. A nearby disconnected bowl must not.
{
 let closed=false
 const bed=(x,z)=>{
   if(z===3072&&closed&&x<100)return 8
   if(x===180&&z===3320)return -80
   if(Math.abs(x-200)<=12&&Math.abs(z-3320)<=12)return -80
   const trench=Math.abs(x)<=4&&z>=2596&&z<=3684||
     Math.abs(z-2600)<=4&&x>=0&&x<=200||
     Math.abs(x-200)<=4&&z>=2596&&z<=3320
   return trench?-36:8
 }
 const sea=basin(bed)
 sea.breach(0,3684,16)
 for(let i=0;i<480;i++)sea.step()
 const halfway=sea.snapshot()
 assert(sea.levelAt(0,3100)>0&&sea.levelAt(200,3320)<0)
 const copy=basin(bed)
 copy.restore(halfway)
 for(let i=0;i<720;i++){sea.step();copy.step()}
 assert.deepEqual(sea.snapshot(),copy.snapshot())
 for(const [x,z] of [[0,3100],[0,2600],[200,2600],[200,3320]])
   assert(Math.abs(sea.levelAt(x,z)-.6)<.01,'open cut must equalise to sea level at '+[x,z])
 assert(!sea.wet.has(cell(180,3320)))
 const state=sea.snapshot()
 const volume=[...sea.wet.values()].reduce((v,d)=>v+d*16,0)
 assert(Math.abs(volume-state.inflow+state.outflow)<1e-5)
 // Close a flooded section during refill. Account for residual water
 // already in the raised row, which may drain to either side.
 copy.restore(halfway)
 closed=true
 copy.breach(0,3072,12)
 const inland=()=>[...copy.wet].reduce((sum,[k,d])=>sum+(south(k)<3072||east(k)>100?d:0),0)
 const limit=inland()+[-4,0,4].reduce((v,x)=>v+(copy.wet.get(cell(x,3072))??0),0)
 for(let i=0;i<300;i++)copy.step()
 assert(inland()<=limit+1e-6)
 assert(copy.levelAt(200,3320)<0)
 console.log('Ocean pressure through two bends, sealed pocket, closure, volume and exact restart PASS')
}

// A corrupted legacy pillar shares its flooded reach with a partially
// filled trench. A sealed column across a ridge and a deep pool are intact.
{
 const bed=(x,z)=>z===3684&&((x>=-12&&x<=0)||x===-20)?-5:30
 const k=x=>cell(x,3684)
 const sea=basin(bed)
 const state={ticks:72,sources:[k(0)],cells:[k(-4),4095,k(-8),1,k(-12),2,k(-20),4000],version:1}
 sea.restore(state)
 for(const x of [-4,-8,-12])assert(Math.abs(sea.levelAt(x,3684)-.6)<1e-8)
 const saved=sea.snapshot()
 assert.equal(sea.wet.get(k(-20)),4000)
 assert(Math.abs(saved.outflow-16*(4095+1+2-3*5.6))<1e-6)
 sea.restore(saved)
 assert.deepEqual(sea.snapshot(),saved)
 const abyss=basin(()=>-4100)
 abyss.restore({ticks:72,sources:[k(0)],cells:[k(-4),4100.6],version:1})
 assert.equal(abyss.wet.get(k(-4)),4100.6)
 console.log('Flooded legacy pillar returned to the ocean with exact accounting PASS')
}
