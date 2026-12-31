import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {caverns,distantFlood}=await import('../src/caverns.ts')
const scene=new T.Scene()
const land={height(x,z){return x===2&&z===2?0:16}}
const closed={x:0,y:-12,z:0,k:5,r:3,hp:100,open:false}
const parts=[closed],lake=()=>6
const cells=[]
const dig=(x,y,z=0)=>cells.push([x,y,z,-10000])
for(let y=-3;y<0;y++)dig(0,y)
for(let x=1;x<24;x++)dig(x,-3)
for(let y=-2;y<=2;y++)dig(23,y)
for(let z=1;z<=5;z++)dig(21,-3,z)
for(let y=-4;y>=-18;y--)dig(21,y,5)
dig(40,-3)
const local=caverns(scene,()=>land,lake,()=>parts)
local.restore(cells)
let remote=structuredClone(cells).reverse()
function compare(){
 const sort=xs=>[...xs].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2])
 const a=sort(local.save()),b=sort(remote)
 assert.deepEqual(a.map(c=>c.slice(0,3)),b.map(c=>c.slice(0,3)))
 a.forEach((c,i)=>assert.ok(Math.abs(c[3]-b[i][3])<1e-7))
}
function advance(seconds){
 for(let i=0;i<seconds*60;i++)local.flow(1/60)
 distantFlood(remote,land,seconds,lake,parts)
 compare()
}
advance(5)
assert.equal(local.level(2,-10,2),6)
assert.equal(local.level(10,-10,2),-10000)
assert.equal(local.exit(new T.Vector3(10,-10,2)),null)
closed.hp=0
advance(6)
remote=JSON.parse(JSON.stringify(remote))
local.restore(structuredClone(local.save()))
advance(55)
assert.equal(local.level(94,5,2),6)
assert.equal(local.level(94,9,2),-10000)
assert.equal(local.level(86,-70,22),6)
assert.equal(local.level(162,-10,2),-10000)
assert.ok(local.exit(new T.Vector3(86,-70,22)))
closed.hp=100
advance(2)
assert.equal(local.exit(new T.Vector3(86,-70,22)),null)
const volume=()=>remote.reduce((v,[,y,,h])=>v+16*Math.min(4,Math.max(0,h-y*4)),0)
const trapped=volume()
const start=performance.now()
advance(1800)
assert.equal(volume(),trapped)
console.log('1800s sealed, breached, restored, branched U bend',trapped,'m3',performance.now()-start,'ms')
const pipe=Array.from({length:45},(_,i)=>[i,-1,0,-10000])
let height=1
const inlet=()=>height
distantFlood(pipe,land,.2,inlet)
height=-10000
distantFlood(pipe,land,120,inlet)
const retained=pipe.reduce((n,c)=>n+Math.max(0,c[3]+4)*16,0)
assert.ok(Math.abs(retained-28.8)<.00001)
assert.ok(pipe.every(c=>Math.abs(c[3]+3.96)<1e-6))
const trench={height:()=>-2}
const pair=[[0,-1,0,3],[1,-1,0,3]]
distantFlood(pair,trench,2,()=>-5)
assert.deepEqual(pair.map(c=>c[3]),[-2,-2])
const exposed=[[0,-1,0,3],[1,-1,0,3]]
distantFlood(exposed,trench,2,()=>-10000)
assert.deepEqual(exposed.map(c=>c[3]),[-2,-2])
const cap={x:0,y:0,z:0,r:0,k:0,hp:100,open:false}
const shaft=caverns(new T.Scene(),()=>land,lake,()=>[cap])
shaft.restore([[0,-1,0,6],[0,-2,0,6]])
const diver=new T.Vector3(2,-6,2)
assert.equal(shaft.exit(diver),null)
shaft.flow(10)
assert.equal(shaft.level(2,-6,2),0)
cap.hp=0
shaft.flow(10)
assert.ok(shaft.exit(diver))
assert.equal(shaft.level(2,-6,2),6)
cap.hp=100
assert.equal(shaft.exit(diver),null)
console.log('dry sill, capped shaft, breached exit, reseal passed')
const dry=[[0,-1,0,-10000]]
distantFlood(dry,trench,5,()=>-3)
assert.equal(dry[0][3],-10000)
console.log('finite pulse conserved',retained,'m3, exposed drain and dry mouths passed')

const {habitat,floodRooms}=await import('../src/habitat.ts')
const room=habitat(scene),modules=[]
for(let x=0;x<60;x+=12)for(const y of [-12,-6]){
  modules.push({x,y,z:0,r:0,k:0,hp:100,open:false})
  if(y===-6)modules.push({x,y,z:0,r:0,k:2,hp:100,open:false})
  for(const r of [0,2,3,...(x===0?[1]:[])])
    modules.push({x,y,z:0,r,k:r===0?(x===0?10:6):5,hp:100,open:false})
}
room.restore(modules)
const outside=()=>4
room.flow(outside)
const chamber=(x,y)=>room.waterLevel(x,y,0,4)
assert.equal(chamber(0,-11),-10000)
const gate=modules.find(m=>m.k===10)
gate.open=true
room.restore(modules)
const unloaded=structuredClone(modules)
for(let i=0;i<25;i++){room.flow(outside);floodRooms(unloaded,outside)}
assert.deepEqual(unloaded,modules)
assert.ok(chamber(0,-11)>=-6)
assert.equal(chamber(0,-5),-10000)
assert.equal(chamber(12,-11),-10000)
gate.open=false
room.restore(modules)
for(let i=0;i<12;i++)room.flow(outside)
const partial=chamber(0,-11)
assert.ok(partial< -6&&partial> -12)
room.restore(JSON.parse(JSON.stringify(modules)))
assert.equal(chamber(0,-11),partial)
for(let i=0;i<30;i++)room.flow(outside)
assert.equal(chamber(0,-11),-10000)
console.log('ten compartments',modules.length,'pieces, garage, isolation, partial drain + reload passed')
