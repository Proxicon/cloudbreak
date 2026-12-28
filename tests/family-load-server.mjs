// Child process for family-load.mjs. Only the random disposable device
// tokens and pins cross the parent IPC pipe. Never print or persist them.
import {randomInt} from 'node:crypto'
import {largeWorld} from './large-world.mjs'
import {readShape} from './family-load-shape.mjs'
import {validFluids} from '../src/planet-fluids.js'
import {cellId} from '../src/cave-water.ts'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,pinHash,token} from '../server/storage.mjs'
const [dir,origin,mode,count,size]=process.argv.slice(2)
const s=firstWorld()
const four=process.env.LOAD_FOUR==='1'
const prime=process.env.LOAD_SHAPE?readShape(process.env.LOAD_SHAPE,s):undefined
s.planets[4]={id:4,seed:-84477234,changes:[],buildings:[],ice:structuredClone(s.planets[0].ice),revision:0}
const large=process.env.LOAD_LARGE_WORLD==='1'
if(large){
 if(+size!==0||mode!=='mixed')throw Error('Set LOAD_WORLD=mixed and LOAD_SIZE=0 for the combined fixture')
 // Seed the room before Game migrates parts and allocates base IDs.
 const modules=[0,1,2].map((k,i)=>({k,r:0,x:500+i*12,z:1070,y:12,hp:100,open:false}))
 s.planets[2]={id:2,seed:-84477232,changes:[],buildings:[],modules,ice:structuredClone(s.planets[0].ice),revision:0}
}
const seed=new Game(s)
const roster=Array.from({length:+count},(_,i)=>{
 const name='Test '+(i+1),p=seed.create(name,'#5899cc',i%2)
 const id=mode==='inferno'||mode==='mixed'&&i%2?4:0
 // Keep simultaneous cutter passes close enough for both viewers to
 // see but clear of the reference shaft. LOAD_BRANCHES=1 tests the
 // harder case where the cutters also excavate below the target floor.
 const near=i<2||process.env.LOAD_BRANCHES==='1'
 const x=(id?226:near?642:714)+(i%8)*4
 const z=id?-1030+(i<2?0:50+i*4):3586-Math.floor(i/8)*6
 Object.assign(p,{planet:id,x,z,y:seed.world(id).terrain.height(x,z)+.2,yaw:id?-Math.PI/2:Math.PI,visits:[0,4]})
 return {id:p.id,name,planet:id,dev:token(),pin:String(randomInt(1000,10000))}
})
// The first two viewers walk. Give a pair of other pilots seats in
// their Kestrels and put a passenger in each during the 16-pilot run.
if(roster.length===16)for(const i of [8,9]){
 const p=s.players[roster[i].id],v=s.fleet[p.id+'-Kestrel']
 Object.assign(v,{x:p.x,z:p.z,y:p.y+80,planet:p.planet,air:true,spool:1,last:p.id})
 p.seat=v.id
 s.players[roster[i+2].id].seat=v.id
}
const db=store(dir,{admin:await pinHash(token()),world:s})
for(const r of roster){db.approve(r.dev,'Rig');db.save(s,{id:r.id,pin:await pinHash(r.pin)})}
db.close()
const server=await run(dir,+new URL(origin).port,origin,{dist:'dist'})
const shape=prime?.(server.game)
const g=server.game,w=g.world(0),v=g.world(4)
if(shape)for(const r of roster){
 const p=g.s.players[r.id]
 p.y=w.terrain.height(p.x,p.z)+.2
}
const offset=w.p.caves?.length??0
const water=[],mouth=[],shafts=[]
for(let i=0;i<=50;i++)for(let k=-2;k<=2;k++){
 const x=160+k,z=946-i
 if(!i)mouth.push([x,-1,z,-10000])
 if(!k&&i%10===0)shafts.push(water.length)
 const high=i&&i%10===0&&!k?Math.ceil(w.terrain.height(4*x+2,4*z+2)/4):-1
 for(let j=-3;j<high;j++)water.push([x,j,z,-10000])
}
if(mode!=='inferno'){
 w.append(water)
 if(+size)for(let i=0;i<+size;i++){
  const batch=[]
  for(let k=0;k<+size;k++){
   for(let j=-52;j<=-14;j++)batch.push([i,j,1000+k,-53])
   if(!k&&i<5)for(let j=-13;j<0;j++)batch.push([i,j,1000,-10000])
  }
  w.append(batch)
 }
}
const cold=large?g.world(2):undefined
if(cold)largeWorld(w,cold)
let begin,river,closing=false
const samples=[],steps=[],publications=[[],[]],front=[],intervals=[],gauges=[]
let lastStep
let filled,volume=0,below=0
function monitor(){
 const levels=shafts.map(i=>Math.max(0,water[i][3]+12))
 const at=Date.now()-begin
 if(at<=30000)front.push([at,...levels])
 // Count just the two gallery courses. Exclude inlets, air shafts
 // and concurrent cuts when reporting 90% of the reference volume.
 if(!filled){
  volume=0
  for(const [,y,,h] of water)if(y===-3||y===-2)volume+=16*Math.min(4,Math.max(0,h-y*4))
  if(volume>=.9*32640)filled=at
 }
}
let prior=-1,heat=-1,wetAt,heatAt,high=0,maxPending=0,coldPending=0
const step=g.step.bind(g),frame=g.frame.bind(g)
function mark(){
 if(prior!==w.wetRevision){
  prior=w.wetRevision
  // Include waiting for the next game step, even when the hydrology
  // worker published between poses.
  wetAt=Math.max(begin??0,w.waterSample?.at??Date.now())
  if(begin){
   publications[0].push([prior,wetAt])
   if(four)gauges.push([prior,...shafts.map(i=>water[i][3])])
   monitor()
  }
 }
 if(heat!==v.local.tick){
  heat=v.local.tick;heatAt=Date.now()
  if(begin)publications[1].push([heat,heatAt])
 }
}
g.step=()=>{
 const at=performance.now(),value=step()
 if(begin){
  steps.push(performance.now()-at)
  if(lastStep!==undefined)intervals.push(at-lastStep)
  lastStep=at
 }
 mark()
 return value
}
g.frame=(id,sharedFleet)=>{
 mark()
 const f=frame(id,sharedFleet)
 f.probe={v:f.planet?heat:prior,t:f.planet?heatAt:wetAt,b:begin}
 if(four)f.probe.sent=Date.now()
 return f
}
function stats(){
 const solver=w.solver?.stats(),mem=Math.round(process.memoryUsage().rss/1048576)
 const frost=cold?.solver?.stats()
 const solvers=four?[...g.land.values()].flatMap(o=>o.solver?[o.solver.stats()]:[]):undefined
 const pending=Math.max(solver?.pending??0,frost?.pending??0,...(solvers??[]).map(o=>o.pending))
 high=Math.max(high,mem)
 if(begin)maxPending=Math.max(maxPending,pending)
 else coldPending=Math.max(coldPending,pending)
 const arrivals=shafts.map(j=>water[j][3]>-11.9)
 const range=roster.map(r=>{
  const p=g.s.players[r.id],t=g.s.fleet[p.seat]??p
  return Math.round(Math.max(Math.abs(t.x-(p.planet?226:642)),Math.abs(t.z-(p.planet?-1030:3586))))
 })
 // A regrade can replace a layer. Follow the original gauge elevation,
 // including open cuts whose simulation columns stop at the 16 m datum.
 if(river){
  river=v.local.rock.layers.find(s=>s.x===226&&s.z===-1030&&s.low<=4&&s.high>4)
  if(!river)throw Error('Lost the 200 m gauge')
 }
 const data={at:Date.now(),range,tick:g.s.tick,water:solver?.completed??w.waterTick,cave:solver?.pressureSteps??Math.floor(w.waterTick/2),
  lava:v.local.tick,mem,pending,cold:frost,warm:large?solver:undefined,solvers,arrivals,depth:river?.depth,u:river?.u,active:g.active.size,
  inputs:roster.map(r=>g.active.get(r.id)?.applied?.seq??0)}
 if(begin)samples.push(data)
 return data
}
const interval=setInterval(()=>{if(!closing&&process.connected)process.send({stats:stats()})},1000)
process.on('message',async msg=>{
 if(msg==='start'){
  begin=Date.now()
  if(mode!=='inferno'){
   for(const [x,y,z] of w.p.caves)if(Math.abs(x-160)<=2&&z>=896&&z<=946&&y< -3)below++
   if(shafts.length!==6||shafts.some((a,n)=>water[a]?.[0]!==160||water[a]?.[1]!==-3||water[a]?.[2]!==946-10*n))
    throw Error('Missing shaft floor in 200 m fixture')
   if(water[shafts[5]][3]>-11.9)throw Error('200 m gauge flooded before the breach')
   w.append(mouth)
   const p=g.s.players[roster.find(a=>!a.planet).id]
   Object.assign(p,{x:642,z:3586,y:-11.9,vy:0,jet:false,swim:false})
  }
  if(mode!=='home'){
   // A real reservoir below 16 m on this seed. Cut away the roof and
   // grade the bottom with the same rows used by the cutter.
   // The single-row blind pit fills in about four minutes. The long
   // outlet has room to accept the flow throughout the mixed soak.
   const rows=[],grades=[],pit=process.env.LOAD_PIT==='1'?1:12
   for(let i=1;i<=50+pit;i++)for(let k=-1;k<=1;k++){
    const x=426-4*i,z=-1030+4*k,low=i>50?-80:12-.16*i
    const a=Math.floor(x/4),b=Math.floor(z/4),j=Math.floor(low/4)
    const grade=[a,j,b,low,.04,0]
    v.ramps.set(cellId(a,j,b),grade);grades.push(grade)
    for(let y=j;y*4<v.terrain.height(x,z);y++)rows.push([a,y,b,-10000])
   }
   v.p.gradeVersion=1
   ;(v.p.ramps??=[]).push(...grades)
   v.local.rock.cut(rows,grades);v.append(rows)
   river=v.local.rock.layers.find(s=>s.x===226&&s.z===-1030)
   if(!river||!validFluids(v.local.save()))throw Error('Invalid trench fixture')
   if(v.local.rock.layers.some(s=>s.source&&s.x<426&&Math.abs(s.z+1030)<=8))
    throw Error('Secondary source in trench')
   const p=g.s.players[roster.find(a=>a.planet).id]
   Object.assign(p,{x:230,z:-1030,y:4.4,vy:0,jet:false,swim:false})
  }
  process.send({begin,start:stats()})
 }else if(msg==='end'){
  const end=stats()
  steps.sort((a,b)=>a-b)
  process.send({end,samples,publications,front,below,filled,volume,high,maxPending,coldPending,stepP95:steps[Math.floor(.95*steps.length)],maxStep:steps.at(-1),
   gauges:four?gauges:undefined,intervals:four?intervals:undefined})
 }else if(msg==='close'&&!closing){
  closing=true;clearInterval(interval)
  await server.close()
  const db=store(dir)
  const saved=db.read()
  db.close()
  process.send({closed:true,saved:saved.tick})
  process.disconnect()
 }
})
process.send({roster,shafts:shafts.map(i=>i+offset),shape})
