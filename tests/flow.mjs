import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const {basin,cell}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(fs.readFileSync('src/flow.ts','utf8'))).toString('base64'))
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
